// Vérifie sur le VRAI projet Supabase qu'un visiteur non connecté ne lit rien.
// Usage : VITE_SUPABASE_URL=… VITE_SUPABASE_ANON_KEY=… node scripts/check-rls.mjs
// (ou avec un fichier .env.local : node --env-file=.env.local scripts/check-rls.mjs)
import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL
const key = process.env.VITE_SUPABASE_ANON_KEY
if (!url || !key) {
  console.error('Définir VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY.')
  process.exit(2)
}
const sb = createClient(url, key, { auth: { persistSession: false } })
const tables = ['members', 'settings', 'counters', 'clients', 'quotes', 'quote_lines', 'quote_events', 'quote_photos', 'invoices', 'invoice_events', 'expenses', 'work_entries', 'push_subscriptions', 'push_log', 'quote_requests', 'request_links']
let ok = true
for (const t of tables) {
  const { data, error } = await sb.from(t).select('*').limit(5)
  const rows = data?.length ?? 0
  const pass = rows === 0
  ok &&= pass
  console.log(`${pass ? '✓' : '✗'} ${t.padEnd(18)} ${error ? `refusé (${error.code ?? error.message})` : `${rows} ligne(s)`}`)
}
const rpc = await sb.rpc('next_number', { p_key: 'quote' })
const rpcPass = rpc.error !== null
ok &&= rpcPass
console.log(`${rpcPass ? '✓' : '✗'} next_number   ${rpcPass ? 'refusé' : `AUTORISÉ (${rpc.data})`}`)
console.log(ok ? '\nRLS OK : aucune donnée accessible sans connexion.' : '\nPROBLÈME : des données sont accessibles sans connexion !')
process.exit(ok ? 0 : 1)
