import { useMemo, useState, type ReactNode } from 'react'
import { useSession } from '../App'
import { Header } from '../components/Header'
import { Icon } from '../components/Icons'
import { box, label } from '../components/Overview'
import { ErrorBox } from '../components/QuoteCard'
import { dataMode } from '../data'
import { useExpenses, useInvoices, useQuotes, useSettings } from '../data/hooks'
import { formatCHF } from '../lib/format'
import { monthLabel, shiftMonth } from '../lib/months'
import { monthsOf, NO_ANSWER_DAYS, periodOf, quoteOutcomes, revenueSummary } from '../lib/revenue'

type Mode = 'mois' | 'annee'

const thisMonth = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Ligne d'un petit calcul : libellé à gauche, montant à droite */
function Row({ name, value, sub, strong, tone }: { name: ReactNode; value: number; sub?: string; strong?: boolean; tone?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1.5 ${strong ? 'border-t border-vert/15 pt-2.5 font-bold' : ''}`}>
      <span className="min-w-0">
        {name}
        {sub && <span className="block text-xs font-normal text-encre/55">{sub}</span>}
      </span>
      <span className={`shrink-0 tabular-nums ${tone ?? ''}`}>{formatCHF(value)}</span>
    </div>
  )
}

/** Revenus : devis acceptés / refusés / sans suite, revenus − charges, TVA. Patron seulement. */
export default function RevenuePage() {
  const session = useSession()
  const allowed = session.member.role === 'owner' || dataMode === 'demo'
  const [mode, setMode] = useState<Mode>('mois')
  const [month, setMonth] = useState(thisMonth)
  const year = month.slice(0, 4)
  const key = mode === 'mois' ? month : year
  const p = useMemo(() => periodOf(key), [key])

  const quotes = useQuotes()
  const invoices = useInvoices()
  const expenses = useExpenses()
  const { settings } = useSettings()
  const error = quotes.error ?? invoices.error ?? expenses.error
  const loading = quotes.loading || invoices.loading || expenses.loading

  const outcomes = useMemo(() => quoteOutcomes(quotes.data, p), [quotes.data, p])
  const sum = useMemo(
    () => revenueSummary(invoices.data, expenses.data, p, settings.vat.enabled),
    [invoices.data, expenses.data, p, settings.vat.enabled],
  )
  const byMonth = useMemo(
    () =>
      mode === 'annee'
        ? monthsOf(Number(year)).map((m) => ({ month: m, ...revenueSummary(invoices.data, expenses.data, periodOf(m), settings.vat.enabled) }))
        : [],
    [mode, year, invoices.data, expenses.data, settings.vat.enabled],
  )

  if (!allowed)
    return (
      <>
        <Header title="Revenus" />
        <main className="mx-auto max-w-3xl p-3 text-sm text-encre/60">Page réservée au patron.</main>
      </>
    )

  const step = (d: number) => setMonth((m) => (mode === 'mois' ? shiftMonth(m, d) : shiftMonth(m, 12 * d)))
  const chargesBasis = sum.vatRegistered ? 'HT' : 'TTC'
  const bars = [
    { key: 'ok', name: 'Acceptés', n: outcomes.accepted, cls: 'bg-emerald-600' },
    { key: 'no', name: 'Refusés', n: outcomes.refused, cls: 'bg-red-500' },
    { key: 'ss', name: 'Sans suite', n: outcomes.noFollowUp, cls: 'bg-encre/35' },
    { key: 'wait', name: 'En attente', n: outcomes.pending, cls: 'bg-amber-400' },
  ]
  const maxCat = Math.max(1, ...sum.byCategory.map((c) => c.total))
  const maxMonth = Math.max(1, ...byMonth.map((m) => Math.max(Math.abs(m.revenueHT), m.charges)))

  return (
    <>
      <Header title="Revenus" />
      <main className="mx-auto max-w-3xl space-y-3 p-3 pb-10 lg:max-w-6xl lg:p-4">
        {/* Période */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-xl bg-white p-1 ring-1 ring-vert/15">
            {(['mois', 'annee'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${mode === m ? 'bg-vert text-creme-2' : 'text-vert'}`}
              >
                {m === 'mois' ? 'Mois' : 'Année'}
              </button>
            ))}
          </div>
          <div className="flex w-full items-center justify-between gap-1 sm:w-auto">
            <button type="button" onClick={() => step(-1)} aria-label="Période précédente" className="flex h-11 w-11 items-center justify-center rounded-xl text-vert hover:bg-white">
              <Icon name="back" size={20} />
            </button>
            <span className="min-w-36 text-center font-semibold">{mode === 'mois' ? monthLabel(month) : year}</span>
            <button type="button" onClick={() => step(1)} aria-label="Période suivante" className="flex h-11 w-11 items-center justify-center rounded-xl text-vert hover:bg-white">
              <Icon name="chevron" size={20} />
            </button>
          </div>
        </div>

        {error && <ErrorBox message={error} />}
        {loading && <p className="px-1 text-sm text-encre/60">Chargement…</p>}

        <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
          <div className="space-y-3">
            {/* Résultat */}
            <section className={box}>
              <h2 className={label}>Résultat</h2>
              <p className={`mt-1 text-3xl font-bold tabular-nums ${sum.result < 0 ? 'text-red-700' : 'text-vert'}`}>{formatCHF(sum.result)}</p>
              <p className="text-sm text-encre/60">Revenus hors TVA − charges {chargesBasis}</p>
              <div className="mt-3 text-sm">
                <Row name="Revenus HT" sub={`${sum.invoiceCount} facture${sum.invoiceCount > 1 ? 's' : ''} et avoirs émis`} value={sum.revenueHT} />
                <Row
                  name={`− Charges ${chargesBasis}`}
                  sub={`${sum.expenseCount} dépense${sum.expenseCount > 1 ? 's' : ''}${sum.vatRegistered ? ', TVA des tickets déduite' : ''}`}
                  value={sum.charges}
                />
                <Row name="= Résultat" value={sum.result} strong tone={sum.result < 0 ? 'text-red-700' : 'text-vert'} />
              </div>
              <p className="mt-2 text-xs text-encre/50">
                Salaires et charges sociales non compris, sauf s’ils sont saisis dans Dépenses. Une facture compte à sa date
                d’émission ; un avoir la déduit.
              </p>
            </section>

            {/* TVA */}
            <section className={box}>
              <h2 className={label}>TVA</h2>
              {sum.vatRegistered ? (
                <>
                  <div className="mt-1 text-sm">
                    <Row name="TVA facturée aux clients" value={sum.vatCollected} />
                    <Row name="− TVA récupérable" sub="indiquée sur les tickets de dépenses" value={sum.expensesVAT} />
                    <Row name="= TVA à reverser" value={sum.vatDue} strong />
                  </div>
                  <p className="mt-2 text-xs text-encre/50">
                    La TVA facturée n’est pas un revenu : elle est reversée à l’AFC. Elle n’entre donc pas dans le résultat.
                    Pensez à indiquer la TVA sur chaque ticket pour la récupérer.
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm text-encre/70">
                  TVA désactivée (Réglages → Entreprise et TVA) : les factures sont sans TVA et la TVA payée sur les tickets
                  n’est pas récupérable, elle est comptée dans les charges (montants TTC).
                </p>
              )}
            </section>

            {/* Encaissements */}
            <section className={box}>
              <h2 className={label}>Facturé et encaissé (TTC)</h2>
              <div className="mt-1 text-sm">
                <Row name="Facturé" sub="factures − avoirs, TVA comprise" value={sum.revenueTTC} />
                <Row name="Encaissé" sub="factures payées pendant la période" value={sum.collected} tone="text-emerald-700" />
              </div>
            </section>
          </div>

          <div className="space-y-3">
            {/* Devis */}
            <section className={box}>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className={label}>Devis envoyés</h2>
                <span className="text-sm text-encre/60">{outcomes.sent} devis</span>
              </div>
              {outcomes.sent === 0 ? (
                <p className="mt-2 text-sm text-encre/60">Aucun devis envoyé pendant cette période.</p>
              ) : (
                <>
                  <div className="mt-3 flex h-4 overflow-hidden rounded-full bg-creme" role="img" aria-label="Répartition des devis">
                    {bars.map((b) => b.n > 0 && <span key={b.key} className={b.cls} style={{ width: `${(b.n / outcomes.sent) * 100}%` }} />)}
                  </div>
                  <ul className="mt-3 grid grid-cols-2 gap-2">
                    {bars.map((b) => (
                      <li key={b.key} className="flex items-center gap-2 rounded-xl bg-creme-2 px-3 py-2">
                        <span className={`h-3 w-3 shrink-0 rounded-full ${b.cls}`} />
                        <span className="flex-1 text-sm">{b.name}</span>
                        <span className="font-bold tabular-nums">{b.n}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <p className={label}>Taux d’acceptation</p>
                      <p className="text-2xl font-bold">{outcomes.rate === null ? '—' : `${outcomes.rate} %`}</p>
                    </div>
                    <div className="text-right">
                      <p className={label}>Montant accepté (TTC)</p>
                      <p className="text-lg font-bold text-emerald-700 tabular-nums">{formatCHF(outcomes.acceptedTotal)}</p>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-encre/50">
                    Devis envoyés pendant la période. Taux = acceptés ÷ (acceptés + refusés + sans suite). Sans suite : annulés,
                    « Ne plus relancer », ou sans réponse depuis plus de {NO_ANSWER_DAYS} jours.
                  </p>
                </>
              )}
            </section>

            {/* Charges par catégorie */}
            <section className={box}>
              <h2 className={label}>Charges par catégorie ({chargesBasis})</h2>
              {sum.byCategory.length === 0 ? (
                <p className="mt-2 text-sm text-encre/60">Aucune dépense pendant cette période.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {sum.byCategory.map((c) => (
                    <li key={c.category}>
                      <div className="flex justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate">{c.category}</span>
                        <span className="shrink-0 tabular-nums">{formatCHF(c.total)}</span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-creme">
                        <div className="h-2 rounded-full bg-terre" style={{ width: `${(c.total / maxCat) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>

        {mode === 'annee' && (
          <section className={box}>
            <h2 className={label}>Mois par mois</h2>
            <div className="mt-2 flex gap-4 text-xs text-encre/60">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-vert" /> Revenus HT
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-terre" /> Charges {chargesBasis}
              </span>
            </div>
            <ul className="mt-2 divide-y divide-vert/5">
              {byMonth.map((m) => (
                <li key={m.month} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3 py-2">
                  <span className="text-sm capitalize">{new Date(`${m.month}-01T12:00:00`).toLocaleDateString('fr-CH', { month: 'short' })}</span>
                  <span className="space-y-1">
                    <span className="block h-2 rounded-full bg-vert" style={{ width: `${(Math.max(0, m.revenueHT) / maxMonth) * 100}%` }} />
                    <span className="block h-2 rounded-full bg-terre" style={{ width: `${(m.charges / maxMonth) * 100}%` }} />
                  </span>
                  <span className={`text-right text-sm font-semibold tabular-nums ${m.result < 0 ? 'text-red-700' : ''}`}>{formatCHF(m.result)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  )
}
