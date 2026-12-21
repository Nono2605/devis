import { useMemo, useState } from 'react'
import { Header, HeaderAction } from '../components/Header'
import { Icon } from '../components/Icons'
import { today } from '../components/InvoiceBits'
import { ErrorBox } from '../components/QuoteCard'
import { useQuotes, useWorkEntries } from '../data/hooks'
import { addDays, formatDate } from '../lib/format'
import { byDateDesc, formatMinutes, isoWeek, sumMinutes, totalsByEmployee, weekStart, workedMinutes } from '../lib/hours'
import { monthLabel, shiftMonth } from '../lib/months'
import { dayLabel } from '../lib/planning'
import { navigate } from '../router'
import type { WorkEntry } from '../types'

type Period = 'semaine' | 'mois'

function lastDayOfMonth(month: string): string {
  const [y = 1970, m = 1] = month.split('-').map(Number)
  return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`
}

export default function HoursList() {
  const { data: entries, loading, error, reload } = useWorkEntries()
  const { data: quotes } = useQuotes()
  const day = today()
  const [period, setPeriod] = useState<Period>('semaine')
  const [anchor, setAnchor] = useState(day)

  const quoteLabels = useMemo(() => new Map(quotes.map((q) => [q.id, `${q.number}${q.clientName ? ` · ${q.clientName}` : ''}`])), [quotes])

  const month = anchor.slice(0, 7)
  const from = period === 'semaine' ? weekStart(anchor) : `${month}-01`
  const to = period === 'semaine' ? addDays(from, 6) : lastDayOfMonth(month)
  const title =
    period === 'semaine' ? `Semaine ${isoWeek(from)} · ${formatDate(from).slice(0, 5)} – ${formatDate(to).slice(0, 5)}` : monthLabel(month)

  const inRange = useMemo(() => entries.filter((e) => e.date >= from && e.date <= to).sort(byDateDesc), [entries, from, to])
  const totals = totalsByEmployee(inRange)
  const total = sumMinutes(inRange)
  const days = useMemo(() => {
    const m = new Map<string, WorkEntry[]>()
    for (const e of inRange) m.set(e.date, [...(m.get(e.date) ?? []), e])
    return [...m.entries()]
  }, [inRange])

  function move(delta: number) {
    setAnchor(period === 'semaine' ? addDays(from, delta * 7) : `${shiftMonth(month, delta)}-01`)
  }

  return (
    <>
      <Header
        title="Heures"
        back="#/plus"
        right={
          <HeaderAction onClick={() => navigate('/heures/nouveau')}>
            <Icon name="plus" size={18} /> Saisir
          </HeaderAction>
        }
      />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
        {error && <ErrorBox message={error} onRetry={reload} />}

        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-vert/10" role="tablist">
          {(['semaine', 'mois'] as Period[]).map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={period === p}
              onClick={() => setPeriod(p)}
              className={`min-h-11 rounded-xl text-sm font-semibold ${period === p ? 'bg-vert text-creme-2' : 'text-vert hover:bg-creme'}`}
            >
              {p === 'semaine' ? 'Semaine' : 'Mois'}
            </button>
          ))}
        </div>

        <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
          <div className="flex items-center justify-between bg-vert px-2 py-1.5 text-creme-2">
            <button type="button" className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-white/15" aria-label="Période précédente" onClick={() => move(-1)}>
              <Icon name="back" />
            </button>
            <div className="text-center">
              <div className="text-sm font-semibold">{title}</div>
              <div className="font-titre text-xl">{formatMinutes(total)}</div>
            </div>
            <button type="button" className="flex h-11 w-11 rotate-180 items-center justify-center rounded-xl hover:bg-white/15" aria-label="Période suivante" onClick={() => move(1)}>
              <Icon name="back" />
            </button>
          </div>
          {totals.length === 0 ? (
            <p className="p-4 text-sm text-encre/60">{loading ? 'Chargement…' : 'Aucune heure saisie sur cette période.'}</p>
          ) : (
            <ul className="divide-y divide-vert/10">
              {totals.map((t) => (
                <li key={t.employeeId} className="flex min-h-12 items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{t.name}</span>
                    <span className="text-xs text-encre/60">
                      {t.days} jour{t.days > 1 ? 's' : ''}
                    </span>
                  </span>
                  <span className="shrink-0 font-titre text-lg text-vert">{formatMinutes(t.minutes)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {days.map(([date, list]) => (
          <section key={date}>
            <h2 className="flex items-baseline justify-between px-1 pb-1 pt-2">
              <span className="font-titre text-lg text-vert">{dayLabel(date)}</span>
              <span className="text-sm text-encre/60">{formatMinutes(sumMinutes(list))}</span>
            </h2>
            <ul className="divide-y divide-vert/10 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
              {list.map((e) => (
                <li key={e.id}>
                  <a href={`#/heures/${encodeURIComponent(e.id)}`} className="flex min-h-14 items-center gap-3 px-3 py-2 hover:bg-creme">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{e.employeeName}</span>
                      <span className="block truncate text-sm text-encre/60">
                        {e.start} – {e.end}
                        {e.breakMinutes > 0 ? ` · pause ${e.breakMinutes} min` : ''}
                        {e.quoteId && quoteLabels.get(e.quoteId) ? ` · ${quoteLabels.get(e.quoteId)}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 font-semibold text-vert">{formatMinutes(workedMinutes(e))}</span>
                    <Icon name="chevron" size={18} className="shrink-0 text-encre/30" />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {!loading && entries.length === 0 && (
          <div className="rounded-2xl bg-white p-5 text-center shadow-sm ring-1 ring-vert/10">
            <p className="font-semibold text-vert">Notez ici les heures de l’équipe.</p>
            <p className="mt-1 text-sm text-encre/60">
              Une saisie par personne et par jour (ou plusieurs employés d’un coup pour un même déménagement). Les totaux par semaine et par
              mois s’affichent ici, et l’export CSV est dans Plus → Export comptable.
            </p>
          </div>
        )}
      </main>
    </>
  )
}
