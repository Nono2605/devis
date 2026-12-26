/**
 * Données dans Supabase (Postgres + RLS). Le format des lignes de la base
 * est converti ici vers les types de l'app ; rien d'autre ne parle à Supabase.
 */
import { cleanInventory, filledItems } from '../lib/inventory'
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
import { formatAddress, postal } from '../lib/address'
import { normalizeSnapshot } from '../lib/invoices'
import { computeTotals } from '../lib/totals'
import { byDocDate, docFileProblem, docMimeType, docPath } from '../lib/employeeDocs'
import { PAYMENT_METHODS, type PaymentMethod } from '../types'
import type {
  Channel,
  Client,
  EventType,
  Expense,
  ExpensePayment,
  WorkEntry,
  EmployeeDocument,
  EmployeeDocKind,
  Invoice,
  InvoiceEvent,
  InvoiceEventType,
  InvoiceKind,
  InvoiceStatus,
  Member,
  NewInvoiceEvent,
  NewQuoteEvent,
  Quote,
  QuoteEvent,
  QuoteSource,
  QuoteStatus,
  QuoteRequest,
  QuoteSummary,
  RequestLink,
  RequestStatus,
  Settings,
} from '../types'
import { DEFAULT_SETTINGS, mergeSettings, quoteDefaults } from './defaults'
import type { ClientEvent, DataStore, ExportFileV2 } from './types'

// --- Lignes telles que renvoyées par la base ---------------------------------

interface ClientRow {
  id: string
  name: string
  phone: string
  email: string
  address: string
  /** absents tant que la migration des adresses n'est pas lancée */
  zip?: string
  city?: string
  country?: string
  notes: string
  created_at: string
  updated_at: string
}

interface LineRow {
  id: string
  position: number
  description: string
  quantity: number | string
  unit: string
  unit_price: number | string
}

interface QuoteRow {
  id: string
  number: string
  client_id: string | null
  status: QuoteStatus
  origin_address: string
  origin_floor: string
  origin_elevator: boolean
  dest_address: string
  dest_floor: string
  dest_elevator: boolean
  origin_zip?: string
  origin_city?: string
  origin_country?: string
  dest_zip?: string
  dest_city?: string
  dest_country?: string
  move_date: string | null
  move_time: string | null
  move_end_time: string | null
  volume: string
  notes: string
  inventory?: unknown
  discount: number | string
  vat_rate: number | string | null
  total: number | string
  valid_until: string | null
  sent_at: string | null
  accepted_at: string | null
  refused_at: string | null
  cancelled_at: string | null
  source: QuoteSource
  no_reminder: boolean
  auto_reminder: boolean
  created_at: string
  updated_at: string
  quote_lines?: LineRow[]
}

interface EventRow {
  id: number
  quote_id: string
  type: EventType
  channel: Channel | null
  message: string | null
  created_at: string
  created_by: string | null
  meta?: { auto?: boolean } | null
}

interface SummaryRow {
  id: string
  number: string
  status: QuoteStatus
  client_id: string | null
  origin_address: string
  dest_address: string
  origin_zip?: string
  origin_city?: string
  origin_country?: string
  dest_zip?: string
  dest_city?: string
  dest_country?: string
  move_date: string | null
  move_time: string | null
  move_end_time: string | null
  total: number | string
  sent_at: string | null
  accepted_at: string | null
  refused_at: string | null
  no_reminder: boolean
  auto_reminder: boolean
  created_at: string
  updated_at: string
  client: { name: string; phone: string; email: string } | null
  quote_events: { type: EventType; created_at: string }[]
}

// (toutes les colonnes : marche aussi avant la migration des adresses structurées)
const SUMMARY_SELECT = '*, client:clients(name, phone, email), quote_events(type, created_at)'

function originOf(r: QuoteRow | SummaryRow) {
  return postal({ address: r.origin_address, zip: r.origin_zip, city: r.origin_city, country: r.origin_country })
}
function destOf(r: QuoteRow | SummaryRow) {
  return postal({ address: r.dest_address, zip: r.dest_zip, city: r.dest_city, country: r.dest_country })
}

/** Colonne inconnue de la base (migration pas encore lancée) */
function missingColumn(e: PostgrestError | null): boolean {
  return !!e && (e.code === 'PGRST204' || e.code === '42703')
}

/** « 09:30:00 » → « 09:30 » */
function hhmm(t: string | null | undefined): string {
  return t ? t.slice(0, 5) : ''
}

// --- Conversions --------------------------------------------------------------

const num = (v: number | string | null | undefined): number => (v === null || v === undefined ? 0 : Number(v))

function toClient(r: ClientRow): Client {
  return {
    id: r.id,
    name: r.name,
    phone: r.phone,
    email: r.email,
    ...postal({ address: r.address, zip: r.zip, city: r.city, country: r.country }),
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

function toQuote(r: QuoteRow): Quote {
  const lines = [...(r.quote_lines ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((l) => ({
      id: l.id,
      description: l.description,
      quantity: num(l.quantity),
      unit: l.unit,
      unitPrice: num(l.unit_price),
    }))
  return {
    id: r.id,
    number: r.number,
    status: r.status,
    clientId: r.client_id,
    origin: { ...originOf(r), floor: r.origin_floor, elevator: r.origin_elevator },
    destination: { ...destOf(r), floor: r.dest_floor, elevator: r.dest_elevator },
    moveDate: r.move_date ?? '',
    moveTime: hhmm(r.move_time),
    moveEndTime: hhmm(r.move_end_time),
    volume: r.volume,
    notes: r.notes,
    lines,
    inventory: cleanInventory(r.inventory),
    discount: num(r.discount),
    vatRate: r.vat_rate === null ? null : num(r.vat_rate),
    validUntil: r.valid_until ?? '',
    sentAt: r.sent_at,
    acceptedAt: r.accepted_at,
    refusedAt: r.refused_at,
    cancelledAt: r.cancelled_at,
    source: r.source,
    noReminder: r.no_reminder ?? false,
    autoReminder: r.auto_reminder ?? false,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

function toEvent(r: EventRow): QuoteEvent {
  return {
    id: String(r.id),
    quoteId: r.quote_id,
    type: r.type,
    at: r.created_at,
    channel: r.channel,
    message: r.message,
    userId: r.created_by,
    auto: r.meta?.auto === true,
  }
}

function toSummary(r: SummaryRow): QuoteSummary {
  const contacts = r.quote_events.filter((e) => e.type === 'sent' || e.type === 'reminder')
  const last = contacts.reduce<string | null>((acc, e) => (!acc || e.created_at > acc ? e.created_at : acc), null)
  return {
    id: r.id,
    number: r.number,
    status: r.status,
    clientId: r.client_id,
    clientName: r.client?.name ?? '',
    clientPhone: r.client?.phone ?? '',
    clientEmail: r.client?.email ?? '',
    originAddress: formatAddress(originOf(r)),
    destAddress: formatAddress(destOf(r)),
    moveDate: r.move_date ?? '',
    moveTime: hhmm(r.move_time),
    moveEndTime: hhmm(r.move_end_time),
    total: num(r.total),
    sentAt: r.sent_at,
    acceptedAt: r.accepted_at,
    refusedAt: r.refused_at,
    noReminder: r.no_reminder ?? false,
    autoReminder: r.auto_reminder ?? false,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    lastContactAt: last,
    reminderCount: contacts.filter((e) => e.type === 'reminder').length,
  }
}

/** Champs du devis pour save_quote (totaux recalculés à chaque sauvegarde). */
function quotePayload(q: Quote) {
  const t = computeTotals(q.lines, q.discount, q.vatRate)
  return {
    id: q.id,
    client_id: q.clientId ?? '',
    status: q.status,
    origin_address: q.origin.address,
    origin_floor: q.origin.floor,
    origin_elevator: q.origin.elevator,
    dest_address: q.destination.address,
    dest_floor: q.destination.floor,
    dest_elevator: q.destination.elevator,
    origin_zip: q.origin.zip ?? '',
    origin_city: q.origin.city ?? '',
    origin_country: q.origin.country || 'CH',
    dest_zip: q.destination.zip ?? '',
    dest_city: q.destination.city ?? '',
    dest_country: q.destination.country || 'CH',
    move_date: q.moveDate,
    move_time: q.moveTime ?? '',
    move_end_time: q.moveEndTime ?? '',
    volume: q.volume,
    notes: q.notes,
    inventory: filledItems(q.inventory ?? []),
    discount: t.discount,
    vat_rate: q.vatRate === null ? '' : q.vatRate,
    total_ht: t.totalHT,
    total_vat: t.totalVAT,
    total: t.total,
    valid_until: q.validUntil,
    sent_at: q.sentAt ?? '',
    accepted_at: q.acceptedAt ?? '',
    refused_at: q.refusedAt ?? '',
    cancelled_at: q.cancelledAt ?? '',
    no_reminder: q.noReminder,
    auto_reminder: q.autoReminder,
    lines: q.lines.map((l) => ({
      id: l.id,
      description: l.description,
      quantity: l.quantity,
      unit: l.unit,
      unit_price: l.unitPrice,
    })),
  }
}

interface InvoiceRow {
  id: string
  kind: InvoiceKind
  number: string | null
  quote_id: string | null
  client_id: string | null
  status: InvoiceStatus
  issue_date: string | null
  due_date: string | null
  paid_at: string | null
  /** absente tant que la migration invoice_payment_method n'est pas passée */
  payment_method?: string | null
  snapshot: unknown
  total: number | string
  qr_reference: string | null
  credit_note_for: string | null
  created_at: string
  updated_at: string
}

interface InvoiceEventRow {
  id: number
  invoice_id: string
  type: InvoiceEventType
  channel: Channel | null
  message: string | null
  created_at: string
  created_by: string | null
}

function toInvoice(r: InvoiceRow): Invoice {
  return {
    id: r.id,
    kind: r.kind,
    number: r.number,
    quoteId: r.quote_id,
    clientId: r.client_id,
    status: r.status,
    issueDate: r.issue_date,
    dueDate: r.due_date,
    paidAt: r.paid_at,
    paymentMethod: PAYMENT_METHODS.some((m) => m.value === r.payment_method) ? (r.payment_method as PaymentMethod) : null,
    snapshot: normalizeSnapshot(r.snapshot),
    total: Number(r.total) || 0,
    qrReference: r.qr_reference,
    creditNoteFor: r.credit_note_for,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

function toInvoiceEvent(r: InvoiceEventRow): InvoiceEvent {
  return {
    id: String(r.id),
    invoiceId: r.invoice_id,
    type: r.type,
    at: r.created_at,
    channel: r.channel,
    message: r.message,
    userId: r.created_by,
  }
}

interface ExpenseRow {
  id: string
  spent_on: string
  amount: number | string
  vat_amount: number | string | null
  supplier: string
  category: string
  payment: ExpensePayment
  reimbursed_at: string | null
  quote_id: string | null
  note: string
  photo_path: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

function toExpense(r: ExpenseRow): Expense {
  return {
    id: r.id,
    date: r.spent_on,
    amount: Number(r.amount),
    vatAmount: r.vat_amount === null ? null : Number(r.vat_amount),
    supplier: r.supplier,
    category: r.category,
    payment: r.payment,
    reimbursedAt: r.reimbursed_at,
    quoteId: r.quote_id,
    note: r.note,
    photoPath: r.photo_path,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

/** Colonnes modifiables d'une dépense */
function expenseColumns(e: Partial<Expense>): Partial<ExpenseRow> {
  const c: Partial<ExpenseRow> = {}
  if (e.date !== undefined) c.spent_on = e.date
  if (e.amount !== undefined) c.amount = e.amount
  if (e.vatAmount !== undefined) c.vat_amount = e.vatAmount
  if (e.supplier !== undefined) c.supplier = e.supplier
  if (e.category !== undefined) c.category = e.category
  if (e.payment !== undefined) c.payment = e.payment
  if (e.reimbursedAt !== undefined) c.reimbursed_at = e.payment && e.payment !== 'personal' ? null : e.reimbursedAt
  if (e.quoteId !== undefined) c.quote_id = e.quoteId
  if (e.note !== undefined) c.note = e.note
  if (e.photoPath !== undefined) c.photo_path = e.photoPath
  return c
}

const RECEIPTS = 'receipts'
const EMPLOYEE_DOCS = 'employee-docs'

interface EmployeeDocRow {
  id: string
  employee_id: string
  kind: EmployeeDocKind
  title: string
  doc_date: string | null
  file_path: string
  file_name: string
  mime_type: string
  size_bytes: number | string
  created_at: string
}

const toEmployeeDoc = (r: EmployeeDocRow): EmployeeDocument => ({
  id: r.id,
  employeeId: r.employee_id,
  kind: r.kind,
  title: r.title,
  docDate: r.doc_date ?? '',
  filePath: r.file_path,
  fileName: r.file_name,
  mimeType: r.mime_type,
  sizeBytes: Number(r.size_bytes) || 0,
  createdAt: r.created_at,
})

/** Table absente (migration employee_documents pas encore lancée) */
const missingDocsTable = (e: PostgrestError) => e.code === '42P01' || e.code === 'PGRST205'
const DOCS_MIGRATION =
  'Documents des employés : lancez d’abord la migration 20270105090000_employee_documents.sql dans Supabase (SQL Editor).'

interface RequestRow {
  id: string
  created_at: string
  updated_at: string
  status: RequestStatus
  name: string
  phone: string
  email: string
  desired_date: string
  data: Record<string, unknown> | null
  quote_id: string | null
  source: string
  photos?: string[] | null
  // devis lié (relation : objet, ou tableau selon le typage)
  quote?: RequestQuoteRow | RequestQuoteRow[] | null
}

type RequestQuoteRow = { number: string; status: QuoteStatus; sent_at: string | null }

function linkedQuote(raw: RequestRow['quote']): QuoteRequest['quote'] {
  const q = Array.isArray(raw) ? raw[0] : raw
  return q ? { number: q.number, status: q.status, sentAt: q.sent_at } : null
}

function toRequest(r: RequestRow): QuoteRequest {
  const data: Record<string, string> = {}
  for (const [k, v] of Object.entries(r.data ?? {})) if (typeof v === 'string' && v) data[k] = v
  return {
    id: r.id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    // devis supprimé avant le trigger « quotes_reopen_request » : la demande est de nouveau à traiter
    status: r.status === 'devis' && !r.quote_id ? 'nouvelle' : r.status,
    name: r.name,
    phone: r.phone,
    email: r.email,
    desiredDate: r.desired_date,
    data,
    quoteId: r.quote_id,
    quote: linkedQuote(r.quote),
    source: r.source,
    photos: Array.isArray(r.photos) ? r.photos.filter((p): p is string => typeof p === 'string') : [],
  }
}

interface LinkRow {
  id: string
  token: string
  created_at: string
  name: string
  phone: string
  email: string
  expires_at: string
  used_at: string | null
  request_id: string | null
}
const toLink = (r: LinkRow): RequestLink => ({
  id: r.id,
  token: r.token,
  createdAt: r.created_at,
  name: r.name,
  phone: r.phone,
  email: r.email,
  expiresAt: r.expires_at,
  usedAt: r.used_at,
  requestId: r.request_id,
})
const LINK_COLUMNS = 'id, token, created_at, name, phone, email, expires_at, used_at, request_id'

// « * » : la colonne photos n'existe qu'après la migration 20270106090000_request_photos.sql
const REQUEST_COLUMNS = '*, quote:quotes(number, status, sent_at)'
const REQUEST_PHOTOS = 'request-photos'

interface WorkRow {
  id: string
  work_date: string
  employee_id: string
  employee_name: string
  start_time: string
  end_time: string
  break_minutes: number
  quote_id: string | null
  note: string
  created_by: string | null
  created_at: string
  updated_at: string
}

function toWork(r: WorkRow): WorkEntry {
  return {
    id: r.id,
    date: r.work_date,
    employeeId: r.employee_id,
    employeeName: r.employee_name,
    start: hhmm(r.start_time),
    end: hhmm(r.end_time),
    breakMinutes: r.break_minutes,
    quoteId: r.quote_id,
    note: r.note,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

function workColumns(e: Partial<WorkEntry>): Partial<WorkRow> {
  const c: Partial<WorkRow> = {}
  if (e.date !== undefined) c.work_date = e.date
  if (e.employeeId !== undefined) c.employee_id = e.employeeId
  if (e.employeeName !== undefined) c.employee_name = e.employeeName
  if (e.start !== undefined) c.start_time = e.start
  if (e.end !== undefined) c.end_time = e.end
  if (e.breakMinutes !== undefined) c.break_minutes = Math.round(e.breakMinutes)
  if (e.quoteId !== undefined) c.quote_id = e.quoteId
  if (e.note !== undefined) c.note = e.note
  return c
}

/** Erreurs des heures : contraintes de la base en français */
function failWork(error: PostgrestError, context: string): never {
  // trigger work_entries_no_duplicate : message déjà rédigé pour l'utilisateur
  if (error.code === '23505' && error.message.startsWith('Heures déjà saisies')) throw new DataError(error.message)
  if (error.code === '23514') {
    if (error.message.includes('work_entries_break')) throw new DataError(`${context} : la pause est plus longue que la journée.`)
    throw new DataError(`${context} : la fin doit être après le début.`)
  }
  fail(error, context)
}

// --- Erreurs ------------------------------------------------------------------

export class DataError extends Error {}

function fail(error: PostgrestError | Error, context: string): never {
  const code = 'code' in error ? error.code : ''
  if (code === '42501' || code === 'PGRST301') throw new DataError(`${context} : accès refusé.`)
  if (error.message?.includes('Failed to fetch')) throw new DataError(`${context} : pas de connexion internet.`)
  throw new DataError(`${context} : ${error.message}`)
}

/** Erreurs des factures : les règles en base renvoient un message en français, on l'affiche tel quel. */
function failInvoice(error: PostgrestError, context: string): never {
  if (error.code === '42501' && !/row-level security|permission denied/i.test(error.message))
    throw new DataError(error.message)
  fail(error, context)
}

function must<T>(res: { data: T | null; error: PostgrestError | null }, context: string): T {
  if (res.error) fail(res.error, context)
  if (res.data === null) throw new DataError(`${context} : aucune donnée.`)
  return res.data
}

/** Retire les caractères qui ont un sens dans les filtres PostgREST. */
function cleanSearch(s: string): string {
  return s.replace(/[,()"\\%*]/g, ' ').trim()
}

// --- Implémentation -------------------------------------------------------------

export function createSupabaseStore(sb: SupabaseClient): DataStore {
  const store: DataStore = {
    mode: 'supabase',

    async listQuotes() {
      const rows = must(
        await sb
          .from('quotes')
          .select(SUMMARY_SELECT)
          .in('quote_events.type', ['sent', 'reminder'])
          .order('updated_at', { ascending: false })
          .limit(2000),
        'Chargement des devis',
      ) as unknown as SummaryRow[]
      return rows.map(toSummary)
    },

    async listClientQuotes(clientId) {
      const rows = must(
        await sb
          .from('quotes')
          .select(SUMMARY_SELECT)
          .eq('client_id', clientId)
          .in('quote_events.type', ['sent', 'reminder'])
          .order('updated_at', { ascending: false }),
        'Chargement des devis du client',
      ) as unknown as SummaryRow[]
      return rows.map(toSummary)
    },

    async getQuote(id) {
      const res = await sb.from('quotes').select('*, quote_lines(*)').eq('id', id).maybeSingle()
      if (res.error) fail(res.error, 'Chargement du devis')
      return res.data ? toQuote(res.data as QuoteRow) : null
    },

    async createQuote(init) {
      const settings = await store.getSettings()
      const d = quoteDefaults(settings)
      const row = must(
        await sb
          .rpc('create_quote', {
            p: { client_id: init?.clientId ?? '', vat_rate: d.vatRate ?? '', valid_until: d.validUntil },
          })
          .single(),
        'Création du devis',
      ) as QuoteRow
      return toQuote(row)
    },

    async saveQuote(quote) {
      const res = await sb.rpc('save_quote', { p: quotePayload(quote) })
      if (res.error) {
        if (/^Devis (verrouillé|facturé)/.test(res.error.message)) throw new DataError(res.error.message)
        fail(res.error, 'Enregistrement du devis')
      }
    },

    async deleteQuote(id) {
      const res = await sb.from('quotes').delete().eq('id', id).select('id')
      // facture liée (clé étrangère « restrict ») : le devis reste avec elle
      if (res.error?.code === '23503') throw new DataError('Ce devis a une facture : il est gardé avec elle (factures conservées 10 ans).')
      const rows = must(res, 'Suppression du devis')
      if (rows.length === 0) throw new DataError('Seul un brouillon jamais envoyé ou un devis annulé peut être supprimé.')
    },

    async listEvents(quoteId) {
      const rows = must(
        await sb.from('quote_events').select('*').eq('quote_id', quoteId).order('created_at').order('id'),
        'Chargement de l’historique',
      ) as EventRow[]
      return rows.map(toEvent)
    },

    async listClientEvents(clientId) {
      const rows = must(
        await sb
          .from('quote_events')
          .select('*, quotes!inner(number, client_id)')
          .eq('quotes.client_id', clientId)
          .order('created_at', { ascending: false })
          .limit(500),
        'Chargement de l’historique du client',
      ) as (EventRow & { quotes: { number: string } })[]
      return rows.map((r): ClientEvent => ({ ...toEvent(r), quoteNumber: r.quotes.number }))
    },

    async addEvent(quoteId, event: NewQuoteEvent) {
      const row = must(
        await sb
          .from('quote_events')
          .insert({ quote_id: quoteId, type: event.type, channel: event.channel ?? null, message: event.message ?? null })
          .select()
          .single(),
        'Enregistrement dans l’historique',
      ) as EventRow
      return toEvent(row)
    },

    async listClients(search = '') {
      let query = sb.from('clients').select('*').order('name')
      const q = cleanSearch(search)
      if (q) {
        const digits = q.replace(/\D/g, '')
        const filters = [`name.ilike.%${q}%`, `email.ilike.%${q}%`]
        if (digits.length >= 3) filters.push(`phone_digits.like.%${digits}%`)
        query = query.or(filters.join(',')).limit(50)
      } else {
        query = query.limit(2000)
      }
      return (must(await query, 'Chargement des clients') as ClientRow[]).map(toClient)
    },

    async getClient(id) {
      const res = await sb.from('clients').select('*').eq('id', id).maybeSingle()
      if (res.error) fail(res.error, 'Chargement du client')
      return res.data ? toClient(res.data as ClientRow) : null
    },

    async createClient(data) {
      const base = {
        ...(data.id ? { id: data.id } : {}),
        name: data.name ?? '',
        phone: data.phone ?? '',
        email: data.email ?? '',
        address: data.address ?? '',
        notes: data.notes ?? '',
        ...(data.createdAt ? { created_at: data.createdAt } : {}),
      }
      const place = { zip: data.zip ?? '', city: data.city ?? '', country: data.country || 'CH' }
      let res = await sb.from('clients').insert({ ...base, ...place }).select().single()
      // base pas encore mise à jour (colonnes NPA, ville, pays absentes) : sans elles
      if (missingColumn(res.error)) res = await sb.from('clients').insert(base).select().single()
      return toClient(must(res, 'Création du client') as ClientRow)
    },

    async updateClient(c) {
      const base = { name: c.name, phone: c.phone, email: c.email, address: c.address, notes: c.notes }
      let res = await sb
        .from('clients')
        .update({ ...base, zip: c.zip ?? '', city: c.city ?? '', country: c.country || 'CH' })
        .eq('id', c.id)
      if (missingColumn(res.error)) res = await sb.from('clients').update(base).eq('id', c.id)
      if (res.error) fail(res.error, 'Enregistrement du client')
    },

    async listMembers() {
      const rows = must(await sb.from('members').select('user_id, role, name'), 'Chargement des membres') as {
        user_id: string
        role: Member['role']
        name: string
      }[]
      return rows.map((r) => ({ userId: r.user_id, role: r.role, name: r.name }))
    },

    async getSettings() {
      const res = await sb.from('settings').select('data').eq('id', 1).maybeSingle()
      if (res.error) fail(res.error, 'Chargement des paramètres')
      return res.data ? mergeSettings((res.data as { data: unknown }).data) : DEFAULT_SETTINGS
    },

    async saveSettings(settings: Settings) {
      const rows = must(
        await sb.from('settings').update({ data: settings }).eq('id', 1).select('id'),
        'Enregistrement des paramètres',
      )
      if (rows.length === 0) throw new DataError('Seul le patron (rôle owner) peut modifier les paramètres.')
    },

    async importQuote(quote, events) {
      const existing = must(
        await sb.from('quotes').select('id').or(`id.eq.${quote.id},number.eq.${cleanSearch(quote.number)}`),
        'Import',
      )
      if (existing.length > 0) return false
      const p = quotePayload(quote)
      const ins = await sb.from('quotes').insert({
        id: quote.id,
        number: quote.number,
        status: 'brouillon',
        source: quote.source,
        created_at: quote.createdAt,
      })
      if (ins.error) fail(ins.error, `Import du devis ${quote.number}`)
      const saved = await sb.rpc('save_quote', { p })
      if (saved.error) fail(saved.error, `Import du devis ${quote.number}`)
      if (events.length) {
        const ev = await sb.from('quote_events').insert(
          events.map((e) => ({
            quote_id: quote.id,
            type: e.type,
            channel: e.channel ?? null,
            message: e.message ?? null,
            created_at: e.at,
            meta: { imported: true },
          })),
        )
        if (ev.error) fail(ev.error, `Import de l’historique du devis ${quote.number}`)
      }
      return true
    },

    async listInvoices() {
      const rows = must(
        await sb.from('invoices').select('*').order('created_at', { ascending: false }).limit(5000),
        'Chargement des factures',
      ) as InvoiceRow[]
      return rows.map(toInvoice)
    },

    async listClientInvoices(clientId) {
      const rows = must(
        await sb.from('invoices').select('*').eq('client_id', clientId).order('created_at', { ascending: false }),
        'Chargement des factures du client',
      ) as InvoiceRow[]
      return rows.map(toInvoice)
    },

    async listQuoteInvoices(quoteId) {
      const rows = must(
        await sb.from('invoices').select('*').eq('quote_id', quoteId).order('created_at'),
        'Chargement des factures du devis',
      ) as InvoiceRow[]
      return rows.map(toInvoice)
    },

    async getInvoice(id) {
      const res = await sb.from('invoices').select('*').eq('id', id).maybeSingle()
      if (res.error) fail(res.error, 'Chargement de la facture')
      return res.data ? toInvoice(res.data as InvoiceRow) : null
    },

    async createInvoice(init) {
      const res = await sb
        .from('invoices')
        .insert({
          kind: init.kind,
          quote_id: init.quoteId,
          client_id: init.clientId,
          credit_note_for: init.creditNoteFor,
          snapshot: init.snapshot,
          total: init.snapshot.totals.total,
        })
        .select()
        .single()
      if (res.error) failInvoice(res.error, 'Création de la facture')
      const inv = toInvoice(res.data as InvoiceRow)
      await store.addInvoiceEvent(inv.id, { type: 'created' })
      return inv
    },

    async saveInvoiceDraft(inv) {
      const res = await sb
        .from('invoices')
        .update({ client_id: inv.clientId, snapshot: inv.snapshot, total: inv.snapshot.totals.total })
        .eq('id', inv.id)
        .select('id')
      if (res.error) failInvoice(res.error, 'Enregistrement de la facture')
      if (!res.data?.length) throw new DataError('Facture introuvable.')
    },

    async deleteInvoiceDraft(id) {
      const res = await sb.from('invoices').delete().eq('id', id).select('id')
      if (res.error) failInvoice(res.error, 'Suppression de la facture')
      if (!res.data?.length) throw new DataError('Seul un brouillon peut être supprimé.')
    },

    async issueInvoice(id, snapshot, issueDate, dueDate) {
      const res = await sb
        .rpc('issue_invoice', { p_id: id, p_snapshot: snapshot, p_issue_date: issueDate, p_due_date: dueDate })
        .single()
      if (res.error) failInvoice(res.error, 'Émission de la facture')
      return toInvoice(res.data as InvoiceRow)
    },

    async setInvoicePaid(id, paidAt, method = null) {
      if (paidAt && !method) throw new Error('Indiquez le moyen de paiement.')
      const res = await sb.rpc('set_invoice_paid', { p_id: id, p_paid_at: paidAt, p_method: paidAt ? method : null }).single()
      if (res.error) failInvoice(res.error, 'Mise à jour du paiement')
      return toInvoice(res.data as InvoiceRow)
    },

    async listInvoiceEvents(invoiceId) {
      const rows = must(
        await sb.from('invoice_events').select('*').eq('invoice_id', invoiceId).order('created_at').order('id'),
        'Chargement de l’historique',
      ) as InvoiceEventRow[]
      return rows.map(toInvoiceEvent)
    },

    async addInvoiceEvent(invoiceId, event: NewInvoiceEvent) {
      const row = must(
        await sb
          .from('invoice_events')
          .insert({ invoice_id: invoiceId, type: event.type, channel: event.channel ?? null, message: event.message ?? null })
          .select()
          .single(),
        'Enregistrement dans l’historique',
      ) as InvoiceEventRow
      return toInvoiceEvent(row)
    },

    async listExpenses() {
      const rows = must(
        await sb.from('expenses').select('*').order('spent_on', { ascending: false }).order('created_at', { ascending: false }).limit(10000),
        'Chargement des dépenses',
      ) as ExpenseRow[]
      return rows.map(toExpense)
    },

    async listQuoteExpenses(quoteId) {
      const rows = must(
        await sb.from('expenses').select('*').eq('quote_id', quoteId).order('spent_on', { ascending: false }),
        'Chargement des dépenses du devis',
      ) as ExpenseRow[]
      return rows.map(toExpense)
    },

    async getExpense(id) {
      const res = await sb.from('expenses').select('*').eq('id', id).maybeSingle()
      if (res.error) fail(res.error, 'Chargement de la dépense')
      return res.data ? toExpense(res.data as ExpenseRow) : null
    },

    async createExpense(init) {
      const row = must(
        await sb
          .from('expenses')
          .insert({ ...(init.id ? { id: init.id } : {}), ...expenseColumns(init) })
          .select()
          .single(),
        'Enregistrement de la dépense',
      ) as ExpenseRow
      return toExpense(row)
    },

    async saveExpense(e) {
      must(
        await sb.from('expenses').update(expenseColumns(e)).eq('id', e.id).select('id').single(),
        'Enregistrement de la dépense',
      )
    },

    async deleteExpense(id) {
      const res = await sb.from('expenses').delete().eq('id', id).select('photo_path')
      if (res.error) fail(res.error, 'Suppression de la dépense')
      const rows = (res.data ?? []) as { photo_path: string | null }[]
      if (rows.length === 0) throw new DataError('Suppression refusée : seuls le patron et la personne qui a saisi la dépense peuvent la supprimer.')
      const path = rows[0]?.photo_path
      if (path) await sb.storage.from(RECEIPTS).remove([path])
    },

    async uploadExpensePhoto(expenseId, photo) {
      const path = `${expenseId}/${Date.now().toString(36)}.jpg`
      const res = await sb.storage.from(RECEIPTS).upload(path, photo, { contentType: 'image/jpeg', upsert: false })
      if (res.error) fail(res.error, 'Envoi de la photo')
      return path
    },

    async removeExpensePhoto(path) {
      const res = await sb.storage.from(RECEIPTS).remove([path])
      if (res.error) fail(res.error, 'Suppression de la photo')
    },

    async expensePhotoUrl(path) {
      const res = await sb.storage.from(RECEIPTS).createSignedUrl(path, 3600)
      if (res.error) fail(res.error, 'Affichage de la photo')
      return res.data.signedUrl
    },

    async listEmployeeDocuments(employeeId) {
      let q = sb.from('employee_documents').select('*').order('created_at', { ascending: false }).limit(5000)
      if (employeeId) q = q.eq('employee_id', employeeId)
      const res = await q
      if (res.error) {
        if (missingDocsTable(res.error)) throw new DataError(DOCS_MIGRATION)
        fail(res.error, 'Chargement des documents')
      }
      return ((res.data ?? []) as EmployeeDocRow[]).map(toEmployeeDoc).sort(byDocDate)
    },

    async addEmployeeDocument(employeeId, file, meta) {
      const problem = docFileProblem(file)
      if (problem) throw new DataError(problem)
      const id = crypto.randomUUID()
      const name = file.name || 'document'
      const mimeType = docMimeType(file)
      const path = docPath(employeeId, id, name)
      const up = await sb.storage.from(EMPLOYEE_DOCS).upload(path, file, { contentType: mimeType, upsert: false })
      if (up.error) {
        if (/bucket not found/i.test(up.error.message)) throw new DataError(DOCS_MIGRATION)
        if (/row-level security|unauthorized|403/i.test(up.error.message))
          throw new DataError('Envoi du document refusé : réservé au patron.')
        fail(up.error, 'Envoi du document')
      }
      const res = await sb
        .from('employee_documents')
        .insert({
          id,
          employee_id: employeeId,
          kind: meta.kind,
          title: meta.title.trim() || name,
          doc_date: meta.docDate || null,
          file_path: path,
          file_name: name,
          mime_type: mimeType,
          size_bytes: file.size,
        })
        .select()
        .single()
      if (res.error) {
        // fichier envoyé mais document non enregistré : on retire le fichier
        await sb.storage.from(EMPLOYEE_DOCS).remove([path])
        if (missingDocsTable(res.error)) throw new DataError(DOCS_MIGRATION)
        fail(res.error, 'Enregistrement du document')
      }
      return toEmployeeDoc(res.data as EmployeeDocRow)
    },

    async deleteEmployeeDocument(id) {
      const res = await sb.from('employee_documents').delete().eq('id', id).select('file_path')
      if (res.error) fail(res.error, 'Suppression du document')
      const rows = (res.data ?? []) as { file_path: string }[]
      if (rows.length === 0) throw new DataError('Suppression refusée : réservée au patron.')
      // fichier : un échec laisse seulement un fichier orphelin, invisible dans l'app
      await sb.storage.from(EMPLOYEE_DOCS).remove(rows.map((r) => r.file_path))
    },

    async employeeDocumentUrl(path) {
      const res = await sb.storage.from(EMPLOYEE_DOCS).createSignedUrl(path, 300)
      if (res.error) fail(res.error, 'Ouverture du document')
      return res.data.signedUrl
    },

    async listWorkEntries() {
      const rows = must(
        await sb.from('work_entries').select('*').order('work_date', { ascending: false }).order('start_time').limit(20000),
        'Chargement des heures',
      ) as WorkRow[]
      return rows.map(toWork)
    },

    async listQuoteWorkEntries(quoteId) {
      const rows = must(
        await sb.from('work_entries').select('*').eq('quote_id', quoteId).order('work_date').order('start_time'),
        'Chargement des heures du devis',
      ) as WorkRow[]
      return rows.map(toWork)
    },

    async getWorkEntry(id) {
      const res = await sb.from('work_entries').select('*').eq('id', id).maybeSingle()
      if (res.error) fail(res.error, 'Chargement des heures')
      return res.data ? toWork(res.data as WorkRow) : null
    },

    async createWorkEntries(entries) {
      if (entries.length === 0) return []
      const res = await sb.from('work_entries').insert(entries.map(workColumns)).select()
      if (res.error) failWork(res.error, 'Enregistrement des heures')
      return ((res.data ?? []) as WorkRow[]).map(toWork)
    },

    async saveWorkEntry(e) {
      const res = await sb.from('work_entries').update(workColumns(e)).eq('id', e.id).select('id')
      if (res.error) failWork(res.error, 'Enregistrement des heures')
      if ((res.data ?? []).length === 0)
        throw new DataError('Modification refusée : seuls le patron et la personne qui a saisi ces heures peuvent les modifier.')
    },

    async deleteWorkEntry(id) {
      const res = await sb.from('work_entries').delete().eq('id', id).select('id')
      if (res.error) fail(res.error, 'Suppression des heures')
      if ((res.data ?? []).length === 0)
        throw new DataError('Suppression refusée : seuls le patron et la personne qui a saisi ces heures peuvent les supprimer.')
    },

    async listRequests() {
      const res = await sb.from('quote_requests').select(REQUEST_COLUMNS).order('created_at', { ascending: false }).limit(500)
      return (must(res, 'Chargement des demandes') as unknown as RequestRow[]).map(toRequest)
    },

    async getRequest(id) {
      const res = await sb.from('quote_requests').select(REQUEST_COLUMNS).eq('id', id).maybeSingle()
      if (res.error) fail(res.error, 'Chargement de la demande')
      return res.data ? toRequest(res.data as unknown as RequestRow) : null
    },

    async getQuoteRequest(quoteId) {
      const res = await sb.from('quote_requests').select(REQUEST_COLUMNS).eq('quote_id', quoteId).limit(1).maybeSingle()
      if (res.error) fail(res.error, 'Chargement de la demande')
      return res.data ? toRequest(res.data as unknown as RequestRow) : null
    },

    async setRequestStatus(id, status, quoteId) {
      const patch: { status: RequestStatus; quote_id?: string | null } = { status }
      if (quoteId !== undefined) patch.quote_id = quoteId
      const res = await sb.from('quote_requests').update(patch).eq('id', id).select('id')
      if (res.error) fail(res.error, 'Mise à jour de la demande')
      if ((res.data ?? []).length === 0) throw new DataError('Demande introuvable.')
    },

    async listRequestLinks() {
      const res = await sb.from('request_links').select(LINK_COLUMNS).order('created_at', { ascending: false }).limit(200)
      return (must(res, 'Chargement des liens') as LinkRow[]).map(toLink)
    },

    async createRequestLink(init) {
      const res = await sb
        .from('request_links')
        .insert({ name: init.name.trim(), phone: init.phone.trim(), email: init.email.trim() })
        .select(LINK_COLUMNS)
        .single()
      return toLink(must(res, 'Création du lien') as LinkRow)
    },

    async deleteRequestLink(id) {
      const res = await sb.from('request_links').delete().eq('id', id)
      if (res.error) fail(res.error, 'Suppression du lien')
    },

    async deleteRequest(id) {
      const res = await sb.from('quote_requests').delete().eq('id', id).select('*')
      if (res.error) fail(res.error, 'Suppression de la demande')
      const rows = (res.data ?? []) as { photos?: string[] | null }[]
      if (rows.length === 0) throw new DataError('Suppression refusée : seul le patron peut supprimer une demande.')
      // photos : un échec laisse seulement des fichiers orphelins, invisibles dans l'app
      const photos = rows.flatMap((r) => r.photos ?? [])
      if (photos.length) await sb.storage.from(REQUEST_PHOTOS).remove(photos)
    },

    async requestPhotoUrl(path) {
      const res = await sb.storage.from(REQUEST_PHOTOS).createSignedUrl(path, 3600)
      if (res.error) fail(res.error, 'Affichage de la photo')
      return res.data.signedUrl
    },

    async syncCounters() {
      const res = await sb.rpc('sync_quote_counter')
      if (res.error) fail(res.error, 'Mise à jour de la numérotation')
    },

    async exportAll(): Promise<ExportFileV2> {
      const [settings, clients, quotes, events, invoices, invoiceEvents, expenses, workEntries] = await Promise.all([
        store.getSettings(),
        store.listClients(),
        sb.from('quotes').select('*, quote_lines(*)').order('created_at').limit(10000),
        sb.from('quote_events').select('*').order('created_at').limit(50000),
        sb.from('invoices').select('*').order('created_at').limit(10000),
        sb.from('invoice_events').select('*').order('created_at').limit(50000),
        store.listExpenses(),
        store.listWorkEntries(),
      ])
      return {
        app: 'devis-ginier',
        version: 2,
        exportedAt: new Date().toISOString(),
        settings,
        clients,
        quotes: (must(quotes, 'Export des devis') as QuoteRow[]).map(toQuote),
        events: (must(events, 'Export de l’historique') as EventRow[]).map(toEvent),
        invoices: (must(invoices, 'Export des factures') as InvoiceRow[]).map(toInvoice),
        invoiceEvents: (must(invoiceEvents, 'Export de l’historique des factures') as InvoiceEventRow[]).map(toInvoiceEvent),
        expenses,
        workEntries,
      }
    },
  }
  return store
}
