# Quality & Safety Runbook — NEXUS Match

- **Run full offline evaluation:**
  `cd ai-service && TOKENIZERS_PARALLELISM=false OMP_NUM_THREADS=1 KMP_DUPLICATE_LIB_OK=TRUE python3 -m eval.run --suite all --split test`
- **Verify report numbers against JSON artifacts:**
  `python3 docs/check_claims.py`
- **Toggle Safe Mode:**
  Admin Console -> `Quality & Safety` -> `Enable/Disable Safe Mode`.
