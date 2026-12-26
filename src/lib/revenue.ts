/**
 * Page Revenus : devis acceptés / refusés / sans suite, et résultat (revenus − charges) sur une période.
 * Logique pure, testée.
 *
 * TVA :
 * - Revenus = factures émises (date d'émission dans la période) moins les avoirs, comme l'export comptable.
 *   Le chiffre d'affaires se compte HORS TVA : la TVA facturée n'appartient pas à l'entreprise, elle est reversée.
 * - Charges = dépenses (date du ticket). Assujetti à la TVA : la TVA du ticket est récupérable (impôt préalable),
 *   la charge réelle est donc le montant HT. Non assujetti : la TVA payée n'est pas récupérable, la charge est le TTC.
 * - TVA à reverser (assujetti) = TVA facturée − TVA récupérable des dépenses.
 */
import { round2 } from './format'
import type { Expense, Invoice, QuoteSummary } from '../types'

export interface Period {
  /** yyyy-mm-dd, inclus */
  from: string
  to: string
}

export const inRange = (iso: string | null | undefined, p: Period) => !!iso && iso.slice(0, 10) >= p.from && iso.slice(0, 10) <= p.to

/** Un devis envoyé sans réponse depuis ce nombre de jours (après le dernier contact) est compté « sans suite » */
export const NO_ANSWER_DAYS = 30

export interface QuoteOutcomes {
  /** Devis envoyés pendant la période (brouillons exclus) */
  sent: number
  accepted: number
  refused: number
  /** Annulés, « ne plus relancer », ou sans réponse depuis plus de NO_ANSWER_DAYS jours */
  noFollowUp: number
  /** Encore en attente d'une réponse */
  pending: number
  acceptedTotal: number
  /** acceptés / devis tranchés (acceptés + refusés + sans suite), en % ; null si aucun */
  rate: number | null
}

export function quoteOutcomes(quotes: QuoteSummary[], p: Period, now = new Date()): QuoteOutcomes {
  const limit = now.getTime() - NO_ANSWER_DAYS * 24 * 60 * 60 * 1000
  const sent = quotes.filter((q) => q.status !== 'brouillon' && inRange(q.sentAt, p))
  let accepted = 0
  let refused = 0
  let noFollowUp = 0
  let acceptedTotal = 0
  for (const q of sent) {
    if (q.status === 'accepte') {
      accepted++
      acceptedTotal += q.total
    } else if (q.status === 'refuse') refused++
    else if (q.status === 'annule') noFollowUp++
    else {
      const last = new Date(q.lastContactAt ?? q.sentAt ?? q.updatedAt).getTime()
      if (q.noReminder || last < limit) noFollowUp++
    }
  }
  const decided = accepted + refused + noFollowUp
  return {
    sent: sent.length,
    accepted,
    refused,
    noFollowUp,
    pending: sent.length - decided,
    acceptedTotal: round2(acceptedTotal),
    rate: decided ? Math.round((accepted / decided) * 100) : null,
  }
}

export interface RevenueSummary {
  /** L'entreprise facture la TVA (réglage, ou TVA sur une facture de la période) */
  vatRegistered: boolean
  invoiceCount: number
  /** Factures − avoirs */
  revenueHT: number
  vatCollected: number
  revenueTTC: number
  /** Factures payées pendant la période (date de paiement), TTC */
  collected: number
  expenseCount: number
  expensesTTC: number
  /** TVA indiquée sur les tickets */
  expensesVAT: number
  expensesHT: number
  /** Charge réelle : HT si assujetti (TVA récupérable), sinon TTC */
  charges: number
  /** TVA facturée − TVA récupérable (assujetti), sinon 0 */
  vatDue: number
  /** Revenus HT − charges */
  result: number
  /** Charges par catégorie (même base que « charges »), de la plus grosse à la plus petite */
  byCategory: { category: string; total: number }[]
}

const sign = (i: Invoice) => (i.kind === 'credit_note' ? -1 : 1)

export function revenueSummary(invoices: Invoice[], expenses: Expense[], p: Period, vatEnabled: boolean): RevenueSummary {
  const issued = invoices.filter((i) => i.status !== 'draft' && inRange(i.issueDate, p))
  const revenueHT = issued.reduce((s, i) => s + sign(i) * i.snapshot.totals.totalHT, 0)
  const vatCollected = issued.reduce((s, i) => s + sign(i) * i.snapshot.totals.totalVAT, 0)
  const revenueTTC = issued.reduce((s, i) => s + sign(i) * i.snapshot.totals.total, 0)
  const collected = invoices
    .filter((i) => i.kind === 'invoice' && i.status === 'paid' && inRange(i.paidAt, p))
    .reduce((s, i) => s + i.snapshot.totals.total, 0)
  const vatRegistered = vatEnabled || issued.some((i) => i.snapshot.totals.totalVAT > 0)

  const spent = expenses.filter((e) => inRange(e.date, p))
  const expensesTTC = spent.reduce((s, e) => s + e.amount, 0)
  const expensesVAT = spent.reduce((s, e) => s + (e.vatAmount ?? 0), 0)
  const cost = (e: Expense) => (vatRegistered ? e.amount - (e.vatAmount ?? 0) : e.amount)
  const charges = spent.reduce((s, e) => s + cost(e), 0)
  const cats = new Map<string, number>()
  for (const e of spent) {
    const k = e.category.trim() || 'Sans catégorie'
    cats.set(k, (cats.get(k) ?? 0) + cost(e))
  }

  return {
    vatRegistered,
    invoiceCount: issued.length,
    revenueHT: round2(revenueHT),
    vatCollected: round2(vatCollected),
    revenueTTC: round2(revenueTTC),
    collected: round2(collected),
    expenseCount: spent.length,
    expensesTTC: round2(expensesTTC),
    expensesVAT: round2(expensesVAT),
    expensesHT: round2(expensesTTC - expensesVAT),
    charges: round2(charges),
    vatDue: vatRegistered ? round2(vatCollected - expensesVAT) : 0,
    result: round2(revenueHT - charges),
    byCategory: [...cats.entries()]
      .map(([category, total]) => ({ category, total: round2(total) }))
      .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category)),
  }
}

/** Mois d'une année (yyyy-mm) */
export function monthsOf(year: number): string[] {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
}

/** Période d'un mois « yyyy-mm » ou d'une année « yyyy » */
export function periodOf(key: string): Period {
  if (/^\d{4}$/.test(key)) return { from: `${key}-01-01`, to: `${key}-12-31` }
  const [y = 1970, m = 1] = key.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  const mm = String(m).padStart(2, '0')
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, '0')}` }
}
