export type QuoteStatus = 'brouillon' | 'envoye' | 'relance' | 'accepte' | 'refuse' | 'annule'

export const STATUS_LABELS: Record<QuoteStatus, string> = {
  brouillon: 'Brouillon',
  envoye: 'Envoyé',
  relance: 'Relancé',
  accepte: 'Accepté',
  refuse: 'Refusé',
  annule: 'Annulé',
}

export type Channel = 'whatsapp' | 'email' | 'share' | 'phone'

export const CHANNEL_LABELS: Record<Channel, string> = {
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  share: 'Partage',
  phone: 'Téléphone',
}

export type EventType =
  | 'created'
  | 'edited'
  | 'sent'
  | 'reminder'
  | 'accepted'
  | 'refused'
  | 'cancelled'
  | 'reopened'
  | 'invoiced'
  | 'note'

export interface QuoteEvent {
  id: string
  quoteId: string
  type: EventType
  at: string // ISO
  channel?: Channel | null
  message?: string | null
  /** Utilisateur qui a fait l'action (null en mode démo / import) */
  userId?: string | null
  /** Envoyé automatiquement (Edge Function « reminders ») */
  auto?: boolean
}

export type NewQuoteEvent = Pick<QuoteEvent, 'type'> & Partial<Pick<QuoteEvent, 'channel' | 'message'>>

export interface QuoteLine {
  id: string
  description: string
  quantity: number
  unit: string
  unitPrice: number
}

export interface Client {
  id: string
  name: string
  phone: string
  email: string
  address: string
  notes: string
  createdAt: string
  updatedAt: string
}

export interface Place {
  address: string
  floor: string
  elevator: boolean
}

export type QuoteSource = 'manual' | 'site' | 'whatsapp'

export interface Quote {
  id: string
  number: string
  status: QuoteStatus
  clientId: string | null
  origin: Place
  destination: Place
  moveDate: string // yyyy-mm-dd ou ''
  volume: string
  notes: string
  lines: QuoteLine[]
  discount: number
  /** Taux de TVA ; null = pas de TVA */
  vatRate: number | null
  validUntil: string // yyyy-mm-dd ou ''
  sentAt?: string | null
  acceptedAt?: string | null
  refusedAt?: string | null
  cancelledAt?: string | null
  source: QuoteSource
  /** « Ne plus relancer » : exclu de la liste À relancer et de la relance auto */
  noReminder: boolean
  /** Relance automatique par e-mail (si activée dans Paramètres) */
  autoReminder: boolean
  createdAt: string
  updatedAt: string
}

/** Ligne de la liste des devis (sans les lignes de prestations). */
export interface QuoteSummary {
  id: string
  number: string
  status: QuoteStatus
  clientId: string | null
  clientName: string
  clientPhone: string
  clientEmail: string
  originAddress: string
  destAddress: string
  moveDate: string
  total: number
  sentAt?: string | null
  acceptedAt?: string | null
  refusedAt?: string | null
  noReminder: boolean
  autoReminder: boolean
  createdAt: string
  updatedAt: string
  /** Dernier envoi ou dernière relance */
  lastContactAt?: string | null
  reminderCount: number
}

export interface Member {
  userId: string
  role: 'owner' | 'staff'
  name: string
}

export interface CatalogItem {
  id: string
  description: string
  unit: string
  unitPrice: number
}

export interface Settings {
  company: {
    name: string
    address: string
    phone: string
    email: string
    website: string
    ide: string
  }
  /** Logo en data URL ; vide = logo Ginier & Co par défaut */
  logo: string
  vat: { enabled: boolean; rate: number }
  validityDays: number
  reminderDays: number
  conditions: string
  catalog: CatalogItem[]
  messages: { send: string; reminder: string }
  /** Relance automatique par e-mail (Edge Function « reminders ») */
  autoReminder: { enabled: boolean }
}
