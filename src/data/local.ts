/**
 * Mode démo : données dans le stockage local du navigateur (cet appareil seulement).
 * Utilisé en développement quand Supabase n'est pas configuré.
 */
import { formatAddress, postal } from '../lib/address'
import { uid } from '../lib/id'
import { byDateDesc, duplicateWork, entryProblem } from '../lib/hours'
import { byDocDate, docFileProblem, docMimeType, docPath } from '../lib/employeeDocs'
import { invoiceReference, quoteLockInvoice, invoicesBlockingReopen } from '../lib/invoices'
import { nextNumber, nextQuoteNumber } from '../lib/numbering'
import { countReminders, lastContactFromEvents } from '../lib/reminders'
import { computeTotals } from '../lib/totals'
import type {
  Client,
  Expense,
  WorkEntry,
  EmployeeDocument,
  Invoice,
  InvoiceEvent,
  NewInvoiceEvent,
  NewQuoteEvent,
  Quote,
  QuoteEvent,
  QuoteRequest,
  QuoteSummary,
  RequestLink,
  Settings,
} from '../types'
import { blankClient, blankQuote, DEFAULT_SETTINGS, mergeSettings } from './defaults'
import type { ClientEvent, DataStore, ExportFileV2 } from './types'

export const LOCAL_KEYS = {
  quotes: 'ginier.v2.quotes',
  clients: 'ginier.v2.clients',
  events: 'ginier.v2.events',
  invoices: 'ginier.v2.invoices',
  invoiceEvents: 'ginier.v2.invoiceEvents',
  expenses: 'ginier.v2.expenses',
  receiptPhotos: 'ginier.v2.receiptPhotos',
  employeeDocs: 'ginier.v2.employeeDocs',
  employeeDocFiles: 'ginier.v2.employeeDocFiles',
  requestPhotos: 'ginier.v2.requestPhotos',
  workEntries: 'ginier.v2.workEntries',
  requests: 'ginier.v2.requests',
  requestLinks: 'ginier.v2.requestLinks',
  settings: 'ginier.settings.v1',
}

function read<T>(key: string): T[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}
function write<T>(key: string, items: T[]) {
  localStorage.setItem(key, JSON.stringify(items))
}

export function searchMatches(client: Client, search: string): boolean {
  const q = search.trim().toLowerCase()
  if (!q) return true
  const digits = q.replace(/\D/g, '')
  return (
    client.name.toLowerCase().includes(q) ||
    client.email.toLowerCase().includes(q) ||
    (digits.length >= 3 && client.phone.replace(/\D/g, '').includes(digits))
  )
}

function summarize(q: Quote, clients: Map<string, Client>, events: QuoteEvent[]): QuoteSummary {
  const client = q.clientId ? clients.get(q.clientId) : undefined
  const own = events.filter((e) => e.quoteId === q.id)
  return {
    id: q.id,
    number: q.number,
    status: q.status,
    clientId: q.clientId,
    clientName: client?.name ?? '',
    clientPhone: client?.phone ?? '',
    clientEmail: client?.email ?? '',
    originAddress: formatAddress(q.origin),
    destAddress: formatAddress(q.destination),
    moveDate: q.moveDate,
    moveTime: q.moveTime ?? '',
    moveEndTime: q.moveEndTime ?? '',
    total: computeTotals(q.lines, q.discount, q.vatRate).total,
    sentAt: q.sentAt,
    acceptedAt: q.acceptedAt,
    refusedAt: q.refusedAt,
    noReminder: q.noReminder ?? false,
    autoReminder: q.autoReminder ?? false,
    createdAt: q.createdAt,
    updatedAt: q.updatedAt,
    lastContactAt: lastContactFromEvents(own),
    reminderCount: countReminders(own),
  }
}

export function createLocalStore(): DataStore {
  // données d'avant les adresses structurées : NPA, ville, pays complétés
  const quotes = () =>
    read<Quote>(LOCAL_KEYS.quotes).map((q) => ({
      ...q,
      origin: { ...q.origin, ...postal(q.origin) },
      destination: { ...q.destination, ...postal(q.destination) },
    }))
  // demande « devis créé » dont le devis n'existe plus : de nouveau à traiter
  const requests = (): QuoteRequest[] => {
    const byId = new Map(quotes().map((q) => [q.id, q]))
    return read<QuoteRequest>(LOCAL_KEYS.requests).map((r) => {
      const q = r.quoteId ? byId.get(r.quoteId) : undefined
      const quote = q ? { number: q.number, status: q.status, sentAt: q.sentAt ?? null } : null
      // demandes enregistrées avant les photos : liste vide
      const base = { ...r, photos: Array.isArray(r.photos) ? r.photos : [], quote }
      return r.status === 'devis' && !r.quoteId ? { ...base, status: 'nouvelle' as const } : base
    })
  }
  const clients = () => read<Client>(LOCAL_KEYS.clients).map((c) => ({ ...c, ...postal(c) }))
  const events = () => read<QuoteEvent>(LOCAL_KEYS.events)
  const invoices = () => read<Invoice>(LOCAL_KEYS.invoices)
  const invoiceEvents = () => read<InvoiceEvent>(LOCAL_KEYS.invoiceEvents)
  const expenses = () => read<Expense>(LOCAL_KEYS.expenses)
  const photos = () => read<{ path: string; dataUrl: string }>(LOCAL_KEYS.receiptPhotos)
  const byNewestExp = (a: Expense, b: Expense) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
  function checkExpense(e: Expense) {
    if (!(e.amount > 0)) throw new Error('Enregistrement de la dépense : le montant doit être supérieur à 0.')
    if (e.reimbursedAt && e.payment !== 'personal') throw new Error('Enregistrement de la dépense : remboursement seulement pour une dépense payée de sa poche.')
  }
  const work = () => read<WorkEntry>(LOCAL_KEYS.workEntries)
  function checkWork(e: WorkEntry) {
    const p = entryProblem(e)
    if (p) throw new Error(`Enregistrement des heures : ${p}`)
  }
  const byNewest = (a: Invoice, b: Invoice) => b.createdAt.localeCompare(a.createdAt)
  /** Mêmes règles qu'en base (trigger guard_invoice) */
  function putInvoice(inv: Invoice) {
    write(LOCAL_KEYS.invoices, invoices().map((i) => (i.id === inv.id ? { ...inv, updatedAt: new Date().toISOString() } : i)))
  }
  function findInvoice(id: string): Invoice {
    const inv = invoices().find((i) => i.id === id)
    if (!inv) throw new Error('Facture introuvable')
    return inv
  }

  const store: DataStore = {
    mode: 'demo',

    async listQuotes() {
      const cs = new Map(clients().map((c) => [c.id, c]))
      const es = events()
      return quotes()
        .map((q) => summarize(q, cs, es))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    },

    async listClientQuotes(clientId) {
      return (await store.listQuotes()).filter((q) => q.clientId === clientId)
    },

    async getQuote(id) {
      const q = quotes().find((x) => x.id === id)
      return q
        ? { ...q, inventory: q.inventory ?? [], moveTime: q.moveTime ?? '', moveEndTime: q.moveEndTime ?? '', noReminder: q.noReminder ?? false, autoReminder: q.autoReminder ?? false }
        : null
    },

    async createQuote(init) {
      const all = quotes()
      const settings = await store.getSettings()
      const quote = blankQuote(
        uid(),
        nextQuoteNumber(new Date().getFullYear(), all.map((q) => q.number)),
        settings,
      )
      quote.clientId = init?.clientId ?? null
      write(LOCAL_KEYS.quotes, [quote, ...all])
      await store.addEvent(quote.id, { type: 'created' })
      return quote
    },

    async saveQuote(quote) {
      const all = quotes()
      const idx = all.findIndex((q) => q.id === quote.id)
      if (idx < 0) throw new Error('Devis introuvable')
      const lock = quoteLockInvoice(invoices(), quote.id)
      const same = (q: Quote) => stableJson({ ...q, updatedAt: '' })
      if (lock && same(all[idx]!) !== same(quote))
        throw new Error(
          `Devis verrouillé : la facture ${lock.number ?? ''} est payée. Annulez-la par un avoir (ou annulez le paiement) pour modifier le devis.`,
        )
      const prev = all[idx]!
      const reopening = ['accepte', 'refuse', 'annule'].includes(prev.status) && ['brouillon', 'envoye', 'relance'].includes(quote.status)
      const billed = reopening ? invoicesBlockingReopen(invoices(), quote.id)[0] : undefined
      if (billed)
        throw new Error(
          `Devis facturé : la facture ${billed.number ?? ''} est émise. Annulez-la par un avoir avant de rouvrir le devis.`,
        )
      all[idx] = { ...quote, updatedAt: new Date().toISOString() }
      write(LOCAL_KEYS.quotes, all)
    },

    async deleteQuote(id) {
      const q = quotes().find((x) => x.id === id)
      if (!q) return
      if (!((q.status === 'brouillon' && !q.sentAt) || q.status === 'annule'))
        throw new Error('Seul un brouillon jamais envoyé ou un devis annulé peut être supprimé.')
      if (read<Invoice>(LOCAL_KEYS.invoices).some((i) => i.quoteId === id))
        throw new Error('Ce devis a une facture : il est gardé avec elle (factures conservées 10 ans).')
      write(LOCAL_KEYS.quotes, quotes().filter((x) => x.id !== id))
      write(LOCAL_KEYS.events, events().filter((e) => e.quoteId !== id))
      // demande liée : repasse « Nouvelle » (comme le trigger de la base)
      write(
        LOCAL_KEYS.requests,
        read<QuoteRequest>(LOCAL_KEYS.requests).map((r) =>
          r.quoteId === id && r.status === 'devis' ? { ...r, status: 'nouvelle' as const, quoteId: null, updatedAt: new Date().toISOString() } : r,
        ),
      )
    },

    async listEvents(quoteId) {
      return events()
        .filter((e) => e.quoteId === quoteId)
        .sort((a, b) => a.at.localeCompare(b.at))
    },

    async listClientEvents(clientId) {
      const qs = quotes().filter((q) => q.clientId === clientId)
      const numbers = new Map(qs.map((q) => [q.id, q.number]))
      return events()
        .filter((e) => numbers.has(e.quoteId))
        .map((e): ClientEvent => ({ ...e, quoteNumber: numbers.get(e.quoteId) ?? '' }))
        .sort((a, b) => b.at.localeCompare(a.at))
    },

    async addEvent(quoteId, event: NewQuoteEvent) {
      const e: QuoteEvent = { id: uid(), quoteId, at: new Date().toISOString(), userId: null, ...event }
      write(LOCAL_KEYS.events, [...events(), e])
      return e
    },

    async listClients(search = '') {
      return clients()
        .filter((c) => searchMatches(c, search))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
    },

    async getClient(id) {
      return clients().find((c) => c.id === id) ?? null
    },

    async createClient(data) {
      const c = blankClient({ ...data, id: data.id ?? uid() })
      write(LOCAL_KEYS.clients, [...clients(), c])
      return c
    },

    async updateClient(client) {
      write(
        LOCAL_KEYS.clients,
        clients().map((c) => (c.id === client.id ? { ...client, updatedAt: new Date().toISOString() } : c)),
      )
    },

    async listMembers() {
      return []
    },

    async getSettings() {
      try {
        const raw = localStorage.getItem(LOCAL_KEYS.settings)
        return raw ? mergeSettings(JSON.parse(raw)) : DEFAULT_SETTINGS
      } catch {
        return DEFAULT_SETTINGS
      }
    },

    async saveSettings(settings: Settings) {
      localStorage.setItem(LOCAL_KEYS.settings, JSON.stringify(settings))
    },

    async importQuote(quote, evts) {
      const all = quotes()
      if (all.some((q) => q.id === quote.id || q.number === quote.number)) return false
      write(LOCAL_KEYS.quotes, [...all, quote])
      write(LOCAL_KEYS.events, [...events(), ...evts])
      return true
    },

    async listInvoices() {
      return invoices().sort(byNewest)
    },

    async listClientInvoices(clientId) {
      return invoices()
        .filter((i) => i.clientId === clientId)
        .sort(byNewest)
    },

    async listQuoteInvoices(quoteId) {
      return invoices()
        .filter((i) => i.quoteId === quoteId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    },

    async getInvoice(id) {
      return invoices().find((i) => i.id === id) ?? null
    },

    async createInvoice(init) {
      if (init.kind === 'credit_note' && !init.creditNoteFor) throw new Error('Un avoir porte forcément sur une facture.')
      const iso = new Date().toISOString()
      const inv: Invoice = {
        id: uid(),
        ...init,
        number: null,
        status: 'draft',
        issueDate: null,
        dueDate: null,
        paidAt: null,
        paymentMethod: null,
        total: init.snapshot.totals.total,
        qrReference: null,
        createdAt: iso,
        updatedAt: iso,
      }
      write(LOCAL_KEYS.invoices, [inv, ...invoices()])
      await store.addInvoiceEvent(inv.id, { type: 'created' })
      return inv
    },

    async saveInvoiceDraft(inv) {
      const cur = findInvoice(inv.id)
      if (cur.status !== 'draft') throw new Error('Facture émise : modification interdite. Corrigez-la par un avoir.')
      putInvoice({ ...cur, clientId: inv.clientId, snapshot: inv.snapshot, total: inv.snapshot.totals.total })
    },

    async deleteInvoiceDraft(id) {
      if (findInvoice(id).status !== 'draft') throw new Error('Une facture émise ne peut pas être supprimée.')
      write(LOCAL_KEYS.invoices, invoices().filter((i) => i.id !== id))
      write(LOCAL_KEYS.invoiceEvents, invoiceEvents().filter((e) => e.invoiceId !== id))
    },

    async issueInvoice(id, snapshot, issueDate, dueDate) {
      const inv = findInvoice(id)
      if (inv.status !== 'draft') throw new Error('Cette facture est déjà émise.')
      const all = invoices()
      const credited = inv.creditNoteFor ? all.find((i) => i.id === inv.creditNoteFor) : null
      if (inv.kind === 'credit_note' && (!credited || !['issued', 'paid'].includes(credited.status)))
        throw new Error('L’avoir doit porter sur une facture émise.')
      const year = Number(issueDate.slice(0, 4)) || new Date().getFullYear()
      const number =
        inv.kind === 'invoice'
          ? nextNumber('F', 4, year, all.filter((i) => i.kind === 'invoice').map((i) => i.number))
          : nextNumber('A', 4, year, all.filter((i) => i.kind === 'credit_note').map((i) => i.number))
      const done: Invoice = {
        ...inv,
        status: 'issued',
        number,
        issueDate,
        dueDate: inv.kind === 'invoice' ? dueDate : null,
        snapshot,
        total: snapshot.totals.total,
        qrReference: inv.kind === 'invoice' ? invoiceReference(number, snapshot.bank.iban, issueDate) : null,
      }
      putInvoice(done)
      await store.addInvoiceEvent(id, { type: 'issued', message: number })
      if (inv.kind === 'invoice' && inv.quoteId) await store.addEvent(inv.quoteId, { type: 'invoiced', message: `Facture ${number}` })
      if (credited) {
        putInvoice({ ...credited, status: 'cancelled', paidAt: null })
        await store.addInvoiceEvent(credited.id, { type: 'cancelled', message: `Avoir ${number}` })
      }
      return findInvoice(id)
    },

    async setInvoicePaid(id, paidAt, method = null) {
      const inv = findInvoice(id)
      if (inv.kind !== 'invoice' || !['issued', 'paid'].includes(inv.status))
        throw new Error(`Changement de statut interdit (${inv.status}).`)
      if (paidAt && !method) throw new Error('Indiquez le moyen de paiement.')
      if (paidAt && inv.status === 'paid')
        throw new Error('Facture déjà payée : le paiement ne se modifie plus (annulez le paiement pour le refaire).')
      putInvoice({ ...inv, status: paidAt ? 'paid' : 'issued', paidAt, paymentMethod: paidAt ? method : null })
      const how = paidAt && method ? ` · ${method === 'twint' ? 'TWINT' : method === 'autre' ? 'autre moyen' : method}` : ''
      await store.addInvoiceEvent(id, {
        type: paidAt ? 'paid' : 'unpaid',
        message: paidAt ? paidAt.split('-').reverse().join('.') + how : null,
      })
      return findInvoice(id)
    },

    async listInvoiceEvents(invoiceId) {
      return invoiceEvents()
        .filter((e) => e.invoiceId === invoiceId)
        .sort((a, b) => a.at.localeCompare(b.at))
    },

    async addInvoiceEvent(invoiceId, event: NewInvoiceEvent) {
      const e: InvoiceEvent = { id: uid(), invoiceId, at: new Date().toISOString(), userId: null, ...event }
      write(LOCAL_KEYS.invoiceEvents, [...invoiceEvents(), e])
      return e
    },

    async syncCounters() {
      // en mode démo, le numéro suivant est calculé à partir des devis existants
    },

    async listExpenses() {
      return expenses().sort(byNewestExp)
    },

    async listQuoteExpenses(quoteId) {
      return expenses()
        .filter((e) => e.quoteId === quoteId)
        .sort(byNewestExp)
    },

    async getExpense(id) {
      return expenses().find((e) => e.id === id) ?? null
    },

    async createExpense(init) {
      const now = new Date().toISOString()
      const e: Expense = {
        date: now.slice(0, 10),
        amount: 0,
        vatAmount: null,
        supplier: '',
        category: '',
        payment: 'card',
        reimbursedAt: null,
        quoteId: null,
        note: '',
        photoPath: null,
        ...init,
        id: init.id ?? uid(),
        createdBy: 'demo',
        createdAt: now,
        updatedAt: now,
      }
      checkExpense(e)
      write(LOCAL_KEYS.expenses, [...expenses(), e])
      return e
    },

    async saveExpense(e) {
      const next = { ...e, reimbursedAt: e.payment === 'personal' ? e.reimbursedAt : null }
      checkExpense(next)
      const all = expenses()
      if (!all.some((x) => x.id === e.id)) throw new Error('Dépense introuvable')
      write(LOCAL_KEYS.expenses, all.map((x) => (x.id === e.id ? { ...next, updatedAt: new Date().toISOString() } : x)))
    },

    async deleteExpense(id) {
      const e = expenses().find((x) => x.id === id)
      write(LOCAL_KEYS.expenses, expenses().filter((x) => x.id !== id))
      if (e?.photoPath) await store.removeExpensePhoto(e.photoPath)
    },

    async uploadExpensePhoto(expenseId, photo) {
      const bytes = new Uint8Array(await photo.arrayBuffer())
      let bin = ''
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      const path = `${expenseId}/${Date.now().toString(36)}.jpg`
      try {
        write(LOCAL_KEYS.receiptPhotos, [...photos(), { path, dataUrl: `data:image/jpeg;base64,${btoa(bin)}` }])
      } catch {
        throw new Error('Envoi de la photo : stockage du navigateur plein (mode démo).')
      }
      return path
    },

    async removeExpensePhoto(path) {
      write(LOCAL_KEYS.receiptPhotos, photos().filter((p) => p.path !== path))
    },

    async expensePhotoUrl(path) {
      const p = photos().find((x) => x.path === path)
      if (!p) throw new Error('Photo introuvable')
      return p.dataUrl
    },

    async listEmployeeDocuments(employeeId) {
      return read<EmployeeDocument>(LOCAL_KEYS.employeeDocs)
        .filter((d) => !employeeId || d.employeeId === employeeId)
        .sort(byDocDate)
    },

    async addEmployeeDocument(employeeId, file, meta) {
      const problem = docFileProblem(file)
      if (problem) throw new Error(problem)
      const id = uid()
      const name = file.name || 'document'
      const mimeType = docMimeType(file)
      const doc: EmployeeDocument = {
        id,
        employeeId,
        kind: meta.kind,
        title: meta.title.trim() || name,
        docDate: meta.docDate,
        filePath: docPath(employeeId, id, name),
        fileName: name,
        mimeType,
        sizeBytes: file.size,
        createdAt: new Date().toISOString(),
      }
      const bytes = new Uint8Array(await file.arrayBuffer())
      let bin = ''
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      try {
        write(LOCAL_KEYS.employeeDocFiles, [
          ...read<{ path: string; dataUrl: string }>(LOCAL_KEYS.employeeDocFiles),
          { path: doc.filePath, dataUrl: `data:${mimeType};base64,${btoa(bin)}` },
        ])
      } catch {
        throw new Error('Envoi du document : stockage du navigateur plein (mode démo).')
      }
      write(LOCAL_KEYS.employeeDocs, [...read<EmployeeDocument>(LOCAL_KEYS.employeeDocs), doc])
      return doc
    },

    async deleteEmployeeDocument(id) {
      const doc = read<EmployeeDocument>(LOCAL_KEYS.employeeDocs).find((d) => d.id === id)
      write(LOCAL_KEYS.employeeDocs, read<EmployeeDocument>(LOCAL_KEYS.employeeDocs).filter((d) => d.id !== id))
      if (doc)
        write(
          LOCAL_KEYS.employeeDocFiles,
          read<{ path: string; dataUrl: string }>(LOCAL_KEYS.employeeDocFiles).filter((f) => f.path !== doc.filePath),
        )
    },

    async employeeDocumentUrl(path) {
      const f = read<{ path: string; dataUrl: string }>(LOCAL_KEYS.employeeDocFiles).find((x) => x.path === path)
      if (!f) throw new Error('Document introuvable')
      return f.dataUrl
    },

    async listWorkEntries() {
      return work().sort(byDateDesc)
    },

    async listQuoteWorkEntries(quoteId) {
      return work()
        .filter((e) => e.quoteId === quoteId)
        .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
    },

    async getWorkEntry(id) {
      return work().find((e) => e.id === id) ?? null
    },

    async createWorkEntries(entries) {
      const now = new Date().toISOString()
      const created = entries.map((init) => {
        const e: WorkEntry = {
          date: now.slice(0, 10),
          employeeId: '',
          employeeName: '',
          start: '',
          end: '',
          breakMinutes: 0,
          quoteId: null,
          note: '',
          ...init,
          id: init.id ?? uid(),
          createdBy: 'demo',
          createdAt: now,
          updatedAt: now,
        }
        checkWork(e)
        return e
      })
      const dup = duplicateWork(created, work())
      if (dup) throw new Error(dup)
      write(LOCAL_KEYS.workEntries, [...work(), ...created])
      return created
    },

    async saveWorkEntry(e) {
      checkWork(e)
      const all = work()
      if (!all.some((x) => x.id === e.id)) throw new Error('Saisie introuvable')
      const dup = duplicateWork([e], all)
      if (dup) throw new Error(dup)
      write(LOCAL_KEYS.workEntries, all.map((x) => (x.id === e.id ? { ...e, updatedAt: new Date().toISOString() } : x)))
    },

    async deleteWorkEntry(id) {
      write(LOCAL_KEYS.workEntries, work().filter((x) => x.id !== id))
    },

    async listRequests() {
      return requests().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    async getRequest(id) {
      return requests().find((r) => r.id === id) ?? null
    },
    async getQuoteRequest(quoteId) {
      return requests().find((r) => r.quoteId === quoteId) ?? null
    },
    async setRequestStatus(id, status, quoteId) {
      const all = read<QuoteRequest>(LOCAL_KEYS.requests)
      if (!all.some((r) => r.id === id)) throw new Error('Demande introuvable')
      write(
        LOCAL_KEYS.requests,
        all.map((r) =>
          r.id === id ? { ...r, status, quoteId: quoteId === undefined ? r.quoteId : quoteId, updatedAt: new Date().toISOString() } : r,
        ),
      )
    },
    async listRequestLinks() {
      return read<RequestLink>(LOCAL_KEYS.requestLinks).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    async createRequestLink(init) {
      const now = new Date()
      const hex = () => uid().replace(/-/g, '')
      const link: RequestLink = {
        id: uid(),
        token: hex() + hex(),
        createdAt: now.toISOString(),
        name: init.name.trim(),
        phone: init.phone.trim(),
        email: init.email.trim(),
        expiresAt: new Date(now.getTime() + 48 * 3600 * 1000).toISOString(),
        usedAt: null,
        requestId: null,
      }
      write(LOCAL_KEYS.requestLinks, [...read<RequestLink>(LOCAL_KEYS.requestLinks), link])
      return link
    },
    async deleteRequestLink(id) {
      write(LOCAL_KEYS.requestLinks, read<RequestLink>(LOCAL_KEYS.requestLinks).filter((l) => l.id !== id))
    },
    async deleteRequest(id) {
      const photos = new Set(read<QuoteRequest>(LOCAL_KEYS.requests).find((r) => r.id === id)?.photos ?? [])
      write(LOCAL_KEYS.requests, read<QuoteRequest>(LOCAL_KEYS.requests).filter((r) => r.id !== id))
      if (photos.size)
        write(LOCAL_KEYS.requestPhotos, read<{ path: string; dataUrl: string }>(LOCAL_KEYS.requestPhotos).filter((p) => !photos.has(p.path)))
    },

    async requestPhotoUrl(path) {
      const p = read<{ path: string; dataUrl: string }>(LOCAL_KEYS.requestPhotos).find((x) => x.path === path)
      if (!p) throw new Error('Photo introuvable')
      return p.dataUrl
    },

    async exportAll(): Promise<ExportFileV2> {
      return {
        app: 'devis-ginier',
        version: 2,
        exportedAt: new Date().toISOString(),
        settings: await store.getSettings(),
        clients: clients(),
        quotes: quotes(),
        events: events(),
        invoices: invoices(),
        invoiceEvents: invoiceEvents(),
        expenses: expenses(),
        workEntries: work(),
      }
    },
  }
  return store
}

/** Données de la phase 0 (format v1) restées dans ce navigateur. */
export function readLegacyLocalQuotes(): unknown[] | null {
  if (localStorage.getItem(LOCAL_KEYS.quotes) !== null) return null
  const v1 = localStorage.getItem('ginier.quotes.v1')
  if (!v1) return null
  try {
    const parsed: unknown = JSON.parse(v1)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** JSON avec les clés triées (comparaison de contenu indépendante de l'ordre des propriétés) */
function stableJson(v: unknown): string {
  return JSON.stringify(v, (_k, val: unknown) =>
    val && typeof val === 'object' && !Array.isArray(val)
      ? Object.fromEntries(Object.entries(val as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : val,
  )
}
