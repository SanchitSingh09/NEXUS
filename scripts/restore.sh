#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TARGET_DB="${RESTORE_DB:-nexus_match_test}"
DB_USER="${POSTGRES_USER:-sanchitsingh}"

LATEST_SQL="$(ls -1t "${BACKUP_DIR}"/nexus_*.sql 2>/dev/null | head -n 1 || true)"
if [ -z "$LATEST_SQL" ]; then
  echo "No backup found in ${BACKUP_DIR}" >&2
  exit 1
fi

shasum -a 256 -c "${LATEST_SQL}.sha256"

T0=$(date +%s)
psql -U "$DB_USER" -d postgres -c "DROP DATABASE IF EXISTS ${TARGET_DB};" >/dev/null
psql -U "$DB_USER" -d postgres -c "CREATE DATABASE ${TARGET_DB};" >/dev/null
psql -U "$DB_USER" -d "$TARGET_DB" -f "$LATEST_SQL" >/dev/null
ROW_COUNT=$(psql -U "$DB_USER" -d "$TARGET_DB" -tAc "SELECT count(*) FROM problems;")
T1=$(date +%s)
RTO=$((T1 - T0))

echo "Restore verified into ${TARGET_DB}: problems=${ROW_COUNT}, RTO=${RTO}s"
