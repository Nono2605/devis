import type { QuoteEvent, QuoteStatus } from '../types'

interface ReminderInfo {
  status: QuoteStatus
  noReminder?: boolean
  sentAt?: string | null
  lastContactAt?: string | null
}

/** Date (ISO) du dernier envoi ou de la dernière relance, d'après l'historique. */
export function lastContactFromEvents(events: Pick<QuoteEvent, 'type' | 'at'>[]): string | null {
  let last: string | null = null
  for (const e of events) {
    if ((e.type === 'sent' || e.type === 'reminder') && (!last || e.at > last)) last = e.at
  }
  return last
}

export function countReminders(events: Pick<QuoteEvent, 'type'>[]): number {
  return events.filter((e) => e.type === 'reminder').length
}

/** Devis envoyé ou relancé, sans réponse depuis au moins `days` jours. */
export function needsReminder(info: ReminderInfo, days: number, now: Date = new Date()): boolean {
  if (info.status !== 'envoye' && info.status !== 'relance') return false
  if (info.noReminder) return false
  const last = info.lastContactAt ?? info.sentAt
  if (!last) return false
  return now.getTime() - new Date(last).getTime() >= days * 24 * 60 * 60 * 1000
}
