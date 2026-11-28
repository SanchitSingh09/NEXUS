# NEXUS Match — Phase 4 RAG & Verification Architecture

## End-to-End Matching Pipeline

```mermaid
flowchart LR
    P[Problem + Structure] --> Q[Hybrid Retrieval\nFAISS + BM25 + RRF]
    Q -->|Top 30| R[Cross-Encoder Reranker\n4s time-budget circuit breaker]
    R --> S[Transparent Final Score\n5 interpretable components]
    S -->|Top 8 + DB discoverable=true| E[Evidence Packaging\nPII-masked + untrusted delimiters]
    E --> C{Explanation Cache\nsha256 key}
    C -->|Hit| M[Upsert Match + History]
    C -->|Miss| G[Constrained JSON LLM\nrag_explain_v1]
    G --> V[Claim-Level Verifier]
    V --> M
```

## Claim-Level Verification Flow

```mermaid
flowchart TD
    CL[Generated Claim] --> C1[1. Structural Check\nvalid IDs, <=40 words]
    C1 -->|Pass| C2[2. Lexical Anchor Check\nnumbers, years, acronyms]
    C2 -->|Pass| C3[3. Semantic Support Check\ncosine >= threshold]
    C3 -->|Pass| C4[4. NLI Entailment Check\nnli-deberta-v3-small]
    C1 -->|Fail| DROP[Drop Claim + Audit Reason]
    C2 -->|Fail| DROP
    C3 -->|Fail| DROP
    C4 -->|Fail| DROP
    C4 -->|Pass| KEEP[Surviving Verified Claim]
```

## Design Decisions & Fairness
- **Why rerank:** Bi-encoder retrieval encodes query and chunk independently; cross-encoder reranking attends jointly across `(problem, chunk)` pairs on the top 30 candidates within a 4-second CPU budget (falling back to Phase 3 RRF if exceeded).
- **Why transparent scoring:** Final score combines `relevance (0.50)`, `semantic (0.20)`, `skill_overlap (0.15)`, `availability_fit (0.10)`, and `recency (0.05)` from `config/scoring.yaml`. Forbidden features (`institution_name`, `prestige`, `gender`, `region`, `h_index`) are excluded and tested in CI because they measure visibility rather than suitability.
- **Why separate verification:** Generation and verification are decoupled so hallucinated numbers, methods, or over-generalisations are caught deterministically and audited in `match_runs.stats`.
- **Privacy & Fallbacks:** Discoverability is re-checked at packaging and read time; toggling `discoverable = false` expires matches and clears evidence. If the LLM is down, matches still render with scores, breakdowns, and facts plus an explicit banner.
