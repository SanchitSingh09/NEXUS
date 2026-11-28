# NEXUS Match — Integration Providers & Documentation (Phase 12)

All integrations default to **fixture mode** offline (`fixture_mode=true`) and are gated by feature flags / kill switches.

| Integration | Provider(s) | Status | Docs Read Date | Auth | Rate Limits & Attribution |
| :--- | :--- | :--- | :--- | :--- | :--- |
| D1 Scholarly | OpenAlex, Crossref, Semantic Scholar, ORCID | Fixture-ready | 2026-11-28 | Polite User-Agent / ORCID OAuth | 10 req/s polite pool; `Source: OpenAlex (CC0-1.0)` |
| D2 Maps & Geo | OpenStreetMap / Nominatim | Fixture-ready | 2026-11-28 | User-Agent | 1 req/s Nominatim policy + cache; `© OpenStreetMap contributors` |
| D3 Chat Bot | Telegram Bot API; WhatsApp Cloud API | Telegram fixture-ready; WhatsApp **not live** | 2026-11-28 | Bot Token / Secret Header | Secret-token webhook; WhatsApp stubbed (requires Meta Business verification) |
| D4 Voice | Whisper Tiny (local) + Web SpeechSynthesis | Fixture-ready | 2026-11-28 | Local | Audio never stored (`voice_sessions` metadata only) |
| D5 Documents | Local Tesseract / PDF + ClamAV | Fixture-ready | 2026-11-28 | Local | 15 MB limit, magic-byte MIME sniff, quarantine, EXIF stripped |
| D6 Notifications | Local SMTP / Nodemailer + In-App | Live (dev SMTP) / Outbox | 2026-11-28 | SMTP creds | Quiet hours + preference suppression |
| D7 Calendar | RFC 5545 `.ics` generator | Live (local `.ics`) | 2026-11-28 | None (download) | `REQUEST`/`CANCEL` + escaping |
| D8 Open Data | UN SDG Global DB / India SDG | Fixture-ready | 2026-11-28 | Public | `CC-BY-3.0-IGO` attribution + data-year disclaimer |
| D9 Knowledge Graph | PostgreSQL `graph_nodes`/`graph_edges` | Live (in-DB/in-mem) | 2026-11-28 | Internal DB | Public/consented edges only |
| D10 LLM Tracing | OpenTelemetry GenAI spans | Live (`TRACE_FULL=false`) | 2026-11-28 | Internal | Canary-safe; no raw prompts logged |
