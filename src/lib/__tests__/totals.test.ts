import { describe, expect, it } from 'vitest'
import { computeTotals, lineTotal } from '../totals'

/** Vrai si le montant est un multiple de 0.05 (pas de 1 ou 2 centimes). */
const isMultipleOf05 = (n: number) => Math.abs(Math.round(n * 100) % 5) === 0

describe('lineTotal', () => {
  it('arrondit chaque ligne à 0.05', () => {
    expect(lineTotal({ quantity: 2.5, unitPrice: 33.33 })).toBe(83.35) // 83.325
    expect(lineTotal({ quantity: 1, unitPrice: 1234.52 })).toBe(1234.5)
    expect(lineTotal({ quantity: 3, unitPrice: 12.34 })).toBe(37) // 37.02
    expect(lineTotal({ quantity: 1.5, unitPrice: 65 })).toBe(97.5)
  })
})

describe('computeTotals', () => {
  const lines = [
    { quantity: 4, unitPrice: 65 }, // 260.00
    { quantity: 1, unitPrice: 180 }, // 180.00
    { quantity: 2.5, unitPrice: 33.33 }, // 83.325 → 83.35
  ]

  it('sans TVA : sous-total = somme des lignes arrondies', () => {
    const t = computeTotals(lines, 0, null)
    expect(t.subtotal).toBe(523.35)
    expect(t.totalVAT).toBe(0)
    expect(t.total).toBe(523.35)
  })

  it('rabais arrondi à 0.05', () => {
    const t = computeTotals(lines, 23.37, null) // → 23.35
    expect(t.discount).toBe(23.35)
    expect(t.totalHT).toBe(500)
    expect(t.total).toBe(500)
  })

  it('TVA 8.1 % calculée sur le HT après rabais', () => {
    const t = computeTotals([{ quantity: 1, unitPrice: 1000 }], 100, 8.1)
    expect(t.totalHT).toBe(900)
    expect(t.totalVAT).toBe(72.9)
    expect(t.total).toBe(972.9)
  })

  it('TVA arrondie à 0.05', () => {
    const t = computeTotals([{ quantity: 3, unitPrice: 123.45 }], 0, 8.1)
    expect(t.totalHT).toBe(370.35)
    expect(t.totalVAT).toBe(30) // 29.998
    expect(t.total).toBe(400.35)
    const t2 = computeTotals([{ quantity: 1, unitPrice: 101 }], 0, 8.1)
    expect(t2.totalVAT).toBe(8.2) // 8.181
    expect(t2.total).toBe(109.2)
  })

  it('aucun montant ne finit à 1 ou 2 centimes', () => {
    for (let i = 0; i < 500; i++) {
      const ls = Array.from({ length: 1 + (i % 5) }, (_, k) => ({
        quantity: ((i * 7 + k * 3) % 40) / 4,
        unitPrice: ((i * 131 + k * 17) % 100000) / 100,
      }))
      const t = computeTotals(ls, (i * 37) % 5000 / 100, i % 2 ? 8.1 : null)
      for (const v of [t.subtotal, t.discount, t.totalHT, t.totalVAT, t.total, ...ls.map(lineTotal)]) {
        expect(isMultipleOf05(v)).toBe(true)
      }
      expect(t.total).toBeCloseTo(t.totalHT + t.totalVAT, 6)
    }
  })

  it('le rabais ne rend jamais le total négatif', () => {
    const t = computeTotals([{ quantity: 1, unitPrice: 100 }], 500, null)
    expect(t.discount).toBe(100)
    expect(t.total).toBe(0)
  })

  it('devis vide', () => {
    expect(computeTotals([], 0, 8.1).total).toBe(0)
  })
})
