# Data Model

## Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o| researcher_profiles : "has"
    users ||--o| expert_profiles : "has"
    users ||--o{ problems : "submits"
    users ||--o{ refresh_tokens : "owns"
    users ||--o{ email_verification_tokens : "owns"
    users ||--o{ password_reset_tokens : "owns"
    users ||--o{ notifications : "receives"
    users ||--o{ feedback_events : "logs"
    users ||--o{ shortlists : "creates"

    institutions ||--o{ researcher_profiles : "affiliates"
    institutions ||--o{ expert_profiles : "employs"

    researcher_profiles ||--o{ publications : "authors"
    skills ||--o{ profile_skills : "assigned_to"

    domains ||--o{ problems : "categorises"
    problems ||--o{ problem_sdgs : "aligns_with"
    sdgs ||--o{ problem_sdgs : "tagged_on"

    problems ||--o{ matches : "generates"
    matches ||--o{ feedback_events : "receives"
    problems ||--o{ shortlists : "has"
    shortlists ||--o{ shortlist_items : "contains"
    problems ||--o{ teams : "forms"
    teams ||--o{ team_members : "includes"

    conversations ||--o{ messages : "contains"
    users ||--o{ messages : "sends"
```

## Table Summary

- **`users`**: Core identity, role (`citizen`, `researcher`, `expert`, `admin`), status, argon2id password hash, lockout counters, and soft-delete timestamp.
- **`institutions`**: Universities, research institutes, companies, NGOs, and government bodies.
- **`researcher_profiles` / `expert_profiles`**: Role-specific academic and industry profiles with availability, capacity, languages, and sector/department metadata.
- **`skills` / `profile_skills`**: Normalised skill taxonomy and 1–5 proficiency levels (`CHECK (level BETWEEN 1 AND 5)`).
- **`publications` / `projects`**: Academic publications (with GIN full-text index) and past/ongoing field projects.
- **`domains` / `sdgs`**: 12 core challenge domains and 17 official UN Sustainable Development Goals (`CHECK (number BETWEEN 1 AND 17)`).
- **`problems` / `problem_sdgs`**: Submitted societal challenges with GIN full-text index on `title + description` and `evaluation_set` flag.
- **`matches` / `shortlists` / `shortlist_items` / `feedback_events`**: Match records (`CHECK (score BETWEEN 0 AND 1)`), user shortlists, and ranking feedback telemetry.
- **`teams` / `team_members` / `conversations` / `messages` / `notifications`**: Collaboration teams, direct messaging, and user notifications.
- **`ai_requests` / `audit_log`**: Reserved AI telemetry table and security/moderation audit log.
- **`refresh_tokens` / `email_verification_tokens` / `password_reset_tokens`**: Auth token hashes with expiry, usage, and token-family revocation tracking.
