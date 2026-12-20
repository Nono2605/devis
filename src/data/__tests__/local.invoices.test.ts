import { beforeEach, describe, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../defaults'
import { createLocalStore } from '../local'
import { invoiceScenario } from './invoiceScenario'

// stockage local minimal (tests sous Node)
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

describe('factures en mode démo', () => {
  it('brouillon, émission, immuabilité, paiement, avoir', async () => {
    await invoiceScenario(createLocalStore(), DEFAULT_SETTINGS)
  })
})
