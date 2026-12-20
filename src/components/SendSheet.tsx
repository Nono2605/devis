import { useEffect, useState } from 'react'
import { fillTemplate, quoteVariables } from '../lib/messages'
import { mailtoUrl, normalizePhoneForWhatsApp, whatsappUrl } from '../lib/phone'
import { downloadBlob, generateQuotePdf, pdfFileName } from '../pdf/generate'
import type { Channel, Client, Quote, Settings } from '../types'
import { Button, Sheet, TextArea } from './ui'

export type SendMode = 'send' | 'reminder'

export function SendSheet({
  open,
  mode,
  quote,
  client,
  settings,
  onClose,
  onSent,
}: {
  open: boolean
  mode: SendMode
  quote: Quote
  client: Client | null
  settings: Settings
  onClose: () => void
  onSent: (channel: Channel, message: string) => void
}) {
  const [message, setMessage] = useState('')
  const [pdf, setPdf] = useState<Blob | null>(null)
  const [pdfError, setPdfError] = useState('')

  useEffect(() => {
    if (!open) return
    const template = mode === 'send' ? settings.messages.send : settings.messages.reminder
    setMessage(fillTemplate(template, quoteVariables(quote, client, settings)))
    setPdf(null)
    setPdfError('')
    // Le PDF est préparé à l'ouverture : sur iOS, le partage doit partir directement du clic.
    let active = true
    generateQuotePdf(quote, client, settings)
      .then((b) => active && setPdf(b))
      .catch(() => active && setPdfError('Impossible de générer le PDF.'))
    return () => {
      active = false
    }
  }, [open, mode])

  const fileName = pdfFileName(quote, client)
  const phone = client?.phone ?? ''
  const email = client?.email ?? ''
  const file = pdf ? new File([pdf], fileName, { type: 'application/pdf' }) : null
  const canShareFile = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  const hasPhone = !!normalizePhoneForWhatsApp(phone)
  const subject = `Devis ${quote.number} — ${settings.company.name}`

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
    <Sheet open={open} onClose={onClose} title={mode === 'send' ? 'Envoyer le devis' : 'Relancer le client'}>
      <TextArea label="Message" value={message} onChange={(e) => setMessage(e.target.value)} rows={8} />

      <div className="mt-4 grid gap-2">
        {canShareFile && (
          <Button onClick={share}>📤 Partager le PDF (WhatsApp, Mail…)</Button>
        )}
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
