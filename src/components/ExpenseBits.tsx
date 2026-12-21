import { useEffect, useState } from 'react'
import { data } from '../data'
import { formatCHF, formatDate } from '../lib/format'
import { toReimburse } from '../lib/expenses'
import { EXPENSE_PAYMENT_LABELS, type Expense } from '../types'
import { Icon } from './Icons'

/** URL d'affichage d'une photo de ticket (signée côté Supabase, rechargée si le chemin change). */
export function usePhotoUrl(path: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    setUrl(null)
    if (path)
      data
        .expensePhotoUrl(path)
        .then((u) => alive && setUrl(u))
        .catch(() => alive && setUrl(null))
    return () => {
      alive = false
    }
  }, [path])
  return url
}

/** Ligne de la liste des dépenses */
export function ExpenseRow({ e, quoteNumber }: { e: Expense; quoteNumber?: string }) {
  const due = toReimburse(e)
  return (
    <li>
      <a href={`#/depenses/${e.id}`} className="flex min-h-16 items-center gap-3 px-4 py-2.5 hover:bg-creme-2 active:bg-creme">
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-terre/10 text-terre">
          <Icon name={e.photoPath ? 'image' : 'wallet'} size={21} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{e.supplier || e.category || 'Dépense'}</span>
          <span className="block truncate text-sm text-encre/55">
            {formatDate(e.date)}
            {e.supplier && e.category ? ` · ${e.category}` : ''}
            {quoteNumber ? ` · ${quoteNumber}` : ''}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block font-semibold tabular-nums">{formatCHF(e.amount)}</span>
          {due ? (
            <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">À rembourser</span>
          ) : (
            <span className="block text-xs text-encre/45">{EXPENSE_PAYMENT_LABELS[e.payment]}</span>
          )}
        </span>
      </a>
    </li>
  )
}
