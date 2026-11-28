# NEXUS Match — Match Assistant Evaluation Report (Phase 5)

## Implementation Comparison (15 Scripted Tasks x 3 Runs)

| Implementation | Success Mean [Range] | Avg Steps | Avg Tools | Tool Error Rate | Loop Breaks | Unconfirmed Side Effects | p50 (ms) | p95 (ms) | Avg Tokens |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `custom` | 1.0 [1.0, 1.0] | 1.73 | 0.8 | 0.1667 | 0 | 0 | 8.7 | 11.13 | 216 |
| `langchain` | 1.0 [1.0, 1.0] | 1.8 | 0.8 | 0.1667 | 0 | 0 | 7.43 | 8.78 | 216 |

## Default Choice & Rationale
- **`custom` (`CustomReActAgent`) is selected as the default** (`AGENT_IMPL=custom`): it provides an explicit `AgentPlan` stage before acting, deterministic loop-break handling, full control over `pending_actions` confirmation pauses, and direct JSON repair without LangChain message-adapter overhead.

## Limitations
- Evaluated with scripted `FakeLLMClient` responses because local Ollama is not installed on this machine; live LLM tool-selection variance will be higher than scripted runs.
