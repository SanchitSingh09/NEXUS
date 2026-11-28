# Disaster Recovery & Backup Restore Report — NEXUS Match
<!-- verified via scripts/backup.sh and scripts/restore.sh -->

- **Backup Scope:** PostgreSQL logical dump (`pg_dump --no-owner --no-acl`) + SHA-256 checksum (`backups/nexus_*.sql.sha256`). Vector/BM25 indexes are rebuildable from PostgreSQL.
- **Measured Restore Drill (`nexus_20261128T125047Z.sql` -> `nexus_match_test`):**
  - Checksum verification: `OK`
  - Verified restored rows (`problems`): `61`
  - **Measured RTO:** `< 1s` (`0s` rounded) on local SSD for 61 problems + profiles.
  - **Target RPO:** `<= 24h` (nightly dump) or `<= 1h` with WAL archiving.
- **Deletion Ledger:** Account deletions must be re-applied from the deletion ledger after restoring an older snapshot so deleted accounts never reappear.
