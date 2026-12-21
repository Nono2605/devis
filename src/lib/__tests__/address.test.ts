import { describe, expect, it } from 'vitest'
import { addressLines, countryCode, formatAddress, hasAddress, postal, shortPlace } from '../address'

describe('adresses postales', () => {
  it('complète les champs manquants (Suisse par défaut)', () => {
    expect(postal({ address: 'Rue 1' })).toEqual({ address: 'Rue 1', zip: '', city: '', country: 'CH' })
    expect(postal(null).country).toBe('CH')
  })
  it('écrit le pays seulement hors de Suisse', () => {
    expect(formatAddress({ address: 'Rue du Rhône 1', zip: '1204', city: 'Genève', country: 'CH' })).toBe('Rue du Rhône 1, 1204 Genève')
    expect(addressLines({ address: 'Grand-Rue 3', zip: '74100', city: 'Annemasse', country: 'FR' })).toEqual([
      'Grand-Rue 3',
      '74100 Annemasse',
      'France',
    ])
    expect(formatAddress({ country: 'FR' })).toBe('')
  })
  it('anciennes adresses en un seul champ : gardées telles quelles', () => {
    expect(formatAddress({ address: 'Rue X 3, 1205 Genève' })).toBe('Rue X 3, 1205 Genève')
    expect(hasAddress({ address: '  ' })).toBe(false)
    expect(shortPlace({ address: 'Rue X 3', city: 'Lancy' })).toBe('Lancy')
    expect(shortPlace({ address: 'Rue X 3' })).toBe('Rue X 3')
  })
  it('code pays depuis le nom', () => {
    expect(countryCode('France')).toBe('FR')
    expect(countryCode('ch')).toBe('CH')
    expect(countryCode('')).toBe('CH')
    expect(countryCode('Japon')).toBe('Japon')
  })
})
