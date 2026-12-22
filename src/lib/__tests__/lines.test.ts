import { describe, expect, it } from 'vitest'
import { blankQuote, DEFAULT_SETTINGS, mergeSettings } from '../../data/defaults'
import { cartonLine, cartonLines, cartonSizeOf, DEFAULT_CARTONS, labourLine, normalizeCartons, withCartonSize } from '../lines'
import { prefillQuote } from '../requests'
import type { QuoteRequest } from '../../types'

const cartons = DEFAULT_CARTONS.map((c) => ({ ...c, price: c.size === 'M' ? 3.5 : 2 }))

describe('lignes de prestations', () => {
  it('main d’œuvre d’office, prix du catalogue s’il existe', () => {
    expect(labourLine([])).toMatchObject({ description: 'Main d’œuvre', unit: 'h', quantity: 1, unitPrice: 0 })
    expect(labourLine([{ id: 'a', description: 'Main d’oeuvre déménageur', unit: 'h', unitPrice: 55 }])).toMatchObject({
      description: 'Main d’oeuvre déménageur',
      unitPrice: 55,
    })
  })
  it('cartons demandés : une ligne par taille, nombre et prix des réglages', () => {
    const lines = cartonLines({ Besoin_cartons: 'Oui', Cartons_S: '10', Cartons_M: 'Plus de 50', Cartons_L: '' }, cartons)
    expect(lines.map((l) => [l.description, l.quantity, l.unit, l.unitPrice])).toEqual([
      ['Carton S (40 × 30 × 30 cm)', 10, 'carton', 2],
      ['Carton M (50 × 35 × 35 cm)', 50, 'carton', 3.5],
    ])
    expect(cartonLines({ Cartons_S: '10' }, cartons)).toEqual([])
  })
  it('réglages des cartons : toujours S, M, L, complétés', () => {
    expect(normalizeCartons([{ size: 'M', dims: '55 × 35 × 35 cm', price: 4 }]).map((c) => [c.size, c.dims, c.price])).toEqual([
      ['S', '40 × 30 × 30 cm', 0],
      ['M', '55 × 35 × 35 cm', 4],
      ['L', '60 × 40 × 40 cm', 0],
    ])
    expect(mergeSettings({}).cartons).toHaveLength(3)
  })
  it('devis depuis une demande : main d’œuvre puis cartons', () => {
    const now = new Date().toISOString()
    const r: QuoteRequest = {
      id: 'r', createdAt: now, updatedAt: now, status: 'nouvelle', name: 'A', phone: '', email: '', desiredDate: '', quoteId: null, source: 'lien',
      data: { Besoin_cartons: 'Oui', Cartons_L: '5' },
    }
    const q = prefillQuote({ ...blankQuote('q', '', DEFAULT_SETTINGS), lines: [labourLine([])] }, r, cartons)
    expect(q.lines.map((l) => l.description)).toEqual(['Main d’œuvre', 'Carton L (60 × 40 × 40 cm)'])
  })
})

describe('cartonSizeOf / withCartonSize', () => {
  it('reconnaît une ligne de cartons et change sa taille', () => {
    const [s, m] = cartons
    if (!s || !m) throw new Error('cartons')
    const line = { ...cartonLine(s), quantity: 12 }
    expect(cartonSizeOf(line)).toBe('S')
    const next = withCartonSize(line, m)
    expect(next).toMatchObject({ id: line.id, quantity: 12, unitPrice: 3.5, unit: 'carton' })
    expect(cartonSizeOf(next)).toBe('M')
    expect(cartonSizeOf({ ...line, unit: 'pièce' })).toBeNull()
    expect(cartonSizeOf({ ...line, description: 'Cartons divers' })).toBeNull()
  })
})
