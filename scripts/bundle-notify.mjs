// Regroupe chaque Edge Function (notify, demande) et ses règles (_shared) en UN seul fichier, à coller
// dans l'éditeur de Supabase (Edge Functions → Deploy a new function → Via Editor), sans Supabase CLI.
// Usage : npm run push:bundle  → supabase/dashboard/notify.ts et supabase/dashboard/demande.ts
import { writeFileSync } from 'node:fs'
import { build } from 'rolldown'

export const FUNCTIONS = ['notify', 'demande']

export async function bundle(name) {
  const out = await build({
    input: `supabase/functions/${name}/index.ts`,
    external: [/^npm:/],
    platform: 'neutral',
    write: false,
    output: { format: 'esm' },
  })
  return out.output[0].code
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const name of FUNCTIONS) {
    const code = await bundle(name)
    const header = `// FICHIER GÉNÉRÉ (npm run push:bundle) : ne pas modifier ici, mais dans supabase/functions/${name} et _shared.
// À coller tel quel dans Supabase → Edge Functions → fonction « ${name} » (Verify JWT désactivé).
`
    writeFileSync(`supabase/dashboard/${name}.ts`, header + code)
    console.log(`✓ supabase/dashboard/${name}.ts (${code.split('\n').length} lignes)`)
  }
}
