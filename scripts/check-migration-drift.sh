#!/usr/bin/env bash
# Fails when prisma/schema.prisma and prisma/migrations disagree (a schema change without a
# migration, or a hand-edited migration that the schema does not describe).
#
# How (deterministic, no shadow database config needed):
#   1. `prisma validate` + `prisma format --check` on the schema.
#   2. Create a scratch database (`patudos_drift`) on the given Postgres server, apply every
#      migration to it with `prisma migrate deploy`.
#   3. `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`:
#      the SQL that would turn the migrated database into the schema.
#   4. Drop comments and blank lines. Every remaining statement must be in KNOWN_DRIFT below —
#      the hand-written indexes that Prisma cannot model (GiST on `Unsupported("geography")`
#      columns, one per geography column, incl. QrScan.location, Organization.location and Place.location, plus
#      the partial unique index on active alerts). Anything else is real drift.
#   5. The scratch database is dropped on exit.
#
# Usage: scripts/check-migration-drift.sh
#   DRIFT_ADMIN_URL  Postgres URL of an existing database on the server used for CREATE/DROP
#                    DATABASE (default: the e2e test server from docker-compose.test.yml).
#   DRIFT_DB_NAME    Name of the scratch database (default: patudos_drift). It is dropped and
#                    recreated: never point this at a database you care about.
set -euo pipefail

cd "$(dirname "$0")/../apps/api"

ADMIN_URL="${DRIFT_ADMIN_URL:-postgresql://patudos:patudos@localhost:5433/postgres}"
DB_NAME="${DRIFT_DB_NAME:-patudos_drift}"
DRIFT_URL="${ADMIN_URL%/*}/${DB_NAME}"

# Statements the diff may print because Prisma cannot represent the index in schema.prisma.
KNOWN_DRIFT=(
  'DROP INDEX "AlertZone_location_idx";'
  'DROP INDEX "FoundReport_location_idx";'
  'DROP INDEX "FoundReport_publicLocation_idx";'
  'DROP INDEX "LostAlert_lastSeenLocation_idx";'
  'DROP INDEX "Organization_location_gist";'
  'DROP INDEX "Place_location_gist";'
  'DROP INDEX "Post_location_idx";'
  'DROP INDEX "QrScan_location_idx";'
  'DROP INDEX "Sighting_location_idx";'
  'DROP INDEX "Sighting_publicLocation_idx";'
  'DROP INDEX "LostAlert_one_active_per_animal";'
)

db_admin() {
  # $1 = SQL. Uses the api's own `pg` dependency, so no psql client is needed.
  ADMIN_URL="$ADMIN_URL" SQL="$1" node --input-type=module -e "
    import pg from 'pg';
    const c = new pg.Client(process.env.ADMIN_URL);
    await c.connect();
    try { await c.query(process.env.SQL); } finally { await c.end(); }
  "
}

cleanup() { db_admin "DROP DATABASE IF EXISTS \"${DB_NAME}\" WITH (FORCE)" || true; }
trap cleanup EXIT

echo "==> prisma validate / format --check"
DATABASE_URL="$DRIFT_URL" pnpm exec prisma validate
DATABASE_URL="$DRIFT_URL" pnpm exec prisma format --check

echo "==> applying migrations to scratch database ${DB_NAME}"
db_admin "DROP DATABASE IF EXISTS \"${DB_NAME}\" WITH (FORCE)"
db_admin "CREATE DATABASE \"${DB_NAME}\""
DATABASE_URL="$DRIFT_URL" pnpm exec prisma migrate deploy >/dev/null

echo "==> diffing migrated database against prisma/schema.prisma"
diff_sql="$(DATABASE_URL="$DRIFT_URL" pnpm exec prisma migrate diff \
  --from-config-datasource --to-schema prisma/schema.prisma --script 2>/dev/null)"

unexpected=()
while IFS= read -r line; do
  line="${line%$'\r'}"
  [[ -z "${line// /}" || "$line" == --* ]] && continue
  known=false
  for allowed in "${KNOWN_DRIFT[@]}"; do
    [[ "$line" == "$allowed" ]] && known=true && break
  done
  $known || unexpected+=("$line")
done <<<"$diff_sql"

if ((${#unexpected[@]} > 0)); then
  echo "Migration drift: schema.prisma and prisma/migrations disagree. Unexpected statements:" >&2
  printf '  %s\n' "${unexpected[@]}" >&2
  echo "Create a migration (pnpm db:migrate) or fix the schema. Full diff:" >&2
  echo "$diff_sql" >&2
  exit 1
fi

echo "No migration drift (only the known hand-written indexes differ)."
