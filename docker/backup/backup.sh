#!/bin/sh
# Database backups for docker-compose.prod.yml (profile local-db).
#   backup.sh loop   wait for BACKUP_TIME (UTC, HH:MM) every day and run a backup (default)
#   backup.sh once   run one backup now (e.g. before an upgrade)
# Each backup is `pg_dump | gzip` into /backups/patudos-<UTC timestamp>.sql.gz; files older than
# BACKUP_RETENTION_DAYS are deleted. When BACKUP_S3_URI is set (s3://bucket/prefix) the file is
# also copied there with the AWS CLI (BACKUP_S3_ENDPOINT for non-AWS providers; credentials from
# AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY / AWS_DEFAULT_REGION).
# Restore: see docs/operacoes.md ("Backups e reposição").
set -eu
# BusyBox ash (postgres:16-alpine) supports pipefail; a failed pg_dump must fail the backup.
# shellcheck disable=SC3040
set -o pipefail

: "${PGHOST:=db}"
: "${PGUSER:?PGUSER is required}"
: "${PGPASSWORD:?PGPASSWORD is required}"
: "${PGDATABASE:=patudos}"
: "${BACKUP_TIME:=03:30}"
: "${BACKUP_RETENTION_DAYS:=14}"
export PGHOST PGUSER PGPASSWORD PGDATABASE

log() { echo "[backup] $(date -u +%Y-%m-%dT%H:%M:%SZ) $*"; }

run_backup() {
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  file="/backups/patudos-$ts.sql.gz"
  log "dumping $PGDATABASE@$PGHOST to $file"
  # Explicit checks: `set -e` does not apply inside a function called from `run_backup || …`.
  if ! pg_dump --no-owner --no-privileges | gzip -9 > "$file.partial"; then
    rm -f "$file.partial"
    return 1
  fi
  mv "$file.partial" "$file" || return 1
  log "done ($(du -h "$file" | cut -f1))"
  find /backups -name 'patudos-*.sql.gz' -type f -mtime +"$BACKUP_RETENTION_DAYS" -print -delete
  if [ -n "${BACKUP_S3_URI:-}" ]; then
    log "copying to $BACKUP_S3_URI"
    if [ -n "${BACKUP_S3_ENDPOINT:-}" ]; then
      aws s3 cp --only-show-errors --endpoint-url "$BACKUP_S3_ENDPOINT" "$file" "$BACKUP_S3_URI/" || return 1
    else
      aws s3 cp --only-show-errors "$file" "$BACKUP_S3_URI/" || return 1
    fi
  fi
}

case "${1:-loop}" in
  once)
    run_backup
    ;;
  loop)
    log "scheduled daily at $BACKUP_TIME UTC, keeping $BACKUP_RETENTION_DAYS days"
    last=""
    while true; do
      today="$(date -u +%F)"
      if [ "$(date -u +%H:%M)" = "$BACKUP_TIME" ] && [ "$last" != "$today" ]; then
        # A failed run is logged and retried the next day; the loop keeps going.
        run_backup || log "backup FAILED"
        last="$today"
      fi
      sleep 30
    done
    ;;
  *)
    echo "usage: backup.sh [loop|once]" >&2
    exit 2
    ;;
esac
