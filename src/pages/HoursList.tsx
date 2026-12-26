import { useMemo, useState } from 'react'
import { Header, HeaderAction } from '../components/Header'
import { Icon } from '../components/Icons'
import { today } from '../components/InvoiceBits'
import { ErrorBox } from '../components/QuoteCard'
import { useQuotes, useWorkEntries } from '../data/hooks'
import { addDays, formatDate } from '../lib/format'
import { byDateDesc, byName, formatMinutes, hoursCsv, isoWeek, sumMinutes, totalsByEmployee, weekStart, workedMinutes } from '../lib/hours'
import { downloadBlob } from '../pdf/generate'
import { monthLabel, shiftMonth } from '../lib/months'
import { dayLabel } from '../lib/planning'
import { navigate } from '../router'
import type { WorkEntry } from '../types'

type Period = 'semaine' | 'mois'
type View = 'jour' | 'employe'

/** Recherche sans accents ni majuscules */
const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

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
  const [query, setQuery] = useState('')
  const [view, setView] = useState<View>('jour')

  const quoteLabels = useMemo(() => new Map(quotes.map((q) => [q.id, `${q.number}${q.clientName ? ` · ${q.clientName}` : ''}`])), [quotes])

  const month = anchor.slice(0, 7)
  const from = period === 'semaine' ? weekStart(anchor) : `${month}-01`
  const to = period === 'semaine' ? addDays(from, 6) : lastDayOfMonth(month)
  const title =
    period === 'semaine' ? `Semaine ${isoWeek(from)} · ${formatDate(from).slice(0, 5)} – ${formatDate(to).slice(0, 5)}` : monthLabel(month)

  const q = norm(query)
  const inRange = useMemo(
    () => entries.filter((e) => e.date >= from && e.date <= to && (!q || norm(e.employeeName).includes(q))).sort(byDateDesc),
    [entries, from, to, q],
  )
  // Noms proposés sous la recherche : toute l'équipe qui a des heures, par ordre alphabétique
  const names = useMemo(() => [...new Set(entries.map((e) => e.employeeName.trim()).filter(Boolean))].sort(byName), [entries])
  const byPerson = useMemo(() => {
    const m = new Map<string, WorkEntry[]>()
    for (const e of [...inRange].sort((a, b) => byName(a.employeeName, b.employeeName) || a.date.localeCompare(b.date) || a.start.localeCompare(b.start)))
      m.set(e.employeeId, [...(m.get(e.employeeId) ?? []), e])
    return [...m.values()]
  }, [inRange])

  function exportCsv() {
    const csv = hoursCsv(inRange, from, to, new Map(quotes.map((x) => [x.id, x.number])))
    const who = q ? `-${norm(query).replace(/[^a-z0-9]+/g, '-')}` : ''
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `heures${who}-${from}-${to}.csv`)
  }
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

        <div className="space-y-2">
          <label className="relative block">
            <span className="sr-only">Rechercher un employé</span>
            <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-encre/40" />
            <input
              type="search"
              placeholder="Rechercher un employé…"
              value={query}
              onChange={(ev) => setQuery(ev.target.value)}
              className="min-h-11 w-full rounded-2xl bg-white pr-3 pl-10 text-[16px] shadow-sm ring-1 ring-vert/10 outline-none focus:ring-2 focus:ring-vert/30"
            />
          </label>
          {names.length > 1 && (
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Employés">
              {names.map((n) => {
                const on = norm(n) === q
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setQuery(on ? '' : n)}
                    className={`min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold ${on ? 'bg-vert text-creme-2' : 'bg-white text-vert ring-1 ring-vert/20'}`}
                  >
                    {n}
                  </button>
                )
              })}
            </div>
          )}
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
            <p className="p-4 text-sm text-encre/60">{loading ? 'Chargement…' : q ? `Aucune heure pour « ${query.trim()} » sur cette période.` : 'Aucune heure saisie sur cette période.'}</p>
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

        {inRange.length > 0 && (
          <div className="flex items-center gap-2 pt-1">
            <div className="grid flex-1 grid-cols-2 gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-vert/10" role="tablist" aria-label="Classement">
              {(['jour', 'employe'] as View[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={view === v}
                  onClick={() => setView(v)}
                  className={`min-h-11 rounded-xl text-sm font-semibold ${view === v ? 'bg-vert text-creme-2' : 'text-vert hover:bg-creme'}`}
                >
                  {v === 'jour' ? 'Par jour' : 'Par employé'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex min-h-13 shrink-0 items-center gap-1.5 rounded-2xl bg-white px-4 text-sm font-semibold text-vert shadow-sm ring-1 ring-vert/10 hover:bg-creme"
            >
              <Icon name="download" size={18} /> CSV
            </button>
          </div>
        )}

        {view === 'employe' &&
          byPerson.map((list) => (
            <section key={list[0]!.employeeId}>
              <h2 className="flex items-baseline justify-between px-1 pt-2 pb-1">
                <span className="font-titre text-lg text-vert">{list[0]!.employeeName}</span>
                <span className="text-sm text-encre/60">{formatMinutes(sumMinutes(list))}</span>
              </h2>
              <ul className="divide-y divide-vert/10 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
                {list.map((e) => (
                  <li key={e.id}>
                    <a href={`#/heures/${encodeURIComponent(e.id)}`} className="flex min-h-14 items-center gap-3 px-3 py-2 hover:bg-creme">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{dayLabel(e.date)}</span>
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

        {view === 'jour' && days.map(([date, list]) => (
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
              mois s’affichent ici, et l’export CSV est dans Export comptable (menu).
            </p>
          </div>
        )}
      </main>
    </>
  )
}
