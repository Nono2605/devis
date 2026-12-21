import { isPending, requestState } from '../lib/requests'
import { useMemo, useState } from 'react'
import { useSession } from '../App'
import { Icon, type IconName } from '../components/Icons'
import { ErrorBox } from '../components/QuoteCard'
import { MenuButton } from '../components/SideNav'
import { data } from '../data'
import { useExpenses, useInvoices, useQuotes, useRequests, useSettings } from '../data/hooks'
import { today } from '../components/InvoiceBits'
import { blankDraft, paidInPeriod, unpaidStats } from '../lib/invoices'
import { expenseStats, inPeriod, monthRange, reimbursementsDue } from '../lib/expenses'
import { formatCHF, formatDate } from '../lib/format'
import { needsReminder } from '../lib/reminders'
import { dayLabel, plannedMoves, timeLabel } from '../lib/planning'
import { dashboardStats, type AcceptanceRate } from '../lib/stats'
import { navigate } from '../router'

function daysSince(iso: string | null | undefined): number | null {
  if (!iso) return null
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
}

function shortMonth(isoDate: string): string {
  const [y = 1970, m = 1] = isoDate.split('-').map(Number)
  return new Intl.DateTimeFormat('fr-CH', { month: 'short' }).format(new Date(y, m - 1, 1)).replace('.', '')
}

export default function Dashboard() {
  const { member } = useSession()
  const { data: quotes, loading, error, reload } = useQuotes()
  const { settings } = useSettings()
  const stats = useMemo(() => dashboardStats(quotes), [quotes])
  const toRemind = useMemo(
    () =>
      quotes
        .filter((q) => needsReminder(q, settings.reminderDays))
        .sort((a, b) => (a.lastContactAt ?? a.sentAt ?? '').localeCompare(b.lastContactAt ?? b.sentAt ?? '')),
    [quotes, settings.reminderDays],
  )
  const { data: invoices } = useInvoices()
  const { data: expenses } = useExpenses()
  const { data: requests } = useRequests()
  const newRequests = useMemo(() => requests.filter(isPending), [requests])
  const day = today()
  const upcoming = useMemo(() => plannedMoves(quotes).filter((q) => q.moveDate >= day).slice(0, 3), [quotes, day])
  const unpaid = useMemo(() => unpaidStats(invoices, day), [invoices, day])
  const { from, to } = monthRange(day)
  const paid = useMemo(() => paidInPeriod(invoices, from, to), [invoices, from, to])
  const spent = useMemo(() => expenseStats(expenses.filter((e) => inPeriod(e, from, to))), [expenses, from, to])
  const dueTotal = reimbursementsDue(expenses).reduce((s, d) => s + d.total, 0)
  const month = new Intl.DateTimeFormat('fr-CH', { month: 'long' }).format(new Date())
  const dateLabel = new Intl.DateTimeFormat('fr-CH', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())
  const firstName = member.name.split(' ')[0] ?? ''
  const [busy, setBusy] = useState(false)

  async function run(fn: () => Promise<string>) {
    if (busy) return
    setBusy(true)
    try {
      navigate(await fn())
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Création impossible')
    } finally {
      setBusy(false)
    }
  }
  const newQuote = () => navigate('/devis/nouveau')
  const newInvoice = () =>
    run(async () => {
      const inv = await data.createInvoice({ kind: 'invoice', quoteId: null, clientId: null, creditNoteFor: null, snapshot: blankDraft(null, settings) })
      return `/factures/${inv.id}`
    })

  const todo = toRemind.length + unpaid.overdue + (dueTotal > 0 ? 1 : 0) + newRequests.length

  return (
    <>
      <header className="pt-safe relative overflow-hidden bg-vert text-creme-2">
        <img src="/mascotte-creme.svg" alt="" className="pointer-events-none absolute -right-6 -bottom-10 h-40 w-40 opacity-25" />
        <div className="relative mx-auto max-w-3xl px-4 pt-2 pb-14">
          <div className="-ml-2 flex items-center gap-1">
            <MenuButton />
            <img src="/logo-creme.svg" alt="Ginier & Co" className="h-8 w-auto lg:ml-2" />
          </div>
          <p className="mt-4 text-sm text-creme/75 first-letter:uppercase">{dateLabel}</p>
          <h1 className="font-titre text-2xl">Bonjour {firstName}</h1>
        </div>
      </header>

      <main className="relative mx-auto -mt-10 max-w-3xl space-y-4 px-3 pb-4">
        {error && <ErrorBox message={error} onRetry={reload} />}

        <div className="grid grid-cols-4 gap-2">
          <QuickAction icon="quote" label="Devis" tone="vert" onClick={() => void newQuote()} />
          <QuickAction icon="invoice" label="Facture" tone="ciel" onClick={() => void newInvoice()} />
          <QuickAction icon="camera" label="Ticket" tone="terre" onClick={() => navigate('/depenses/nouvelle')} />
          <QuickAction icon="clock" label="Heures" tone="vert" onClick={() => navigate('/heures/nouveau')} />
        </div>

        <Section title={`À faire${todo ? ` (${todo})` : ''}`}>
          <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
            {newRequests.length > 0 && (
              <TodoLink
                href={newRequests.length === 1 && newRequests[0] ? `#/demandes/${newRequests[0].id}` : '#/demandes'}
                icon="inbox"
                tone="terre"
                title={newRequests.length === 1 ? `Demande à traiter : ${newRequests[0]?.name ?? ''}` : `${newRequests.length} demandes de devis à traiter`}
                detail={
                  newRequests.some((r) => requestState(r) === 'brouillon')
                    ? 'Terminer et envoyer les devis'
                    : newRequests.some((r) => requestState(r) === 'annule')
                      ? 'Refaire le devis'
                      : 'Préparer le devis'
                }
              />
            )}
            {unpaid.overdue > 0 && (
              <TodoLink href="#/factures" icon="invoice" tone="ciel" title={`${unpaid.overdue} facture${unpaid.overdue > 1 ? 's' : ''} en retard`} detail="Envoyer un rappel de paiement" />
            )}
            {dueTotal > 0 && (
              <TodoLink href="#/depenses" icon="wallet" tone="terre" title={`${formatCHF(dueTotal)} à rembourser`} detail="Dépenses payées de sa poche" />
            )}
            {loading && quotes.length === 0 ? (
              <p className="p-4 text-sm text-encre/50">Chargement…</p>
            ) : toRemind.length === 0 ? (
              todo === 0 && (
                <p className="flex items-center gap-2 p-4 text-sm text-encre/60">
                  <Icon name="check" size={20} className="text-vert" /> Rien à faire pour l’instant. Bravo !
                </p>
              )
            ) : (
              <ul className="divide-y divide-vert/10 border-t border-vert/10 first:border-t-0">
                {toRemind.map((q) => {
                  const days = daysSince(q.lastContactAt ?? q.sentAt)
                  return (
                    <li key={q.id} className="flex items-center gap-3 px-4 py-2.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                        <Icon name="bell" size={21} />
                      </span>
                      <a href={`#/devis/${q.id}`} className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{q.clientName || 'Client non renseigné'}</span>
                        <span className="block truncate text-sm text-encre/55">
                          {q.number} · {formatCHF(q.total)}
                          {days !== null ? ` · sans réponse depuis ${days} j` : ''}
                          {q.reminderCount ? ` · ${q.reminderCount} relance${q.reminderCount > 1 ? 's' : ''}` : ''}
                          {q.moveDate ? ` · le ${formatDate(q.moveDate)}` : ''}
                        </span>
                      </a>
                      <a href={`#/devis/${q.id}/relancer`} className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-amber-500 px-3 text-sm font-semibold text-white">
                        Relancer
                      </a>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </Section>

        <Section title="Prochains déménagements">
          <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
            {upcoming.length === 0 ? (
              <p className="p-4 text-sm text-encre/60">Aucun déménagement accepté à venir.</p>
            ) : (
              <ul className="divide-y divide-vert/10">
                {upcoming.map((q) => (
                  <li key={q.id}>
                    <a href={`#/devis/${q.id}`} className="flex min-h-14 items-center gap-3 px-4 py-2.5 active:bg-creme">
                      <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-vert/10 text-vert">
                        <span className="font-titre text-lg leading-none">{Number(q.moveDate.slice(8))}</span>
                        <span className="text-[10px] uppercase">{shortMonth(q.moveDate)}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{q.clientName || 'Client non renseigné'}</span>
                        <span className="block truncate text-sm text-encre/55">
                          {q.moveDate === day ? 'Aujourd’hui' : dayLabel(q.moveDate)} · {timeLabel(q)}
                          {q.originAddress ? ` · ${q.originAddress}` : ''}
                        </span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <a href="#/planning" className="flex min-h-11 items-center justify-center gap-1 border-t border-vert/10 text-sm font-semibold text-vert active:bg-creme">
              <Icon name="calendar" size={18} /> Ouvrir le planning
            </a>
          </div>
        </Section>

        <Section title={`En ${month}`}>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Devis acceptés" value={formatCHF(stats.acceptedThisMonthTotal)} detail={`${stats.acceptedThisMonthCount} devis`} tone="vert" href="#/devis" />
            <Stat label="Encaissé" value={formatCHF(paid.total)} detail={`${paid.count} facture${paid.count > 1 ? 's' : ''}`} tone="ciel" href="#/factures" />
            <Stat label="Dépensé" value={formatCHF(spent.total)} detail={`${spent.count} ticket${spent.count > 1 ? 's' : ''}`} tone="terre" href="#/depenses" />
          </div>
        </Section>

        <Section title="Suivi">
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Devis en attente" value={formatCHF(stats.pendingTotal)} detail={`${stats.pendingCount} devis envoyé${stats.pendingCount > 1 ? 's' : ''}`} tone="vert" href="#/devis" />
            <Stat
              label="Factures impayées"
              value={formatCHF(unpaid.total)}
              detail={unpaid.count ? `${unpaid.count} facture${unpaid.count > 1 ? 's' : ''}${unpaid.overdue ? ` · ${unpaid.overdue} en retard` : ''}` : 'aucune'}
              tone="ciel"
              href="#/factures"
              muted={unpaid.count === 0}
            />
            <Rate label="Acceptation 30 jours" r={stats.acceptance30} />
            <Rate label="Acceptation 90 jours" r={stats.acceptance90} />
          </div>
        </Section>
      </main>
    </>
  )
}

const TONES = {
  vert: { tile: 'bg-vert text-creme-2', soft: 'bg-vert/10 text-vert', text: 'text-vert' },
  ciel: { tile: 'bg-ciel text-white', soft: 'bg-ciel/10 text-ciel', text: 'text-ciel' },
  terre: { tile: 'bg-terre text-white', soft: 'bg-terre/10 text-terre', text: 'text-terre' },
} as const
type Tone = keyof typeof TONES

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-1.5 px-1 font-titre text-base text-vert">{title}</h2>
      {children}
    </section>
  )
}

function QuickAction({ icon, label, tone, onClick }: { icon: IconName; label: string; tone: Tone; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-22 flex-col items-center justify-center gap-1.5 rounded-2xl bg-white p-2 text-sm font-semibold shadow-md ring-1 ring-vert/10 active:scale-[0.98]"
    >
      <span className={`flex h-10 w-10 items-center justify-center rounded-full ${TONES[tone].tile}`}>
        <Icon name={icon} size={21} />
      </span>
      <span className="flex items-center gap-0.5">
        <Icon name="plus" size={14} strokeWidth={2.4} />
        {label}
      </span>
    </button>
  )
}

function TodoLink({ href, icon, tone, title, detail }: { href: string; icon: IconName; tone: Tone; title: string; detail: string }) {
  return (
    <a href={href} className="flex items-center gap-3 border-b border-vert/10 px-4 py-2.5 last:border-b-0 active:bg-creme">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONES[tone].soft}`}>
        <Icon name={icon} size={21} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-encre/55">{detail}</span>
      </span>
      <Icon name="chevron" size={18} className="text-encre/30" />
    </a>
  )
}

function Stat({
  label,
  value,
  detail,
  href,
  tone = 'vert',
  muted = false,
}: {
  label: string
  value: string
  detail: string
  href?: string
  tone?: Tone
  muted?: boolean
}) {
  const body = (
    <>
      <div className="text-xs font-medium text-encre/60">{label}</div>
      <div className={`mt-1 text-base leading-tight font-bold tabular-nums sm:text-lg ${muted ? 'text-encre/30' : TONES[tone].text}`}>{value}</div>
      <div className="mt-0.5 text-xs text-encre/50">{detail}</div>
    </>
  )
  const cls = 'block rounded-2xl bg-white p-3 shadow-sm ring-1 ring-vert/10'
  return href ? (
    <a href={href} className={`${cls} active:bg-creme`}>
      {body}
    </a>
  ) : (
    <div className={cls}>{body}</div>
  )
}

function Rate({ label, r }: { label: string; r: AcceptanceRate }) {
  return (
    <Stat
      label={label}
      value={r.rate === null ? '—' : `${r.rate} %`}
      detail={r.sent ? `${r.accepted} accepté${r.accepted > 1 ? 's' : ''} sur ${r.sent} envoyé${r.sent > 1 ? 's' : ''}` : 'aucun devis envoyé'}
      muted={r.rate === null}
    />
  )
}
