# Data Sources & Provenance — NEXUS Match

## 1. Provenance Categories (`ai-service/app/retrieval/provenance.py`)
1. **`verified_external` (`Verified Scholarly Source`):** Retrieved from OpenAlex, Crossref, ROR, or ORCID with a verified external identifier (non-synthetic DOI, valid ORCID, or external source URL).
2. **`user_submitted` (`Profile-Submitted (Unverified)`):** Entered directly by a registered user without external scholarly verification yet.
3. **`demonstration_seed` (`Demonstration / Seed Record`):** Synthetic seed data (`@example.com` emails or `10.1016/j.nexus.*` DOIs). Excluded from verified production collaborator recommendations.

## 2. External Scholarly Data Providers (Zero-Budget Public APIs)

| Provider | Base URL | Data Types | Auth / Etiquette | Licence |
|---|---|---|---|---|
| **OpenAlex** | `https://api.openalex.org/` | Works, Authors, Institutions, Topics, Abstracts (inverted index) | Public API; optional `mailto` polite pool | CC0-1.0 |
| **Crossref** | `https://api.crossref.org/` | DOI resolution, bibliographic metadata, publishers, dates | Public REST API; `User-Agent` + `mailto` | Open metadata (abstract reuse subject to publisher terms) |
| **ROR** | `https://api.ror.org/` | Canonical institution IDs (`rorId`), official names, country, city, website | Public API (no key required) | CC0-1.0 |
| **ORCID** *(optional)* | `https://pub.orcid.org/v3.0/` | Public researcher identity, works, affiliations | Optional public API credentials | CC0 / Public |
| **Semantic Scholar** *(optional)* | `https://api.semanticscholar.org/` | Paper/author citation enrichment | Rate-limited public API / optional key | Provider terms |

## 3. Verification & Attribution Rules
- Never treat a DOI string as verified solely by regex; verify via Crossref or OpenAlex resolution.
- Never auto-merge researchers by name alone (`resolve_author_match` requires ORCID, external source ID, or high name+institution+topic agreement).
- Never convert academic publications into fictional projects or classify academic authors automatically as industry experts.
- Preserve `external_records` provenance (`source`, `externalId`, `payloadHash`, `licence`, `attributionText`, `retrievedAt`, `status`).
- **Field-Level Provenance & Freshness (`field_provenance` + `profile-foundation.ts` + `provenance.py`):**
  - Distinguishes `independently_verified`, `externally_sourced`, `user_confirmed`, `self_declared`, `demonstration_seed`, `unverified`, and `outdated` at the individual field level (`institution`, `availability`, `publication`, `expertise`).
  - Tracks freshness explicitly (`recently_confirmed` <= 90 days, `externally_updated` <= 180 days, `older_information` > 180 days, `unknown_freshness`).
  - Conservative entity resolution (`entity_resolution.py` & `resolveEntityConservatively`): requires exact ORCID or OpenAlex ID for automatic confirmation (`confirmed`); name + institution/DOI overlap is flagged as `suggested` for human review; name-only overlap stays `ambiguous` and is never auto-merged.
