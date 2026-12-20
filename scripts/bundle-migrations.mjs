// Regroupe toutes les migrations dans supabase/install_all.sql (à coller en une fois dans le SQL Editor).
// Relançable sans erreur, comme chaque migration. Regénérer après toute nouvelle migration.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const dir = 'supabase/migrations'
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
const parts = files.map((f) => `-- ===== ${f} =====\n${readFileSync(`${dir}/${f}`, 'utf8').trim()}\n`)
writeFileSync(
  'supabase/install_all.sql',
  `-- FICHIER GÉNÉRÉ par « npm run db:bundle » : ne pas modifier à la main.\n` +
    `-- Toutes les migrations, dans l'ordre. À coller en une fois dans Supabase → SQL Editor → Run.\n` +
    `-- Peut être relancé sans erreur.\n\n` +
    parts.join('\n'),
)
console.log(`✓ supabase/install_all.sql (${files.length} migrations)`)
