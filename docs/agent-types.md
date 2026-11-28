# Intelligent Agent Types & Match Assistant Classification

- **Simple Reflex Agent:** Acts purely on the current percept via condition-action rules (no state or memory).
- **Model-Based Reflex Agent:** Tracks internal state to handle partial observability.
- **Goal-Based Agent:** Selects actions by reasoning about whether they achieve a stated goal (planning + search).
- **Utility-Based Agent:** Ranks competing outcomes using a utility function (e.g., Phase 4 multi-component match score).
- **Learning Agent:** Improves future behavior from feedback or stored experience.

## Where NEXUS Match Assistant Sits
The Match Assistant is a **goal-based agent with a utility element and a bounded preference-memory element**:
1. It forms an explicit `AgentPlan` to achieve the user's goal (`CustomReActAgent`).
2. It uses utility scores from Phase 4 (`score_candidates`) when ranking or comparing collaborators.
3. It stores user-confirmed preferences (`agent_memory`) to personalize future retrieval, while avoiding autonomous self-modifying policy updates.
