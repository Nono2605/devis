import { describe, expect, it } from 'vitest'
import type { WorkEntry } from '../../types'
import { decimalHours, duplicateWork, entryProblem, formatMinutes, hoursCsv, isoWeek, totalsByEmployee, weekStart, workedMinutes } from '../hours'

const w = (p: Partial<WorkEntry>): WorkEntry => ({
  id: 'x', date: '2027-01-14', employeeId: 'e1', employeeName: 'Marc', start: '08:00', end: '17:00', breakMinutes: 60,
  quoteId: null, note: '', createdBy: null, createdAt: '', updatedAt: '', ...p,
})

describe('heures', () => {
  it('durée : fin − début − pause', () => {
    expect(workedMinutes(w({}))).toBe(480)
    expect(workedMinutes(w({ start: '07:45', end: '12:15', breakMinutes: 0 }))).toBe(270)
    expect(workedMinutes(w({ start: '17:00', end: '08:00' }))).toBe(0)
    expect(formatMinutes(480)).toBe('8 h')
    expect(formatMinutes(270)).toBe('4 h 30')
    expect(decimalHours(270)).toBe('4.50')
    expect(decimalHours(20)).toBe('0.33')
  })

  it('contrôles de saisie', () => {
    expect(entryProblem(w({}))).toBeNull()
    expect(entryProblem(w({ end: '' }))).toMatch(/fin/)
    expect(entryProblem(w({ end: '07:00' }))).toMatch(/après le début/)
    expect(entryProblem(w({ start: '08:00', end: '09:00', breakMinutes: 60 }))).toMatch(/pause/)
    expect(entryProblem(w({ start: '25:00' }))).toMatch(/début/)
  })

  it('semaines : lundi et numéro ISO', () => {
    expect(weekStart('2027-01-14')).toBe('2027-01-11')
    expect(weekStart('2027-01-17')).toBe('2027-01-11') // dimanche
    expect(weekStart('2027-01-11')).toBe('2027-01-11')
    expect(isoWeek('2027-01-14')).toBe(2)
    expect(isoWeek('2026-12-31')).toBe(53)
  })

  it('totaux par employé, jours distincts', () => {
    const t = totalsByEmployee([
      w({}),
      w({ id: 'b', start: '18:00', end: '19:00', breakMinutes: 0 }),
      w({ id: 'c', date: '2027-01-15' }),
      w({ id: 'd', employeeId: 'e2', employeeName: 'Léa', breakMinutes: 30 }),
    ])
    expect(t).toEqual([
      { employeeId: 'e1', name: 'Marc', minutes: 1020, days: 2 },
      { employeeId: 'e2', name: 'Léa', minutes: 510, days: 1 },
    ])
  })

  it('export CSV pour la paie : par mois, puis par employé, puis par date', () => {
    const csv = hoursCsv(
      [
        w({ id: 'm2', date: '2027-02-03' }),
        w({ id: 'm1b', date: '2027-01-20', quoteId: 'q1' }),
        w({ id: 'l1', employeeId: 'e2', employeeName: 'léa' }),
        w({ id: 'm1a', date: '2027-01-14', start: '07:00', end: '12:00', breakMinutes: 0 }),
        w({ id: 'old', date: '2026-01-01' }),
      ],
      '2027-01-01',
      '2027-02-28',
      new Map([['q1', 'D-2027-003']]),
    )
    const lines = csv.split('\r\n')
    expect(lines.slice(0, 9)).toEqual([
      '\uFEFFMois;Employé;Date;Début;Fin;Pause (min);Heures;Devis;Remarque',
      'Janvier 2027;léa;14.01.2027;08:00;17:00;60;8.00;;',
      'Janvier 2027;Total léa;;;;;8.00;;1 jour',
      'Janvier 2027;Marc;14.01.2027;07:00;12:00;0;5.00;;',
      'Janvier 2027;Marc;20.01.2027;08:00;17:00;60;8.00;D-2027-003;',
      'Janvier 2027;Total Marc;;;;;13.00;;2 jours',
      'Janvier 2027;Total du mois;;;;;21.00;;',
      '',
      'Février 2027;Marc;03.02.2027;08:00;17:00;60;8.00;;',
    ])
    expect(lines).toContain('Période;Total Marc;;;;;21.00;;3 jours')
    expect(lines).toContain('Période;Total;;;;;29.00;;')
  })
})

describe('doublons d’heures', () => {
  const base = { id: '', employeeId: 'e1', employeeName: 'Marc', quoteId: 'q1', date: '2027-01-14' }
  it('même personne, même devis, même jour : refusé', () => {
    expect(duplicateWork([base], [{ ...base, id: 'x' }])).toMatch(/^Heures déjà saisies pour Marc/)
    expect(duplicateWork([base, { ...base }], [])).toMatch(/Marc/)
  })
  it('autre jour, autre personne, sans devis ou la saisie elle-même : accepté', () => {
    expect(duplicateWork([{ ...base, date: '2027-01-15' }], [{ ...base, id: 'x' }])).toBeNull()
    expect(duplicateWork([{ ...base, employeeId: 'e2' }], [{ ...base, id: 'x' }])).toBeNull()
    expect(duplicateWork([{ ...base, quoteId: null }], [{ ...base, id: 'x', quoteId: null }])).toBeNull()
    expect(duplicateWork([{ ...base, id: 'x' }], [{ ...base, id: 'x' }])).toBeNull()
  })
})
