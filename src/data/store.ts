/**
 * Couche de données. Le reste de l'app ne parle qu'à ce module.
 * Implémentation actuelle : stockage local du navigateur (mode démo / hors-ligne).
 * Phase 1 : remplacée par Supabase avec la même interface asynchrone.
 */
import { nextQuoteNumber } from '../lib/numbering'
import { uid } from '../lib/id'
import type { Quote, QuoteEvent, Settings } from '../types'
import { DEFAULT_SETTINGS, mergeSettings, newQuote } from './defaults'

const QUOTES_KEY = 'ginier.quotes.v1'
const SETTINGS_KEY = 'ginier.settings.v1'

type Listener = () => void
const listeners = new Set<Listener>()

export function subscribe(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function emit() {
  listeners.forEach((l) => l())
}

function readQuotes(): Quote[] {
  try {
    const raw = localStorage.getItem(QUOTES_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? (parsed as Quote[]) : []
  } catch {
    return []
  }
}

function writeQuotes(quotes: Quote[]) {
  localStorage.setItem(QUOTES_KEY, JSON.stringify(quotes))
}

// Synchronisation entre onglets
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === QUOTES_KEY || e.key === SETTINGS_KEY) emit()
  })
}

export async function listQuotes(): Promise<Quote[]> {
  return readQuotes().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function getQuote(id: string): Promise<Quote | null> {
  return readQuotes().find((q) => q.id === id) ?? null
}

export async function createQuote(): Promise<Quote> {
  const quotes = readQuotes()
  const settings = await getSettings()
  const number = nextQuoteNumber(
    new Date().getFullYear(),
    quotes.map((q) => q.number),
  )
  const quote = newQuote(number, settings)
  writeQuotes([quote, ...quotes])
  emit()
  return quote
}

export async function saveQuote(quote: Quote): Promise<Quote> {
  const quotes = readQuotes()
  const saved = { ...quote, updatedAt: new Date().toISOString() }
  const idx = quotes.findIndex((q) => q.id === quote.id)
  if (idx >= 0) quotes[idx] = saved
  else quotes.unshift(saved)
  writeQuotes(quotes)
  emit()
  return saved
}

/** Un devis ne se supprime que s'il est un brouillon jamais envoyé. */
export function canDeleteQuote(quote: Quote): boolean {
  return quote.status === 'brouillon' && !quote.sentAt
}

export async function deleteQuote(id: string): Promise<void> {
  const quotes = readQuotes()
  const q = quotes.find((x) => x.id === id)
  if (!q) return
  if (!canDeleteQuote(q)) throw new Error('Seul un brouillon jamais envoyé peut être supprimé.')
  writeQuotes(quotes.filter((x) => x.id !== id))
  emit()
}

export function makeEvent(event: Omit<QuoteEvent, 'id' | 'at'>): QuoteEvent {
  return { id: uid(), at: new Date().toISOString(), ...event }
}

export async function duplicateQuote(id: string): Promise<Quote | null> {
  const source = await getQuote(id)
  if (!source) return null
  const copy = await createQuote()
  const { id: copyId, number, events, createdAt, validUntil, vatRate } = copy
  return saveQuote({
    ...source,
    id: copyId,
    number,
    status: 'brouillon',
    events,
    createdAt,
    validUntil,
    vatRate,
    sentAt: undefined,
    acceptedAt: undefined,
    refusedAt: undefined,
    cancelledAt: undefined,
    lines: source.lines.map((l) => ({ ...l, id: uid() })),
  })
}

export async function getSettings(): Promise<Settings> {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    return raw ? mergeSettings(JSON.parse(raw)) : DEFAULT_SETTINGS
  } catch {
    return DEFAULT_SETTINGS
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  emit()
}

export interface ExportFile {
  app: 'devis-ginier'
  version: 1
  exportedAt: string
  settings: Settings
  quotes: Quote[]
}

export async function exportAll(): Promise<ExportFile> {
  return {
    app: 'devis-ginier',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: await getSettings(),
    quotes: readQuotes(),
  }
}

/** Importe un export : les devis existants avec le même id sont remplacés, les autres conservés. */
export async function importAll(data: unknown): Promise<{ quotes: number }> {
  if (!data || typeof data !== 'object') throw new Error('Fichier invalide.')
  const file = data as Partial<ExportFile>
  if (!Array.isArray(file.quotes)) throw new Error('Aucun devis trouvé dans ce fichier.')
  const current = readQuotes()
  const byId = new Map(current.map((q) => [q.id, q]))
  for (const q of file.quotes) {
    if (q && typeof q === 'object' && typeof q.id === 'string') byId.set(q.id, q)
  }
  writeQuotes([...byId.values()])
  if (file.settings) await saveSettings(mergeSettings(file.settings))
  emit()
  return { quotes: file.quotes.length }
}
