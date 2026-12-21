import { beforeEach, describe, it } from 'vitest'
import { createLocalStore } from '../local'
import { workScenario } from './workScenario'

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

describe('planning et heures en mode démo', () => {
  it('heure du rendez-vous, saisie d’équipe, contrôles, suppression', async () => {
    await workScenario(createLocalStore())
  })
})
