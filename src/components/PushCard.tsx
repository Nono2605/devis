import { useEffect, useState } from 'react'
import {
  currentPush,
  disablePush,
  enablePush,
  isIOS,
  pushSupport,
  savePushPrefs,
  testPush,
  type PushPrefs,
} from '../lib/push'
import { Button, Card, Toggle } from './ui'

/** Réglages → Notifications : propre à chaque appareil et à chaque compte. */
export function PushCard() {
  const support = pushSupport()
  const [state, setState] = useState<'loading' | 'off' | 'on'>('loading')
  const [endpoint, setEndpoint] = useState('')
  const [prefs, setPrefs] = useState<PushPrefs>({ quotes: true, invoices: true, requests: true })
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState('')
  const [error, setError] = useState('')

  async function refresh() {
    try {
      const cur = await currentPush()
      if (cur) {
        setEndpoint(cur.endpoint)
        setPrefs(cur.prefs)
      }
      setState(cur ? 'on' : 'off')
    } catch {
      setState('off')
    }
  }

  useEffect(() => {
    if (support === 'ok') void refresh()
  }, [support])

  async function run(action: () => Promise<void>, done?: string) {
    setBusy(true)
    setError('')
    setInfo('')
    try {
      await action()
      if (done) setInfo(done)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur')
    } finally {
      setBusy(false)
    }
  }

  async function changePrefs(next: PushPrefs) {
    const before = prefs
    setPrefs(next)
    await run(async () => {
      try {
        await savePushPrefs(endpoint, next)
      } catch (e) {
        setPrefs(before)
        throw e
      }
    })
  }

  return (
    <Card title="Notifications sur cet appareil">
      <p className="mb-3 text-sm text-encre/70">
        Tout de suite à chaque nouvelle demande de devis (site ou formulaire envoyé). Chaque matin, un rappel quand un devis attend une relance
        ou qu’une facture est en retard de paiement : un même devis ou une même facture n’est rappelé qu’une fois tous les
        N jours (« Relancer après », dans Devis et relances).
      </p>

      {support === 'demo' && <p className="text-sm text-encre/60">Indisponible en mode démo.</p>}

      {support === 'ios-browser' && (
        <div className="rounded-xl bg-amber-100 p-3 text-sm text-amber-900">
          Sur iPhone, les notifications ne marchent que depuis l’app ajoutée à l’écran d’accueil : dans Safari, touchez
          Partager → « Sur l’écran d’accueil », puis ouvrez l’app depuis son icône et revenez ici.
        </div>
      )}

      {support === 'unsupported' && (
        <p className="text-sm text-encre/60">
          Ce navigateur ne reçoit pas les notifications.{isIOS() ? ' Mettez l’iPhone à jour (iOS 16.4 au minimum).' : ''}
        </p>
      )}

      {support === 'ok' && state === 'loading' && <p className="text-sm text-encre/60">Vérification…</p>}

      {support === 'ok' && state === 'off' && (
        <Button
          className="w-full"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await enablePush(prefs)
              await refresh()
            }, 'Notifications activées. Touchez « Envoyer un essai » pour vérifier.')
          }
        >
          {busy ? 'Activation…' : 'Activer les notifications'}
        </Button>
      )}

      {support === 'ok' && state === 'on' && (
        <div className="space-y-1">
          <Toggle
            label="Nouvelles demandes de devis"
            checked={prefs.requests}
            onChange={(v) => void changePrefs({ ...prefs, requests: v })}
          />
          <Toggle label="Devis à relancer" checked={prefs.quotes} onChange={(v) => void changePrefs({ ...prefs, quotes: v })} />
          <Toggle
            label="Factures en retard"
            checked={prefs.invoices}
            onChange={(v) => void changePrefs({ ...prefs, invoices: v })}
          />
          <div className="grid grid-cols-2 gap-2 pt-2">
            <Button variant="secondary" disabled={busy} onClick={() => run(testPush, 'Essai envoyé : il arrive en quelques secondes.')}>
              Envoyer un essai
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await disablePush()
                  setState('off')
                }, 'Notifications désactivées sur cet appareil.')
              }
            >
              Désactiver
            </Button>
          </div>
        </div>
      )}

      {info && <p className="mt-2 text-sm text-vert">{info}</p>}
      {error && <p className="mt-2 rounded-xl bg-terre/10 p-2 text-sm text-terre">{error}</p>}
    </Card>
  )
}
