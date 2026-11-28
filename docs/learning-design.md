# NEXUS Match — Learning from Feedback Design (Phase 7)

## Architecture & Safe Rollout

```mermaid
flowchart LR
    UI[Matches Tab / Search] -->|Log snapshot| IMP[(ranking_impressions)]
    UI -->|Accept / Reject| EV[(feedback_events\nsource=real/synthetic)]
    IMP --> DS[Time-Split Dataset Builder\nas-of-time features + opt-out filter]
    EV --> DS
    DS --> TR[Trainers: LogReg / Monotone GBDT / Blend\nIPS bias weighting]
    TR --> EVAL[Offline Eval + G1-G5 Gates]
    EVAL -->|Pass| SH[Shadow Mode]
    SH -->|Healthy| ON[Active Ranker]
    ON -->|Drift / Breach| RB[Auto-Rollback to Baseline]
```

## Honest Framing: Learning-to-Rank vs RLHF
- **Part A is supervised/pairwise Learning-to-Rank** trained on logged impressions and user accept/reject signals. It is **not RLHF** (there is no policy-gradient training of an LLM).
- **Part B (`reward_lite.py`)** is a small Bradley-Terry pairwise preference model used for best-of-n selection over verified explanations — also not RLHF.
- **Step 7.10 (Optional LoRA SFT):** Deferred on this CPU-only environment (`peft`/`trl` and GPU compute not present).
- **Fairness & Privacy:** Forbidden features (`institution`, `gender`, `region`, `h_index`, `user_id`, `free_text`, `displayed_position`) are excluded and enforced by unit tests; users can opt out in Account Settings.
