#!/usr/bin/env bash
# Rebuild the throw-away database, then run the SQL test-suite against it.
set -euo pipefail
DB="${1:-uec_test}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
"$ROOT/scripts/db/reset-local.sh" "$DB" > /tmp/uec-reset.log 2>&1 || { cat /tmp/uec-reset.log; exit 1; }
CMD="psql -v ON_ERROR_STOP=1 -d $DB -f '$ROOT/scripts/db/test-digital-manager.sql'"
if [ "$(id -u)" = "0" ]; then su postgres -c "$CMD"; else bash -c "$CMD"; fi 2>&1 | grep -v NOTICE
