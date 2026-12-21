import { useState } from 'react'
import { createPortal } from 'react-dom'
import { navigate } from '../router'
import { Icon } from './Icons'
import { Button, Sheet } from './ui'

/**
 * Flèche de retour qui, s'il y a des modifications, demande : enregistrer, ne pas enregistrer ou continuer.
 * Sans modification, elle quitte tout de suite.
 */
export function GuardedBack({
  href,
  dirty,
  onSave,
  onDiscard,
  title = 'Enregistrer les modifications ?',
  message = 'Vous avez modifié ce document.',
  saveLabel = 'Enregistrer',
  discardLabel = 'Ne pas enregistrer',
}: {
  /** Où aller en quittant (« #/devis ») */
  href: string
  dirty: boolean
  onSave: () => Promise<void>
  onDiscard: () => Promise<void>
  title?: string
  message?: string
  saveLabel?: string
  discardLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const leave = () => navigate(href.replace(/^#/, '') || '/')

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
      setOpen(false)
      leave()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action impossible')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label="Retour"
        onClick={() => (dirty ? setOpen(true) : leave())}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-vert-2"
      >
        <Icon name="back" />
      </button>
      {/* dans <body> : au-dessus de la barre du haut et des boutons fixés en bas */}
      {createPortal(
        <Sheet open={open} onClose={() => !busy && setOpen(false)} title={title}>
          <p className="mb-4 text-sm text-encre/70">{message}</p>
          {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
          <div className="grid gap-2">
            <Button disabled={busy} onClick={() => void run(onSave)}>
              <Icon name="check" size={20} /> {saveLabel}
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void run(onDiscard)}>
              {discardLabel}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
              Continuer la modification
            </Button>
          </div>
        </Sheet>,
        document.body,
      )}
    </>
  )
}
