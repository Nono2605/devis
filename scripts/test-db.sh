#!/usr/bin/env bash
# Teste les migrations et la RLS sur un PostgreSQL local (pas sur Supabase).
# Usage : scripts/test-db.sh   (nécessite psql et un serveur PostgreSQL local)
set -euo pipefail
DB=${TEST_DB:-devis_test}
PSQL=${PSQL:-psql}
cd "$(dirname "$0")/.."
$PSQL -q -c "drop database if exists $DB with (force)" -c "create database $DB"
run() { PGOPTIONS="-c client_min_messages=warning" $PSQL -q -v ON_ERROR_STOP=1 -d "$DB" -f "$1"; }
run supabase/tests/supabase_stub.sql
for f in supabase/migrations/*.sql; do run "$f"; done
echo "→ migrations relancées une 2e fois (idempotence)"
for f in supabase/migrations/*.sql; do run "$f"; done
run supabase/tests/rls_test.sql
echo "✓ migrations et RLS OK"
