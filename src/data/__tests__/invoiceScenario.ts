/** Parcours de facturation commun au mode démo et à Supabase (mêmes règles attendues). */
import { expect } from 'vitest'
import { creditNoteDraft, draftFromQuote, dueDate, finalizeSnapshot, recompute } from '../../lib/invoices'
import { toISODate } from '../../lib/format'
import type { Settings } from '../../types'
import type { DataStore } from '../types'

export async function invoiceScenario(store: DataStore, settingsIn: Settings) {
  const settings: Settings = {
    ...settingsIn,
    bank: { iban: 'CH93 0076 2011 6238 5295 7', holder: 'Ginier & Co Sàrl', street: 'Rue Exemple', buildingNumber: '1', zip: '1200', city: 'Genève', country: 'CH' },
  }
  const client = await store.createClient({ name: 'Client facture', address: 'Rue du Test 4, 1205 Genève' })
  const quote = await store.createQuote({ clientId: client.id })
  quote.lines = [{ id: crypto.randomUUID(), description: 'Déménageurs', quantity: 4, unit: 'h', unitPrice: 130 }]
  quote.status = 'accepte'
  await store.saveQuote(quote)

  // brouillon depuis le devis, modifiable
  const draft = await store.createInvoice({
    kind: 'invoice',
    quoteId: quote.id,
    clientId: client.id,
    creditNoteFor: null,
    snapshot: draftFromQuote(quote, client, settings),
  })
  expect(draft.status).toBe('draft')
  expect(draft.number).toBeNull()
  draft.snapshot = recompute({ ...draft.snapshot, lines: [...draft.snapshot.lines, { id: crypto.randomUUID(), description: 'Heure supplémentaire', quantity: 1, unit: 'h', unitPrice: 130 }] })
  await store.saveInvoiceDraft(draft)
  expect((await store.getInvoice(draft.id))?.total).toBe(650)
  expect((await store.listQuoteInvoices(quote.id)).map((i) => i.id)).toEqual([draft.id])

  // émission
  const today = toISODate(new Date())
  const issued = await store.issueInvoice(draft.id, finalizeSnapshot(draft.snapshot, client, settings), today, dueDate(today, settings))
  expect(issued.number).toMatch(/^F-\d{4}-\d{4}$/)
  expect(issued.status).toBe('issued')
  expect(issued.qrReference).toMatch(/^RF\d{2}\d{8}$/)
  expect(issued.snapshot.bank.iban).toBe('CH9300762011623852957')
  expect(issued.dueDate).toBe(dueDate(today, settings))
  expect((await store.listEvents(quote.id)).some((e) => e.type === 'invoiced')).toBe(true)

  // immuable
  await expect(store.saveInvoiceDraft({ ...issued, snapshot: recompute({ ...issued.snapshot, discount: 50 }) })).rejects.toThrow(/modification interdite/)
  await expect(store.deleteInvoiceDraft(issued.id)).rejects.toThrow()
  await expect(store.issueInvoice(issued.id, issued.snapshot, today, null)).rejects.toThrow(/déjà émise/)

  // paiement
  expect((await store.setInvoicePaid(issued.id, today)).status).toBe('paid')
  expect((await store.setInvoicePaid(issued.id, null)).status).toBe('issued')

  // rappel de paiement enregistré
  await store.addInvoiceEvent(issued.id, { type: 'payment_reminder', channel: 'whatsapp', message: 'Rappel' })
  const evs = await store.listInvoiceEvents(issued.id)
  expect(evs.map((e) => e.type)).toEqual(['created', 'issued', 'paid', 'unpaid', 'payment_reminder'])

  // avoir → la facture est annulée
  const credit = await store.createInvoice({
    kind: 'credit_note',
    quoteId: quote.id,
    clientId: client.id,
    creditNoteFor: issued.id,
    snapshot: creditNoteDraft(issued),
  })
  const creditIssued = await store.issueInvoice(credit.id, credit.snapshot, today, null)
  expect(creditIssued.number).toMatch(/^A-\d{4}-\d{4}$/)
  expect(creditIssued.qrReference).toBeNull()
  expect((await store.getInvoice(issued.id))?.status).toBe('cancelled')
  await expect(store.setInvoicePaid(issued.id, today)).rejects.toThrow()

  // brouillon supprimable
  const tmp = await store.createInvoice({ kind: 'invoice', quoteId: null, clientId: client.id, creditNoteFor: null, snapshot: draft.snapshot })
  await store.deleteInvoiceDraft(tmp.id)
  expect(await store.getInvoice(tmp.id)).toBeNull()

  expect((await store.listClientInvoices(client.id)).map((i) => i.number).sort()).toEqual([creditIssued.number, issued.number].sort())
  const exp = await store.exportAll()
  expect(exp.invoices?.length).toBeGreaterThanOrEqual(2)
}
