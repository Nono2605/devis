import { describe, expect, it } from 'vitest'
import {
  decide,
  formatCHF as fnFormatCHF,
  reminderEmail,
  todayInZurich,
  type ReminderCandidate,
} from '../../../supabase/functions/_shared/reminderRules.ts'
import { DEFAULT_SETTINGS } from '../../data/defaults'
import { formatCHF } from '../format'

const now = new Date('2027-03-20T07:17:00Z')
const daysAgo = (n: number) => new Date(now.getTime() - n * 86400000).toISOString()
const opts = { days: 5, max: 2, now }

function cand(p: Partial<ReminderCandidate> = {}): ReminderCandidate {
  return {
    id: 'q',
    number: 'D-2027-012',
    status: 'envoye',
    total: 1234.5,
    validUntil: '2027-04-10',
    moveDate: '2027-04-30',
    noReminder: false,
    autoReminder: true,
    sentAt: daysAgo(6),
    clientName: 'Mme Dupont',
    clientEmail: 'dupont@example.ch',
    events: [{ type: 'sent', at: daysAgo(6), auto: false }],
    ...p,
  }
}

describe('relance automatique : décision', () => {
  it('envoie après N jours sans réponse', () => {
    expect(decide(cand(), opts).send).toBe(true)
  })
  it('trop tôt', () => {
    expect(decide(cand({ events: [{ type: 'sent', at: daysAgo(4), auto: false }] }), opts).reason).toBe('trop_tot')
  })
  it('compte depuis la dernière relance (manuelle ou auto)', () => {
    const events = [
      { type: 'sent', at: daysAgo(20), auto: false },
      { type: 'reminder', at: daysAgo(2), auto: false },
    ]
    expect(decide(cand({ status: 'relance', events }), opts).reason).toBe('trop_tot')
  })
  it('maximum 2 relances automatiques', () => {
    const events = [
      { type: 'sent', at: daysAgo(30), auto: false },
      { type: 'reminder', at: daysAgo(20), auto: true },
      { type: 'reminder', at: daysAgo(10), auto: true },
    ]
    expect(decide(cand({ status: 'relance', events }), opts).reason).toBe('maximum_atteint')
    // les relances manuelles ne comptent pas dans ce maximum
    const manual = events.map((e) => ({ ...e, auto: false }))
    expect(decide(cand({ status: 'relance', events: manual }), opts).send).toBe(true)
  })
  it('respecte les options et le statut', () => {
    expect(decide(cand({ autoReminder: false }), opts).reason).toBe('option_desactivee')
    expect(decide(cand({ noReminder: true }), opts).reason).toBe('ne_plus_relancer')
    expect(decide(cand({ status: 'accepte' }), opts).reason).toBe('statut')
    expect(decide(cand({ status: 'brouillon' }), opts).reason).toBe('statut')
  })
  it('jamais sans e-mail valide', () => {
    expect(decide(cand({ clientEmail: '' }), opts).reason).toBe('sans_email')
    expect(decide(cand({ clientEmail: 'pas-un-mail' }), opts).reason).toBe('sans_email')
  })
  it('jamais pour un devis expiré (date de Genève)', () => {
    expect(decide(cand({ validUntil: '2027-03-19' }), opts).reason).toBe('expire')
    expect(decide(cand({ validUntil: '2027-03-20' }), opts).send).toBe(true)
    expect(todayInZurich(new Date('2027-03-19T23:30:00Z'))).toBe('2027-03-20')
  })
})

describe('relance automatique : e-mail', () => {
  it('reprend le modèle de relance des Paramètres', () => {
    const { subject, text } = reminderEmail(cand(), DEFAULT_SETTINGS.messages.reminder, 'Ginier & Co Sàrl')
    expect(subject).toBe('Devis D-2027-012 — Ginier & Co Sàrl')
    expect(text).toContain('Bonjour Mme Dupont,')
    expect(text).toContain("D-2027-012 (CHF 1'234.50)")
    expect(text).not.toMatch(/\{[a-z_]+\}/)
  })
  it('même format CHF que l’app', () => {
    for (const v of [0, 5, 1234.5, 1234567.85, 99.95, -50.05]) expect(fnFormatCHF(v)).toBe(formatCHF(v))
  })
})
