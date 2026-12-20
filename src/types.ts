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
  | 'note'

export interface QuoteEvent {
  id: string
  type: EventType
  at: string // ISO
  channel?: Channel
  message?: string
}

export interface QuoteLine {
  id: string
  description: string
  quantity: number
  unit: string
  unitPrice: number
}

export interface ClientInfo {
  name: string
  phone: string
  email: string
  address: string
}

export interface Place {
  address: string
  floor: string
  elevator: boolean
}

export interface Quote {
  id: string
  number: string
  status: QuoteStatus
  client: ClientInfo
  origin: Place
  destination: Place
  moveDate: string // yyyy-mm-dd ou ''
  volume: string
  notes: string
  lines: QuoteLine[]
  discount: number
  /** Taux de TVA figé à l'envoi ; null = pas de TVA */
  vatRate: number | null
  validUntil: string // yyyy-mm-dd
  sentAt?: string
  acceptedAt?: string
  refusedAt?: string
  cancelledAt?: string
  events: QuoteEvent[]
  createdAt: string
  updatedAt: string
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
  /** Logo en data URL ; vide = mascotte par défaut */
  logo: string
  vat: { enabled: boolean; rate: number }
  validityDays: number
  reminderDays: number
  conditions: string
  catalog: CatalogItem[]
  messages: { send: string; reminder: string }
}
