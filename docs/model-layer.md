# NEXUS Match — Model Layer Architecture (Phase 12)

## Overview
All chat LLMs, embedding models, rerankers, classifiers, MT engines, STT/TTS, OCR, and LoRA adapters are governed by one source of truth: [`ai-service/config/model_registry.yaml`](../ai-service/config/model_registry.yaml) and [`ModelRegistryService`](../ai-service/app/models/registry.py).

## Routing, Canary & Data Policy
- **Stable Canary Assignment:** `SHA256(task + ":" + user_id) % 100` ensures the same user consistently hits the same arm.
- **Hard Privacy Rule:** Requests with `contains_private_data=True` are never routed to `hosted:*` providers (`allows_private_problem=false`). Any hosted call passes through `check_pii` masking first.
- **Resilience:** Per-model `CircuitBreaker`, per-provider `asyncio.Semaphore` bulkhead, deterministic `temperature=0` caching, JSON repair, and daily token/cost budget caps.
- **Verification:** `python3 scripts/verify_model_registry.py` enforces licence + checksum presence for every active model.
