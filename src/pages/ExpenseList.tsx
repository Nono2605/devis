import { useMemo, useState } from 'react'
import { useSession } from '../App'
import { ExpenseRow } from '../components/ExpenseBits'
import { Header, HeaderAction } from '../components/Header'
import { Icon } from '../components/Icons'
import { today } from '../components/InvoiceBits'
import { ErrorBox } from '../components/QuoteCard'
import { SearchField } from '../components/ui'
import { useExpenses, useMemberNames, useQuotes } from '../data/hooks'
import { expenseStats, inPeriod, monthRange, reimbursementsDue, searchExpense, toReimburse } from '../lib/expenses'
import { formatCHF } from '../lib/format'
import { navigate } from '../router'

type Filter = 'mois' | 'rembourser' | 'sansPhoto'

function shiftMonth(month: string, delta: number): string {
  const [y = 1970, m = 1] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function monthLabel(month: string): string {
  const [y = 1970, m = 1] = month.split('-').map(Number)
  const s = new Intl.DateTimeFormat('fr-CH', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1))
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export default function ExpenseList() {
  const { member } = useSession()
  const { data: expenses, loading, error, reload } = useExpenses()
  const { data: quotes } = useQuotes()
  const names = useMemberNames()
  const day = today()
  const [month, setMonth] = useState(day.slice(0, 7))
  const [filter, setFilter] = useState<Filter>('mois')
  const [search, setSearch] = useState('')

  const quoteNumbers = useMemo(() => new Map(quotes.map((q) => [q.id, q.number])), [quotes])
  const { from, to } = monthRange(`${month}-01`)
  const monthly = useMemo(() => expenses.filter((e) => inPeriod(e, from, to)), [expenses, from, to])
  const stats = expenseStats(monthly)
  const due = reimbursementsDue(expenses)
  const dueTotal = due.reduce((s, d) => s + d.total, 0)

  const shown = useMemo(() => {
    let list = search.trim() ? expenses : filter === 'mois' ? monthly : expenses
    if (filter === 'rembourser') list = list.filter(toReimburse)
    if (filter === 'sansPhoto') list = list.filter((e) => !e.photoPath)
    return list.filter((e) => searchExpense(e, search))
  }, [expenses, monthly, filter, search])

  const top = stats.byCategory.slice(0, 4)
  const max = top[0]?.total ?? 0

  return (
    <>
      <Header
        title="Dépenses"
        right={
          <HeaderAction onClick={() => navigate('/depenses/nouvelle')}>
            <Icon name="camera" size={18} /> Ticket
          </HeaderAction>
        }
      />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
        {error && <ErrorBox message={error} onRetry={reload} />}

        <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
          <div className="flex items-center justify-between bg-terre px-2 py-1.5 text-white">
            <button type="button" className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-white/15" aria-label="Mois précédent" onClick={() => setMonth(shiftMonth(month, -1))}>
              <Icon name="back" />
            </button>
            <div className="text-center">
              <div className="text-sm font-semibold">{monthLabel(month)}</div>
              <div className="font-titre text-xl">{formatCHF(stats.total)}</div>
            </div>
            <button
              type="button"
              className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-white/15 disabled:opacity-30"
              aria-label="Mois suivant"
              disabled={month >= day.slice(0, 7)}
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              <Icon name="chevron" />
            </button>
          </div>
          <div className="space-y-2 p-4">
            {top.length === 0 ? (
              <p className="text-center text-sm text-encre/55">Aucune dépense ce mois-ci.</p>
            ) : (
              <>
                {top.map((c) => (
                  <div key={c.category}>
                    <div className="flex justify-between text-sm">
                      <span className="font-medium">{c.category}</span>
                      <span className="tabular-nums text-encre/70">{formatCHF(c.total)}</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-terre/10">
                      <div className="h-2 rounded-full bg-terre" style={{ width: `${max ? Math.max(4, (c.total / max) * 100) : 0}%` }} />
                    </div>
                  </div>
                ))}
                <p className="pt-1 text-xs text-encre/50">
                  {stats.count} ticket{stats.count > 1 ? 's' : ''}
                  {stats.byCategory.length > top.length ? ` · ${stats.byCategory.length - top.length} autre(s) catégorie(s)` : ''}
                </p>
              </>
            )}
          </div>
        </section>

        {dueTotal > 0 && (
          <button
            type="button"
            onClick={() => setFilter('rembourser')}
            className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-amber-100 px-4 py-3 text-left text-amber-900"
          >
            <Icon name="wallet" size={22} />
            <span className="flex-1">
              <span className="block font-semibold">À rembourser : {formatCHF(dueTotal)}</span>
              <span className="block text-sm">
                {due.map((d) => `${(d.userId && (names.get(d.userId) ?? (d.userId === 'demo' ? member.name : ''))) || 'Inconnu'} ${formatCHF(d.total)}`).join(' · ')}
              </span>
            </span>
            <Icon name="chevron" size={18} />
          </button>
        )}

        <SearchField value={search} onChange={setSearch} placeholder="Rechercher (fournisseur, catégorie, montant…)" />

        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
          {(
            [
              ['mois', 'Ce mois-là'],
              ['rembourser', 'À rembourser'],
              ['sansPhoto', 'Sans photo'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${filter === k ? 'bg-vert text-creme-2' : 'bg-white text-vert ring-1 ring-vert/20'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {loading && expenses.length === 0 ? (
          <p className="p-4 text-center text-sm text-encre/50">Chargement…</p>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-white px-4 py-8 text-center shadow-sm ring-1 ring-vert/10">
            <img src="/icone.svg" alt="" className="h-16 w-16" />
            <p className="text-encre/60">
              {expenses.length === 0
                ? 'Aucun ticket pour l’instant. Touchez « Ticket » pour photographier le premier.'
                : 'Aucune dépense ne correspond.'}
            </p>
            {expenses.length === 0 && (
              <button
                type="button"
                onClick={() => navigate('/depenses/nouvelle')}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-terre px-4 font-semibold text-white"
              >
                <Icon name="camera" size={20} /> Ajouter un ticket
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-vert/10 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
            {shown.map((e) => (
              <ExpenseRow key={e.id} e={e} quoteNumber={e.quoteId ? quoteNumbers.get(e.quoteId) : undefined} />
            ))}
          </ul>
        )}
      </main>
    </>
  )
}
