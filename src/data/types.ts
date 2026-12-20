import type {
  Client,
  Invoice,
  InvoiceEvent,
  InvoiceKind,
  InvoiceSnapshot,
  Member,
  NewInvoiceEvent,
  NewQuoteEvent,
  Quote,
  QuoteEvent,
  QuoteSummary,
  Settings,
} from '../types'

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
  /** Factures et avoirs (phase 3, absents des exports plus anciens) */
  invoices?: Invoice[]
  invoiceEvents?: InvoiceEvent[]
}

export interface InvoiceInit {
  kind: InvoiceKind
  quoteId: string | null
  clientId: string | null
  /** Avoir : facture annulée */
  creditNoteFor: string | null
  snapshot: InvoiceSnapshot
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

  listInvoices(): Promise<Invoice[]>
  listClientInvoices(clientId: string): Promise<Invoice[]>
  listQuoteInvoices(quoteId: string): Promise<Invoice[]>
  getInvoice(id: string): Promise<Invoice | null>
  /** Crée un brouillon (sans numéro) + événement « created ». */
  createInvoice(init: InvoiceInit): Promise<Invoice>
  /** Enregistre un brouillon (refusé, aussi en base, une fois émise). */
  saveInvoiceDraft(invoice: Invoice): Promise<void>
  deleteInvoiceDraft(id: string): Promise<void>
  /** Numéro, snapshot figé, référence de paiement ; un avoir annule la facture visée. */
  issueInvoice(id: string, snapshot: InvoiceSnapshot, issueDate: string, dueDate: string | null): Promise<Invoice>
  /** Date de paiement, ou null pour revenir à « non payée ». */
  setInvoicePaid(id: string, paidAt: string | null): Promise<Invoice>
  listInvoiceEvents(invoiceId: string): Promise<InvoiceEvent[]>
  addInvoiceEvent(invoiceId: string, event: NewInvoiceEvent): Promise<InvoiceEvent>

  /** Import brut (numéro et dates d'origine conservés). Ignore un devis déjà présent. */
  importQuote(quote: Quote, events: QuoteEvent[]): Promise<boolean>
  /** Recale le compteur de numéros après un import. */
  syncCounters(): Promise<void>
  exportAll(): Promise<ExportFileV2>
}
