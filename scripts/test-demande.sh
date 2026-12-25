#!/usr/bin/env bash
# Test de bout en bout de l'Edge Function « demande » (Deno) contre PostgreSQL + PostgREST locaux,
# avec un faux service push qui DÉCHIFFRE les notifications reçues (comme le ferait l'iPhone).
# Le formulaire du site est simulé par des requêtes curl (origine https://ginier-co.ch).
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
delete from public.quote_requests;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'patron@example.ch'), ('00000000-0000-0000-0000-00000000000b', 'employe@example.ch')
  on conflict do nothing;
insert into public.members (user_id, role, name) values ('00000000-0000-0000-0000-00000000000a', 'owner', 'P'), ('00000000-0000-0000-0000-00000000000b', 'staff', 'E')
  on conflict do nothing;
insert into public.push_subscriptions (id, user_id, endpoint, p256dh, auth, quotes, invoices, requests) values
  ('dddddddd-0000-4000-8000-000000000001', '00000000-0000-0000-0000-00000000000a', 'http://localhost:54398/patron', '$(K patron.pub)', '$(K patron.auth)', true, true, true),
  ('dddddddd-0000-4000-8000-000000000002', '00000000-0000-0000-0000-00000000000b', 'http://localhost:54398/employe', '$(K employe.pub)', '$(K employe.auth)', true, true, false);
SQL

SUPABASE_URL=http://localhost:54321 SUPABASE_SERVICE_ROLE_KEY=$(jwt service_role) SUPABASE_ANON_KEY=$(jwt anon) \
VAPID_PUBLIC_KEY=$(K vapid.pub) VAPID_PRIVATE_KEY=$(K vapid.priv) VAPID_SUBJECT=mailto:test@example.ch \
"$DENO" run --allow-net --allow-env --quiet "${DEMANDE_ENTRY:-supabase/functions/demande/index.ts}" >"$TMP/fn.log" 2>&1 &
PIDS="$PIDS $!"
for _ in $(seq 1 60); do curl -s -o /dev/null -X OPTIONS localhost:8000 && break; sleep 0.5; done

fail() { echo "✗ $1"; echo "--- réponse : ${r:-}"; cat "$TMP/fn.log"; cat "$TMP/pushes.jsonl" 2>/dev/null; exit 1; }
pushes() { [[ -f "$TMP/pushes.jsonl" ]] && wc -l < "$TMP/pushes.jsonl" || echo 0; }
rows() { $PSQL -tA -d "$DB" -c "select count(*) from quote_requests"; }
SITE=https://ginier-co.ch
send() { curl -s -w "\nHTTP %{http_code}" -X POST localhost:8000 -H "Origin: ${ORIGIN:-$SITE}" -H "x-forwarded-for: ${IP:-198.51.100.7}" -H 'Content-Type: application/json' -d "$1"; }
GOOD='{"access_key":"k","subject":"s","botcheck":"","Prestation":"Déménagement","Adresse_depart":"Genève","Adresse_arrivee":"Nyon","Meubles":"Démontage au départ, Remontage à l’arrivée","Nom":"Mme Martin","Telephone":"079 123 45 67","Date_souhaitee":"15.03.2027"}'

r=$(curl -s -i localhost:8000/ -H "Origin: https://app.example")
if [[ ${DEMANDE_ENTRY:-} == supabase/dashboard/* ]]; then V=$(grep -oE "'demande': '[0-9a-f]+'" src/lib/functionVersions.ts | grep -oE "[0-9a-f]{12}"); else V=__FUNCTION_VERSION__; fi
[[ $r == *"access-control-allow-origin: *"* && $r == *"\"version\":\"$V\""* ]] || fail "version"; echo "✓ GET sans lien : version de la fonction ($V), lisible par l'app"
r=$(curl -s -i -X OPTIONS localhost:8000 -H "Origin: $SITE" -H 'Access-Control-Request-Method: POST')
[[ $r == *"access-control-allow-origin: $SITE"* ]] || fail "CORS"; echo "✓ OPTIONS : le site est autorisé (CORS)"
r=$(ORIGIN=https://pirate.example send "$GOOD"); [[ $r == *"HTTP 403"* && $(rows) == 0 ]] || fail "autre origine"; echo "✓ autre site web → 403"
r=$(send '{"Nom":"Robot","Telephone":"0791234567","botcheck":"on"}'); [[ $r == *"HTTP 200"* && $(rows) == 0 ]] || fail "robot"
echo "✓ robot (case cachée) → 200 mais rien enregistré"
r=$(send '{"Telephone":"0791234567"}'); [[ $r == *"HTTP 400"* && $r == *"nom est obligatoire"* ]] || fail "sans nom"; echo "✓ sans nom → 400"
r=$(send 'pas du json'); [[ $r == *"HTTP 400"* ]] || fail "illisible"; echo "✓ contenu illisible → 400"

r=$(send "$GOOD"); [[ $r == *"HTTP 200"* && $r == *'"notified":1'* && $(rows) == 1 ]] || fail "demande valide"
ID=$($PSQL -tA -d "$DB" -c "select id from quote_requests")
[[ $($PSQL -tA -d "$DB" -c "select name || '|' || phone || '|' || desired_date || '|' || (data ? 'access_key')::text || '|' || (data->>'Meubles') || '|' || length(ip_hash) || '|' || status from quote_requests") == "Mme Martin|079 123 45 67|15.03.2027|false|Démontage au départ, Remontage à l’arrivée|32|nouvelle" ]] || fail "contenu enregistré"
echo "✓ demande enregistrée (champs techniques retirés, IP gardée seulement en empreinte)"
grep -q "\"dev\":\"patron\",\"vapid\":true,\"title\":\"Nouvelle demande : Mme Martin\".*\"url\":\"#/demandes/$ID\"" "$TMP/pushes.jsonl" && [[ $(pushes) == 1 ]] || fail "notification"
echo "✓ notification chiffrée reçue par l'appareil abonné aux demandes, pas par l'autre"

r=$(curl -s -w "\nHTTP %{http_code}" -X POST localhost:8000 -H "Origin: $SITE" -H "x-forwarded-for: 203.0.113.9" \
  --data-urlencode 'Nom=M. Form' --data-urlencode 'email=form@example.ch' --data-urlencode 'Meubles=Démontage au départ' --data-urlencode 'Meubles=Fourniture de cartons')
[[ $r == *"HTTP 200"* && $($PSQL -tA -d "$DB" -c "select data->>'Meubles' from quote_requests where name = 'M. Form'") == "Démontage au départ, Fourniture de cartons" ]] || fail "formulaire classique"
echo "✓ formulaire classique (sans JavaScript) accepté, cases multiples réunies"

for _ in 1 2 3 4; do send "$GOOD" >/dev/null; done
r=$(send "$GOOD"); [[ $r == *"HTTP 429"* && $(rows) == 6 ]] || fail "limite par IP"; echo "✓ 6e demande en une heure depuis la même adresse → 429"
r=$(IP=192.0.2.44 send "$GOOD"); [[ $r == *"HTTP 200"* ]] || fail "autre adresse"; echo "✓ une autre adresse passe encore"

# ---- lien de formulaire envoyé par l'app (servi depuis l'app : autre origine que le site)
APP=https://app-ginier.example
T1=$(printf 'a%.0s' $(seq 1 64)); T2=$(printf 'b%.0s' $(seq 1 64)); T3=$(printf 'c%.0s' $(seq 1 64))
$PSQL -q -d "$DB" <<SQL
update public.settings set data = jsonb_build_object('company', jsonb_build_object('name', 'Ginier & Co', 'phone', '022 000 00 00', 'iban', 'CH00 secret'));
insert into public.request_links (token, name, phone) values ('$T1', 'M. Bouche', '079 222 33 44'), ('$T2', '', '');
insert into public.request_links (token, expires_at) values ('$T3', now() - interval '1 day');
SQL
link() { curl -s -w "\nHTTP %{http_code}" "localhost:8000/?lien=$1" -H "Origin: $APP" -H "x-forwarded-for: 192.0.2.77" "${@:2}"; }
r=$(curl -s -i -X OPTIONS "localhost:8000/?lien=$T1" -H "Origin: $APP" -H 'Access-Control-Request-Method: POST')
[[ $r == *"access-control-allow-origin: $APP"* ]] || fail "CORS lien"; echo "✓ lien : le formulaire de l'app est autorisé (CORS)"
r=$(link "$T1"); [[ $r == *"HTTP 200"* && $r == *'"name":"M. Bouche"'* && $r == *'"Ginier & Co"'* && $r != *iban* && $r != *secret* ]] || fail "GET lien"
echo "✓ lien valable : pré-remplissage et nom de l'entreprise, rien d'autre"
r=$(link "$(printf 'd%.0s' $(seq 1 64))"); [[ $r == *"HTTP 404"* ]] || fail "lien inconnu"; echo "✓ lien inconnu → 404"
r=$(link "pas-un-jeton"); [[ $r == *"HTTP 404"* ]] || fail "jeton mal formé"; echo "✓ jeton mal formé → 404"
r=$(link "$T3"); [[ $r == *"HTTP 410"* && $r == *expir* ]] || fail "lien expiré"; echo "✓ lien expiré → 410"
before=$(rows)
r=$(link "$T1" -X POST -H 'Content-Type: application/json' -d '{"Nom":"M. Bouche","Telephone":"079 222 33 44","Prestation":"Débarras","lien":"x"}')
[[ $r == *"HTTP 200"* && $(rows) == $((before + 1)) ]] || fail "POST lien"
[[ $($PSQL -tA -d "$DB" -c "select q.source || '|' || (q.data ? 'lien')::text || '|' || (l.used_at is not null)::text from quote_requests q join request_links l on l.request_id = q.id where l.token = '$T1'") == "lien|false|true" ]] || fail "demande liée"
echo "✓ formulaire du lien envoyé : demande « lien » enregistrée, lien marqué utilisé"
r=$(link "$T1" -X POST -H 'Content-Type: application/json' -d '{"Nom":"Encore","Telephone":"0790000000"}')
[[ $r == *"HTTP 410"* && $(rows) == $((before + 1)) ]] || fail "lien réutilisé"; echo "✓ lien déjà utilisé → 410, rien enregistré"
r=$(link "$T1"); [[ $r == *"HTTP 410"* && $r == *'"used":true'* ]] || fail "GET lien utilisé"; echo "✓ réouvrir le lien : « déjà envoyé »"
# photos : contrôles faits avant tout accès au stockage (le stockage n'existe pas dans ce test)
r=$(link "$T1&photo" -X POST -H 'Content-Type: image/jpeg' --data-binary $'\xff\xd8\xff\xe0x')
[[ $r == *"HTTP 410"* ]] || fail "photo lien utilisé"; echo "✓ photo sur un lien déjà utilisé → 410"
r=$(printf '\x89PNG....' | link "$T2&photo" -X POST -H 'Content-Type: image/jpeg' --data-binary @-)
[[ $r == *"HTTP 400"* && $r == *JPEG* ]] || fail "photo PNG"; echo "✓ photo qui n'est pas un JPEG → 400"
r=$(link "$T2&photo=autre-lien/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg" -X DELETE)
[[ $r == *"HTTP 404"* ]] || fail "suppression photo d'un autre lien"; echo "✓ retirer la photo d'un autre lien → 404"
r=$(link "$T2" -X POST -H 'Content-Type: application/json' -d '{"Nom":"Mme Photo","Telephone":"079 333 44 55","photos":["autre-lien/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg"]}')
[[ $r == *"HTTP 200"* ]] || fail "POST lien avec photos"
[[ $($PSQL -tA -d "$DB" -c "select cardinality(photos) || '|' || (data ? 'photos')::text from quote_requests where name = 'Mme Photo'") == "0|false" ]] || fail "photos d'un autre lien"
echo "✓ demande avec la photo d'un autre lien : enregistrée sans cette photo, rien dans les champs"
r=$(curl -s -w "\nHTTP %{http_code}" -X POST localhost:8000 -H "Origin: $APP" -H 'Content-Type: application/json' -d "$GOOD")
[[ $r == *"HTTP 403"* ]] || fail "app sans lien"; echo "✓ sans lien, l'app (autre origine) ne peut pas envoyer → 403"

r=$(curl -s localhost:54321/rest/v1/quote_requests -H "Authorization: Bearer $(jwt anon)")
[[ $r != *"Martin"* ]] || fail "lecture anonyme"; echo "✓ visiteur anonyme : demandes illisibles par l'API"
r=$(curl -s localhost:54321/rest/v1/quote_requests -H "Authorization: Bearer $(jwt authenticated 00000000-0000-0000-0000-00000000000b)")
[[ $r == *"Mme Martin"* ]] || fail "lecture membre"; echo "✓ membre : demandes lisibles dans l'app"
echo "✓ Edge Function demande OK"
