import { readFileSync } from 'node:fs'
import { createHash, createPublicKey, verify } from 'node:crypto'
import { build } from 'rolldown'
import { describe, expect, it } from 'vitest'
import { generateServerSecrets } from '../../components/PushSetup'
import { FUNCTION_VERSIONS } from '../functionVersions'
import { b64urlDecode, b64urlEncode, vapidAuthorization } from '../../../supabase/functions/_shared/webpush.ts'

describe('mise en route des notifications', () => {
  it('les secrets générés dans l’app signent un jeton VAPID valide', async () => {
    const s = Object.fromEntries((await generateServerSecrets()).map((x) => [x.name, x.value]))
    expect(Object.keys(s)).toEqual(['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT', 'CRON_SECRET'])
    expect(b64urlDecode(s.VAPID_PUBLIC_KEY as string)).toHaveLength(65)
    expect((s.CRON_SECRET as string).length).toBeGreaterThanOrEqual(40)
    const keys = { publicKey: s.VAPID_PUBLIC_KEY as string, privateKey: s.VAPID_PRIVATE_KEY as string, subject: s.VAPID_SUBJECT as string }
    const header = await vapidAuthorization('https://web.push.apple.com/x', keys)
    const [, h, c, sig] = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=/.exec(header) as unknown as string[]
    const pub = b64urlDecode(keys.publicKey)
    const key = createPublicKey({
      key: { kty: 'EC', crv: 'P-256', x: b64urlEncode(pub.slice(1, 33)), y: b64urlEncode(pub.slice(33)) },
      format: 'jwk',
    })
    expect(verify('sha256', Buffer.from(`${h}.${c}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig as string, 'base64url'))).toBe(true)
  })

  it.each(['notify', 'demande'])('le fichier à coller dans Supabase pour « %s » est à jour (sinon : npm run push:bundle)', async (name) => {
    const out = await build({
      input: `supabase/functions/${name}/index.ts`,
      external: [/^npm:/],
      platform: 'neutral',
      write: false,
      output: { format: 'esm' },
    })
    const raw = out.output[0].code
    // version = empreinte du code (scripts/bundle-notify.mjs), attendue par l'app (src/lib/functionVersions.ts)
    const version = createHash('sha256').update(raw).digest('hex').slice(0, 12)
    expect(FUNCTION_VERSIONS[name as keyof typeof FUNCTION_VERSIONS]).toBe(version)
    expect(readFileSync(`supabase/dashboard/${name}.ts`, 'utf8')).toContain(raw.replaceAll('__FUNCTION_VERSION__', version))
  })
})
