import type {
  Client,
  Expense,
  WorkEntry,
  EmployeeDocument,
  Invoice,
  InvoiceEvent,
  InvoiceKind,
  InvoiceSnapshot,
  Member,
  PaymentMethod,
  NewInvoiceEvent,
  NewQuoteEvent,
  Quote,
  QuoteEvent,
  QuoteRequest,
  QuoteSummary,
  RequestLink,
  RequestStatus,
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
  /** Dépenses (sans les photos, absentes des exports plus anciens) */
  expenses?: Expense[]
  /** Heures de travail (absentes des exports plus anciens) */
  workEntries?: WorkEntry[]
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
  /** Date de paiement et moyen de paiement, ou null pour revenir à « non payée ». */
  setInvoicePaid(id: string, paidAt: string | null, method?: PaymentMethod | null): Promise<Invoice>
  listInvoiceEvents(invoiceId: string): Promise<InvoiceEvent[]>
  addInvoiceEvent(invoiceId: string, event: NewInvoiceEvent): Promise<InvoiceEvent>

  listExpenses(): Promise<Expense[]>
  listQuoteExpenses(quoteId: string): Promise<Expense[]>
  getExpense(id: string): Promise<Expense | null>
  /** `init.id` facultatif : permet d'envoyer la photo avant (dossier = id de la dépense). */
  createExpense(init: Partial<Expense>): Promise<Expense>
  saveExpense(expense: Expense): Promise<void>
  /** Supprime aussi la photo. Patron, ou personne qui a saisi la dépense (règle en base). */
  deleteExpense(id: string): Promise<void>
  /** Envoie la photo (JPEG) et renvoie son chemin ; à enregistrer ensuite dans la dépense. */
  uploadExpensePhoto(expenseId: string, photo: Blob): Promise<string>
  removeExpensePhoto(path: string): Promise<void>
  /** URL d'affichage (signée, valable une heure) */
  expensePhotoUrl(path: string): Promise<string>

  /** Documents des employés (patron seulement, règle en base), les plus récents d'abord */
  listEmployeeDocuments(employeeId?: string): Promise<EmployeeDocument[]>
  /** Envoie le fichier (PDF ou image, 15 Mo au plus) puis enregistre le document */
  addEmployeeDocument(
    employeeId: string,
    file: Blob & { name?: string },
    meta: Pick<EmployeeDocument, 'kind' | 'title' | 'docDate'>,
  ): Promise<EmployeeDocument>
  /** Supprime le document et son fichier */
  deleteEmployeeDocument(id: string): Promise<void>
  /** Lien d'ouverture (signé, valable 5 minutes) */
  employeeDocumentUrl(path: string): Promise<string>

  listWorkEntries(): Promise<WorkEntry[]>
  listQuoteWorkEntries(quoteId: string): Promise<WorkEntry[]>
  getWorkEntry(id: string): Promise<WorkEntry | null>
  /** Une ligne par employé (saisie d'équipe en une fois) */
  createWorkEntries(entries: Partial<WorkEntry>[]): Promise<WorkEntry[]>
  saveWorkEntry(entry: WorkEntry): Promise<void>
  /** Patron, ou personne qui a saisi les heures (règle en base). */
  deleteWorkEntry(id: string): Promise<void>

  /** Demandes du formulaire du site, les plus récentes d'abord */
  listRequests(): Promise<QuoteRequest[]>
  getRequest(id: string): Promise<QuoteRequest | null>
  /** Demande à l'origine d'un devis, s'il y en a une */
  getQuoteRequest(quoteId: string): Promise<QuoteRequest | null>
  /** Seuls le statut et le devis lié changent (le contenu reste celui envoyé par le client). */
  setRequestStatus(id: string, status: RequestStatus, quoteId?: string | null): Promise<void>
  /** Patron seulement (règle en base). */
  /** Supprime aussi les photos jointes (patron seulement) */
  deleteRequest(id: string): Promise<void>
  /** Lien d'affichage d'une photo jointe à une demande (signé, valable une heure) */
  requestPhotoUrl(path: string): Promise<string>

  /** Liens de formulaire envoyés aux clients, les plus récents d'abord */
  listRequestLinks(): Promise<RequestLink[]>
  createRequestLink(init: { name: string; phone: string; email: string }): Promise<RequestLink>
  /** Retire un lien : le formulaire ne s'ouvre plus */
  deleteRequestLink(id: string): Promise<void>

  /** Import brut (numéro et dates d'origine conservés). Ignore un devis déjà présent. */
  importQuote(quote: Quote, events: QuoteEvent[]): Promise<boolean>
  /** Recale le compteur de numéros après un import. */
  syncCounters(): Promise<void>
  exportAll(): Promise<ExportFileV2>
}
