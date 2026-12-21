import { describe, expect, it } from 'vitest'
import type { Expense } from '../../types'
import { byNewestExpense, expenseStats, expensesCsv, monthRange, photoFileNames, reimbursementsDue, searchExpense } from '../expenses'

const base: Expense = {
  id: 'e1', date: '2026-12-21', amount: 87.43, vatAmount: 6.55, supplier: 'Station Shell', category: 'Carburant',
  payment: 'card', reimbursedAt: null, quoteId: null, note: '', photoPath: 'e1/a.jpg', createdBy: 'u1',
  createdAt: '2026-12-21T10:00:00Z', updatedAt: '2026-12-21T10:00:00Z',
}
const ex = (p: Partial<Expense>): Expense => ({ ...base, ...p })

describe('dépenses', () => {
  it('mois : premier et dernier jour', () => {
    expect(monthRange('2026-12-21')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(monthRange('2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
  })

  it('totaux par catégorie, au centime', () => {
    const s = expenseStats([ex({}), ex({ id: 'e2', amount: 0.1 }), ex({ id: 'e3', amount: 0.2, category: '' })])
    expect(s.total).toBe(87.73)
    expect(s.byCategory).toEqual([
      { category: 'Carburant', total: 87.53, count: 2 },
      { category: 'Sans catégorie', total: 0.2, count: 1 },
    ])
  })

  it('à rembourser : payé de sa poche et pas encore remboursé, par personne', () => {
    const r = reimbursementsDue([
      ex({ payment: 'personal' }),
      ex({ id: 'e2', payment: 'personal', amount: 10 }),
      ex({ id: 'e3', payment: 'personal', reimbursedAt: '2026-12-22' }),
      ex({ id: 'e4', payment: 'personal', createdBy: 'u2', amount: 5 }),
      ex({ id: 'e5' }),
    ])
    expect(r).toEqual([
      { userId: 'u1', total: 97.43, count: 2 },
      { userId: 'u2', total: 5, count: 1 },
    ])
  })

  it('recherche et tri', () => {
    expect(searchExpense(ex({}), 'shell')).toBe(true)
    expect(searchExpense(ex({}), '87.43')).toBe(true)
    expect(searchExpense(ex({}), '21.12')).toBe(true)
    expect(searchExpense(ex({}), 'repas')).toBe(false)
    const list = [ex({ id: 'a', date: '2026-11-01' }), ex({ id: 'b' }), ex({ id: 'c', createdAt: '2026-12-21T11:00:00Z' })]
    expect(list.sort(byNewestExpense).map((e) => e.id)).toEqual(['c', 'b', 'a'])
  })

  it('noms des photos : lisibles et uniques', () => {
    const n = photoFileNames([ex({}), ex({ id: 'e2', createdAt: '2026-12-21T11:00:00Z' }), ex({ id: 'e3', photoPath: null })])
    expect(n.get('e1')).toBe('2026-12-21_Carburant_Station-Shell_87.43.jpg')
    expect(n.get('e2')).toBe('2026-12-21_Carburant_Station-Shell_87.43-2.jpg')
    expect(n.has('e3')).toBe(false)
  })

  it('export CSV : période, colonnes, séparateur ;', () => {
    const csv = expensesCsv(
      [ex({ note: 'Plein; camion\nà Genève', payment: 'personal', reimbursedAt: '2026-12-22', quoteId: 'q1' }), ex({ id: 'old', date: '2025-01-01' })],
      '2026-01-01',
      '2026-12-31',
      { memberNames: new Map([['u1', 'Calvin']]), quoteNumbers: new Map([['q1', 'D-2026-004']]) },
    )
    const lines = csv.split('\r\n')
    expect(csv.startsWith('\uFEFFDate;Fournisseur;Catégorie;Montant TTC;TVA;Paiement')).toBe(true)
    expect(lines[1]).toBe('21.12.2026;Station Shell;Carburant;87.43;6.55;Payé de ma poche;22.12.2026;D-2026-004;"Plein; camion à Genève";Calvin;2026-12-21_Carburant_Station-Shell_87.43.jpg')
    expect(lines).toHaveLength(3)
  })
})
