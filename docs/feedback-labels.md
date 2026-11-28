# Feedback Label Derivation Scheme (`label_scheme_version = v1.0`)

| Event Type | Precedence | Graded Label | Weight | Notes |
| :--- | ---: | ---: | ---: | :--- |
| `collaboration_started`, `outcome_resolved` | 10 | 3 (Strong Positive) | 1.0 | Highest positive signal |
| `accepted`, `match_accepted`, `invitation_accepted` | 8 | 2 (Positive) | 1.0 | Explicit acceptance |
| `rejected`, `match_rejected`, `not_relevant` | 7 | -1 (Negative -> 0) | 1.0 | Excludes reasons `unavailable`, `wrong time`, `too busy`, `not available` |
| `invitation_declined` | 6 | -1 (Negative -> 0) | 0.9 | Excludes availability/capacity reasons |
| `shortlisted`, `invited` | 4 | 1 (Weak Positive) | 0.6 | Intermediate interest |
| `impression`, `clicked_profile`, `expanded_evidence` | 1–2 | 0 (Unjudged) | 0.1–0.2 | Low-weight unjudged signal |
| `explanation_rating_*` | - | Ignored | - | Used for Part B & Phase 8, not ranker |
