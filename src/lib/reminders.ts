import type { Quote } from '../types'

/** Date (ISO) du dernier envoi ou de la dernière relance. */
export function lastContactAt(quote: Quote): string | undefined {
  const contacts = quote.events.filter((e) => e.type === 'sent' || e.type === 'reminder')
  return contacts.at(-1)?.at ?? quote.sentAt
}

export function reminderCount(quote: Quote): number {
  return quote.events.filter((e) => e.type === 'reminder').length
}

/** Devis envoyé ou relancé, sans réponse depuis au moins `days` jours. */
export function needsReminder(quote: Quote, days: number, now: Date = new Date()): boolean {
  if (quote.status !== 'envoye' && quote.status !== 'relance') return false
  const last = lastContactAt(quote)
  if (!last) return false
  const elapsed = now.getTime() - new Date(last).getTime()
  return elapsed >= days * 24 * 60 * 60 * 1000
}
