/**
 * Règles des notifications du matin (sans dépendance : Edge Function « notify » sous Deno,
 * testée avec Vitest).
 * - Devis à relancer : mêmes règles que la liste « À relancer » de l'app (src/lib/reminders.ts).
 * - Facture en retard : émise, non payée, échéance dépassée, sans rappel de paiement depuis N jours.
 * Un même devis ou une même facture n'est signalé qu'une fois tous les N jours (N = « Relancer après »).
 */
import { formatCHF, todayInZurich } from './reminderRules.ts'

export interface NotifyQuote {
  id: string
  number: string
  status: string
  noReminder: boolean
  sentAt: string | null
  clientName: string
  total: number
  events: { type: string; at: string }[]
}

export interface NotifyInvoice {
  id: string
  number: string
  kind: string
  status: string
  dueDate: string | null
  clientName: string
  total: number
  events: { type: string; at: string }[]
}

export interface PushMessage {
  title: string
  body: string
  /** Écran à ouvrir au toucher (hash de l'app) */
  url: string
  /** Une notification du même tag remplace la précédente */
  tag: string
}

const DAY = 24 * 60 * 60 * 1000
// la tâche planifiée ne part pas toujours à la même seconde : une heure de marge
const SLACK = 60 * 60 * 1000

function latest(events: { type: string; at: string }[], types: string[]): string | null {
  let last: string | null = null
  for (const e of events) if (types.includes(e.type) && (!last || e.at > last)) last = e.at
  return last
}

function olderThan(iso: string, days: number, now: Date): boolean {
  return now.getTime() - new Date(iso).getTime() >= days * DAY - SLACK
}

/** Devis envoyé ou relancé, sans contact depuis au moins `days` jours (comme « À relancer »). */
export function quoteDue(q: NotifyQuote, days: number, now: Date): boolean {
  if (q.status !== 'envoye' && q.status !== 'relance') return false
  if (q.noReminder) return false
  const last = latest(q.events, ['sent', 'reminder']) ?? q.sentAt
  if (!last) return false
  return now.getTime() - new Date(last).getTime() >= days * DAY
}

/** Facture émise non payée, échéance dépassée, sans rappel de paiement depuis `days` jours. */
export function invoiceDue(inv: NotifyInvoice, days: number, now: Date): boolean {
  if (inv.kind !== 'invoice' || inv.status !== 'issued' || !inv.dueDate) return false
  if (!(inv.dueDate < todayInZurich(now))) return false
  const lastReminder = latest(inv.events, ['payment_reminder'])
  return !lastReminder || olderThan(lastReminder, days, now)
}

/** Déjà signalé il y a moins de `days` jours ? */
export function recentlyNotified(lastNotifiedAt: string | undefined, days: number, now: Date): boolean {
  return Boolean(lastNotifiedAt) && !olderThan(lastNotifiedAt as string, days, now)
}

function names(items: { number: string; clientName: string }[]): string {
  const shown = items.slice(0, 3).map((i) => `${i.number}${i.clientName.trim() ? ` (${i.clientName.trim()})` : ''}`)
  const more = items.length - shown.length
  return shown.join(', ') + (more > 0 ? ` et ${more} autre${more > 1 ? 's' : ''}` : '')
}

export function quotesMessage(quotes: NotifyQuote[]): PushMessage | null {
  const first = quotes[0]
  if (!first) return null
  if (quotes.length === 1) {
    return {
      title: 'Devis à relancer',
      body: `${names(quotes)} · ${formatCHF(first.total)}. Pas de réponse depuis l'envoi.`,
      url: `#/devis/${first.id}`,
      tag: 'devis',
    }
  }
  return { title: `${quotes.length} devis à relancer`, body: names(quotes), url: '#/', tag: 'devis' }
}

export function invoicesMessage(invoices: NotifyInvoice[], now: Date): PushMessage | null {
  const first = invoices[0]
  if (!first) return null
  const total = invoices.reduce((s, i) => s + i.total, 0)
  if (invoices.length === 1) {
    const late = first.dueDate ? Math.max(1, Math.round((now.getTime() - new Date(`${first.dueDate}T00:00:00Z`).getTime()) / DAY)) : 0
    return {
      title: 'Facture en retard',
      body: `${names(invoices)} · ${formatCHF(first.total)}, échue depuis ${late} jour${late > 1 ? 's' : ''}.`,
      url: `#/factures/${first.id}`,
      tag: 'factures',
    }
  }
  return {
    title: `${invoices.length} factures en retard`,
    body: `${names(invoices)} · ${formatCHF(total)} au total.`,
    url: '#/factures',
    tag: 'factures',
  }
}

export const quoteKey = (id: string) => `quote:${id}`
export const invoiceKey = (id: string) => `invoice:${id}`
