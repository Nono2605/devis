import { beforeEach, describe, expect, it } from 'vitest'
import { parseImportFile, runImport } from '../import'
import { createLocalStore, readLegacyLocalQuotes } from '../local'

// stockage local minimal pour Node
class MemoryStorage {
  private m = new Map<string, string>()
  getItem(k: string) {
    return this.m.has(k) ? (this.m.get(k) as string) : null
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v))
  }
  removeItem(k: string) {
    this.m.delete(k)
  }
  clear() {
    this.m.clear()
  }
}

beforeEach(() => {
  ;(globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage()
})

const v1Quote = (n: number, client: Record<string, string>, extra: Record<string, unknown> = {}) => ({
  id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`,
  number: `D-2026-${String(n).padStart(3, '0')}`,
  status: 'envoye',
  client: { name: '', phone: '', email: '', address: '', ...client },
  origin: { address: 'Rue A', floor: '2', elevator: true },
  destination: { address: 'Rue B', floor: '', elevator: false },
  moveDate: '2027-01-15',
  volume: '20 m³',
  notes: '',
  lines: [{ id: 'x', description: 'Forfait', quantity: 1, unit: '', unitPrice: 800 }],
  discount: 0,
  vatRate: null,
  validUntil: '2027-01-19',
  sentAt: '2026-12-20T10:00:00.000Z',
  events: [
    { id: 'e1', type: 'created', at: '2026-12-20T09:00:00.000Z' },
    { id: 'e2', type: 'sent', at: '2026-12-20T10:00:00.000Z', channel: 'whatsapp', message: 'Bonjour' },
    { id: 'e3', type: 'bidon', at: '2026-12-20T10:00:00.000Z' },
  ],
  createdAt: '2026-12-20T09:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
  ...extra,
})

const v1File = {
  app: 'devis-ginier',
  version: 1,
  settings: { company: { name: 'Ginier & Co Sàrl', phone: '022 000 00 00' } },
  quotes: [
    v1Quote(1, { name: 'Mme Dupont', phone: '079 123 45 67' }),
    v1Quote(2, { name: 'Madame Dupont', phone: '+41 79 123 45 67', address: 'Rue C 3' }),
    v1Quote(3, { name: 'M. Martin', email: 'Martin@Example.ch' }),
    v1Quote(4, { name: 'Martin', email: 'martin@example.ch' }),
    v1Quote(5, {}),
  ],
}

describe('parseImportFile (version 1)', () => {
  it('extrait et dédoublonne les clients (téléphone puis e-mail)', () => {
    const p = parseImportFile(v1File)
    expect(p.clients).toHaveLength(2)
    const dupont = p.clients.find((c) => c.phone === '079 123 45 67')
    expect(dupont?.address).toBe('Rue C 3') // complété depuis le 2e devis
    expect(p.quotes[0]?.quote.clientId).toBe(dupont?.id)
    expect(p.quotes[1]?.quote.clientId).toBe(dupont?.id)
    expect(p.quotes[2]?.quote.clientId).toBe(p.quotes[3]?.quote.clientId)
    expect(p.quotes[4]?.quote.clientId).toBeNull()
  })

  it('reprend l’historique valide et ignore les types inconnus', () => {
    const p = parseImportFile(v1File)
    const evts = p.quotes[0]?.events ?? []
    expect(evts.map((e) => e.type)).toEqual(['created', 'sent'])
    expect(evts[1]?.channel).toBe('whatsapp')
    expect(evts[1]?.message).toBe('Bonjour')
  })

  it('remplace un identifiant de ligne non UUID', () => {
    const line = parseImportFile(v1File).quotes[0]?.quote.lines[0]
    expect(line?.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(line?.unitPrice).toBe(800)
  })

  it('refuse un fichier sans devis', () => {
    expect(() => parseImportFile({ foo: 1 })).toThrow()
  })
})

describe('runImport + mode démo', () => {
  it('importe, ignore les doublons et reprend la numérotation', async () => {
    const store = createLocalStore()
    const r1 = await runImport(store, parseImportFile(v1File), true)
    expect(r1).toEqual({ quotes: 5, skipped: 0, clients: 2, clientsReused: 0 })
    expect((await store.getSettings()).company.phone).toBe('022 000 00 00')

    const r2 = await runImport(store, parseImportFile(v1File), false)
    expect(r2.quotes).toBe(0)
    expect(r2.skipped).toBe(5)
    expect(r2.clientsReused).toBe(2)

    const list = await store.listQuotes()
    expect(list).toHaveLength(5)
    const first = list.find((q) => q.number === 'D-2026-001')
    expect(first?.clientName).toBe('Mme Dupont')
    expect(first?.total).toBe(800)
    expect(first?.lastContactAt).toBe('2026-12-20T10:00:00.000Z')

    const created = await store.createQuote()
    expect(created.number).toBe(`D-${new Date().getFullYear()}-${new Date().getFullYear() === 2026 ? '006' : '001'}`)
  })

  it('round-trip : export v2 puis import dans un stockage vide', async () => {
    const a = createLocalStore()
    await runImport(a, parseImportFile(v1File), false)
    const exported = JSON.parse(JSON.stringify(await a.exportAll())) as unknown
    ;(globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage()
    const b = createLocalStore()
    const r = await runImport(b, parseImportFile(exported), false)
    expect(r.quotes).toBe(5)
    expect(r.clients).toBe(2)
    const q = (await b.listQuotes()).find((x) => x.number === 'D-2026-003')
    expect(q?.clientEmail.toLowerCase()).toBe('martin@example.ch')
    expect((await b.listEvents(q?.id ?? '')).length).toBe(2)
  })

  it('recherche de client par nom ou par chiffres du téléphone', async () => {
    const store = createLocalStore()
    await runImport(store, parseImportFile(v1File), false)
    expect(await store.listClients('dupont')).toHaveLength(1)
    expect(await store.listClients('0791234')).toHaveLength(1)
    expect(await store.listClients('example.ch')).toHaveLength(1)
    expect(await store.listClients('zzz')).toHaveLength(0)
  })

  it('suppression : seulement un brouillon jamais envoyé', async () => {
    const store = createLocalStore()
    await runImport(store, parseImportFile(v1File), false)
    const draft = await store.createQuote()
    const sent = (await store.listQuotes()).find((q) => q.number === 'D-2026-001')
    await expect(store.deleteQuote(sent?.id ?? '')).rejects.toThrow()
    await store.deleteQuote(draft.id)
    expect(await store.getQuote(draft.id)).toBeNull()
  })

  it('détecte les données de la phase 0 restées dans le navigateur', () => {
    localStorage.setItem('ginier.quotes.v1', JSON.stringify(v1File.quotes))
    expect(readLegacyLocalQuotes()).toHaveLength(5)
    localStorage.setItem('ginier.v2.quotes', '[]')
    expect(readLegacyLocalQuotes()).toBeNull()
  })
})
