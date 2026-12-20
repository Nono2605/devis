import type { EventType } from '../types'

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
