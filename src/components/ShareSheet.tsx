import { useEffect, useState } from 'react'
import { mailtoUrl, normalizePhoneForWhatsApp, whatsappUrl } from '../lib/phone'
import { downloadBlob } from '../pdf/generate'
import type { Channel } from '../types'
import { Button, Sheet, TextArea } from './ui'

/**
 * Envoi d'un document (devis, facture, rappel) : message modifiable, puis partage du PDF,
 * WhatsApp (wa.me), e-mail (mailto) ou téléchargement. `onSent` enregistre l'action.
 */
export function ShareSheet({
  open,
  title,
  initialMessage,
  subject,
  fileName,
  makePdf,
  phone,
  email,
  onClose,
  onSent,
}: {
  open: boolean
  title: string
  initialMessage: string
  subject: string
  fileName: string
  makePdf: () => Promise<Blob>
  phone: string
  email: string
  onClose: () => void
  onSent: (channel: Channel, message: string) => void
}) {
  const [message, setMessage] = useState('')
  const [pdf, setPdf] = useState<Blob | null>(null)
  const [pdfError, setPdfError] = useState('')
  /** Question « Le document a-t-il été envoyé ? » (partage non confirmé par l'iPhone, ou envoi fait autrement) */
  const [ask, setAsk] = useState<'share' | 'manual' | null>(null)

  useEffect(() => {
    if (!open) return
    setMessage(initialMessage)
    setPdf(null)
    setPdfError('')
    setAsk(null)
    // Le PDF est préparé à l'ouverture : sur iOS, le partage doit partir directement du clic.
    let active = true
    makePdf()
      .then((b) => active && setPdf(b))
      .catch((e: unknown) => {
        console.error(e)
        if (active) setPdfError('Impossible de générer le PDF.')
      })
    return () => {
      active = false
    }
  }, [open, initialMessage])

  const file = pdf ? new File([pdf], fileName, { type: 'application/pdf' }) : null
  const canShareFile = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  const hasPhone = !!normalizePhoneForWhatsApp(phone)

  async function share() {
    if (!file) return
    try {
      await navigator.share({ files: [file], title: subject, text: message })
      onSent('share', message)
    } catch (e) {
      // Sur iPhone, le partage vers certaines apps (WhatsApp…) est signalé « annulé » même quand il a été fait :
      // on demande plutôt que de deviner.
      if (e instanceof DOMException && e.name === 'AbortError') return setAsk('share')
      setPdfError('Le partage a échoué. Téléchargez le PDF puis joignez-le manuellement.')
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <TextArea label="Message" value={message} onChange={(e) => setMessage(e.target.value)} rows={8} />

      <div className="mt-4 grid gap-2">
        {canShareFile && <Button onClick={share}>📤 Partager le PDF (WhatsApp, Mail…)</Button>}
        <a
          href={whatsappUrl(phone, message)}
          target="_blank"
          rel="noreferrer"
          onClick={() => onSent('whatsapp', message)}
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#25D366] px-4 font-semibold text-white"
        >
          WhatsApp {hasPhone ? `(${phone})` : '(choisir le contact)'}
        </a>
        <a
          href={mailtoUrl(email, subject, message)}
          onClick={() => onSent('email', message)}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-vert/25 bg-white px-4 font-semibold text-vert"
        >
          ✉️ E-mail {email ? `(${email})` : ''}
        </a>
        <Button variant="ghost" disabled={!pdf} onClick={() => pdf && downloadBlob(pdf, fileName)}>
          {pdf ? '⬇️ Télécharger le PDF' : 'Préparation du PDF…'}
        </Button>
      </div>

      <p className="mt-3 text-xs text-encre/60">
        Les liens WhatsApp et e-mail n’ajoutent pas le PDF en pièce jointe : utilisez « Partager le PDF » ou joignez le
        fichier téléchargé.
      </p>
      {pdfError && <p className="mt-2 rounded-xl bg-red-50 p-3 text-sm text-red-800">{pdfError}</p>}

      {ask ? (
        <div role="alertdialog" aria-label="Confirmer l’envoi" className="mt-3 rounded-2xl bg-amber-50 p-3 ring-1 ring-amber-300">
          <p className="text-sm font-semibold text-amber-950">
            {ask === 'share' ? 'Le PDF a-t-il bien été envoyé au client ?' : 'Marquer comme envoyé ?'}
          </p>
          <p className="mt-0.5 text-xs text-amber-900/80">
            {ask === 'share'
              ? 'L’iPhone ne le confirme pas toujours (WhatsApp, Messages…).'
              : 'Si vous l’avez envoyé autrement (depuis une autre app, en main propre…).'}
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button onClick={() => onSent('share', message)}>Oui, envoyé</Button>
            <Button variant="secondary" onClick={() => setAsk(null)}>
              Non
            </Button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setAsk('manual')} className="mt-2 min-h-11 w-full text-sm font-semibold text-vert underline">
          Déjà envoyé autrement ? Marquer comme envoyé
        </button>
      )}
    </Sheet>
  )
}
