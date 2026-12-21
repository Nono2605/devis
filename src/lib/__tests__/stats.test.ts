import { describe, expect, it } from 'vitest'
import type { QuoteSummary } from '../../types'
import { acceptanceRate, dashboardStats } from '../stats'
import { needsReminder } from '../reminders'

const now = new Date('2027-03-20T12:00:00Z')
const daysAgo = (n: number) => new Date(now.getTime() - n * 86400000).toISOString()

let i = 0
function q(p: Partial<QuoteSummary>): QuoteSummary {
  i++
  return {
    id: String(i),
    number: `D-2027-${i}`,
    status: 'brouillon',
    clientId: null,
    clientName: '',
    clientPhone: '',
    clientEmail: '',
    originAddress: '',
    moveTime: '',
    moveEndTime: '',
    destAddress: '',
    moveDate: '',
    total: 0,
    noReminder: false,
    autoReminder: false,
    createdAt: daysAgo(200),
    updatedAt: daysAgo(1),
    reminderCount: 0,
    ...p,
  }
}

const quotes = [
  q({ status: 'accepte', sentAt: daysAgo(10), acceptedAt: '2027-03-05T10:00:00Z', total: 1200 }),
  q({ status: 'accepte', sentAt: daysAgo(40), acceptedAt: '2027-02-20T10:00:00Z', total: 900 }),
  q({ status: 'refuse', sentAt: daysAgo(5), refusedAt: daysAgo(2), total: 700 }),
  q({ status: 'envoye', sentAt: daysAgo(3), total: 450.5 }),
  q({ status: 'relance', sentAt: daysAgo(20), total: 1000 }),
  q({ status: 'annule', sentAt: daysAgo(8), total: 300 }),
  q({ status: 'brouillon', total: 999 }),
  q({ status: 'accepte', sentAt: daysAgo(120), acceptedAt: '2026-11-01T10:00:00Z', total: 5000 }),
]

describe('acceptanceRate', () => {
  it('30 jours : acceptés / envoyés, annulés exclus', () => {
    const r = acceptanceRate(quotes, 30, now)
    expect(r).toEqual({ sent: 4, accepted: 1, refused: 1, pending: 2, rate: 25 })
  })
  it('90 jours', () => {
    const r = acceptanceRate(quotes, 90, now)
    expect(r.sent).toBe(5)
    expect(r.accepted).toBe(2)
    expect(r.rate).toBe(40)
  })
  it('aucun devis envoyé : pas de taux', () => {
    expect(acceptanceRate([], 30, now).rate).toBeNull()
  })
})

describe('dashboardStats', () => {
  it('devis en attente et chiffre accepté du mois', () => {
    const s = dashboardStats(quotes, now)
    expect(s.pendingCount).toBe(2)
    expect(s.pendingTotal).toBe(1450.5)
    expect(s.acceptedThisMonthCount).toBe(1)
    expect(s.acceptedThisMonthTotal).toBe(1200)
  })
})

describe('ne plus relancer', () => {
  it('exclut le devis de la liste À relancer', () => {
    const info = { status: 'envoye' as const, lastContactAt: daysAgo(30) }
    expect(needsReminder(info, 5, now)).toBe(true)
    expect(needsReminder({ ...info, noReminder: true }, 5, now)).toBe(false)
  })
})
