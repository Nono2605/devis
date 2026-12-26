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
  it('vrai ticket Migros (texte tel que reconnu, fautes comprises)', () => {
    const text = `MIGROS
Société Coopérative Migros Genève
HW Jonction
Tel. 058 573 49 60
vuv.nigrosgeneue. ch
Désignation article Quant Prix  Rebaïs Total #
éclair vanille 1 2,90 2,0 1
Coca-Cola 33cl boîte! 1.10 1.101
Ranequins 1 1.95 1.95 1
Coquerli feuilletée 1 2.60 2.60 1
Total CHF 8.55
Espèces CHF 200.00
Rendu nonnaie 191.45
Total en EUR 9.61
# Nunéro TUA CHE-105.842.900 TUA
êr TUAt Total TUA
' 2.60 à 8,55 0.22
Satisfaction Garantie
Délai de retour : 30 jours
Liquidations / Soldes, ni repris, ni échangés
M-Cunulus votre fidélité réconpensée
Merci de votre visite
et au plaisir de vous revoir
neue
sich:
fl
ue
Fhnione 2]P10043504 261 226006300000858 Remplace
ale \\s. Enp Îick. Date
250
Filiale Utilis. Emp Tick. Date Heure
0044350 0535680 481 0043 26.12.2026 15:48:56`
    const r = parseReceipt(text, '2026-12-26', CATS)
    expect(r.amount).toBe(8.55)
    expect(r.vatAmount).toBe(0.22)
    expect(r.supplier).toBe('Migros')
    expect(r.date).toBe('2026-12-26')
  })
  it('texte illisible : rien d’inventé', () => {
    expect(parseReceipt('~~ ## ..', '2026-12-26', CATS)).toEqual({ amount: null, date: null, vatAmount: null, supplier: null, category: null })
  })
})
