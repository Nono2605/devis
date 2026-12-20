import { describe, expect, it } from 'vitest'
import { computeTotals } from '../totals'

const lines = [
  { quantity: 4, unitPrice: 65 }, // 260
  { quantity: 1, unitPrice: 180 }, // 180
  { quantity: 2.5, unitPrice: 33.33 }, // 83.325 → 83.33
]

describe('computeTotals', () => {
  it('sans TVA : total arrondi à 0.05', () => {
    const t = computeTotals(lines, 0, null)
    expect(t.subtotal).toBe(523.33)
    expect(t.totalVAT).toBe(0)
    expect(t.total).toBe(523.35)
    expect(t.rounding).toBe(0.02)
  })

  it('avec rabais', () => {
    const t = computeTotals(lines, 23.33, null)
    expect(t.totalHT).toBe(500)
    expect(t.total).toBe(500)
  })

  it('TVA 8.1 % calculée sur le HT après rabais', () => {
    const t = computeTotals([{ quantity: 1, unitPrice: 1000 }], 100, 8.1)
    expect(t.totalHT).toBe(900)
    expect(t.totalVAT).toBe(72.9)
    expect(t.total).toBe(972.9)
  })

  it('TVA avec arrondi final', () => {
    const t = computeTotals([{ quantity: 3, unitPrice: 123.45 }], 0, 8.1)
    expect(t.totalHT).toBe(370.35)
    expect(t.totalVAT).toBe(30)
    expect(t.totalRaw).toBe(400.35)
    expect(t.total).toBe(400.35)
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
