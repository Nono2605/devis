import { useMemo } from 'react'
import { useSession } from '../App'
import { Header } from '../components/Header'
import { ErrorBox } from '../components/QuoteCard'
import { Button, Card } from '../components/ui'
import { data } from '../data'
import { useInvoices, useQuotes, useSettings } from '../data/hooks'
import { today } from '../components/InvoiceBits'
import { unpaidStats } from '../lib/invoices'
import { formatCHF, formatDate } from '../lib/format'
import { needsReminder } from '../lib/reminders'
import { dashboardStats, type AcceptanceRate } from '../lib/stats'
import { navigate } from '../router'

function daysSince(iso: string | null | undefined): number | null {
  if (!iso) return null
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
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
  const unpaid = useMemo(() => unpaidStats(invoices, today()), [invoices])
  const month = new Intl.DateTimeFormat('fr-CH', { month: 'long' }).format(new Date())

  async function onNew() {
    try {
      const q = await data.createQuote()
      navigate(`/devis/${q.id}`)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Création impossible')
    }
  }

  return (
    <>
      <Header
        title={`Bonjour ${member.name.split(' ')[0] ?? ''}`.trim()}
        right={
          <Button onClick={onNew} className="bg-creme text-vert hover:bg-white">
            + Devis
          </Button>
        }
      />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
        {error && <ErrorBox message={error} onRetry={reload} />}

        <div className="grid grid-cols-2 gap-2">
          <Stat
            label="En attente de réponse"
            value={formatCHF(stats.pendingTotal)}
            detail={`${stats.pendingCount} devis`}
            href="#/devis"
          />
          <Stat
            label={`Accepté en ${month}`}
            value={formatCHF(stats.acceptedThisMonthTotal)}
            detail={`${stats.acceptedThisMonthCount} devis`}
          />
          <Rate label="Acceptation 30 jours" r={stats.acceptance30} />
          <Rate label="Acceptation 90 jours" r={stats.acceptance90} />
          <Stat
            label="Factures impayées"
            value={formatCHF(unpaid.total)}
            detail={
              unpaid.count
                ? `${unpaid.count} facture${unpaid.count > 1 ? 's' : ''}${unpaid.overdue ? ` · ${unpaid.overdue} en retard` : ''}`
                : 'aucune'
            }
            href="#/factures"
            muted={unpaid.count === 0}
          />
        </div>

        <Card
          title={`À relancer${toRemind.length ? ` (${toRemind.length})` : ''}`}
          actions={<span className="text-xs text-encre/50">sans réponse depuis {settings.reminderDays} j ou plus</span>}
        >
          {loading && quotes.length === 0 ? (
            <p className="text-sm text-encre/50">Chargement…</p>
          ) : toRemind.length === 0 ? (
            <p className="text-sm text-encre/60">Aucun devis à relancer. 👍</p>
          ) : (
            <ul className="divide-y divide-vert/10">
              {toRemind.map((q) => {
                const days = daysSince(q.lastContactAt ?? q.sentAt)
                return (
                  <li key={q.id} className="flex items-center gap-2 py-2">
                    <a href={`#/devis/${q.id}`} className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{q.clientName || 'Client non renseigné'}</span>
                      <span className="block text-sm text-encre/60">
                        {q.number} · {formatCHF(q.total)}
                        {days !== null ? ` · ${days} j` : ''}
                        {q.reminderCount ? ` · ${q.reminderCount} relance${q.reminderCount > 1 ? 's' : ''}` : ''}
                        {q.moveDate ? ` · déménagement ${formatDate(q.moveDate)}` : ''}
                      </span>
                    </a>
                    <a
                      href={`#/devis/${q.id}/relancer`}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-amber-500 px-3 font-semibold text-white"
                    >
                      Relancer
                    </a>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <a
          href="#/devis"
          className="flex min-h-12 items-center justify-between rounded-2xl bg-white px-4 font-semibold text-vert shadow-sm ring-1 ring-vert/10"
        >
          Tous les devis ({quotes.length})<span aria-hidden>›</span>
        </a>
      </main>
    </>
  )
}

function Stat({
  label,
  value,
  detail,
  href,
  muted = false,
}: {
  label: string
  value: string
  detail: string
  href?: string
  muted?: boolean
}) {
  const body = (
    <>
      <div className="text-xs font-medium text-encre/60">{label}</div>
      <div className={`mt-1 text-lg font-bold ${muted ? 'text-encre/30' : 'text-vert'}`}>{value}</div>
      <div className="text-xs text-encre/50">{detail}</div>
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
