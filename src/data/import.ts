/**
 * Import d'un fichier exporté par l'app :
 * - version 1 (phase 0) : client intégré à chaque devis, historique dans le devis ;
 * - version 2 : clients, devis et événements séparés.
 * Les clients sont dédoublonnés (téléphone, puis e-mail, puis nom).
 */
import { cleanInventory } from '../lib/inventory'
import { uid } from '../lib/id'
import type { Client, EventType, Quote, QuoteEvent, QuoteStatus } from '../types'
import { blankClient, blankPlace, emptyLine, mergeSettings } from './defaults'
import type { DataStore } from './types'

const STATUSES: QuoteStatus[] = ['brouillon', 'envoye', 'relance', 'accepte', 'refuse', 'annule']
const EVENT_TYPES: EventType[] = [
  'created', 'edited', 'sent', 'reminder', 'accepted', 'refused', 'cancelled', 'reopened', 'invoiced', 'note',
]
const CHANNELS = ['whatsapp', 'email', 'share', 'phone'] as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const numb = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number.parseFloat(str(v))
  return Number.isFinite(n) ? n : 0
}
const id = (v: unknown): string => (UUID.test(str(v)) ? str(v) : uid())
const time = (v: unknown): string => (/^\d{2}:\d{2}$/.test(str(v)) ? str(v) : '')
const date = (v: unknown): string => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : '')
const iso = (v: unknown): string | null => {
  const s = str(v)
  return s && !Number.isNaN(new Date(s).getTime()) ? s : null
}

export interface ParsedImport {
  clients: Client[]
  quotes: { quote: Quote; events: QuoteEvent[] }[]
  settings: ReturnType<typeof mergeSettings> | null
}

function parseEvent(raw: unknown, quoteId: string): QuoteEvent | null {
  const e = obj(raw)
  const type = str(e.type) as EventType
  const at = iso(e.at ?? e.created_at)
  if (!EVENT_TYPES.includes(type) || !at) return null
  const channel = CHANNELS.find((c) => c === e.channel) ?? null
  return { id: uid(), quoteId, type, at, channel, message: str(e.message) || null, userId: null }
}

function parseQuote(raw: Obj, clientId: string | null): Quote {
  const origin = obj(raw.origin)
  const dest = obj(raw.destination)
  const lines = Array.isArray(raw.lines) ? raw.lines.map(obj) : []
  const status = STATUSES.includes(raw.status as QuoteStatus) ? (raw.status as QuoteStatus) : 'brouillon'
  const created = iso(raw.createdAt) ?? new Date().toISOString()
  return {
    id: id(raw.id),
    number: str(raw.number),
    status,
    clientId,
    origin: blankPlace({
      address: str(origin.address),
      zip: str(origin.zip),
      city: str(origin.city),
      country: str(origin.country) || 'CH',
      floor: str(origin.floor),
      elevator: origin.elevator === true,
    }),
    destination: blankPlace({
      address: str(dest.address),
      zip: str(dest.zip),
      city: str(dest.city),
      country: str(dest.country) || 'CH',
      floor: str(dest.floor),
      elevator: dest.elevator === true,
    }),
    moveDate: date(raw.moveDate),
    moveTime: time(raw.moveTime),
    moveEndTime: time(raw.moveEndTime),
    volume: str(raw.volume),
    notes: str(raw.notes),
    inventory: cleanInventory(raw.inventory),
    lines: lines.length
      ? lines.map((l) => ({
          id: id(l.id),
          description: str(l.description),
          quantity: numb(l.quantity),
          unit: str(l.unit),
          unitPrice: numb(l.unitPrice),
        }))
      : [emptyLine()],
    discount: numb(raw.discount),
    vatRate: raw.vatRate === null || raw.vatRate === undefined || raw.vatRate === '' ? null : numb(raw.vatRate),
    validUntil: date(raw.validUntil),
    sentAt: iso(raw.sentAt),
    acceptedAt: iso(raw.acceptedAt),
    refusedAt: iso(raw.refusedAt),
    cancelledAt: iso(raw.cancelledAt),
    source: raw.source === 'site' || raw.source === 'whatsapp' ? raw.source : 'manual',
    noReminder: raw.noReminder === true,
    autoReminder: raw.autoReminder === true,
    createdAt: created,
    updatedAt: iso(raw.updatedAt) ?? created,
  }
}

function clientKey(c: Pick<Client, 'name' | 'phone' | 'email'>): string[] {
  const keys: string[] = []
  const digits = c.phone.replace(/\D/g, '').replace(/^0041|^41|^0/, '')
  if (digits.length >= 8) keys.push(`tel:${digits}`)
  if (c.email.trim()) keys.push(`mail:${c.email.trim().toLowerCase()}`)
  if (!keys.length && c.name.trim()) keys.push(`nom:${c.name.trim().toLowerCase()}`)
  return keys
}

/** Lit un fichier d'export (v1 ou v2) sans rien écrire. */
export function parseImportFile(data: unknown): ParsedImport {
  const file = obj(data)
  if (!Array.isArray(file.quotes)) throw new Error('Fichier invalide : aucun devis trouvé.')
  const settings = file.settings ? mergeSettings(file.settings) : null

  if (file.version === 2) {
    const clients = (Array.isArray(file.clients) ? file.clients : []).map((r) => {
      const c = obj(r)
      return blankClient({
        id: id(c.id),
        name: str(c.name),
        phone: str(c.phone),
        email: str(c.email),
        address: str(c.address),
        zip: str(c.zip),
        city: str(c.city),
        country: str(c.country) || 'CH',
        notes: str(c.notes),
        createdAt: iso(c.createdAt) ?? new Date().toISOString(),
      })
    })
    const known = new Set(clients.map((c) => c.id))
    const events = Array.isArray(file.events) ? file.events.map(obj) : []
    const quotes = file.quotes.map((r) => {
      const raw = obj(r)
      const clientId = known.has(str(raw.clientId)) ? str(raw.clientId) : null
      const quote = parseQuote(raw, clientId)
      const evts = events
        .filter((e) => str(e.quoteId) === str(raw.id))
        .map((e) => parseEvent(e, quote.id))
        .filter((e): e is QuoteEvent => e !== null)
      return { quote, events: evts }
    })
    return { clients, quotes, settings }
  }

  // Version 1 : client intégré, dédoublonné ici
  const clients: Client[] = []
  const byKey = new Map<string, Client>()
  const quotes = file.quotes.map((r) => {
    const raw = obj(r)
    const c = obj(raw.client)
    const info = { name: str(c.name), phone: str(c.phone), email: str(c.email), address: str(c.address) }
    let client: Client | null = null
    const keys = clientKey(info)
    if (keys.length) {
      client = keys.map((k) => byKey.get(k)).find(Boolean) ?? null
      if (!client) {
        client = blankClient({ ...info, createdAt: iso(raw.createdAt) ?? new Date().toISOString() })
        clients.push(client)
      } else {
        // complète les champs manquants
        client.address ||= info.address
        client.email ||= info.email
        client.phone ||= info.phone
      }
      for (const k of clientKey(client)) byKey.set(k, client)
    }
    const quote = parseQuote(raw, client?.id ?? null)
    const events = (Array.isArray(raw.events) ? raw.events : [])
      .map((e) => parseEvent(e, quote.id))
      .filter((e): e is QuoteEvent => e !== null)
    return { quote, events }
  })
  return { clients, quotes, settings }
}

export interface ImportResult {
  quotes: number
  skipped: number
  clients: number
  clientsReused: number
}

/** Écrit les données lues dans le stockage (clients existants réutilisés si possible). */
export async function runImport(store: DataStore, parsed: ParsedImport, withSettings: boolean): Promise<ImportResult> {
  const existing = await store.listClients()
  const byKey = new Map<string, Client>()
  for (const c of existing) for (const k of clientKey(c)) byKey.set(k, c)
  const byId = new Map(existing.map((c) => [c.id, c]))

  const idMap = new Map<string, string>()
  let created = 0
  let reused = 0
  for (const c of parsed.clients) {
    const match = byId.get(c.id) ?? clientKey(c).map((k) => byKey.get(k)).find(Boolean)
    if (match) {
      idMap.set(c.id, match.id)
      reused++
      continue
    }
    const saved = await store.createClient(c)
    idMap.set(c.id, saved.id)
    for (const k of clientKey(saved)) byKey.set(k, saved)
    created++
  }

  let imported = 0
  let skipped = 0
  for (const { quote, events } of parsed.quotes) {
    if (!quote.number) {
      skipped++
      continue
    }
    const clientId = quote.clientId ? (idMap.get(quote.clientId) ?? null) : null
    const ok = await store.importQuote({ ...quote, clientId }, events)
    if (ok) imported++
    else skipped++
  }
  if (imported) await store.syncCounters()
  if (withSettings && parsed.settings) await store.saveSettings(parsed.settings)
  return { quotes: imported, skipped, clients: created, clientsReused: reused }
}
