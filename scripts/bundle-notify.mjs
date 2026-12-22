// Regroupe chaque Edge Function (notify, demande) et ses règles (_shared) en UN seul fichier, à coller
// dans l'éditeur de Supabase (Edge Functions → Deploy a new function → Via Editor), sans Supabase CLI.
// Usage : npm run push:bundle  → supabase/dashboard/notify.ts et supabase/dashboard/demande.ts
import { createHash } from 'node:crypto'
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

/** Code prêt à coller : la version est l'empreinte du code (même code → même version) */
export async function stamped(name) {
  const raw = await bundle(name)
  if (!raw.includes('__FUNCTION_VERSION__')) throw new Error(`${name} : FUNCTION_VERSION absente`)
  const version = createHash('sha256').update(raw).digest('hex').slice(0, 12)
  return { code: raw.replaceAll('__FUNCTION_VERSION__', version), version }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const versions = {}
  for (const name of FUNCTIONS) {
    const { code, version } = await stamped(name)
    versions[name] = version
    const header = `// FICHIER GÉNÉRÉ (npm run push:bundle) : ne pas modifier ici, mais dans supabase/functions/${name} et _shared.
// À coller tel quel dans Supabase → Edge Functions → fonction « ${name} » (Verify JWT désactivé).
`
    writeFileSync(`supabase/dashboard/${name}.ts`, header + code)
    console.log(`✓ supabase/dashboard/${name}.ts (${code.split('\n').length} lignes, version ${version})`)
  }
  writeFileSync(
    'src/lib/functionVersions.ts',
    `// FICHIER GÉNÉRÉ (npm run push:bundle) : version attendue de chaque Edge Function (empreinte de supabase/dashboard/*.ts).\n` +
      `export const FUNCTION_VERSIONS = ${JSON.stringify(versions, null, 2).replace(/"/g, "'")} as const\n`,
  )
  console.log('✓ src/lib/functionVersions.ts')
}
