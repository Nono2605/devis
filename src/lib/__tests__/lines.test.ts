import { describe, expect, it } from 'vitest'
import { blankQuote, DEFAULT_SETTINGS, mergeSettings } from '../../data/defaults'
import { cartonLine, cartonLines, cartonSizeOf, DEFAULT_CARTONS, labourLine, normalizeCartons, usableCartons, withCartonSize } from '../lines'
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
  it('réglages des cartons : S, M, L par défaut, sinon la liste réglée', () => {
    expect(mergeSettings({}).cartons.map((c) => c.size)).toEqual(['S', 'M', 'L'])
    const list = normalizeCartons([{ size: 'XL!', dims: '70 × 50 × 50 cm', price: 6 }, { size: 'S' }])
    expect(list.map((c) => [c.size, c.dims, c.price])).toEqual([
      ['XL', '70 × 50 × 50 cm', 6],
      ['S', '', 0],
    ])
    expect(normalizeCartons([])).toEqual([])
    expect(usableCartons([{ size: ' S ' }, { size: '' }, { size: 's' }, { size: 'Penderie' }]).map((c) => c.size)).toEqual(['S', 'Penderie'])
  })
  it('description libre : « Carton standard » sans « Carton » en double', () => {
    const list = [{ size: 'Carton standard', name: '', dims: '50 × 35 × 35 cm', use: '', price: 3 }]
    const [line] = cartonLines({ Besoin_cartons: 'Oui', 'Cartons_Carton standard': '15' }, list)
    expect([line?.description, line?.quantity, line?.unitPrice]).toEqual(['Carton standard (50 × 35 × 35 cm)', 15, 3])
    expect(cartonSizeOf(line!, list)).toBe('Carton standard')
    expect(normalizeCartons([{ size: 'Carton d’archives (A4)!' }])[0]?.size).toBe("Carton d'archives A4")
  })
  it('tailles ajoutées : lignes depuis le formulaire et ligne reconnue', () => {
    const list = [...cartons, { size: 'Penderie', name: '', dims: '', use: 'vêtements sur cintres', price: 12 }]
    const lines = cartonLines({ Besoin_cartons: 'Oui', Cartons_Penderie: '3' }, list)
    expect(lines.map((l) => [l.description, l.quantity, l.unitPrice])).toEqual([['Carton Penderie', 3, 12]])
    expect(cartonSizeOf(lines[0]!, list)).toBe('Penderie')
    expect(cartonSizeOf(lines[0]!, cartons)).toBeNull()
  })
  it('devis depuis une demande : main d’œuvre puis cartons', () => {
    const now = new Date().toISOString()
    const r: QuoteRequest = {
      id: 'r', createdAt: now, updatedAt: now, status: 'nouvelle', name: 'A', phone: '', email: '', desiredDate: '', quoteId: null, source: 'lien', photos: [],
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
    expect(cartonSizeOf(line, cartons)).toBe('S')
    const next = withCartonSize(line, m)
    expect(next).toMatchObject({ id: line.id, quantity: 12, unitPrice: 3.5, unit: 'carton' })
    expect(cartonSizeOf(next, cartons)).toBe('M')
    expect(cartonSizeOf({ ...line, unit: 'pièce' }, cartons)).toBeNull()
    expect(cartonSizeOf({ ...line, description: 'Cartons divers' }, cartons)).toBeNull()
  })
})
