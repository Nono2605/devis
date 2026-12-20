import type { EventType, InvoiceEventType } from '../types'

export const EVENT_LABELS: Record<EventType, string> = {
  created: 'Devis créé',
  edited: 'Devis modifié',
  sent: 'Envoyé',
  reminder: 'Relance',
  accepted: 'Accepté',
  refused: 'Refusé',
  cancelled: 'Annulé',
  reopened: 'Rouvert',
  invoiced: 'Facturé',
  note: 'Note',
}

export const INVOICE_EVENT_LABELS: Record<InvoiceEventType, string> = {
  created: 'Brouillon créé',
  issued: 'Émise',
  sent: 'Envoyée',
  payment_reminder: 'Rappel de paiement',
  paid: 'Payée',
  unpaid: 'Paiement annulé (non payée)',
  cancelled: 'Annulée par un avoir',
  note: 'Note',
}
