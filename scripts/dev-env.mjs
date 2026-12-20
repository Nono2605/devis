// Écrit .env.development.local à partir de la base Supabase locale (après `npm run db:start`).
// L'app (npm run dev) utilise alors cette base au lieu du mode démo.
import { execSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

let out
try {
  out = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
} catch {
  console.error('Supabase local ne tourne pas. Lancez d’abord : npm run db:start')
  process.exit(1)
}
const env = Object.fromEntries(
  out
    .split('\n')
    .map((l) => /^([A-Z_]+)="?(.*?)"?$/.exec(l.trim()))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
)
const url = env.API_URL
const key = env.ANON_KEY || env.PUBLISHABLE_KEY
if (!url || !key) {
  console.error('Impossible de lire API_URL / ANON_KEY dans `supabase status`.')
  process.exit(1)
}
writeFileSync(
  '.env.development.local',
  `# Généré par npm run db:env — base Supabase LOCALE (développement)\nVITE_SUPABASE_URL=${url}\nVITE_SUPABASE_ANON_KEY=${key}\n`,
)
console.log(`✓ .env.development.local écrit (${url}).`)
console.log('  Comptes : patron@ginier.local / ginier-dev  ·  employe@ginier.local / ginier-dev')
if (env.STUDIO_URL) console.log(`  Studio (gérer la base) : ${env.STUDIO_URL}`)
