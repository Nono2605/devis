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

  useEffect(() => {
    if (!open) return
    setMessage(initialMessage)
    setPdf(null)
    setPdfError('')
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
      if (e instanceof DOMException && e.name === 'AbortError') return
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
    </Sheet>
  )
}
