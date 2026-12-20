import { useMemo, useState } from 'react'
import { Header } from '../components/Header'
import { ErrorBox, QuoteCard } from '../components/QuoteCard'
import { Button } from '../components/ui'
import { data } from '../data'
import { useQuotes, useSettings } from '../data/hooks'
import { needsReminder } from '../lib/reminders'
import { navigate } from '../router'
import { STATUS_LABELS, type QuoteStatus } from '../types'

type Filter = 'tous' | 'a_relancer' | QuoteStatus

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'tous', label: 'Tous' },
  { key: 'a_relancer', label: 'À relancer' },
  ...(Object.keys(STATUS_LABELS) as QuoteStatus[]).map((k) => ({ key: k as Filter, label: STATUS_LABELS[k] })),
]

export default function QuoteList() {
  const { data: quotes, loading, error, reload } = useQuotes()
  const { settings } = useSettings()
  const [filter, setFilter] = useState<Filter>('tous')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const digits = q.replace(/\D/g, '')
    return quotes.filter((quote) => {
      if (filter === 'a_relancer' && !needsReminder(quote, settings.reminderDays)) return false
      if (filter !== 'tous' && filter !== 'a_relancer' && quote.status !== filter) return false
      if (!q) return true
      const text = [quote.number, quote.clientName, quote.clientEmail, quote.originAddress, quote.destAddress]
        .join(' ')
        .toLowerCase()
      return text.includes(q) || (digits.length >= 3 && quote.clientPhone.replace(/\D/g, '').includes(digits))
    })
  }, [quotes, filter, search, settings.reminderDays])

  const toRemind = quotes.filter((q) => needsReminder(q, settings.reminderDays)).length

  async function onNew() {
    setCreating(true)
    setCreateError('')
    try {
      const quote = await data.createQuote()
      navigate(`/devis/${quote.id}`)
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : 'Création impossible')
    } finally {
      setCreating(false)
    }
  }

  return (
    <>
      <Header
        title="Devis"
        right={
          <Button onClick={onNew} disabled={creating} className="bg-creme text-vert hover:bg-white">
            + Nouveau
          </Button>
        }
      />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
        {error && <ErrorBox message={error} onRetry={reload} />}
        {createError && <ErrorBox message={createError} />}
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

        {loading && quotes.length === 0 ? (
          <p className="p-6 text-center text-encre/50">Chargement…</p>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center text-encre/60">
            {quotes.length === 0 ? (
              <>
                <p className="mb-4">Aucun devis pour l’instant.</p>
                <Button onClick={onNew} disabled={creating}>
                  Créer le premier devis
                </Button>
              </>
            ) : (
              <p>Aucun devis ne correspond.</p>
            )}
          </div>
        ) : (
          <ul className="space-y-2">
            {filtered.map((quote) => (
              <li key={quote.id}>
                <QuoteCard quote={quote} />
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  )
}
