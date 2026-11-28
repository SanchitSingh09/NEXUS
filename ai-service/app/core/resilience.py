"""Phase 9 Reliability & Serving primitives:
- CircuitBreaker (closed / open / half_open)
- FairLLMQueue (global semaphore + per-user fair queue + priority + load shedding)
- MicroBatcher (dynamic micro-batching for embeddings/rerank)
- ScopedCache (TTL + single-flight stampede protection + auth_scope isolation)
- DegradationManager (levels 0..5)
- retry_with_jitter (exponential backoff + full jitter + retry budget)
"""

from __future__ import annotations

import asyncio
import hashlib
import random
import time
from collections import defaultdict, deque
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any, Literal, TypeVar

T = TypeVar("T")
R = TypeVar("R")

BreakerState = Literal["closed", "open", "half_open"]
DegradationLevel = Literal[0, 1, 2, 3, 4, 5]

DEGRADATION_LABELS: dict[int, str] = {
    0: "normal",
    1: "reranker_skipped",
    2: "explanations_withheld",
    3: "semantic_only",
    4: "db_fts_fallback",
    5: "safe_mode",
}


class CircuitOpenError(RuntimeError):
    """Raised when a circuit breaker is open."""


class QueueOverloadedError(RuntimeError):
    """Raised when the LLM queue sheds load (429/503 with Retry-After)."""

    def __init__(self, retry_after_s: int = 5) -> None:
        super().__init__(f"LLM queue overloaded; retry after {retry_after_s}s")
        self.retry_after_s = retry_after_s


@dataclass
class CircuitBreaker:
    name: str
    failure_threshold: int = 3
    reset_timeout_s: float = 15.0
    state: BreakerState = "closed"
    failures: int = 0
    opened_at: float = 0.0
    last_error: str | None = None

    def allow_request(self) -> bool:
        if self.state == "closed":
            return True
        if self.state == "open":
            if (time.monotonic() - self.opened_at) >= self.reset_timeout_s:
                self.state = "half_open"
                return True
            return False
        return True  # half_open

    def record_success(self) -> None:
        self.failures = 0
        self.state = "closed"
        self.last_error = None

    def record_failure(self, err: str = "") -> None:
        self.failures += 1
        self.last_error = err[:160] if err else None
        if self.failures >= self.failure_threshold or self.state == "half_open":
            self.state = "open"
            self.opened_at = time.monotonic()

    async def call(self, fn: Callable[[], Awaitable[T]]) -> T:
        if not self.allow_request():
            raise CircuitOpenError(f"Circuit '{self.name}' is open")
        try:
            res = await fn()
            self.record_success()
            return res
        except Exception as exc:
            self.record_failure(str(exc))
            raise


class FairLLMQueue:
    """Global concurrency semaphore + per-user fair active cap + priority load shedding."""

    def __init__(self, max_concurrency: int = 2, max_queue_depth: int = 16, max_per_user: int = 2) -> None:
        self.max_concurrency = max_concurrency
        self.max_queue_depth = max_queue_depth
        self.max_per_user = max_per_user
        self._sem = asyncio.Semaphore(max_concurrency)
        self._waiting_interactive = 0
        self._waiting_batch = 0
        self._user_active: dict[str, int] = defaultdict(int)
        self.shed_count = 0

    @property
    def queue_depth(self) -> int:
        return self._waiting_interactive + self._waiting_batch

    async def run(
        self,
        fn: Callable[[], Awaitable[T]],
        *,
        user_id: str = "anonymous",
        priority: Literal["interactive", "batch"] = "interactive",
    ) -> T:
        if self._user_active[user_id] >= self.max_per_user:
            self.shed_count += 1
            raise QueueOverloadedError(retry_after_s=3)
        if self.queue_depth >= self.max_queue_depth:
            self.shed_count += 1
            raise QueueOverloadedError(retry_after_s=5)
        if priority == "batch" and self._waiting_interactive > 0 and self.queue_depth >= max(1, self.max_queue_depth // 2):
            self.shed_count += 1
            raise QueueOverloadedError(retry_after_s=10)

        if priority == "interactive":
            self._waiting_interactive += 1
        else:
            self._waiting_batch += 1
        self._user_active[user_id] += 1
        try:
            async with self._sem:
                return await fn()
        finally:
            self._user_active[user_id] = max(0, self._user_active[user_id] - 1)
            if priority == "interactive":
                self._waiting_interactive = max(0, self._waiting_interactive - 1)
            else:
                self._waiting_batch = max(0, self._waiting_batch - 1)


class MicroBatcher:
    """Collects single-item requests up to max_wait_ms or max_batch_size into one batch call."""

    def __init__(
        self,
        batch_fn: Callable[[list[Any]], list[Any]],
        *,
        max_batch_size: int = 8,
        max_wait_ms: float = 10.0,
    ) -> None:
        self.batch_fn = batch_fn
        self.max_batch_size = max_batch_size
        self.max_wait_ms = max_wait_ms
        self._queue: deque[tuple[Any, asyncio.Future[Any]]] = deque()
        self._lock = asyncio.Lock()
        self._flush_task: asyncio.Task[None] | None = None

    async def submit(self, item: Any) -> Any:
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[Any] = loop.create_future()
        async with self._lock:
            self._queue.append((item, fut))
            if len(self._queue) >= self.max_batch_size:
                await self._flush_locked()
            elif self._flush_task is None or self._flush_task.done():
                self._flush_task = asyncio.create_task(self._delayed_flush())
        return await fut

    async def _delayed_flush(self) -> None:
        await asyncio.sleep(self.max_wait_ms / 1000.0)
        async with self._lock:
            if self._queue:
                await self._flush_locked()

    async def _flush_locked(self) -> None:
        batch: list[tuple[Any, asyncio.Future[Any]]] = []
        while self._queue and len(batch) < self.max_batch_size:
            batch.append(self._queue.popleft())
        if not batch:
            return
        items = [it for it, _ in batch]
        try:
            results = await asyncio.to_thread(self.batch_fn, items)
            for (_, fut), res in zip(batch, results):
                if not fut.done():
                    fut.set_result(res)
        except Exception as exc:
            for _, fut in batch:
                if not fut.done():
                    fut.set_exception(exc)


class ScopedCache:
    """In-memory TTL cache with auth_scope isolation and single-flight stampede protection."""

    def __init__(self, default_ttl_s: float = 60.0) -> None:
        self.default_ttl_s = default_ttl_s
        self._store: dict[str, tuple[float, Any]] = {}
        self._inflight: dict[str, asyncio.Future[Any]] = {}
        self.hits = 0
        self.misses = 0

    @staticmethod
    def make_key(namespace: str, raw_key: str, *, auth_scope: str = "public") -> str:
        digest = hashlib.sha256(f"{auth_scope}:{raw_key}".encode("utf-8")).hexdigest()[:24]
        return f"{namespace}:{auth_scope}:{digest}"

    async def get_or_set(
        self,
        namespace: str,
        raw_key: str,
        loader: Callable[[], Awaitable[T]],
        *,
        auth_scope: str = "public",
        ttl_s: float | None = None,
    ) -> T:
        key = self.make_key(namespace, raw_key, auth_scope=auth_scope)
        now = time.monotonic()
        cached = self._store.get(key)
        if cached and cached[0] > now:
            self.hits += 1
            return cached[1]  # type: ignore[no-any-return]

        if key in self._inflight:
            return await self._inflight[key]  # type: ignore[no-any-return]

        self.misses += 1
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[Any] = loop.create_future()
        self._inflight[key] = fut
        try:
            val = await loader()
            self._store[key] = (time.monotonic() + (ttl_s or self.default_ttl_s), val)
            fut.set_result(val)
            return val
        except Exception as exc:
            fut.set_exception(exc)
            raise
        finally:
            self._inflight.pop(key, None)

    def invalidate_namespace(self, namespace: str) -> int:
        keys = [k for k in self._store if k.startswith(f"{namespace}:")]
        for k in keys:
            del self._store[k]
        return len(keys)

    @property
    def hit_rate(self) -> float:
        total = self.hits + self.misses
        return round(self.hits / total, 4) if total > 0 else 0.0


async def retry_with_jitter(
    fn: Callable[[], Awaitable[T]],
    *,
    max_attempts: int = 3,
    base_delay_s: float = 0.05,
    retry_budget_ratio: float = 0.10,
) -> T:
    """Retry idempotent calls with exponential backoff + full jitter."""
    last_exc: Exception | None = None
    for attempt in range(max_attempts):
        try:
            return await fn()
        except Exception as exc:
            last_exc = exc
            if attempt == max_attempts - 1:
                break
            cap = base_delay_s * (2**attempt)
            delay = random.uniform(0.0, cap)
            await asyncio.sleep(min(delay, 1.0 + retry_budget_ratio))
    assert last_exc is not None
    raise last_exc


@dataclass
class DegradationManager:
    manual_level: int | None = None
    manual_reason: str | None = None
    breakers: dict[str, CircuitBreaker] = field(
        default_factory=lambda: {
            "llm": CircuitBreaker("llm", failure_threshold=3, reset_timeout_s=15.0),
            "reranker": CircuitBreaker("reranker", failure_threshold=3, reset_timeout_s=15.0),
            "vector_store": CircuitBreaker("vector_store", failure_threshold=3, reset_timeout_s=15.0),
            "redis": CircuitBreaker("redis", failure_threshold=3, reset_timeout_s=15.0),
        }
    )

    def current_level(self) -> tuple[int, str]:
        if self.manual_level is not None:
            return self.manual_level, self.manual_reason or DEGRADATION_LABELS.get(self.manual_level, "degraded")
        if self.breakers["vector_store"].state == "open":
            return 4, "vector_store_breaker_open"
        if self.breakers["llm"].state == "open":
            return 2, "llm_breaker_open"
        if self.breakers["reranker"].state == "open":
            return 1, "reranker_breaker_open"
        return 0, "normal"


resilience_manager = DegradationManager()
llm_queue = FairLLMQueue(max_concurrency=2, max_queue_depth=16, max_per_user=2)
scoped_cache = ScopedCache(default_ttl_s=60.0)
