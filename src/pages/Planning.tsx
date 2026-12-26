import { useEffect, useMemo, useState } from 'react'
import { Header, HeaderAction } from '../components/Header'
import { Icon } from '../components/Icons'
import { today } from '../components/InvoiceBits'
import { downloadMovesIcs } from '../components/PlanningBits'
import { ErrorBox } from '../components/QuoteCard'
import { Toggle } from '../components/ui'
import { box, ClientCard, Fact, label, PageColumns, placeTags, Route, RouteCard } from '../components/Overview'
import { Missing } from '../components/QuoteFields'
import { hasAddress, postal } from '../lib/address'
import { data } from '../data'
import { useQuotes, useSettings } from '../data/hooks'
import { formatCHF } from '../lib/format'
import { monthLabel, shiftMonth } from '../lib/months'
import { dayLabel, monthGrid, plannedMoves, quoteDuration, timeLabel } from '../lib/planning'
import { TeamWhatsApp } from '../components/TeamWhatsApp'
import type { Employee, Quote, QuoteSummary } from '../types'

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

const isPending = (q: QuoteSummary) => q.status !== 'accepte'

export default function Planning() {
  const { data: quotes, loading, error, reload } = useQuotes()
  const { settings } = useSettings()
  const day = today()
  const [month, setMonth] = useState(day.slice(0, 7))
  const [selected, setSelected] = useState(day)
  const [withPending, setWithPending] = useState(false)
  const [busy, setBusy] = useState(false)

  const moves = useMemo(() => plannedMoves(quotes, withPending), [quotes, withPending])
  const byDay = useMemo(() => {
    const m = new Map<string, QuoteSummary[]>()
    for (const q of moves) m.set(q.moveDate, [...(m.get(q.moveDate) ?? []), q])
    return m
  }, [moves])
  const grid = monthGrid(month)
  const ofDay = byDay.get(selected) ?? []
  const ofMonth = moves.filter((q) => q.moveDate.startsWith(month))
  const upcoming = plannedMoves(quotes).filter((q) => q.moveDate >= day)

  async function exportAll() {
    if (upcoming.length === 0) return alert('Aucun déménagement accepté à venir.')
    setBusy(true)
    try {
      await downloadMovesIcs(upcoming, `demenagements-${day}.ics`)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Export impossible')
    } finally {
      setBusy(false)
    }
  }

  function goMonth(delta: number) {
    const next = shiftMonth(month, delta)
    setMonth(next)
    setSelected(next === day.slice(0, 7) ? day : `${next}-01`)
  }

  return (
    <>
      <Header
        title="Planning"
        right={
          <HeaderAction onClick={() => void exportAll()} label="Ajouter tous les déménagements à venir au calendrier">
            <Icon name="calendar" size={18} /> {busy ? '…' : 'Tout au calendrier'}
          </HeaderAction>
        }
      />
      <PageColumns
        top={
          <>
            {error && <ErrorBox message={error} onRetry={reload} />}
        <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
          <div className="flex items-center justify-between bg-vert px-2 py-1.5 text-creme-2">
            <button type="button" className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-white/15" aria-label="Mois précédent" onClick={() => goMonth(-1)}>
              <Icon name="back" />
            </button>
            <div className="text-center">
              <div className="font-titre text-lg">{monthLabel(month)}</div>
              <div className="text-xs text-creme/80">
                {ofMonth.length === 0 ? 'Aucun déménagement' : `${ofMonth.length} déménagement${ofMonth.length > 1 ? 's' : ''}`}
              </div>
            </div>
            <button type="button" className="flex h-11 w-11 rotate-180 items-center justify-center rounded-xl hover:bg-white/15" aria-label="Mois suivant" onClick={() => goMonth(1)}>
              <Icon name="back" />
            </button>
          </div>
          <div className="grid grid-cols-7 px-1 pt-2 text-center text-xs font-semibold text-encre/50">
            {WEEKDAYS.map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5 p-1">
            {grid.map((d) => {
              const list = byDay.get(d) ?? []
              const inMonth = d.startsWith(month)
              const isSel = d === selected
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelected(d)}
                  aria-label={`${dayLabel(d)}${list.length ? `, ${list.length} déménagement${list.length > 1 ? 's' : ''}` : ''}`}
                  aria-pressed={isSel}
                  className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-sm ${
                    isSel ? 'bg-vert text-creme-2' : d === day ? 'ring-2 ring-vert/40' : 'hover:bg-creme'
                  } ${inMonth ? '' : 'opacity-35'}`}
                >
                  <span className={d === day && !isSel ? 'font-bold text-vert' : ''}>{Number(d.slice(8))}</span>
                  <span className="flex h-1.5 gap-0.5">
                    {list.slice(0, 3).map((q) => (
                      <span
                        key={q.id}
                        className={`h-1.5 w-1.5 rounded-full ${isPending(q) ? 'bg-amber-500' : isSel ? 'bg-creme-2' : 'bg-vert'}`}
                      />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="border-t border-vert/10 px-3">
            <Toggle label="Afficher aussi les devis en attente de réponse" checked={withPending} onChange={setWithPending} />
          </div>
        </section>
          </>
        }
        main={
          <>
        <h2 id="jour-choisi" className="scroll-mt-20 px-1 pt-1 font-titre text-lg text-vert">{dayLabel(selected)}</h2>
        {loading ? (
          <p className="px-1 text-sm text-encre/60">Chargement…</p>
        ) : ofDay.length === 0 ? (
          <p className="rounded-2xl bg-white p-4 text-sm text-encre/60 shadow-sm ring-1 ring-vert/10">Aucun déménagement ce jour-là.</p>
        ) : (
          <div className="space-y-6">{ofDay.map((q) => <MoveCard key={q.id} move={q} employees={settings.employees} />)}</div>
        )}

          </>
        }
        side={
          ofMonth.length > 0 && (
          <>
            <h2 className="px-1 pt-1 font-titre text-lg text-vert">Tout le mois</h2>
            <ul className="divide-y divide-vert/10 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
              {ofMonth.map((q) => (
                <li key={q.id}>
                  <button type="button" onClick={() => {
                      setSelected(q.moveDate)
                      document.getElementById('jour-choisi')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-creme">
                    <span className="w-12 shrink-0 text-center">
                      <span className="block font-titre text-lg leading-none text-vert">{Number(q.moveDate.slice(8))}</span>
                      <span className="text-xs text-encre/60">{q.moveTime || '08:00'}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{q.clientName || 'Client sans nom'}</span>
                      <span className="block truncate text-sm text-encre/60">{q.originAddress || 'Adresse à compléter'}</span>
                    </span>
                    {isPending(q) && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">En attente</span>}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )
        }
      />
    </>
  )
}

function MoveCard({ move: q, employees }: { move: QuoteSummary; employees: Employee[] }) {
  const [full, setFull] = useState<Quote | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    void data.getQuote(q.id).then((x) => alive && setFull(x))
    return () => {
      alive = false
    }
  }, [q.id])

  async function toCalendar() {
    setBusy(true)
    try {
      await downloadMovesIcs([q], `demenagement-${q.number}.ics`)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Export impossible')
    } finally {
      setBusy(false)
    }
  }

  const place = (k: 'origin' | 'destination', fallback: string) => {
    const p = full?.[k]
    if (p) return { address: hasAddress(p) ? p : null, tags: placeTags(p) }
    return { address: fallback.trim() ? postal({ address: fallback }) : null, tags: [] }
  }
  const from = place('origin', q.originAddress)
  const to = place('destination', q.destAddress)
  const pending = isPending(q)

  return (
    <article className="space-y-2">
      <section className={`${box} ${pending ? 'ring-amber-300' : ''}`}>
        <div className="mb-1 flex min-h-9 items-center gap-2">
          <h3 className={`${label} flex-1`}>{q.number}</h3>
          {pending && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">En attente de réponse</span>}
        </div>
        <ClientCard name={q.clientName || 'Client sans nom'} lines={[]} phone={q.clientPhone || undefined} email={q.clientEmail || undefined} />
        <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-10">
          <Fact title="Horaire" value={timeLabel(q, full ? quoteDuration(full.lines) : null)} sub={q.moveTime ? undefined : 'heure non précisée (08:00)'} />
          <Fact title="Volume" value={full?.volume.trim() || <Missing>—</Missing>} />
          <Fact title="Total" value={<span className="text-vert tabular-nums">{formatCHF(q.total)}</span>} />
        </div>
        {full && !pending && (
          <div className="mt-3">
            <TeamWhatsApp
              quote={full}
              contact={{ name: q.clientName, phone: q.clientPhone }}
              employees={employees}
              onSent={(who) =>
                void data
                  .addEvent(q.id, { type: 'note', channel: 'whatsapp', message: `Rendez-vous envoyé sur WhatsApp à ${who}` })
                  .catch(() => undefined)
              }
            />
          </div>
        )}
        {/* Ajout au calendrier : seulement pour un devis accepté */}
        <div className="-mx-4 -mb-4 mt-4 grid grid-cols-3 border-t border-vert/10 text-sm font-semibold text-vert">
          <a href={`#/devis/${encodeURIComponent(q.id)}`} className="flex min-h-12 flex-col items-center justify-center gap-0.5 hover:bg-creme">
            <Icon name="quote" size={18} /> Devis
          </a>
          {pending ? (
            <span className="flex min-h-12 items-center justify-center border-x border-vert/10 px-2 text-center text-xs font-normal text-encre/50">
              Calendrier après acceptation
            </span>
          ) : (
            <button type="button" onClick={() => void toCalendar()} className="flex min-h-12 flex-col items-center justify-center gap-0.5 border-x border-vert/10 hover:bg-creme">
              <Icon name="calendar" size={18} /> {busy ? '…' : 'Calendrier'}
            </button>
          )}
          <a href={`#/heures/nouveau?date=${q.moveDate}&devis=${encodeURIComponent(q.id)}`} className="flex min-h-12 flex-col items-center justify-center gap-0.5 hover:bg-creme">
            <Icon name="clock" size={18} /> Heures
          </a>
        </div>
      </section>
      <Route
        from={<RouteCard kind="depart" address={from.address} tags={from.tags} empty={<Missing>Adresse de départ à compléter</Missing>} />}
        to={<RouteCard kind="arrivee" address={to.address} tags={to.tags} empty={<Missing>Adresse d’arrivée à compléter</Missing>} />}
      />
      {full?.notes.trim() && (
        <section className={box}>
          <h3 className={`${label} mb-1`}>Remarques</h3>
          <p className="whitespace-pre-line">{full.notes.trim()}</p>
        </section>
      )}
    </article>
  )
}
