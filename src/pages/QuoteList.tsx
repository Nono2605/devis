import { useMemo, useState } from 'react'
import { Header } from '../components/Header'
import { Button, StatusBadge } from '../components/ui'
import { useQuotes, useSettings } from '../data/hooks'
import { createQuote } from '../data/store'
import { formatCHF, formatDate } from '../lib/format'
import { needsReminder, reminderCount } from '../lib/reminders'
import { computeTotals } from '../lib/totals'
import { navigate } from '../router'
import { STATUS_LABELS, type QuoteStatus } from '../types'

type Filter = 'tous' | 'a_relancer' | QuoteStatus

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'tous', label: 'Tous' },
  { key: 'a_relancer', label: 'À relancer' },
  ...(Object.keys(STATUS_LABELS) as QuoteStatus[]).map((k) => ({ key: k as Filter, label: STATUS_LABELS[k] })),
]

export default function QuoteList() {
  const { quotes, loading } = useQuotes()
  const { settings } = useSettings()
  const [filter, setFilter] = useState<Filter>('tous')
  const [search, setSearch] = useState('')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return quotes.filter((quote) => {
      if (filter === 'a_relancer' && !needsReminder(quote, settings.reminderDays)) return false
      if (filter !== 'tous' && filter !== 'a_relancer' && quote.status !== filter) return false
      if (!q) return true
      return [quote.number, quote.client.name, quote.client.phone, quote.client.email, quote.origin.address, quote.destination.address]
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
  }, [quotes, filter, search, settings.reminderDays])

  const toRemind = quotes.filter((q) => needsReminder(q, settings.reminderDays)).length

  async function onNew() {
    const quote = await createQuote()
    navigate(`/devis/${quote.id}`)
  }

  return (
    <>
      <Header title="Devis" right={<Button onClick={onNew} className="bg-creme text-vert hover:bg-white">+ Nouveau</Button>} />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
        {toRemind > 0 && filter !== 'a_relancer' && (
          <button
            type="button"
            onClick={() => setFilter('a_relancer')}
            className="flex min-h-11 w-full items-center justify-between rounded-2xl bg-amber-100 px-4 py-3 text-left font-semibold text-amber-900"
          >
            <span>
              🔔 {toRemind} devis à relancer (sans réponse depuis {settings.reminderDays} j)
            </span>
            <span aria-hidden>›</span>
          </button>
        )}

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher (client, n°, téléphone, adresse…)"
          className="min-h-11 w-full rounded-xl border border-vert/20 bg-white px-3 text-[16px] outline-none focus:border-vert"
        />

        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold ${filter === f.key ? 'bg-vert text-creme-2' : 'bg-white text-vert ring-1 ring-vert/20'}`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {loading ? null : filtered.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center text-encre/60">
            {quotes.length === 0 ? (
              <>
                <p className="mb-4">Aucun devis pour l’instant.</p>
                <Button onClick={onNew}>Créer le premier devis</Button>
              </>
            ) : (
              <p>Aucun devis ne correspond.</p>
            )}
          </div>
        ) : (
          <ul className="space-y-2">
            {filtered.map((quote) => {
              const total = computeTotals(quote.lines, quote.discount, quote.vatRate).total
              const reminders = reminderCount(quote)
              return (
                <li key={quote.id}>
                  <a
                    href={`#/devis/${quote.id}`}
                    className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10 active:bg-creme"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{quote.client.name || 'Client sans nom'}</div>
                        <div className="text-sm text-encre/60">
                          {quote.number}
                          {quote.moveDate ? ` · ${formatDate(quote.moveDate)}` : ''}
                          {reminders ? ` · ${reminders} relance${reminders > 1 ? 's' : ''}` : ''}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-semibold text-vert">{formatCHF(total)}</div>
                        <StatusBadge status={quote.status} />
                      </div>
                    </div>
                  </a>
                </li>
              )
            })}
          </ul>
        )}
      </main>
    </>
  )
}
