# NEXUS Match — Match Assistant Architecture (Phase 5)

## Perception-Action Cycle & Loop State Machine

```mermaid
flowchart LR
    P[Percepts: User msg, Session summary, Memories, Tool observations] --> PLAN[Plan Stage\nAgentPlan JSON]
    PLAN -->|needs_user_input| ASK[Clarifying Question -> Done]
    PLAN --> STEP[ReAct Step <= 8\nThought + Action]
    STEP -->|Read-only Tool| EXEC[ToolRegistry\nAuth + Schema + Timeout]
    EXEC -->|Sanitized Observation| STEP
    STEP -->|Side-effect Tool| PA[PendingAction\nawaiting_confirmation]
    PA -->|User Approves| EXEC2[Execute Server-Side + Audit]
    STEP -->|Final Answer| VER[Post-check Answer + Stream]
```

## Tool Catalogue

| Tool | Purpose | Side Effect | Roles |
| :--- | :--- | :--- | :--- |
| `search_profiles` | Hybrid search over discoverable profiles | No | All |
| `get_problem` | Problem summary & excerpt | No | All (visibility checked) |
| `get_profile` | Public profile summary (no contact info) | No | All |
| `get_match_explanation` | Stored Phase 4 verified match explanation | No | Owner / Admin |
| `run_matching` | Trigger Phase 4 pipeline | No | Owner / Admin |
| `check_availability` | Capacity & active team commitments | No | All |
| `find_similar_problems` | Similar public problems | No | All |
| `get_match_history` | Aggregate match counts | No | All |
| `suggest_breakdown` | Sub-problem breakdown | No | All |
| `compare_candidates` | Deterministic comparison table | No | Owner / Admin |
| `calculate` | Safe AST arithmetic | No | All |
| `create_shortlist` | Create shortlist for owner | Yes (confirm) | Owner / Admin |
| `draft_outreach` | Grounded draft invitation (never sent) | Yes (confirm) | Owner / Admin |
| `send_invitation` | Send in-app team invitation (accepted match only) | Yes (confirm) | Owner / Admin |
| `save_memory` | Store user-stated preference | Yes (confirm) | All |

## Why No Unbounded Autonomy (AutoGPT-style)
Unbounded self-directed loops are intentionally excluded for reliability and safety: the Match Assistant enforces `MAX_STEPS = 8`, `MAX_TOOL_CALLS = 12`, `AGENT_TIMEOUT_S = 60`, duplicate-action loop breaking, server-side tool authorization, and explicit user confirmation for every state-mutating action.
