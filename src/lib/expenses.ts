/** Dépenses : filtres, totaux, export comptable. Logique pure, testée. */
import type { Expense } from '../types'
import { EXPENSE_PAYMENT_LABELS } from '../types'
import { formatDate, round2 } from './format'
import { csvAmount, csvCell } from './invoices'

/** Dépense payée de sa poche et pas encore remboursée */
export function toReimburse(e: Expense): boolean {
  return e.payment === 'personal' && !e.reimbursedAt
}

export function inPeriod(e: Expense, from: string, to: string): boolean {
  return e.date >= from && e.date <= to
}

/** Premier et dernier jour du mois de `isoDate` (yyyy-mm-dd) */
export function monthRange(isoDate: string): { from: string; to: string } {
  const [y = 1970, m = 1] = isoDate.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  const mm = String(m).padStart(2, '0')
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, '0')}` }
}

export interface ExpenseStats {
  count: number
  total: number
  /** Totaux par catégorie, du plus gros au plus petit */
  byCategory: { category: string; total: number; count: number }[]
}

export function expenseStats(expenses: Expense[]): ExpenseStats {
  const map = new Map<string, { total: number; count: number }>()
  let total = 0
  for (const e of expenses) {
    total += e.amount
    const key = e.category || 'Sans catégorie'
    const cur = map.get(key) ?? { total: 0, count: 0 }
    cur.total += e.amount
    cur.count++
    map.set(key, cur)
  }
  return {
    count: expenses.length,
    total: round2(total),
    byCategory: [...map.entries()]
      .map(([category, v]) => ({ category, total: round2(v.total), count: v.count }))
      .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category)),
  }
}

/** À rembourser, par personne (id du membre qui a saisi la dépense) */
export function reimbursementsDue(expenses: Expense[]): { userId: string | null; total: number; count: number }[] {
  const map = new Map<string | null, { total: number; count: number }>()
  for (const e of expenses) {
    if (!toReimburse(e)) continue
    const cur = map.get(e.createdBy) ?? { total: 0, count: 0 }
    cur.total += e.amount
    cur.count++
    map.set(e.createdBy, cur)
  }
  return [...map.entries()].map(([userId, v]) => ({ userId, total: round2(v.total), count: v.count }))
}

export function searchExpense(e: Expense, search: string): boolean {
  const q = search.trim().toLowerCase()
  if (!q) return true
  return [e.supplier, e.category, e.note, e.amount.toFixed(2), formatDate(e.date)].some((v) => v.toLowerCase().includes(q))
}

/** Tri : plus récente d'abord (date du ticket, puis saisie) */
export function byNewestExpense(a: Expense, b: Expense): number {
  return b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
}

function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

/**
 * Noms des photos dans l'export ZIP : « 2026-12-21_Carburant_Station-Shell_87.43.jpg ».
 * Uniques (suffixe -2, -3… en cas de doublon). Les dépenses sans photo sont absentes.
 */
export function photoFileNames(expenses: Expense[]): Map<string, string> {
  const used = new Set<string>()
  const out = new Map<string, string>()
  for (const e of [...expenses].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))) {
    if (!e.photoPath) continue
    const parts = [e.date, slug(e.category), slug(e.supplier), e.amount.toFixed(2)].filter(Boolean)
    const base = parts.join('_')
    let name = `${base}.jpg`
    for (let i = 2; used.has(name); i++) name = `${base}-${i}.jpg`
    used.add(name)
    out.set(e.id, name)
  }
  return out
}

/** Export comptable : CSV (séparateur « ; », UTF-8 avec BOM, s'ouvre dans Excel) */
export function expensesCsv(
  expenses: Expense[],
  from: string,
  to: string,
  opts: { memberNames?: Map<string, string>; quoteNumbers?: Map<string, string> } = {},
): string {
  const list = expenses.filter((e) => inPeriod(e, from, to))
  const photos = photoFileNames(list)
  const header = ['Date', 'Fournisseur', 'Catégorie', 'Montant TTC', 'TVA', 'Paiement', 'Remboursé le', 'Devis', 'Remarque', 'Saisi par', 'Photo']
  const rows = list
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .map((e) => [
      formatDate(e.date),
      e.supplier,
      e.category,
      csvAmount(e.amount),
      e.vatAmount === null ? '' : csvAmount(e.vatAmount),
      EXPENSE_PAYMENT_LABELS[e.payment],
      formatDate(e.reimbursedAt),
      (e.quoteId && opts.quoteNumbers?.get(e.quoteId)) || '',
      e.note.replace(/\s*\n\s*/g, ' '),
      (e.createdBy && opts.memberNames?.get(e.createdBy)) || '',
      photos.get(e.id) ?? '',
    ])
  return '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n'
}
