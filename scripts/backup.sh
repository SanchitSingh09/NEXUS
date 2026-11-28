#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
DB_NAME="${POSTGRES_DB:-nexus_match}"
DB_USER="${POSTGRES_USER:-sanchitsingh}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/nexus_${STAMP}.sql"

mkdir -p "$BACKUP_DIR"
pg_dump -U "$DB_USER" -d "$DB_NAME" --no-owner --no-acl -f "$OUT_FILE"
shasum -a 256 "$OUT_FILE" > "${OUT_FILE}.sha256"
echo "Backup created: ${OUT_FILE}"
