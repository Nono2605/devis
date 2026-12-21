/** Parcours des dépenses commun au mode démo et à Supabase (mêmes règles attendues). */
import { expect } from 'vitest'
import type { DataStore } from '../types'

export async function expenseScenario(store: DataStore) {
  const quote = await store.createQuote()
  const e = await store.createExpense({ date: '2026-12-21', amount: 87.43, supplier: 'Station', category: 'Carburant', payment: 'personal', quoteId: quote.id })
  expect(e.amount).toBe(87.43)
  expect(e.reimbursedAt).toBeNull()
  expect(e.createdBy).toBeTruthy()

  await store.saveExpense({ ...e, reimbursedAt: '2026-12-22', vatAmount: 6.55, note: 'Plein du camion' })
  const saved = await store.getExpense(e.id)
  expect(saved?.reimbursedAt).toBe('2026-12-22')
  expect(saved?.vatAmount).toBe(6.55)
  expect((await store.listQuoteExpenses(quote.id)).map((x) => x.id)).toEqual([e.id])

  // passer en carte de l'entreprise efface la date de remboursement
  await store.saveExpense({ ...saved!, payment: 'card' })
  expect((await store.getExpense(e.id))?.reimbursedAt).toBeNull()

  await expect(store.createExpense({ amount: 0 })).rejects.toThrow()

  const older = await store.createExpense({ date: '2026-11-02', amount: 12, category: 'Repas' })
  expect((await store.listExpenses()).map((x) => x.id).slice(0, 2)).toEqual([e.id, older.id])

  await store.deleteExpense(older.id)
  expect(await store.getExpense(older.id)).toBeNull()
  return e
}
