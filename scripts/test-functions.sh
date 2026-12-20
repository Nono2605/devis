#!/usr/bin/env bash
# Test de bout en bout de l'Edge Function « reminders » (Deno) contre PostgreSQL + PostgREST locaux,
# avec un faux serveur Resend. Prérequis : psql, postgrest, deno (ou POSTGREST=…, DENO=…).
set -euo pipefail
cd "$(dirname "$0")/.."
SECRET="un-secret-de-test-d-au-moins-32-caracteres!!"
DB=${TEST_DB:-devis_test}
DENO=${DENO:-deno}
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
PIDS=$!
node -e '
const http = require("http")
http.createServer((req, res) => {
  const p = http.request({ host: "127.0.0.1", port: 3000, path: req.url.replace(/^\/rest\/v1/, "") || "/", method: req.method, headers: req.headers },
    (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res) })
  p.on("error", (e) => { res.writeHead(502); res.end(String(e)) })
  req.pipe(p)
}).listen(54321)' &
PIDS="$PIDS $!"
# faux Resend : garde les e-mails reçus dans $TMP/mails.jsonl
MAILS="$TMP/mails.jsonl" node -e '
const http = require("http"); const fs = require("fs"); let n = 0
http.createServer((req, res) => {
  let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    fs.appendFileSync(process.env.MAILS, JSON.stringify({ auth: req.headers.authorization, body: JSON.parse(b) }) + "\n")
    res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ id: "mail_" + (++n) }))
  })
}).listen(54399)' &
PIDS="$PIDS $!"
trap 'kill $PIDS 2>/dev/null; rm -rf "$TMP"' EXIT

jwt() { node -e '
const { createHmac } = require("crypto"); const b = (d) => Buffer.from(d).toString("base64url")
const h = b(JSON.stringify({ alg: "HS256", typ: "JWT" })); const p = b(JSON.stringify({ role: process.argv[1], exp: 9999999999 }))
console.log(`${h}.${p}.${b(createHmac("sha256", process.argv[2]).update(h + "." + p).digest())}`)' "$1" "$SECRET"; }

# Données : relance auto activée ; 4 devis dans des situations différentes
psql -q -d "$DB" <<'SQL'
update public.settings set data = jsonb_build_object(
  'autoReminder', jsonb_build_object('enabled', true), 'reminderDays', 5,
  'company', jsonb_build_object('name', 'Ginier & Co Sàrl', 'email', 'info@example.ch'),
  'messages', jsonb_build_object('reminder', 'Bonjour {client}, devis {numero} ({total}). {entreprise}'));
insert into public.clients (id, name, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Mme Dupont', 'dupont@example.ch'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'Sans Mail', '');
insert into public.quotes (id, number, client_id, status, total, auto_reminder, no_reminder, sent_at, valid_until) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'D-2027-101', 'aaaaaaaa-0000-4000-8000-000000000001', 'envoye', 1234.5, true, false, now() - interval '10 days', current_date + 20),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'D-2027-102', 'aaaaaaaa-0000-4000-8000-000000000001', 'envoye', 500, false, false, now() - interval '10 days', current_date + 20),
  ('bbbbbbbb-0000-4000-8000-000000000003', 'D-2027-103', 'aaaaaaaa-0000-4000-8000-000000000002', 'envoye', 800, true, false, now() - interval '10 days', current_date + 20),
  ('bbbbbbbb-0000-4000-8000-000000000004', 'D-2027-104', 'aaaaaaaa-0000-4000-8000-000000000001', 'relance', 900, true, true, now() - interval '10 days', current_date + 20);
insert into public.quote_events (quote_id, type, created_at)
  select id, 'sent', now() - interval '10 days' from public.quotes where number like 'D-2027-10_';
SQL

SUPABASE_URL=http://localhost:54321 SUPABASE_SERVICE_ROLE_KEY=$(jwt service_role) \
CRON_SECRET=secret-cron RESEND_API_KEY=re_test REMINDER_FROM="Ginier <devis@example.ch>" \
RESEND_API_URL=http://localhost:54399 \
"$DENO" run --allow-net --allow-env --quiet supabase/functions/reminders/index.ts >"$TMP/fn.log" 2>&1 &
PIDS="$PIDS $!"
for _ in $(seq 1 60); do curl -s -o /dev/null localhost:8000 && break; sleep 0.5; done

call() { curl -s -w "\nHTTP %{http_code}" -X POST "localhost:8000$1" -H "x-cron-secret: ${2:-secret-cron}"; }
fail() { echo "✗ $1"; cat "$TMP/fn.log"; exit 1; }

r=$(call / mauvais); [[ $r == *"HTTP 401"* ]] || fail "secret incorrect refusé"; echo "✓ mauvais secret → 401"
r=$(call "/?dry=1"); [[ $r == *'"D-2027-101"'* && ! -s "$TMP/mails.jsonl" ]] || fail "dry-run"; echo "✓ dry-run : liste sans envoyer"
call / >/dev/null
[[ $(wc -l < "$TMP/mails.jsonl") -eq 1 ]] || fail "un seul e-mail attendu"; echo "✓ 1 seul e-mail (101) ; 102 sans option, 103 sans e-mail, 104 « ne plus relancer » ignorés"
grep -q '"to":\["dupont@example.ch"\]' "$TMP/mails.jsonl" && grep -q "CHF 1'234.50" "$TMP/mails.jsonl" && grep -q '"reply_to":"info@example.ch"' "$TMP/mails.jsonl" \
  && grep -q '"Bearer re_test"' "$TMP/mails.jsonl" || fail "contenu de l'e-mail"; echo "✓ destinataire, montant, réponse à, clé Resend"
st=$(psql -tA -d "$DB" -c "select status from quotes where number='D-2027-101'")
ev=$(psql -tA -d "$DB" -c "select count(*) from quote_events e join quotes q on q.id=e.quote_id where q.number='D-2027-101' and e.type='reminder' and e.channel='email' and e.meta->>'auto'='true' and e.meta->>'resend_id'='mail_1'")
[[ $st == relance && $ev == 1 ]] || fail "statut/historique ($st/$ev)"; echo "✓ statut « relancé » + événement dans l'historique"
call / >/dev/null
[[ $(wc -l < "$TMP/mails.jsonl") -eq 1 ]] || fail "pas de 2e envoi le même jour"; echo "✓ relancé à nouveau le même jour : rien envoyé"
psql -q -d "$DB" -c "update quote_events set created_at = now() - interval '6 days' where type='reminder'"
call / >/dev/null
psql -q -d "$DB" -c "update quote_events set created_at = now() - interval '6 days' where type='reminder'"
call / >/dev/null
[[ $(wc -l < "$TMP/mails.jsonl") -eq 2 ]] || fail "maximum 2 relances auto ($(wc -l < "$TMP/mails.jsonl"))"; echo "✓ 2e relance après 5 jours, puis plus rien (maximum 2)"
psql -q -d "$DB" -c "update settings set data = data || '{\"autoReminder\":{\"enabled\":false}}'"
r=$(call /); [[ $r == *'"enabled": false'* ]] || fail "désactivée"; echo "✓ désactivée dans Paramètres → aucun envoi"
echo "✓ Edge Function reminders OK"
