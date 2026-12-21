// Regroupe l'Edge Function « notify » et ses règles (_shared) en UN seul fichier, à coller dans
// l'éditeur de Supabase (Edge Functions → Deploy a new function → Via Editor), sans Supabase CLI.
// Usage : npm run push:bundle  → supabase/dashboard/notify.ts
import { writeFileSync } from 'node:fs'
import { build } from 'rolldown'

const out = await build({
  input: 'supabase/functions/notify/index.ts',
  external: [/^npm:/],
  platform: 'neutral',
  write: false,
  output: { format: 'esm' },
})
const code = out.output[0].code
const header = `// FICHIER GÉNÉRÉ (npm run push:bundle) : ne pas modifier ici, mais dans supabase/functions/notify et _shared.
// À coller tel quel dans Supabase → Edge Functions → fonction « notify » (Verify JWT désactivé).
`
writeFileSync('supabase/dashboard/notify.ts', header + code)
console.log(`✓ supabase/dashboard/notify.ts (${code.split('\n').length} lignes)`)
