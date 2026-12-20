import { describe, expect, it } from 'vitest'
import { normalizePhoneForWhatsApp, whatsappUrl } from '../phone'

describe('normalizePhoneForWhatsApp', () => {
  it.each([
    ['079 123 45 67', '41791234567'],
    ['0791234567', '41791234567'],
    ['+41 79 123 45 67', '41791234567'],
    ['0041 79 123 45 67', '41791234567'],
    ['+41 (0)79 123 45 67', '41791234567'],
    ['022.345.67.89', '41223456789'],
    ['791234567', '41791234567'],
    ['+33 6 12 34 56 78', '33612345678'],
  ])('%s → %s', (input, expected) => {
    expect(normalizePhoneForWhatsApp(input)).toBe(expected)
  })

  it.each(['', '123', '079 123', 'abc', '+41 79 123 45 67 89'])('refuse « %s »', (input) => {
    expect(normalizePhoneForWhatsApp(input)).toBeNull()
  })

  it('construit le lien wa.me', () => {
    expect(whatsappUrl('079 123 45 67', 'Bonjour à vous')).toBe('https://wa.me/41791234567?text=Bonjour%20%C3%A0%20vous')
    expect(whatsappUrl('', 'Salut')).toBe('https://wa.me/?text=Salut')
  })
})
