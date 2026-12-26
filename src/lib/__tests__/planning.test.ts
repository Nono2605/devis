import { describe, expect, it } from 'vitest'
import type { Client, Quote, QuoteSummary } from '../../types'
import { endTime, monthGrid, movesToIcs, plannedMoves, quoteDuration, teamMessage, timeLabel } from '../planning'

const quote: Quote = {
  id: 'q-1', number: 'D-2027-004', status: 'accepte', clientId: 'c1',
  origin: { address: 'Rue A 1, 1204 Genève', zip: '', city: '', country: 'CH', floor: '3', elevator: false },
  destination: { address: 'Chemin B 2, 1212 Lancy', zip: '', city: '', country: 'CH', floor: '', elevator: false },
  moveDate: '2027-07-14', moveTime: '', moveEndTime: '', volume: '25 m³', notes: 'Piano; attention',
  lines: [], inventory: [], discount: 0, vatRate: null, validUntil: '', source: 'manual', noReminder: false, autoReminder: false, createdAt: '', updatedAt: '',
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
    expect(timeLabel(s({ moveTime: '07:30' }), 300)).toBe('07:30 – 12:30')
    expect(endTime('22:00', 180)).toBe('01:00')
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

  it('durée d\'après les lignes en heures du devis (la plus longue, pas la somme)', () => {
    const l = (quantity: number, unit: string) => ({ quantity, unit })
    expect(quoteDuration([l(5, 'h'), l(5, 'heures'), l(1, 'forfait')])).toBe(300)
    expect(quoteDuration([l(3.5, 'H'), l(90, 'min')])).toBe(210)
    expect(quoteDuration([l(1, 'forfait'), l(20, 'm³')])).toBeNull()
  })

  it('fichier .ics : heure du rendez-vous, fin = début + durée du devis', () => {
    const lines = [{ id: 'l1', description: 'Camion + 3 déménageurs', quantity: 6.5, unit: 'h', unitPrice: 390 }]
    const ics = movesToIcs([{ quote: { ...quote, moveTime: '07:30', moveEndTime: '09:00', lines }, client: null }])
    expect(ics).toContain('DTSTART;TZID=Europe/Zurich:20270714T073000')
    expect(ics).toContain('DTEND;TZID=Europe/Zurich:20270714T140000')
    expect(ics.replace(/\r\n /g, '')).toContain('Durée prévue : 6 h 30 (selon le devis)')
    expect(ics).not.toContain('Heure non précisée')
  })
})

describe('message WhatsApp pour l’équipe', () => {
  const q = {
    number: 'D-2027-012',
    moveDate: '2027-01-14',
    moveTime: '09:30',
    lines: [{ quantity: 5, unit: 'h' }, { quantity: 1, unit: 'forfait' }] as Quote['lines'],
    origin: { address: 'Rue du Rhône 12, 1204 Genève', zip: '', city: '', country: 'CH', floor: '3', elevator: true },
    destination: { address: 'Route de Chêne 5, 1208 Genève', zip: '', city: '', country: 'CH', floor: '', elevator: false },
    volume: '20 m³',
    notes: 'Piano au salon',
  }
  it('contient le rendez-vous, le client et les adresses, sans les prix', () => {
    const m = teamMessage(q, { name: 'Famille Dupont', phone: '079 123 45 67' }, 'Marc Rossi')
    expect(m).toMatch(/^Bonjour Marc,\n\nDéménagement le jeudi 14 janvier à 09:30, fin prévue vers 14:30\./)
    expect(m).toContain('👤 Client : Famille Dupont, 079 123 45 67')
    expect(m).toContain('📍 Départ : Rue du Rhône 12, 1204 Genève (étage 3, ascenseur)\nhttps://maps.apple.com/?q=')
    expect(m).toContain('📦 Volume : 20 m³')
    expect(m).toContain('📝 Piano au salon')
    expect(m).toMatch(/Réf\. D-2027-012\. Merci de confirmer\.$/)
    expect(m).not.toMatch(/CHF|prix|total/i)
  })
  it('sans heure ni durée : 08:00 à confirmer, 4 h estimées', () => {
    const m = teamMessage({ ...q, moveTime: '', lines: [], notes: '', volume: '' }, { name: '', phone: '' })
    expect(m).toMatch(/^Bonjour,\n\nDéménagement le jeudi 14 janvier à 08:00 \(heure à confirmer\), fin prévue vers 12:00 \(durée estimée\)\./)
    expect(m).not.toContain('Client')
    expect(m).not.toMatch(/\n\n\n/)
  })
})

describe('heures déduites du devis', () => {
  it('début au rendez-vous, fin selon la durée du devis', async () => {
    const { workTimesFromQuote } = await import('../planning')
    expect(workTimesFromQuote({ moveDate: '2027-01-14', moveTime: '09:30', lines: [{ quantity: 5, unit: 'h' }] as Quote['lines'] })).toEqual({
      date: '2027-01-14', start: '09:30', end: '14:30', minutes: 300, fromLines: true,
    })
    expect(workTimesFromQuote({ moveDate: '2027-01-14', moveTime: '', lines: [] })).toEqual({
      date: '2027-01-14', start: '08:00', end: '12:00', minutes: 240, fromLines: false,
    })
  })
})
