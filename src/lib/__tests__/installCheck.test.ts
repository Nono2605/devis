import { describe, expect, it } from 'vitest'
import { FUNCTION_VERSIONS } from '../functionVersions'
import { readFunctionCheck } from '../installCheck'

describe('vérification des Edge Functions', () => {
  it('à jour, ancienne, autre version, introuvable, JWT, secrets', () => {
    expect(readFunctionCheck('demande', 200, { function: 'demande', version: FUNCTION_VERSIONS.demande }).ok).toBe(true)
    // ancienne demande : GET sans lien refusé (405), sans version
    expect(readFunctionCheck('demande', 405, { error: 'méthode non prise en charge' })).toMatchObject({ ok: false })
    expect(readFunctionCheck('demande', 405, { error: 'x' }).message).toMatch(/^Ancienne version : recoller supabase\/dashboard\/demande\.ts/)
    // ancienne notify : clé publique sans version
    expect(readFunctionCheck('notify', 200, { publicKey: 'k' }).message).toMatch(/^Ancienne version/)
    expect(readFunctionCheck('notify', 200, { publicKey: 'k', version: 'abc' }).message).toMatch(/^Pas la dernière version \(abc\)/)
    expect(readFunctionCheck('notify', 404, { message: 'Requested function was not found' }).message).toMatch(/^Fonction introuvable/)
    expect(readFunctionCheck('notify', 401, null).message).toMatch(/Enforce JWT verification/)
    expect(readFunctionCheck('notify', 503, { error: 'x', version: FUNCTION_VERSIONS.notify }).message).toMatch(/secrets VAPID/)
    expect(readFunctionCheck('notify', 200, { publicKey: 'k', version: FUNCTION_VERSIONS.notify }).ok).toBe(true)
  })
})
