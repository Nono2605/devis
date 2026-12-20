import { round05 } from './format'
import type { QuoteSummary } from '../types'

export interface AcceptanceRate {
  /** Devis envoyés pendant la période (annulés exclus) */
  sent: number
  accepted: number
  refused: number
  /** En attente de réponse */
  pending: number
  /** accepté / envoyé, en % arrondi ; null si aucun devis envoyé */
  rate: number | null
}

export interface DashboardStats {
  pendingCount: number
  pendingTotal: number
  acceptance30: AcceptanceRate
  acceptance90: AcceptanceRate
  acceptedThisMonthCount: number
  acceptedThisMonthTotal: number
  newRequests: number
}

const DAY = 24 * 60 * 60 * 1000

/**
 * Taux d'acceptation des devis envoyés pendant les `days` derniers jours :
 * acceptés / envoyés (les devis encore sans réponse comptent comme non acceptés).
 */
export function acceptanceRate(quotes: QuoteSummary[], days: number, now = new Date()): AcceptanceRate {
  const since = now.getTime() - days * DAY
  const inWindow = quotes.filter(
    (q) => q.sentAt && new Date(q.sentAt).getTime() >= since && q.status !== 'annule',
  )
  const accepted = inWindow.filter((q) => q.status === 'accepte').length
  const refused = inWindow.filter((q) => q.status === 'refuse').length
  const sent = inWindow.length
  return {
    sent,
    accepted,
    refused,
    pending: sent - accepted - refused,
    rate: sent ? Math.round((accepted / sent) * 100) : null,
  }
}

function sameMonth(iso: string, now: Date): boolean {
  const d = new Date(iso)
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()
}

export function dashboardStats(quotes: QuoteSummary[], now = new Date()): DashboardStats {
  const pending = quotes.filter((q) => q.status === 'envoye' || q.status === 'relance')
  const acceptedMonth = quotes.filter((q) => q.status === 'accepte' && q.acceptedAt && sameMonth(q.acceptedAt, now))
  return {
    pendingCount: pending.length,
    pendingTotal: round05(pending.reduce((s, q) => s + q.total, 0)),
    acceptance30: acceptanceRate(quotes, 30, now),
    acceptance90: acceptanceRate(quotes, 90, now),
    acceptedThisMonthCount: acceptedMonth.length,
    acceptedThisMonthTotal: round05(acceptedMonth.reduce((s, q) => s + q.total, 0)),
    newRequests: 0,
  }
}
