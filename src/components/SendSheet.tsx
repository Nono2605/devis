import { fillTemplate, quoteVariables } from '../lib/messages'
import { generateQuotePdf, pdfFileName } from '../pdf/generate'
import type { Channel, Client, Quote, Settings } from '../types'
import { ShareSheet } from './ShareSheet'

export type SendMode = 'send' | 'reminder'

/** Envoi ou relance d'un devis. */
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
  const template = mode === 'send' ? settings.messages.send : settings.messages.reminder
  return (
    <ShareSheet
      open={open}
      title={mode === 'send' ? 'Envoyer le devis' : 'Relancer le client'}
      initialMessage={open ? fillTemplate(template, quoteVariables(quote, client, settings)) : ''}
      subject={`Devis ${quote.number} — ${settings.company.name}`}
      fileName={pdfFileName(quote, client)}
      makePdf={() => generateQuotePdf(quote, client, settings)}
      phone={client?.phone ?? ''}
      email={client?.email ?? ''}
      onClose={onClose}
      onSent={onSent}
    />
  )
}
