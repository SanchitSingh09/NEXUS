# NEXUS Match — Consent Matrix & DPDP Act (2023) Compliance Notes

*Note: This engineering documentation is not legal advice; obtain legal review prior to production launch.*

| Integration | Data Processed | Purpose | Consent Mechanism | Retention | Revocation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| D1 Scholarly (OpenAlex/ORCID) | Public ORCID iD, works metadata | Profile enrichment | Explicit researcher ORCID link + work review | Until unlinked/takedown | Unlink ORCID + `propagate_deletion` |
| D2 Maps / Geocoding | Coarse city/district query (hashed in logs) | Map view & optional distance | Opt-in location field | 180d geocode cache | Clear problem/profile location |
| D3 Telegram / Bot | Chat ID (salted hash), draft problem text | Conversational submission | Explicit `/consent` screen | Until `/stop` or `/delete` | `/stop` revokes; `/delete` purges |
| D4 Voice STT/TTS | Transient audio (never stored) + transcript | Accessibility & voice input | Browser mic permission | 0s audio; 90d metadata | Delete draft transcript |
| D5 Document OCR | Uploaded PDF/image, extracted text | Problem/CV pre-fill | Explicit upload + text review | Owner-controlled | Delete file purges OCR text |
| D6 Notifications | User ID, locale, template params | Match & team updates | Per-channel/event preferences | 30d outbox | Disable channel in settings |
| D7 Calendar | Event title, UTC/IST times | Team kickoff `.ics` | User downloads `.ics` | Until event deleted | Revoke feed token |
