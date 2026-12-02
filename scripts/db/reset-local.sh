#!/usr/bin/env bash
# Rebuild a throw-away local PostgreSQL database with the Supabase stub,
# every migration and (optionally) the demo seed. Local / CI use only.
#   usage: scripts/db/reset-local.sh [db_name] [--no-seed]
set -euo pipefail
DB="${1:-uec_test}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PSQL="psql -q -v ON_ERROR_STOP=1 -d $DB"
run() { if [ "$(id -u)" = "0" ]; then su postgres -c "$*"; else bash -c "$*"; fi; }

run "psql -q -c 'DROP DATABASE IF EXISTS $DB' -c 'CREATE DATABASE $DB'"
run "$PSQL -f '$ROOT/scripts/db/supabase-local-stub.sql'"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "→ applying $(basename "$f")"
  run "$PSQL -f '$f'" 2>&1 | grep -v -E "NOTICE|^$" || true
done
if [ "${2:-}" != "--no-seed" ] && [ -f "$ROOT/supabase/seed.sql" ]; then
  echo "→ seeding demo data"
  run "$PSQL -f '$ROOT/supabase/seed.sql'" 2>&1 | grep -v -E "NOTICE|^$" || true
fi
echo "✓ database $DB ready"
