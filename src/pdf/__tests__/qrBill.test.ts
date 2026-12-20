import { describe, expect, it } from 'vitest'
import { bakePath, BILL_HEIGHT, BILL_WIDTH, MM, qrBillShapes, svgToShapes } from '../qrBill'

const data = {
  currency: 'CHF' as const,
  amount: 1234.5,
  reference: '210000000003139471430009017',
  creditor: { name: 'Robert Schneider AG', address: 'Rue du Lac', buildingNumber: 1268, zip: 2501, city: 'Biel', country: 'CH', account: 'CH4431999123000889012' },
  debtor: { name: 'Pia-Maria Rutschmann', address: 'Grosse Marktgasse', buildingNumber: 28, zip: 9400, city: 'Rorschach', country: 'CH' },
}

describe('bulletin QR → formes PDF', () => {
  const shapes = qrBillShapes(data)
  const texts = shapes.flatMap((s) => (s.type === 'text' ? [s] : []))
  const find = (t: string) => texts.filter((s) => s.text === t)

  it('contient les titres, le montant, la référence et le QR', () => {
    expect(find('Récépissé')).toHaveLength(1)
    expect(find('Section paiement')).toHaveLength(1)
    expect(find('1 234.50')).toHaveLength(2)
    expect(find('21 00000 00003 13947 14300 09017')).toHaveLength(2)
    const qr = shapes.find((s) => s.type === 'path' && s.d.length > 10000)
    expect(qr).toBeTruthy()
  })

  it('place les éléments aux positions de la norme (mm)', () => {
    const at = (t: string) => find(t).map((s) => ({ x: s.x / MM, y: s.y / MM }))
    const [recu, paiement] = at('Monnaie')
    expect(recu?.x).toBeCloseTo(5, 1)
    expect(recu?.y).toBeGreaterThan(68)
    expect(paiement?.x).toBeCloseTo(67, 1)
    expect(at('Section paiement')[0]?.x).toBeCloseTo(67, 1)
    expect(find('Point de dépôt')[0]?.anchor).toBe('end')
    for (const s of texts) {
      expect(s.x).toBeGreaterThanOrEqual(0)
      expect(s.x).toBeLessThanOrEqual(BILL_WIDTH)
      expect(s.y).toBeLessThanOrEqual(BILL_HEIGHT)
    }
  })

  it('ligne de séparation verticale pointillée à 62 mm', () => {
    const line = shapes.find((s) => s.type === 'line' && s.dash)
    expect(line && line.type === 'line' && line.x1 / MM).toBeCloseTo(62, 1)
  })

  it('décode les entités et ignore les textes vides', () => {
    const s = svgToShapes('<svg x="1mm" y="2mm"><text x="0" y="0" dy="10pt" font-size="8pt">A &amp; B</text><text x="0" y="5mm" /></svg>')
    expect(s).toEqual([{ type: 'text', x: 2.835, y: 15.669, size: 8, bold: false, anchor: 'start', text: 'A & B' }])
  })
})

describe('bakePath', () => {
  it('translate et met à l’échelle les coordonnées absolues', () => {
    expect(bakePath('M1 2L3 4C5 6 7 8 9 10Z', 10, 20, 0.5)).toBe('M10.5 21L11.5 22C12.5 23 13.5 24 14.5 25Z')
    expect(bakePath('M8.5-1.25L0 0Z', 0, 0, 1)).toBe('M8.5 -1.25L0 0Z')
  })
  it('refuse les commandes relatives', () => {
    expect(() => bakePath('m1 2l3 4z', 0, 0, 1)).toThrow()
  })
})
