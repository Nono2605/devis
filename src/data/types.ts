import type { Client, Member, NewQuoteEvent, Quote, QuoteEvent, QuoteSummary, Settings } from '../types'

export interface ClientEvent extends QuoteEvent {
  quoteNumber: string
}

/** Contenu d'un fichier d'export (version 2 : schéma structuré). */
export interface ExportFileV2 {
  app: 'devis-ginier'
  version: 2
  exportedAt: string
  settings: Settings
  clients: Client[]
  quotes: Quote[]
  events: QuoteEvent[]
}

/**
 * Interface unique d'accès aux données. Deux implémentations :
 * Supabase (production) et stockage local (mode démo en développement).
 */
export interface DataStore {
  readonly mode: 'supabase' | 'demo'

  listQuotes(): Promise<QuoteSummary[]>
  listClientQuotes(clientId: string): Promise<QuoteSummary[]>
  getQuote(id: string): Promise<Quote | null>
  createQuote(init?: { clientId?: string | null }): Promise<Quote>
  saveQuote(quote: Quote): Promise<void>
  /** Uniquement un brouillon jamais envoyé (refusé sinon, aussi en base). */
  deleteQuote(id: string): Promise<void>

  listEvents(quoteId: string): Promise<QuoteEvent[]>
  listClientEvents(clientId: string): Promise<ClientEvent[]>
  addEvent(quoteId: string, event: NewQuoteEvent): Promise<QuoteEvent>

  listClients(search?: string): Promise<Client[]>
  getClient(id: string): Promise<Client | null>
  createClient(data: Partial<Client>): Promise<Client>
  updateClient(client: Client): Promise<void>

  listMembers(): Promise<Member[]>
  getSettings(): Promise<Settings>
  saveSettings(settings: Settings): Promise<void>

  /** Import brut (numéro et dates d'origine conservés). Ignore un devis déjà présent. */
  importQuote(quote: Quote, events: QuoteEvent[]): Promise<boolean>
  /** Recale le compteur de numéros après un import. */
  syncCounters(): Promise<void>
  exportAll(): Promise<ExportFileV2>
}
