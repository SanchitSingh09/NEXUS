"""Run 30 requests of ~150-token text on CPU and write docs/perf-phase1.md."""
import os
import platform
import statistics
import time
from pathlib import Path
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app
from app.models.loader import load_all_models

SAMPLE_150_TOKENS = (
    "Across fourteen village councils in Nalgonda district, shallow handpumps show fluoride "
    "concentrations spiking above 3.2 mg/L during dry summer months between March and June. "
    "Approximately eighteen thousand residents depend on these handpumps because piped surface "
    "water only reaches the main road twice a week. Dental and early-stage skeletal fluorosis "
    "are already visible among school-going children and agricultural labourers. Previous "
    "reverse-osmosis plants installed five years ago have mostly shut down due to membrane "
    "fouling, lack of local technician training, and forty percent reject-water wastage in a "
    "water-scarce area. The village council has space near each primary school and a modest "
    "maintenance fund collected from households, but needs a low-power, low-waste defluoridation "
    "system that local women's self-help groups can operate safely."
)


def percentile(values: list[float], p: float) -> float:
    ordered = sorted(values)
    idx = max(0, min(len(ordered) - 1, int(round((p / 100.0) * (len(ordered) - 1)))))
    return round(ordered[idx], 2)


def bench(client: TestClient, headers: dict[str, str], path: str, payload: dict) -> tuple[float, float]:
    times: list[float] = []
    # Warm single call
    client.post(path, json=payload, headers=headers)
    for _ in range(30):
        t0 = time.perf_counter()
        res = client.post(path, json=payload, headers=headers)
        assert res.status_code == 200, f"{path} failed: {res.text}"
        times.append((time.perf_counter() - t0) * 1000.0)
    return round(statistics.median(times), 2), percentile(times, 95)


def main() -> None:
    load_all_models()
    client = TestClient(app)
    headers = {"X-Service-Token": get_settings().SERVICE_SHARED_SECRET}

    tok_p50, tok_p95 = bench(client, headers, "/ai/v1/analyze/tokens", {"text": SAMPLE_150_TOKENS})
    attn_p50, attn_p95 = bench(
        client, headers, "/ai/v1/analyze/attention", {"text": SAMPLE_150_TOKENS, "max_tokens": 64}
    )
    txt_p50, txt_p95 = bench(client, headers, "/ai/v1/analyze/text-report", {"text": SAMPLE_150_TOKENS})
    emb_p50, emb_p95 = bench(client, headers, "/ai/v1/analyze/embedding-info", {"text": SAMPLE_150_TOKENS})

    machine = f"{platform.system()} {platform.release()} ({platform.machine()}), Python {platform.python_version()}, CPU threads={os.cpu_count()}"

    md = f"""# Phase 1 CPU Performance Benchmark

- **Machine:** {machine}
- **Workload:** 30 sequential requests per endpoint on ~150-token text (CPU-only, `torch.inference_mode()`)

| Endpoint | p50 Latency (ms) | p95 Latency (ms) | Target |
| :--- | ---: | ---: | :--- |
| `POST /ai/v1/analyze/tokens` | {tok_p50} | {tok_p95} | < 300 ms |
| `POST /ai/v1/analyze/attention` | {attn_p50} | {attn_p95} | < 2000 ms |
| `POST /ai/v1/analyze/text-report` | {txt_p50} | {txt_p95} | < 300 ms |
| `POST /ai/v1/analyze/embedding-info` | {emb_p50} | {emb_p95} | < 500 ms |
"""
    out = Path(__file__).resolve().parent.parent / "docs" / "perf-phase1.md"
    out.write_text(md, encoding="utf-8")
    print(md)


if __name__ == "__main__":
    main()
