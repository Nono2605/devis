import { describe, expect, it } from 'vitest'
import { amountsIn, findDate, parseReceipt } from '../receipt'

const CATS = ['Carburant', 'Location camion', 'Matériel', 'Repas', 'Parking', 'Autre']

describe('lecture de ticket', () => {
  it('montants', () => {
    expect(amountsIn("Total CHF 1'234.50")).toEqual([1234.5])
    expect(amountsIn('2 x 3,50   7,00')).toEqual([3.5, 7])
    expect(amountsIn('Tel 022 345 67 89')).toEqual([])
  })
  it('dates', () => {
    expect(findDate('Date: 24.12.2026 14:32', '2026-12-26')).toBe('2026-12-24')
    expect(findDate('24/12/26', '2026-12-26')).toBe('2026-12-24')
    expect(findDate('31.02.2026 puis 03.01.2026', '2026-12-26')).toBe('2026-01-03')
    expect(findDate('le 24.12.2030', '2026-12-26')).toBeNull()
  })
  it('station-service', () => {
    const r = parseReceipt(
      `MIGROL SERVICE
Route de Meyrin 12
1217 Meyrin
24.12.2026 07:41
Diesel   45.30 L x 1.909
                     86.50
TOTAL CHF            86.50
Carte Maestro        86.50
TVA 8.1% de 80.02     6.48`,
      '2026-12-26',
      CATS,
    )
    expect(r).toEqual({ amount: 86.5, date: '2026-12-24', vatAmount: 6.48, supplier: 'Migrol', category: 'Carburant' })
  })
  it('magasin en allemand, deux taux de TVA, rendu de monnaie', () => {
    const r = parseReceipt(
      `Hornbach Baumarkt
Klebeband 3 x 4.95   14.85
Kartons   10 x 2.90  29.00
Zwischensumme        43.85
Total CHF            43.85
Bar                  50.00
Rückgeld              6.15
MWST 8.1%  40.56      3.29
MWST 2.6%   0.00      0.00`,
      '2026-12-26',
      CATS,
    )
    expect(r.amount).toBe(43.85)
    expect(r.vatAmount).toBe(3.29)
    expect(r.supplier).toBe('Hornbach')
    expect(r.category).toBe('Matériel')
    expect(r.date).toBeNull()
  })
  it('texte illisible : rien d’inventé', () => {
    expect(parseReceipt('~~ ## ..', '2026-12-26', CATS)).toEqual({ amount: null, date: null, vatAmount: null, supplier: null, category: null })
  })
})
