import type { Totals } from './lib/totals'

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
  /** Adresse de facturation : rue et numéro */
  address: string
  zip: string
  city: string
  /** Code ISO, CH par défaut */
  country: string
  notes: string
  createdAt: string
  updatedAt: string
}

/** Demande de devis reçue depuis le formulaire du site */
export type RequestStatus = 'nouvelle' | 'devis' | 'sans_suite'

export interface QuoteRequest {
  id: string
  createdAt: string
  updatedAt: string
  status: RequestStatus
  name: string
  phone: string
  email: string
  desiredDate: string
  /** Tous les champs envoyés par le formulaire (nom du champ → texte) */
  data: Record<string, string>
  /** Devis créé à partir de la demande */
  quoteId: string | null
  /** Ce devis (numéro, statut, envoi), s'il existe encore */
  quote?: { number: string; status: QuoteStatus; sentAt: string | null } | null
  source: string
  /** Photos jointes par le client (formulaire par lien) : chemins dans le stockage privé, vide sinon */
  photos: string[]
}

/** Lien de formulaire envoyé à un client (hors site) : une personne, une fois, 30 jours. */
export interface RequestLink {
  id: string
  token: string
  createdAt: string
  name: string
  phone: string
  email: string
  expiresAt: string
  usedAt: string | null
  /** Demande créée quand le client a rempli le formulaire */
  requestId: string | null
}

export interface Place {
  /** Rue et numéro */
  address: string
  zip: string
  city: string
  /** Code ISO, CH par défaut */
  country: string
  floor: string
  elevator: boolean
}

/** Objet de l'inventaire d'un déménagement (dimensions en cm, texte libre : « 200 », « env. 80 ») */
export interface InventoryItem {
  id: string
  name: string
  quantity: number
  length: string
  width: string
  height: string
  description: string
  fragile: boolean
  /** À démonter / remonter */
  dismantle: boolean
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
  /** Heure du rendez-vous « HH:MM » ou '' (le planning compte alors 08:00) */
  moveTime: string
  /** Ancienne « fin prévue » (plus saisie : la durée vient des lignes en heures du devis). Gardée pour les données existantes. */
  moveEndTime: string
  volume: string
  notes: string
  lines: QuoteLine[]
  /** Inventaire des objets (facultatif) ; en annexe du PDF s'il n'est pas vide */
  inventory: InventoryItem[]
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
  moveTime: string
  moveEndTime: string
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

export interface CartonSize {
  /** Taille courte, choisie dans Réglages : « S », « XL », « Penderie »… (sert aussi de nom de champ du formulaire) */
  size: string
  /** « Petit », « Moyen »… */
  name: string
  /** « 40 × 30 × 30 cm » */
  dims: string
  /** Pour quoi : « livres, vaisselle » */
  use: string
  /** Prix d'un carton (CHF), repris dans le devis */
  price: number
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
  /** Cartons proposés au client (formulaire) et ajoutés au devis : tailles S, M, L */
  cartons: CartonSize[]
  messages: {
    send: string
    reminder: string
    /** Envoi d'une facture */
    invoice: string
    /** Rappel de paiement */
    paymentReminder: string
  }
  /** Compte et créancier pour la QR-facture */
  bank: BankSettings
  /** Délai de paiement des factures, en jours */
  paymentDays: number
  /** Texte en bas des factures (remerciements, modalités…) */
  invoiceFooter: string
  /** Relance automatique par e-mail (Edge Function « reminders ») */
  autoReminder: { enabled: boolean }
  /** Catégories proposées pour les dépenses */
  expenseCategories: string[]
  /** Équipe : personnes dont on saisit les heures (sans compte nécessaire) */
  employees: Employee[]
}

export interface Employee {
  id: string
  name: string
  /** Un employé parti reste dans l'historique mais n'est plus proposé */
  active: boolean
  /** Mobile, pour lui envoyer le rendez-vous sur WhatsApp (facultatif) */
  phone?: string
  email?: string
  /** Fonction (ex. déménageur, chauffeur), facultative */
  role?: string
  /** Date d'entrée (yyyy-mm-dd), facultative */
  startDate?: string
}

/** Type de document d'un employé */
export type EmployeeDocKind = 'contrat' | 'assurance' | 'salaire' | 'autre'
export const EMPLOYEE_DOC_KINDS: { value: EmployeeDocKind; label: string }[] = [
  { value: 'contrat', label: 'Contrat' },
  { value: 'assurance', label: 'Assurance' },
  { value: 'salaire', label: 'Fiche de salaire' },
  { value: 'autre', label: 'Autre' },
]
export const employeeDocKindLabel = (k: EmployeeDocKind) => EMPLOYEE_DOC_KINDS.find((x) => x.value === k)?.label ?? 'Autre'

/** Document joint à un employé (fichier dans le stockage privé, patron seulement) */
export interface EmployeeDocument {
  id: string
  employeeId: string
  kind: EmployeeDocKind
  title: string
  /** Date du document (ex. mois de la fiche de salaire), yyyy-mm-dd ou vide */
  docDate: string
  filePath: string
  fileName: string
  mimeType: string
  sizeBytes: number
  createdAt: string
}

/** Coordonnées bancaires du créancier (bulletin QR). Adresse structurée, exigée par la norme. */
export interface BankSettings {
  /** IBAN ou QR-IBAN (espaces acceptés) */
  iban: string
  /** Titulaire du compte (nom du créancier) */
  holder: string
  street: string
  buildingNumber: string
  zip: string
  city: string
  /** Code pays ISO, « CH » par défaut */
  country: string
}

// ------------------------------------------------------------------ Factures (phase 3)

export type InvoiceKind = 'invoice' | 'credit_note'
export type InvoiceStatus = 'draft' | 'issued' | 'paid' | 'cancelled'

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: 'Brouillon',
  issued: 'Émise',
  paid: 'Payée',
  cancelled: 'Annulée',
}

/** Client tel qu'il figure sur la facture (copié à la création, figé à l'émission). */
export interface InvoiceClient {
  name: string
  /** Rue et numéro (texte libre complet sur les factures d'avant les adresses structurées) */
  address: string
  zip: string
  city: string
  country: string
  phone: string
  email: string
}

/**
 * Contenu de la facture. Modifiable tant que c'est un brouillon ;
 * à l'émission, l'entreprise, la banque et le client sont recopiés et tout est figé.
 */
export interface InvoiceSnapshot {
  /** Objet, par ex. « Déménagement du 14.01.2027 » */
  subject: string
  lines: QuoteLine[]
  discount: number
  vatRate: number | null
  notes: string
  client: InvoiceClient
  company: Settings['company']
  bank: BankSettings
  footer: string
  totals: Totals
  quoteNumber: string | null
  /** Avoir : numéro de la facture annulée */
  creditedNumber: string | null
}

export interface Invoice {
  id: string
  kind: InvoiceKind
  /** null tant que c'est un brouillon */
  number: string | null
  quoteId: string | null
  clientId: string | null
  status: InvoiceStatus
  issueDate: string | null // yyyy-mm-dd
  dueDate: string | null
  paidAt: string | null
  /** Comment la facture a été payée (null : pas payée, ou payée avant cette information) */
  paymentMethod: PaymentMethod | null
  snapshot: InvoiceSnapshot
  total: number
  qrReference: string | null
  /** Avoir : facture corrigée */
  creditNoteFor: string | null
  createdAt: string
  updatedAt: string
}

/** Moyen de paiement d'une facture (cash ou TWINT quand le client paie sur place) */
export type PaymentMethod = 'virement' | 'cash' | 'twint' | 'carte' | 'autre'

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'virement', label: 'Virement' },
  { value: 'cash', label: 'Cash' },
  { value: 'twint', label: 'TWINT' },
  { value: 'carte', label: 'Carte' },
  { value: 'autre', label: 'Autre' },
]

export const paymentMethodLabel = (m: PaymentMethod | null | undefined) => PAYMENT_METHODS.find((x) => x.value === m)?.label ?? ''

export type InvoiceEventType = 'created' | 'issued' | 'sent' | 'payment_reminder' | 'paid' | 'unpaid' | 'cancelled' | 'note'

export interface InvoiceEvent {
  id: string
  invoiceId: string
  type: InvoiceEventType
  at: string
  channel?: Channel | null
  message?: string | null
  userId?: string | null
}

export type NewInvoiceEvent = Pick<InvoiceEvent, 'type'> & Partial<Pick<InvoiceEvent, 'channel' | 'message'>>

/** Mode de paiement d'une dépense */
export type ExpensePayment = 'card' | 'cash' | 'transfer' | 'personal'

export const EXPENSE_PAYMENT_LABELS: Record<ExpensePayment, string> = {
  card: 'Carte de l’entreprise',
  cash: 'Espèces',
  transfer: 'Virement / facture',
  personal: 'Payé de ma poche',
}

/** Dépense (ticket, justificatif). Montant TTC au centime, sans arrondi à 0.05. */
export interface Expense {
  id: string
  date: string // yyyy-mm-dd
  amount: number
  /** TVA indiquée sur le ticket (facultative) */
  vatAmount: number | null
  supplier: string
  category: string
  payment: ExpensePayment
  /** Payé de sa poche : date du remboursement */
  reimbursedAt: string | null
  /** Déménagement concerné (facultatif) */
  quoteId: string | null
  note: string
  /** Chemin de la photo dans le stockage « receipts » */
  photoPath: string | null
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

/** Heures de travail d'un employé (une journée ou une intervention). Heures « HH:MM ». */
export interface WorkEntry {
  id: string
  date: string // yyyy-mm-dd
  employeeId: string
  /** Nom au moment de la saisie (reste lisible si l'employé est renommé ou retiré) */
  employeeName: string
  start: string
  end: string
  breakMinutes: number
  /** Déménagement concerné (facultatif) */
  quoteId: string | null
  note: string
  createdBy: string | null
  createdAt: string
  updatedAt: string
}
