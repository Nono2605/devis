import { useEffect, useMemo, useState } from 'react'
import { Header, HeaderAction } from '../components/Header'
import { Icon } from '../components/Icons'
import { today } from '../components/InvoiceBits'
import { downloadMovesIcs } from '../components/PlanningBits'
import { ErrorBox } from '../components/QuoteCard'
import { Toggle } from '../components/ui'
import { data } from '../data'
import { useQuotes, useSettings } from '../data/hooks'
import { formatCHF } from '../lib/format'
import { monthLabel, shiftMonth } from '../lib/months'
import { dayLabel, mapsUrl, monthGrid, plannedMoves, quoteDuration, timeLabel } from '../lib/planning'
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
      <main className="mx-auto max-w-3xl space-y-3 p-3">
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

        <h2 className="px-1 pt-1 font-titre text-lg text-vert">{dayLabel(selected)}</h2>
        {loading ? (
          <p className="px-1 text-sm text-encre/60">Chargement…</p>
        ) : ofDay.length === 0 ? (
          <p className="rounded-2xl bg-white p-4 text-sm text-encre/60 shadow-sm ring-1 ring-vert/10">Aucun déménagement ce jour-là.</p>
        ) : (
          ofDay.map((q) => <MoveCard key={q.id} move={q} employees={settings.employees} />)
        )}

        {ofMonth.length > 0 && (
          <>
            <h2 className="px-1 pt-2 font-titre text-lg text-vert">Tout le mois</h2>
            <ul className="divide-y divide-vert/10 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
              {ofMonth.map((q) => (
                <li key={q.id}>
                  <button type="button" onClick={() => setSelected(q.moveDate)} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-creme">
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
        )}
      </main>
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

  const places = full
    ? [
        { label: 'Départ', p: full.origin },
        { label: 'Arrivée', p: full.destination },
      ]
    : [
        { label: 'Départ', p: { address: q.originAddress, floor: '', elevator: false } },
        { label: 'Arrivée', p: { address: q.destAddress, floor: '', elevator: false } },
      ]

  return (
    <article className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
      <div className={`flex items-center gap-3 px-3 py-2 ${isPending(q) ? 'bg-amber-50' : 'bg-vert/5'}`}>
        <span className="inline-flex items-center gap-1 rounded-full bg-vert px-2.5 py-1 text-sm font-semibold text-creme-2">
          <Icon name="clock" size={16} /> {timeLabel(q, full ? quoteDuration(full.lines) : null)}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-encre/60">
          {q.number} · {formatCHF(q.total)}
        </span>
        {isPending(q) && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">En attente</span>}
      </div>
      <div className="space-y-2 p-3">
        <h3 className="font-titre text-xl text-vert">{q.clientName || 'Client sans nom'}</h3>
        {!q.moveTime && <p className="text-xs text-encre/50">Heure non précisée : 08:00 par défaut.</p>}
        <div className="flex flex-wrap gap-2">
          {q.clientPhone && (
            <a href={`tel:${q.clientPhone.replace(/\s/g, '')}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-creme px-3 text-sm font-medium text-vert">
              <Icon name="phone" size={18} /> {q.clientPhone}
            </a>
          )}
          {q.clientEmail && (
            <a href={`mailto:${q.clientEmail}`} className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-xl bg-creme px-3 text-sm font-medium text-vert">
              <Icon name="mail" size={18} /> <span className="truncate">{q.clientEmail}</span>
            </a>
          )}
        </div>
        <ul className="space-y-1">
          {places.map(({ label, p }) => (
            <li key={label}>
              {p.address ? (
                <a href={mapsUrl(p.address)} target="_blank" rel="noreferrer" className="flex min-h-11 items-start gap-2 rounded-xl px-1 py-1.5 hover:bg-creme">
                  <Icon name="pin" size={18} className="mt-0.5 shrink-0 text-terre" />
                  <span className="min-w-0 text-sm">
                    <span className="font-semibold">{label} :</span> {p.address}
                    {(p.floor || p.elevator) && (
                      <span className="block text-encre/60">
                        {[p.floor ? `Étage ${p.floor}` : '', p.elevator ? 'ascenseur' : 'sans ascenseur'].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </span>
                </a>
              ) : (
                <p className="px-1 text-sm text-encre/50">
                  {label} : à compléter
                </p>
              )}
            </li>
          ))}
        </ul>
        {full?.volume && <p className="text-sm"><span className="font-semibold">Volume :</span> {full.volume}</p>}
        {full?.notes.trim() && <p className="whitespace-pre-line rounded-xl bg-creme p-2 text-sm">{full.notes.trim()}</p>}
        {full && !isPending(q) && (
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
        )}
      </div>
      {/* Ajout au calendrier : seulement pour un devis accepté */}
      <div className="grid grid-cols-3 border-t border-vert/10 text-sm font-semibold text-vert">
        <a href={`#/devis/${encodeURIComponent(q.id)}`} className="flex min-h-12 flex-col items-center justify-center gap-0.5 hover:bg-creme">
          <Icon name="quote" size={18} /> Devis
        </a>
        {isPending(q) ? (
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
    </article>
  )
}
