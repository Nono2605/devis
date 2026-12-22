import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FUNCTION_VERSIONS } from '../functionVersions'

describe('versions des Edge Functions', () => {
  it('les fichiers à coller portent la version que l’app attend (npm run push:bundle)', () => {
    for (const [name, version] of Object.entries(FUNCTION_VERSIONS)) {
      const code = readFileSync(`supabase/dashboard/${name}.ts`, 'utf8')
      expect(code).toContain(`"${version}"`)
      expect(code).not.toContain('__FUNCTION_VERSION__')
    }
  })
})
