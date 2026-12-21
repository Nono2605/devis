#!/usr/bin/env bash
# Test de bout en bout de l'Edge Function « notify » (Deno) contre PostgreSQL + PostgREST locaux,
# avec un faux service push qui DÉCHIFFRE les notifications reçues (comme le ferait l'iPhone).
# Prérequis : psql, postgrest, deno (ou POSTGREST=…, DENO=…).
set -euo pipefail
cd "$(dirname "$0")/.."
SECRET="un-secret-de-test-d-au-moins-32-caracteres!!"
DB=${TEST_DB:-devis_test}
DENO=${DENO:-deno}
PSQL=${PSQL:-psql}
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

# deux appareils : clés générées ici, le faux service push déchiffre avec elles
node -e '
const c = require("crypto"); const out = {}
for (const d of ["patron", "employe"]) { const e = c.createECDH("prime256v1"); e.generateKeys()
  out[d] = { pub: e.getPublicKey("base64url"), priv: e.getPrivateKey("base64url"), auth: c.randomBytes(16).toString("base64url") } }
const v = c.createECDH("prime256v1"); v.generateKeys()
out.vapid = { pub: v.getPublicKey("base64url"), priv: v.getPrivateKey("base64url") }
require("fs").writeFileSync(process.argv[1], JSON.stringify(out))' "$TMP/keys.json"
K() { node -e 'const k = require(process.argv[1]); console.log(process.argv[2].split(".").reduce((o, p) => o[p], k))' "$TMP/keys.json" "$1"; }

# faux service push : /patron, /employe ; /gone répond 410
NODE_PATH=node_modules KEYS="$TMP/keys.json" PUSHES="$TMP/pushes.jsonl" node -e '
const http = require("http"); const fs = require("fs"); const c = require("crypto"); const ece = require("http_ece")
const keys = JSON.parse(fs.readFileSync(process.env.KEYS))
http.createServer((req, res) => {
  const chunks = []; req.on("data", (d) => chunks.push(d)); req.on("end", () => {
    const dev = req.url.slice(1)
    if (dev === "gone") { res.writeHead(410); return res.end("gone") }
    const e = c.createECDH("prime256v1"); e.setPrivateKey(Buffer.from(keys[dev].priv, "base64url"))
    let msg
    try { msg = JSON.parse(ece.decrypt(Buffer.concat(chunks), { version: "aes128gcm", privateKey: e, authSecret: keys[dev].auth }).toString()) }
    catch (err) { res.writeHead(400); return res.end("déchiffrement impossible") }
    fs.appendFileSync(process.env.PUSHES, JSON.stringify({ dev, vapid: /^vapid t=.+, k=/.test(req.headers.authorization || ""), ...msg }) + "\n")
    res.writeHead(201); res.end()
  })
}).listen(54398)' &
PIDS="$PIDS $!"
trap 'kill $PIDS 2>/dev/null; rm -rf "$TMP"' EXIT

jwt() { node -e '
const { createHmac } = require("crypto"); const b = (d) => Buffer.from(d).toString("base64url")
const h = b(JSON.stringify({ alg: "HS256", typ: "JWT" })); const p = b(JSON.stringify({ role: process.argv[1], sub: process.argv[3] || undefined, exp: 9999999999 }))
console.log(`${h}.${p}.${b(createHmac("sha256", process.argv[2]).update(h + "." + p).digest())}`)' "$1" "$SECRET" "${2:-}"; }

$PSQL -q -d "$DB" <<SQL
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'patron@example.ch'), ('00000000-0000-0000-0000-00000000000b', 'employe@example.ch')
  on conflict do nothing;
insert into public.members (user_id, role, name) values ('00000000-0000-0000-0000-00000000000a', 'owner', 'P'), ('00000000-0000-0000-0000-00000000000b', 'staff', 'E')
  on conflict do nothing;
update public.settings set data = jsonb_build_object('reminderDays', 5);
insert into public.clients (id, name) values ('aaaaaaaa-0000-4000-8000-000000000001', 'Mme Dupont');
insert into public.quotes (id, number, client_id, status, total, no_reminder, sent_at) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'D-2027-101', 'aaaaaaaa-0000-4000-8000-000000000001', 'envoye', 1234.5, false, now() - interval '10 days'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'D-2027-102', 'aaaaaaaa-0000-4000-8000-000000000001', 'envoye', 500, false, now() - interval '2 days'),
  ('bbbbbbbb-0000-4000-8000-000000000003', 'D-2027-103', 'aaaaaaaa-0000-4000-8000-000000000001', 'relance', 800, true, now() - interval '10 days');
insert into public.quote_events (quote_id, type, created_at)
  select id, 'sent', sent_at from public.quotes where number like 'D-2027-10_';
-- factures déjà émises : insérées directement (sans les garde-fous de l'émission)
set session_replication_role = replica;
insert into public.invoices (id, number, client_id, status, issue_date, due_date, total, qr_reference) values
  ('cccccccc-0000-4000-8000-000000000001', 'F-2027-0001', 'aaaaaaaa-0000-4000-8000-000000000001', 'issued', current_date - 40, current_date - 10, 980, 'x'),
  ('cccccccc-0000-4000-8000-000000000002', 'F-2027-0002', 'aaaaaaaa-0000-4000-8000-000000000001', 'issued', current_date - 5, current_date + 25, 300, 'x');
set session_replication_role = origin;
insert into public.push_subscriptions (id, user_id, endpoint, p256dh, auth, quotes, invoices) values
  ('dddddddd-0000-4000-8000-000000000001', '00000000-0000-0000-0000-00000000000a', 'http://localhost:54398/patron', '$(K patron.pub)', '$(K patron.auth)', true, true),
  ('dddddddd-0000-4000-8000-000000000002', '00000000-0000-0000-0000-00000000000b', 'http://localhost:54398/employe', '$(K employe.pub)', '$(K employe.auth)', true, false),
  ('dddddddd-0000-4000-8000-000000000003', '00000000-0000-0000-0000-00000000000b', 'http://localhost:54398/gone', '$(K employe.pub)', '$(K employe.auth)', false, true);
SQL

SUPABASE_URL=http://localhost:54321 SUPABASE_SERVICE_ROLE_KEY=$(jwt service_role) SUPABASE_ANON_KEY=$(jwt anon) \
CRON_SECRET=secret-cron VAPID_PUBLIC_KEY=$(K vapid.pub) VAPID_PRIVATE_KEY=$(K vapid.priv) VAPID_SUBJECT=mailto:test@example.ch \
"$DENO" run --allow-net --allow-env --quiet "${NOTIFY_ENTRY:-supabase/functions/notify/index.ts}" >"$TMP/fn.log" 2>&1 &
PIDS="$PIDS $!"
for _ in $(seq 1 60); do curl -s -o /dev/null localhost:8000 && break; sleep 0.5; done

fail() { echo "✗ $1"; echo "--- réponse : ${r:-}"; cat "$TMP/fn.log"; cat "$TMP/pushes.jsonl" 2>/dev/null; exit 1; }
cron() { curl -s -w "\nHTTP %{http_code}" -X POST "localhost:8000$1" -H "x-cron-secret: ${2:-secret-cron}"; }
pushes() { [[ -f "$TMP/pushes.jsonl" ]] && wc -l < "$TMP/pushes.jsonl" || echo 0; }

r=$(curl -s localhost:8000); [[ $r == *"\"publicKey\": \"$(K vapid.pub)\""* ]] || fail "GET clé publique"; echo "✓ GET → clé VAPID publique"
r=$(cron / mauvais); [[ $r == *"HTTP 401"* ]] || fail "mauvais secret"; echo "✓ mauvais secret → 401"
r=$(curl -s -w "\nHTTP %{http_code}" -X POST localhost:8000); [[ $r == *"HTTP 401"* ]] || fail "sans jeton"; echo "✓ sans secret ni jeton → 401"
r=$(cron "/?dry=1"); [[ $r == *'"D-2027-101"'* && $r == *'"F-2027-0001"'* && $r != *'D-2027-102'* && $r != *'D-2027-103'* && $(pushes) == 0 ]] || fail "dry-run"
echo "✓ dry-run : D-2027-101 et F-2027-0001 seulement (102 trop récent, 103 « ne plus relancer », F-0002 pas échue), rien envoyé"
r=$(cron /)
[[ $(pushes) == 3 ]] || fail "3 notifications attendues"
grep -q '"dev":"patron","vapid":true,"title":"Devis à relancer".*"url":"#/devis/bbbbbbbb-0000-4000-8000-000000000001"' "$TMP/pushes.jsonl" || fail "devis patron"
grep -q '"dev":"patron","vapid":true,"title":"Facture en retard".*"url":"#/factures/cccccccc-0000-4000-8000-000000000001"' "$TMP/pushes.jsonl" || fail "facture patron"
grep -q '"dev":"employe".*"title":"Devis à relancer"' "$TMP/pushes.jsonl" && ! grep -q '"dev":"employe".*"Facture' "$TMP/pushes.jsonl" || fail "préférences employé"
echo "✓ envoi : notifications chiffrées et déchiffrées par l'appareil, préférences devis/factures respectées"
[[ $($PSQL -tA -d "$DB" -c "select count(*) from push_subscriptions where id = 'dddddddd-0000-4000-8000-000000000003'") == 0 ]] || fail "abonnement expiré"
echo "✓ appareil expiré (410) supprimé"
[[ $($PSQL -tA -d "$DB" -c "select count(*) from push_log") == 2 ]] || fail "journal"
r=$(cron /); [[ $(pushes) == 3 && $r == *'"alreadyNotified"'*'D-2027-101'* ]] || fail "pas de doublon"
echo "✓ relancé le même jour : rien de nouveau envoyé"
$PSQL -q -d "$DB" -c "update push_log set notified_at = now() - interval '5 days'"
$PSQL -q -d "$DB" -c "insert into invoice_events (invoice_id, type) values ('cccccccc-0000-4000-8000-000000000001', 'payment_reminder')"
r=$(cron /); [[ $(pushes) == 5 ]] && ! tail -2 "$TMP/pushes.jsonl" | grep -q Facture || fail "rappel après N jours"
echo "✓ après 5 jours : le devis revient ; la facture non (rappel de paiement fait aujourd'hui)"

r=$(curl -s -w "\nHTTP %{http_code}" -X POST localhost:8000 -H "Authorization: Bearer $(jwt authenticated 00000000-0000-0000-0000-00000000000b)")
[[ $r == *"HTTP 200"* && $(pushes) == 6 ]] && tail -1 "$TMP/pushes.jsonl" | grep -q '"dev":"employe".*"tag":"essai"' || fail "essai employé"
echo "✓ notification d'essai : seulement sur les appareils du compte connecté"
r=$(curl -s -w "\nHTTP %{http_code}" -X POST localhost:8000 -H "Authorization: Bearer $(jwt authenticated 00000000-0000-0000-0000-0000000000ff)")
[[ $r == *"HTTP 404"* && $(pushes) == 6 ]] || fail "essai non-membre"; echo "✓ non-membre : aucun appareil, rien envoyé"
echo "✓ Edge Function notify OK"
