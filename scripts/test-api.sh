#!/usr/bin/env bash
# Test d'intégration de la couche Supabase contre PostgREST + PostgreSQL locaux.
# Prérequis : PostgreSQL local, binaire postgrest dans le PATH (ou POSTGREST=chemin).
set -euo pipefail
cd "$(dirname "$0")/.."
SECRET="un-secret-de-test-d-au-moins-32-caracteres!!"
DB=${TEST_DB:-devis_test}
scripts/test-db.sh >/dev/null 2>&1
TMP=$(mktemp -d)
cat > "$TMP/pgrst.conf" <<CONF
db-uri = "postgres://authenticator:authenticator@localhost:5432/$DB"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$SECRET"
server-port = 3000
CONF
"${POSTGREST:-postgrest}" "$TMP/pgrst.conf" >"$TMP/pgrst.log" 2>&1 &
PG_PID=$!
# imite l'URL Supabase (/rest/v1/…)
node -e '
const http = require("http")
http.createServer((req, res) => {
  const p = http.request({ host: "127.0.0.1", port: 3000, path: req.url.replace(/^\/rest\/v1/, "") || "/", method: req.method, headers: req.headers },
    (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res) })
  p.on("error", (e) => { res.writeHead(502); res.end(String(e)) })
  req.pipe(p)
}).listen(54321)' &
PROXY_PID=$!
trap 'kill $PG_PID $PROXY_PID 2>/dev/null; rm -rf "$TMP"' EXIT
sleep 2
SUPABASE_IT_URL=http://localhost:54321 SUPABASE_IT_JWT_SECRET="$SECRET" npx vitest run supabase.integration
