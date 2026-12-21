import { describe, expect, it } from 'vitest'
import type { Client, Quote, QuoteSummary } from '../../types'
import { monthGrid, movesToIcs, plannedMoves, timeLabel } from '../planning'

const quote: Quote = {
  id: 'q-1', number: 'D-2027-004', status: 'accepte', clientId: 'c1',
  origin: { address: 'Rue A 1, 1204 Genève', floor: '3', elevator: false },
  destination: { address: 'Chemin B 2, 1212 Lancy', floor: '', elevator: false },
  moveDate: '2027-07-14', moveTime: '', moveEndTime: '', volume: '25 m³', notes: 'Piano; attention',
  lines: [], discount: 0, vatRate: null, validUntil: '', source: 'manual', noReminder: false, autoReminder: false, createdAt: '', updatedAt: '',
}
const client = { id: 'c1', name: 'Mme Dupont', phone: '079 123 45 67', email: 'dupont@example.ch' } as Client

const s = (p: Partial<QuoteSummary>) => ({ id: 'x', status: 'accepte', moveDate: '2027-01-14', moveTime: '', moveEndTime: '', ...p }) as QuoteSummary

describe('planning', () => {
  it('devis acceptés avec une date, triés par date puis heure (08:00 par défaut)', () => {
    const list = plannedMoves([
      s({ id: 'a', moveTime: '09:00' }),
      s({ id: 'b' }),
      s({ id: 'c', moveDate: '' }),
      s({ id: 'd', status: 'envoye' }),
      s({ id: 'e', moveDate: '2027-01-10', moveTime: '14:00' }),
    ])
    expect(list.map((q) => q.id)).toEqual(['e', 'b', 'a'])
    expect(plannedMoves([s({ id: 'd', status: 'envoye' })], true)).toHaveLength(1)
    expect(timeLabel(s({}))).toBe('08:00')
    expect(timeLabel(s({ moveTime: '07:30', moveEndTime: '15:00' }))).toBe('07:30 – 15:00')
  })

  it('grille du mois : 42 jours, lundi en premier', () => {
    const g = monthGrid('2027-01')
    expect(g).toHaveLength(42)
    expect(g[0]).toBe('2026-12-28')
    expect(g[4]).toBe('2027-01-01')
  })

  it('fichier .ics : 08:00 par défaut, 4 h, heure de Zurich, détails et rappel', () => {
    const ics = movesToIcs([{ quote, client, url: 'https://devis.example/#/devis/q-1', total: 1250 }], new Date('2027-01-01T10:00:00Z'))
    const unfolded = ics.replace(/\r\n /g, '')
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(unfolded).toContain('DTSTART;TZID=Europe/Zurich:20270714T080000')
    expect(unfolded).toContain('DTEND;TZID=Europe/Zurich:20270714T120000')
    expect(unfolded).toContain('SUMMARY:Déménagement Mme Dupont (D-2027-004)')
    expect(unfolded).toContain('LOCATION:Rue A 1\\, 1204 Genève')
    expect(unfolded).toContain('Tél. : 079 123 45 67')
    expect(unfolded).toContain('Départ : Rue A 1\\, 1204 Genève (étage 3\\, sans ascenseur)')
    expect(unfolded).toContain('Remarques : Piano\\; attention')
    expect(unfolded).toContain('Heure non précisée (08:00 par défaut)')
    expect(unfolded).toContain('UID:q-1@devis.ginier-co.ch')
    expect(unfolded).toContain('TRIGGER:-PT12H')
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
  })

  it('fichier .ics : heure et fin du rendez-vous', () => {
    const ics = movesToIcs([{ quote: { ...quote, moveTime: '07:30', moveEndTime: '16:00' }, client: null }])
    expect(ics).toContain('DTSTART;TZID=Europe/Zurich:20270714T073000')
    expect(ics).toContain('DTEND;TZID=Europe/Zurich:20270714T160000')
    expect(ics).not.toContain('Heure non précisée')
  })
})
