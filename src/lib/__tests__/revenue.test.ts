import { describe, expect, it } from 'vitest'
import { periodOf, quoteOutcomes, revenueSummary } from '../revenue'
import type { Expense, Invoice, QuoteSummary } from '../../types'

const inv = (o: Partial<Invoice> & { ht: number; vat: number }): Invoice =>
  ({
    id: Math.random().toString(36),
    kind: 'invoice',
    number: 'F-1',
    quoteId: null,
    clientId: null,
    status: 'issued',
    issueDate: '2027-03-10',
    dueDate: null,
    paidAt: null,
    paymentMethod: null,
    total: o.ht + o.vat,
    qrReference: null,
    creditNoteFor: null,
    createdAt: '',
    updatedAt: '',
    snapshot: { totals: { subtotal: o.ht, discount: 0, totalHT: o.ht, vatRate: o.vat ? 8.1 : null, totalVAT: o.vat, total: o.ht + o.vat } },
    ...o,
  }) as unknown as Invoice

const exp = (amount: number, vatAmount: number | null, date = '2027-03-05', category = 'Carburant'): Expense =>
  ({ id: Math.random().toString(36), date, amount, vatAmount, supplier: '', category, payment: 'card', reimbursedAt: null, quoteId: null, note: '', photoPath: null, createdBy: null, createdAt: '', updatedAt: '' }) as Expense

const march = periodOf('2027-03')

describe('revenus et charges', () => {
  it('assujetti : CA hors TVA, avoirs déduits, TVA des tickets récupérable', () => {
    const r = revenueSummary(
      [
        inv({ ht: 1000, vat: 81, status: 'paid', paidAt: '2027-03-20T10:00:00Z' }),
        inv({ ht: 500, vat: 40.5, status: 'cancelled' }),
        inv({ ht: 500, vat: 40.5, kind: 'credit_note' }),
        inv({ ht: 300, vat: 24.3, status: 'draft' }),
        inv({ ht: 700, vat: 56.7, issueDate: '2027-04-01' }),
      ],
      [exp(108.1, 8.1), exp(50, null, '2027-03-31', 'Matériel'), exp(99, 9, '2027-02-28')],
      march,
      true,
    )
    expect(r.invoiceCount).toBe(3)
    expect(r.revenueHT).toBe(1000)
    expect(r.vatCollected).toBe(81)
    expect(r.revenueTTC).toBe(1081)
    expect(r.collected).toBe(1081)
    expect(r.expensesTTC).toBe(158.1)
    expect(r.expensesVAT).toBe(8.1)
    expect(r.charges).toBe(150)
    expect(r.vatDue).toBe(72.9)
    expect(r.result).toBe(850)
    expect(r.byCategory).toEqual([
      { category: 'Carburant', total: 100 },
      { category: 'Matériel', total: 50 },
    ])
  })
  it('non assujetti : la TVA payée sur les tickets est une charge', () => {
    const r = revenueSummary([inv({ ht: 1000, vat: 0 })], [exp(108.1, 8.1)], march, false)
    expect(r.vatRegistered).toBe(false)
    expect(r.charges).toBe(108.1)
    expect(r.vatDue).toBe(0)
    expect(r.result).toBe(891.9)
  })
  it('une facture avec TVA rend l’entreprise assujettie, même sans le réglage', () => {
    expect(revenueSummary([inv({ ht: 100, vat: 8.1 })], [], march, false).vatRegistered).toBe(true)
  })
})

describe('devis acceptés, refusés, sans suite', () => {
  const q = (status: QuoteSummary['status'], sentAt: string | null, extra: Partial<QuoteSummary> = {}): QuoteSummary =>
    ({ id: Math.random().toString(36), status, sentAt, total: 1000, noReminder: false, updatedAt: sentAt ?? '', lastContactAt: sentAt, ...extra }) as QuoteSummary
  it('compte par statut et calcule le taux sur les devis tranchés', () => {
    const now = new Date('2027-03-31T12:00:00Z')
    const o = quoteOutcomes(
      [
        q('accepte', '2027-03-02T09:00:00Z', { total: 1500 }),
        q('accepte', '2027-03-03T09:00:00Z'),
        q('refuse', '2027-03-04T09:00:00Z'),
        q('annule', '2027-03-05T09:00:00Z'),
        q('envoye', '2027-03-01T09:00:00Z'),
        q('relance', '2027-03-20T09:00:00Z', { noReminder: true }),
        q('envoye', '2027-03-25T09:00:00Z'),
        q('brouillon', null),
        q('accepte', '2027-02-27T09:00:00Z'),
      ],
      march,
      now,
    )
    expect(o).toEqual({ sent: 7, accepted: 2, refused: 1, noFollowUp: 3, pending: 1, acceptedTotal: 2500, rate: 33 })
  })
  it('aucun devis : pas de taux', () => {
    expect(quoteOutcomes([], march).rate).toBeNull()
  })
})

describe('périodes', () => {
  it('mois et année', () => {
    expect(periodOf('2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' })
    expect(periodOf('2028')).toEqual({ from: '2028-01-01', to: '2028-12-31' })
  })
})
