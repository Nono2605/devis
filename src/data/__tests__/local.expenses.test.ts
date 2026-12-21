import { beforeEach, describe, expect, it } from 'vitest'
import { createLocalStore } from '../local'
import { expenseScenario } from './expenseScenario'

beforeEach(() => {
  const m = new Map<string, string>()
  globalThis.localStorage = {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size
    },
  }
})

describe('dépenses en mode démo', () => {
  it('saisie, remboursement, lien au devis, suppression', async () => {
    await expenseScenario(createLocalStore())
  })

  it('photo : envoi, affichage, suppression avec la dépense', async () => {
    const store = createLocalStore()
    const e = await store.createExpense({ amount: 5 })
    const path = await store.uploadExpensePhoto(e.id, new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])], { type: 'image/jpeg' }))
    await store.saveExpense({ ...e, photoPath: path })
    expect(await store.expensePhotoUrl(path)).toMatch(/^data:image\/jpeg;base64,\/9j\//)
    await store.deleteExpense(e.id)
    await expect(store.expensePhotoUrl(path)).rejects.toThrow()
  })
})
