# NEXUS Match — Multi-Agent Team Assembly Design (Phase 6)

## Architecture & Contract-Net Flow

```mermaid
sequenceDiagram
    participant Sup as Supervisor
    participant Ana as ProblemAnalyst
    participant S1 as TalentScout 1..N
    participant Coord as Coordinator
    participant Rev as Reviewer

    Sup->>Ana: Start decomposition
    Ana-->>Sup: TaskAnnouncement (topological order)
    par Concurrent Scouting
        Sup->>S1: Bid on Sub-Problem
        S1-->>Coord: Bid(top 5) or NoBid
    end
    loop Max 3 Rounds
        Coord->>Coord: Allocate (Greedy+Repair / ILP)
        Coord->>S1: Conflict + Counter(next_best)
        S1-->>Coord: Counter-bid
    end
    Coord-->>Rev: Draft Allocation
    Rev-->>Sup: Risks + Proposal
```

## Objective Function & Worked Example
$$\text{Obj}(A) = 1.00 \sum s(c, s) + 0.25\,\text{SkillCov} + 0.15\,\text{CrossSector} - 0.10\sum \left(\frac{h_p}{H}\right)^2 - 0.10\,\text{LowEv} + 0.08\,\text{Continuity} - 0.05\,\text{SpreadPen}$$

- **Example:** 2 sub-problems (`8h/wk` each), Researcher `p1` (`score=0.90`, covers 1/2 skills) + Expert `p2` (`score=0.85`, covers 2/2 skills):
  `score_sum = 1.75`, `SkillCov = 1.0 (+0.25)`, `CrossSector = 1.0 (+0.15)`, `Concentration = 0.5^2 + 0.5^2 = 0.5 (-0.05)` -> `Obj = 2.10`.

## Design Choices
- **Typed Messages Only:** Agents exchange Pydantic-validated `MaEnvelope` messages (`TaskAnnouncement`, `Bid`, `NoBid`, `Conflict`, `Counter`, `Assignment`) rather than free-text LLM chatter, making runs deterministic, testable, and replayable via `Blackboard.replay(until_seq=N)`.
- **Deterministic Optimisation:** Allocation is solved by `GreedyRepairAllocator` (or exact `ILPAllocator` via `scipy.optimize.milp`), never by an LLM.
- **Termination Guarantee:** Negotiation runs at most `TEAM_MAX_ROUNDS = 3` rounds with a `visited_pairs` set and `TEAM_MAX_MESSAGES = 200` cap.
