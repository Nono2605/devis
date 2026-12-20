/**
 * Mode démo : données dans le stockage local du navigateur (cet appareil seulement).
 * Utilisé en développement quand Supabase n'est pas configuré.
 */
import { uid } from '../lib/id'
import { nextQuoteNumber } from '../lib/numbering'
import { countReminders, lastContactFromEvents } from '../lib/reminders'
import { computeTotals } from '../lib/totals'
import type { Client, NewQuoteEvent, Quote, QuoteEvent, QuoteSummary, Settings } from '../types'
import { blankClient, blankQuote, DEFAULT_SETTINGS, mergeSettings } from './defaults'
import type { ClientEvent, DataStore, ExportFileV2 } from './types'

const K = {
  quotes: 'ginier.v2.quotes',
  clients: 'ginier.v2.clients',
  events: 'ginier.v2.events',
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
    originAddress: q.origin.address,
    destAddress: q.destination.address,
    moveDate: q.moveDate,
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
  const quotes = () => read<Quote>(K.quotes)
  const clients = () => read<Client>(K.clients)
  const events = () => read<QuoteEvent>(K.events)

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
      return q ? { ...q, noReminder: q.noReminder ?? false, autoReminder: q.autoReminder ?? false } : null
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
      write(K.quotes, [quote, ...all])
      await store.addEvent(quote.id, { type: 'created' })
      return quote
    },

    async saveQuote(quote) {
      const all = quotes()
      const idx = all.findIndex((q) => q.id === quote.id)
      if (idx < 0) throw new Error('Devis introuvable')
      all[idx] = { ...quote, updatedAt: new Date().toISOString() }
      write(K.quotes, all)
    },

    async deleteQuote(id) {
      const q = quotes().find((x) => x.id === id)
      if (!q) return
      if (q.status !== 'brouillon' || q.sentAt) throw new Error('Seul un brouillon jamais envoyé peut être supprimé.')
      write(K.quotes, quotes().filter((x) => x.id !== id))
      write(K.events, events().filter((e) => e.quoteId !== id))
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
      write(K.events, [...events(), e])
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
      write(K.clients, [...clients(), c])
      return c
    },

    async updateClient(client) {
      write(
        K.clients,
        clients().map((c) => (c.id === client.id ? { ...client, updatedAt: new Date().toISOString() } : c)),
      )
    },

    async listMembers() {
      return []
    },

    async getSettings() {
      try {
        const raw = localStorage.getItem(K.settings)
        return raw ? mergeSettings(JSON.parse(raw)) : DEFAULT_SETTINGS
      } catch {
        return DEFAULT_SETTINGS
      }
    },

    async saveSettings(settings: Settings) {
      localStorage.setItem(K.settings, JSON.stringify(settings))
    },

    async importQuote(quote, evts) {
      const all = quotes()
      if (all.some((q) => q.id === quote.id || q.number === quote.number)) return false
      write(K.quotes, [...all, quote])
      write(K.events, [...events(), ...evts])
      return true
    },

    async syncCounters() {
      // en mode démo, le numéro suivant est calculé à partir des devis existants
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
      }
    },
  }
  return store
}

/** Données de la phase 0 (format v1) restées dans ce navigateur. */
export function readLegacyLocalQuotes(): unknown[] | null {
  if (localStorage.getItem(K.quotes) !== null) return null
  const v1 = localStorage.getItem('ginier.quotes.v1')
  if (!v1) return null
  try {
    const parsed: unknown = JSON.parse(v1)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}
