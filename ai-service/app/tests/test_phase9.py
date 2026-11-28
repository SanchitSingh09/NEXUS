"""Phase 9 tests: resilience, fair queueing, micro-batching, scoped cache, observability, and ops API."""

from __future__ import annotations

import asyncio

import pytest
from fastapi.testclient import TestClient

from app.core.observability import metrics_registry, redact_log_text
from app.core.resilience import (
    CircuitOpenError,
    DegradationManager,
    FairLLMQueue,
    MicroBatcher,
    QueueOverloadedError,
    ScopedCache,
    retry_with_jitter,
)
from app.main import app


def test_circuit_breaker_and_degradation_ladder() -> None:
    dm = DegradationManager()
    assert dm.current_level() == (0, "normal")

    async def fail() -> None:
        raise RuntimeError("boom")

    for _ in range(3):
        with pytest.raises(RuntimeError):
            asyncio.run(dm.breakers["llm"].call(fail))

    assert dm.breakers["llm"].state == "open"
    assert dm.current_level()[0] == 2

    with pytest.raises(CircuitOpenError):
        asyncio.run(dm.breakers["llm"].call(fail))

    dm.breakers["llm"].record_success()
    assert dm.current_level() == (0, "normal")


def test_fair_llm_queue_and_load_shedding() -> None:
    q = FairLLMQueue(max_concurrency=1, max_queue_depth=1, max_per_user=1)

    async def run_test() -> None:
        async def work() -> str:
            await asyncio.sleep(0.03)
            return "ok"

        t1 = asyncio.create_task(q.run(work, user_id="u1", priority="interactive"))
        await asyncio.sleep(0.005)
        with pytest.raises(QueueOverloadedError):
            await q.run(work, user_id="u1", priority="batch")
        assert await t1 == "ok"

    asyncio.run(run_test())


def test_micro_batcher_and_scoped_cache_isolation() -> None:
    def batch_fn(items: list[str]) -> list[str]:
        return [x.upper() for x in items]

    async def run_test() -> None:
        mb = MicroBatcher(batch_fn, max_batch_size=4, max_wait_ms=5.0)
        res = await asyncio.gather(mb.submit("a"), mb.submit("b"))
        assert res == ["A", "B"]

        cache = ScopedCache(default_ttl_s=30.0)
        calls = 0

        async def loader_a() -> str:
            nonlocal calls
            calls += 1
            return "secret-a"

        async def loader_b() -> str:
            nonlocal calls
            calls += 1
            return "secret-b"

        v1 = await cache.get_or_set("explain", "m1", loader_a, auth_scope="userA")
        v2 = await cache.get_or_set("explain", "m1", loader_a, auth_scope="userA")
        v3 = await cache.get_or_set("explain", "m1", loader_b, auth_scope="userB")
        assert v1 == "secret-a" and v2 == "secret-a"
        assert v3 == "secret-b"
        assert calls == 2

    asyncio.run(run_test())


def test_retry_with_jitter() -> None:
    attempts = 0

    async def flaky() -> str:
        nonlocal attempts
        attempts += 1
        if attempts < 2:
            raise ValueError("transient")
        return "recovered"

    assert asyncio.run(retry_with_jitter(flaky, max_attempts=3, base_delay_s=0.005)) == "recovered"
    assert attempts == 2


def test_log_redaction_and_prometheus_metrics() -> None:
    raw = "Authorization: Bearer abc123secret user=alice@example.org phone=+91-9876543210 password=hunter2"
    redacted = redact_log_text(raw)
    assert "abc123secret" not in redacted
    assert "alice@example.org" not in redacted
    assert "9876543210" not in redacted
    assert "hunter2" not in redacted

    metrics_registry.record_http("/api/v1/problems/123e4567-e89b-12d3-a456-426614174000", "2xx")
    prom = metrics_registry.render_prometheus()
    assert "nexus_degradation_level" in prom
    assert "123e4567" not in prom


def test_ops_endpoints() -> None:
    client = TestClient(app)
    r_m = client.get("/metrics")
    assert r_m.status_code == 200
    assert "nexus_http_requests_total" in r_m.text

    r_s = client.get("/ai/v1/ops/status")
    assert r_s.status_code == 200
    assert "degradation" in r_s.json()

    r_d = client.post("/ai/v1/ops/degradation", json={"level": 2, "reason": "drill"})
    assert r_d.status_code == 200
    assert r_d.json()["level"] == 2
    client.post("/ai/v1/ops/degradation", json={"level": None, "reason": None})
