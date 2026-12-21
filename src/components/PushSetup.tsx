import { useState } from 'react'
import { Button } from './ui'

function b64url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromB64url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

/** Clés VAPID générées dans le navigateur (rien n'est envoyé nulle part). */
export async function generateServerSecrets(): Promise<{ name: string; value: string }[]> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  if (!jwk.x || !jwk.y || !jwk.d) throw new Error('Génération des clés impossible sur ce navigateur.')
  const pub = new Uint8Array(65)
  pub[0] = 4
  pub.set(fromB64url(jwk.x), 1)
  pub.set(fromB64url(jwk.y), 33)
  return [
    { name: 'VAPID_PUBLIC_KEY', value: b64url(pub) },
    { name: 'VAPID_PRIVATE_KEY', value: jwk.d },
    { name: 'VAPID_SUBJECT', value: 'https://ginier-co.ch' },
    { name: 'CRON_SECRET', value: b64url(crypto.getRandomValues(new Uint8Array(32))) },
  ]
}

/** Réglages → Notifications, patron : préparer les secrets du serveur sans ordinateur ni terminal. */
export function PushSetup() {
  const [secrets, setSecrets] = useState<{ name: string; value: string }[] | null>(null)
  const [copied, setCopied] = useState('')
  const [error, setError] = useState('')

  async function copy(name: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(name)
    } catch {
      setError('Copie impossible : sélectionnez le texte et copiez-le à la main.')
    }
  }

  return (
    <details className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10">
      <summary className="min-h-11 cursor-pointer content-center font-semibold text-vert">
        Mise en route du serveur (patron, une seule fois)
      </summary>
      <p className="mt-2 text-sm text-encre/70">
        Génère les 4 secrets à enregistrer dans Supabase → Edge Functions → Secrets. Ils sont créés sur cet appareil et
        ne sont envoyés nulle part. Copiez-les tout de suite : ils ne sont pas gardés. Une nouvelle génération remplace
        les anciens (il faudrait alors réactiver les notifications sur chaque appareil).
      </p>
      <Button
        variant="secondary"
        className="mt-3 w-full"
        onClick={() => {
          setError('')
          setCopied('')
          generateServerSecrets()
            .then(setSecrets)
            .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Erreur'))
        }}
      >
        {secrets ? 'Générer à nouveau' : 'Générer les secrets'}
      </Button>
      {secrets && (
        <ul className="mt-3 space-y-3">
          {secrets.map((s) => (
            <li key={s.name} className="rounded-xl bg-creme-2 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold">{s.name}</span>
                <Button variant="secondary" onClick={() => void copy(s.name, s.value)}>
                  {copied === s.name ? '✓ Copié' : 'Copier'}
                </Button>
              </div>
              <p className="mt-1 font-mono text-xs break-all text-encre/80 select-all">{s.value}</p>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-2 text-sm text-terre">{error}</p>}
    </details>
  )
}
