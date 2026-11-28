# Multilingual Architecture & Design — NEXUS Match (Phase 11)

## Why This Matters
NEXUS connects people with real-world problems to people with expertise. Many problem owners describe their challenge in their own language, in mixed languages (code-mixing, e.g. Hindi + English), or in romanised Hindi/Punjabi (Hinglish / Pinglish). If the platform only works well in English, it excludes the communities it exists to serve and silently ranks non-English content lower. Multilingual support is therefore a core quality and fairness requirement, not a cosmetic feature.

## Five Distinct Language Concepts
1. **UI language:** Language of buttons, labels, and navigation (`users.preferred_ui_locale`, cookie for logged-out users).
2. **Content language:** Language a piece of user-generated text was written in (`content_language` table, detected + user-correctable).
3. **Query language:** Language of a search query or assistant message (`query_language`).
4. **Output language:** Language the AI responds in (`users.preferred_output_locale`, overridable per request via `output_language`).
5. **Communication languages:** Self-declared languages a researcher/expert can work in (`profile_languages`) and stakeholder languages declared by a problem owner (`problem_languages`). Never inferred from names or regions.

## Architecture Topology
```mermaid
flowchart LR
  Input["User Text (en/hi/pa/hi-Latn/pa-Latn)"] --> Detect["Script + Lang + Romanised Detector"]
  Detect --> Norm["Indic-Safe NFC Normaliser + Offset Map"]
  Norm --> Guard["Multilingual 4-Layer Guardrails"]
  Guard --> Ret["Cross-Lingual Hybrid Retrieval (Multilingual Emb + BM25 + Transliteration)"]
  Ret --> RAG["Pivot-Verified RAG / Extraction (Canonical Keys)"]
  RAG --> Trans["Protected-Span Translation + Back-Translation Check"]
  Trans --> UI["UI (Original Always Accessible + Machine-Translated Label)"]
```

## Core Decisions (D1–D5)
- **D1 (Retrieval):** Compare multilingual embeddings (`paraphrase-multilingual-MiniLM-L12-v2` / `bge-small`), query pivot to English, document pivot, and hybrid + transliteration expansion in `docs/crosslingual-retrieval-report.md`.
- **D2 (Extraction):** Compare direct prompting vs translate-to-English pivot vs native few-shot vs hybrid reconciliation in `docs/multilingual-extraction-report.md`.
- **D3 (Explanations):** Compare English-pivot verification + protected-span translation vs direct target-language generation in `docs/language-equity-report.md`.
- **D4 (Canonical Vocabulary):** Domains, SDGs, skills, urgency, roles, and error codes always use language-neutral canonical keys; UI catalogues resolve localised labels.
- **D5 (Storage & Privacy):** Original user text is stored verbatim as source of truth. Translations live in `translations`, inherit visibility/deletion from the source entity, and are never cached in a shared scope for private content.

## Non-Goals
- Real-time speech translation, PDF/document translation, legal-grade translation, dialect coverage beyond configured languages, and automatic translation of private messages without user opt-in.
