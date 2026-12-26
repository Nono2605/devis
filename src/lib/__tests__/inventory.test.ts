import { describe, expect, it } from 'vitest'
import { blankItem, cleanInventory, dimsLabel, formatM3, inventoryFromForm, inventoryToForm, inventoryVolume, itemCount, itemVolume } from '../inventory'

describe('inventaire', () => {
  it('nettoie ce qui vient de la base ou du client', () => {
    const list = cleanInventory([
      { id: 'a', name: ' Armoire ', quantity: 2, length: 200, width: '60', height: '220', fragile: true },
      { name: '' },
      'texte',
      null,
      { name: 'Carton', quantity: -3, dismantle: 'oui' },
    ])
    expect(list).toHaveLength(2)
    expect(list[0]).toMatchObject({ id: 'a', name: 'Armoire', quantity: 2, length: '200', fragile: true, dismantle: false })
    expect(list[1]).toMatchObject({ name: 'Carton', quantity: 1, dismantle: false })
    expect(cleanInventory({})).toEqual([])
  })

  it('volume estimé à partir des dimensions en cm', () => {
    const armoire = blankItem({ name: 'Armoire', quantity: 2, length: '200', width: '60', height: 'env. 220' })
    expect(itemVolume(armoire)).toBeCloseTo(5.28)
    expect(itemVolume(blankItem({ name: 'Table', length: '180', width: '90' }))).toBeNull()
    const v = inventoryVolume([armoire, blankItem({ name: 'Table', length: '180' }), blankItem({ name: '' })])
    expect(v).toEqual({ m3: expect.closeTo(5.28) as number, measured: 1, unmeasured: 1 })
    expect(formatM3(5.28)).toBe('5.3 m³')
    expect(formatM3(0.02)).toBe('< 0.1 m³')
    expect(itemCount([armoire, blankItem({ name: 'Chaise', quantity: 4 })])).toBe(6)
  })

  it('libellé des dimensions', () => {
    expect(dimsLabel({ length: '200', width: '60', height: '220' })).toBe('200 × 60 × 220 cm')
    expect(dimsLabel({ length: '80', width: '', height: '' })).toBe('80 × ? × ? cm')
    expect(dimsLabel({ length: '', width: '', height: '' })).toBe('')
  })

  it('aller-retour par le formulaire client (JSON compact)', () => {
    const items = [
      blankItem({ name: 'Piano droit', length: '150', width: '60', height: '130', description: 'Au 2e, escalier étroit', fragile: true }),
      blankItem({ name: 'Chaise', quantity: 6 }),
      blankItem({ name: '  ' }),
    ]
    const text = inventoryToForm(items)
    expect(text).toBe('[{"n":"Piano droit","l":"150","w":"60","h":"130","d":"Au 2e, escalier étroit","f":true},{"n":"Chaise","q":6}]')
    const back = inventoryFromForm({ Inventaire: text })
    expect(back.map((i) => [i.name, i.quantity, i.length, i.fragile, i.dismantle])).toEqual([
      ['Piano droit', 1, '150', true, false],
      ['Chaise', 6, '', false, false],
    ])
    expect(inventoryToForm([blankItem()])).toBe('')
    expect(inventoryFromForm({ Inventaire: 'pas du json' })).toEqual([])
    expect(inventoryFromForm({})).toEqual([])
  })
})
