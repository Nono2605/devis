/**
 * Test d'intégration de la couche Supabase (supabase-js + PostgREST + Postgres + RLS).
 * Ignoré par défaut. Lancé par scripts/test-api.sh sur une base de test locale :
 * SUPABASE_IT_URL=http://localhost:54321 SUPABASE_IT_JWT_SECRET=… npx vitest run supabase.integration
 */
import { createHmac } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../defaults'
import { parseImportFile, runImport } from '../import'
import { createSupabaseStore } from '../supabase'
import { expenseScenario } from './expenseScenario'
import { workScenario } from './workScenario'
import { invoiceScenario } from './invoiceScenario'

const URL = process.env.SUPABASE_IT_URL
const SECRET = process.env.SUPABASE_IT_JWT_SECRET ?? ''

const OWNER = '00000000-0000-0000-0000-00000000000a'
const STAFF = '00000000-0000-0000-0000-00000000000b'
const STRANGER = '00000000-0000-0000-0000-00000000000c'

function b64(data: string | Buffer) {
  return Buffer.from(data).toString('base64url')
}
function jwt(payload: Record<string, unknown>) {
  const head = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = b64(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + 3600 }))
  return `${head}.${body}.${b64(createHmac('sha256', SECRET).update(`${head}.${body}`).digest())}`
}
function client(token: string) {
  return createClient(URL as string, token, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
}
const anonToken = () => jwt({ role: 'anon' })
const userToken = (sub: string) => jwt({ role: 'authenticated', sub })

describe.skipIf(!URL)('Supabase (intégration)', () => {
  it('sans session : aucune donnée lisible', async () => {
    const sb = client(anonToken())
    for (const table of ['quotes', 'clients', 'quote_events', 'quote_lines', 'members', 'settings', 'invoices', 'invoice_events', 'expenses', 'work_entries']) {
      const { data, error } = await sb.from(table).select('*')
      expect(error !== null || (data ?? []).length === 0, table).toBe(true)
    }
    const rpc = await sb.rpc('next_number', { p_key: 'quote' })
    expect(rpc.error).not.toBeNull()
  })

  it('connecté mais pas membre : 0 ligne, aucune écriture', async () => {
    const store = createSupabaseStore(client(userToken(STRANGER)))
    expect(await store.listQuotes()).toHaveLength(0)
    expect(await store.listClients()).toHaveLength(0)
    await expect(store.createQuote()).rejects.toThrow()
    await expect(store.createClient({ name: 'x' })).rejects.toThrow()
  })

  it('parcours complet d’un employé : client, devis, lignes, historique', async () => {
    const store = createSupabaseStore(client(userToken(STAFF)))
    const c = await store.createClient({ name: 'Famille Rossi', phone: '078 765 43 21', email: 'rossi@example.ch' })
    expect((await store.listClients('rossi')).map((x) => x.id)).toContain(c.id)
    expect((await store.listClients('0787654')).map((x) => x.id)).toContain(c.id)
    expect((await store.listClients('765 43')).map((x) => x.id)).toContain(c.id)
    expect(await store.listClients('a,b(c)"d')).toBeDefined() // caractères spéciaux sans erreur

    const q = await store.createQuote({ clientId: c.id })
    expect(q.number).toMatch(/^D-\d{4}-\d{3,}$/)
    expect(q.clientId).toBe(c.id)
    expect(q.validUntil).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    await store.saveQuote({
      ...q,
      origin: { address: 'Rue du Rhône 1', zip: '1204', city: 'Genève', country: 'CH', floor: '3', elevator: true },
      moveDate: '2027-04-01',
      lines: [
        { id: crypto.randomUUID(), description: 'Déménageurs', quantity: 6, unit: 'h', unitPrice: 165 },
        { id: crypto.randomUUID(), description: 'Camion', quantity: 1, unit: 'forfait', unitPrice: 180.02 },
      ],
      discount: 10,
    })
    const loaded = await store.getQuote(q.id)
    expect(loaded?.lines.map((l) => l.description)).toEqual(['Déménageurs', 'Camion'])
    expect(loaded?.origin).toEqual({ address: 'Rue du Rhône 1', zip: '1204', city: 'Genève', country: 'CH', floor: '3', elevator: true })
    expect(loaded?.moveDate).toBe('2027-04-01')

    // total recalculé et stocké (990 + 180 − 10 = 1160, arrondis à 0.05)
    const summary = (await store.listQuotes()).find((s) => s.id === q.id)
    expect(summary?.total).toBe(1160)
    expect(summary?.clientName).toBe('Famille Rossi')

    // envoi + relance → historique et compteur de relances
    await store.saveQuote({ ...(loaded as NonNullable<typeof loaded>), status: 'envoye', sentAt: new Date().toISOString() })
    await store.addEvent(q.id, { type: 'sent', channel: 'whatsapp', message: 'Bonjour' })
    await store.addEvent(q.id, { type: 'reminder', channel: 'email', message: 'Relance' })
    const events = await store.listEvents(q.id)
    expect(events.map((e) => e.type)).toEqual(['created', 'sent', 'reminder'])
    expect(events.every((e) => e.userId === STAFF)).toBe(true)
    const s2 = (await store.listQuotes()).find((s) => s.id === q.id)
    expect(s2?.reminderCount).toBe(1)
    expect(s2?.lastContactAt).toBeTruthy()

    // options de relance (phase 2)
    const current = await store.getQuote(q.id)
    expect(current?.noReminder).toBe(false)
    await store.saveQuote({ ...(current as NonNullable<typeof current>), noReminder: true, autoReminder: true })
    const s3 = (await store.listQuotes()).find((s) => s.id === q.id)
    expect(s3?.noReminder).toBe(true)
    expect(s3?.autoReminder).toBe(true)
    expect(s3?.sentAt).toBeTruthy()
    expect(s3?.createdAt).toBeTruthy()

    expect((await store.listClientQuotes(c.id)).map((x) => x.id)).toEqual([q.id])
    const clientEvents = await store.listClientEvents(c.id)
    expect(clientEvents).toHaveLength(3)
    expect(clientEvents[0]?.quoteNumber).toBe(q.number)

    // un devis envoyé ne se supprime pas
    await expect(store.deleteQuote(q.id)).rejects.toThrow(/brouillon/)

    // un brouillon si
    const draft = await store.createQuote()
    await store.deleteQuote(draft.id)
    expect(await store.getQuote(draft.id)).toBeNull()

    // paramètres : lecture oui, écriture non (staff)
    expect((await store.getSettings()).company.name).toBe(DEFAULT_SETTINGS.company.name)
    await expect(store.saveSettings(DEFAULT_SETTINGS)).rejects.toThrow(/patron/)
    expect((await store.listMembers()).length).toBe(2)
  })

  it('factures : brouillon, émission, immuabilité en base, paiement, avoir', async () => {
    await invoiceScenario(createSupabaseStore(client(userToken(STAFF))), DEFAULT_SETTINGS)
  })

  it('dépenses : saisie, remboursement, lien au devis ; suppression limitée à l’auteur et au patron', async () => {
    const staff = createSupabaseStore(client(userToken(STAFF)))
    await expenseScenario(staff)
    const owner = createSupabaseStore(client(userToken(OWNER)))
    const mine = await owner.createExpense({ amount: 9.9 })
    await expect(staff.deleteExpense(mine.id)).rejects.toThrow(/patron/)
    const stranger = createSupabaseStore(client(userToken(STRANGER)))
    expect(await stranger.listExpenses()).toHaveLength(0)
    await expect(stranger.createExpense({ amount: 1 })).rejects.toThrow()
    await owner.deleteExpense(mine.id)
  })

  it('planning et heures : heure du rendez-vous, saisie d’équipe ; modification limitée à l’auteur et au patron', async () => {
    const staff = createSupabaseStore(client(userToken(STAFF)))
    const other = await workScenario(staff)
    const owner = createSupabaseStore(client(userToken(OWNER)))
    const [mine] = await owner.createWorkEntries([{ date: '2027-01-15', employeeId: 'e9', employeeName: 'Patron', start: '08:00', end: '10:00' }])
    await expect(staff.saveWorkEntry({ ...mine!, note: 'x' })).rejects.toThrow(/patron/)
    await expect(staff.deleteWorkEntry(mine!.id)).rejects.toThrow(/patron/)
    await owner.saveWorkEntry({ ...other, note: 'vu' })
    await owner.deleteWorkEntry(mine!.id)
    expect(await createSupabaseStore(client(userToken(STRANGER))).listWorkEntries()).toHaveLength(0)
  })

  it('demandes du site : lecture, lien au devis, contenu figé, suppression par le patron', async () => {
    // demande « Mme Site » laissée par supabase/tests/rls_test.sql (insérée comme le ferait la fonction « demande »)
    const staff = createSupabaseStore(client(userToken(STAFF)))
    const owner = createSupabaseStore(client(userToken(OWNER)))
    const list = await staff.listRequests()
    const r = list.find((x) => x.name === 'Mme Site')
    expect(r).toMatchObject({ status: 'nouvelle', phone: '079 000 00 00', data: { Prestation: 'Déménagement' }, quoteId: null })
    const quote = await staff.createQuote()
    await staff.setRequestStatus(r?.id ?? '', 'devis', quote.id)
    expect(await staff.getQuoteRequest(quote.id)).toMatchObject({ id: r?.id, status: 'devis' })
    await staff.setRequestStatus(r?.id ?? '', 'nouvelle')
    expect((await staff.getRequest(r?.id ?? ''))?.quoteId).toBe(quote.id)
    await expect(staff.deleteRequest(r?.id ?? '')).rejects.toThrow(/seul le patron/)
    const stranger = createSupabaseStore(client(userToken(STRANGER)))
    expect(await stranger.listRequests()).toEqual([])
    await owner.deleteRequest(r?.id ?? '')
    expect(await owner.getRequest(r?.id ?? '')).toBeNull()
  })

  it('liens de formulaire : création par un employé, jeton secret, retrait', async () => {
    const staff = createSupabaseStore(client(userToken(STAFF)))
    const link = await staff.createRequestLink({ name: ' M. Bouche ', phone: '079 222 33 44', email: '' })
    expect(link).toMatchObject({ name: 'M. Bouche', usedAt: null, requestId: null })
    expect(link.token).toMatch(/^[0-9a-f]{64}$/)
    expect(new Date(link.expiresAt).getTime() - Date.now()).toBeGreaterThan(29 * 24 * 3600 * 1000)
    expect((await staff.listRequestLinks()).some((l) => l.id === link.id)).toBe(true)
    expect(await createSupabaseStore(client(userToken(STRANGER))).listRequestLinks()).toEqual([])
    await staff.deleteRequestLink(link.id)
    expect((await staff.listRequestLinks()).some((l) => l.id === link.id)).toBe(false)
  })

  it('le patron modifie les paramètres', async () => {
    const store = createSupabaseStore(client(userToken(OWNER)))
    await store.saveSettings({ ...DEFAULT_SETTINGS, reminderDays: 7 })
    expect((await store.getSettings()).reminderDays).toBe(7)
  })

  it('import d’un export de la phase 0, puis numérotation qui continue', async () => {
    const store = createSupabaseStore(client(userToken(OWNER)))
    const year = new Date().getFullYear()
    const file = {
      app: 'devis-ginier',
      version: 1,
      quotes: [
        {
          id: crypto.randomUUID(),
          number: `D-${year}-090`,
          status: 'accepte',
          client: { name: 'Import Test', phone: '076 111 22 33', email: '', address: '' },
          origin: { address: 'A', floor: '', elevator: false },
          destination: { address: 'B', floor: '', elevator: false },
          moveDate: '',
          volume: '',
          notes: '',
          lines: [{ id: 'l1', description: 'Forfait', quantity: 1, unit: '', unitPrice: 500 }],
          discount: 0,
          vatRate: 8.1,
          validUntil: '',
          sentAt: '2026-11-01T10:00:00.000Z',
          acceptedAt: '2026-11-03T10:00:00.000Z',
          events: [
            { id: 'a', type: 'created', at: '2026-11-01T09:00:00.000Z' },
            { id: 'b', type: 'accepted', at: '2026-11-03T10:00:00.000Z' },
          ],
          createdAt: '2026-11-01T09:00:00.000Z',
          updatedAt: '2026-11-03T10:00:00.000Z',
        },
      ],
    }
    const r = await runImport(store, parseImportFile(file), false)
    expect(r.quotes).toBe(1)
    const again = await runImport(store, parseImportFile(file), false)
    expect(again).toMatchObject({ quotes: 0, skipped: 1, clientsReused: 1 })

    const imported = (await store.listQuotes()).find((q) => q.number === `D-${year}-090`)
    expect(imported?.status).toBe('accepte')
    expect(imported?.total).toBe(540.5) // 500 + TVA 8.1 % (40.50)
    const ev = await store.listEvents(imported?.id ?? '')
    expect(ev.map((e) => e.at.slice(0, 10))).toEqual(['2026-11-01', '2026-11-03'])

    const next = await store.createQuote()
    expect(next.number).toBe(`D-${year}-091`)

    const exported = await store.exportAll()
    expect(exported.version).toBe(2)
    expect(exported.quotes.some((q) => q.number === `D-${year}-090`)).toBe(true)
  })
})
