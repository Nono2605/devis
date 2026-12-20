import { describe, expect, it } from 'vitest'
import { addDays, formatCHF, formatDate, parseAmount, round05 } from '../format'

describe('round05', () => {
  it.each([
    [1.02, 1.0],
    [1.025, 1.05],
    [1.03, 1.05],
    [1.07, 1.05],
    [1.08, 1.1],
    [1234.574, 1234.55],
    [1234.575, 1234.6],
    [0, 0],
  ])('%f → %f', (input, expected) => {
    expect(round05(input)).toBe(expected)
  })
})

describe('formatCHF', () => {
  it('sépare les milliers avec une apostrophe', () => {
    expect(formatCHF(1234.5)).toBe("CHF 1'234.50")
    expect(formatCHF(1234567.891)).toBe("CHF 1'234'567.89")
    expect(formatCHF(0)).toBe('CHF 0.00')
    expect(formatCHF(999)).toBe('CHF 999.00')
    expect(formatCHF(-50.05)).toBe('CHF -50.05')
  })
})

describe('formatDate', () => {
  it('formate en jj.mm.aaaa', () => {
    expect(formatDate('2027-03-05')).toBe('05.03.2027')
    expect(formatDate('')).toBe('')
    expect(formatDate(undefined)).toBe('')
  })
})

describe('addDays', () => {
  it('gère les fins de mois et d’année', () => {
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01')
    expect(addDays('2026-12-20', 30)).toBe('2027-01-19')
  })
})

describe('parseAmount', () => {
  it('accepte virgule, apostrophe et espaces', () => {
    expect(parseAmount("1'234,50")).toBe(1234.5)
    expect(parseAmount('12.5')).toBe(12.5)
    expect(parseAmount('1 200')).toBe(1200)
    expect(parseAmount('abc')).toBe(0)
  })
})
