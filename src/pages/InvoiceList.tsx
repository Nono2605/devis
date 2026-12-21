import { useMemo, useState } from 'react'
import { SearchField } from '../components/ui'
import { Header, HeaderAction } from '../components/Header'
import { InvoiceRow, today } from '../components/InvoiceBits'
import { ErrorBox } from '../components/QuoteCard'
import { Icon } from '../components/Icons'
import { data } from '../data'
import { useInvoices, useSettings } from '../data/hooks'
import { formatCHF } from '../lib/format'
import { blankDraft, invoiceState } from '../lib/invoices'
import { navigate } from '../router'

type Filter = 'toutes' | 'impayees' | 'retard' | 'payees' | 'brouillons' | 'avoirs'

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'toutes', label: 'Toutes' },
  { key: 'impayees', label: 'Impayées' },
  { key: 'retard', label: 'En retard' },
  { key: 'payees', label: 'Payées' },
  { key: 'brouillons', label: 'Brouillons' },
  { key: 'avoirs', label: 'Avoirs et annulées' },
]

export default function InvoiceList() {
  const { data: invoices, loading, error, reload } = useInvoices()
  const { settings } = useSettings()
  const [filter, setFilter] = useState<Filter>('toutes')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')

  const day = today()
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return invoices.filter((inv) => {
      const st = invoiceState(inv, day)
      if (filter === 'impayees' && st !== 'unpaid' && st !== 'overdue') return false
      if (filter === 'retard' && st !== 'overdue') return false
      if (filter === 'payees' && st !== 'paid') return false
      if (filter === 'brouillons' && st !== 'draft') return false
      if (filter === 'avoirs' && st !== 'credit' && st !== 'cancelled') return false
      if (!q) return true
      return [inv.number ?? '', inv.snapshot.client.name, inv.snapshot.subject, inv.snapshot.quoteNumber ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
  }, [invoices, filter, search, day])

  const unpaid = invoices.filter((i) => ['unpaid', 'overdue'].includes(invoiceState(i, day)))
  const overdue = unpaid.filter((i) => invoiceState(i, day) === 'overdue')
  const unpaidTotal = unpaid.reduce((sum, i) => sum + i.snapshot.totals.total, 0)

  async function onNew() {
    setBusy(true)
    setActionError('')
    try {
      const inv = await data.createInvoice({
        kind: 'invoice',
        quoteId: null,
        clientId: null,
        creditNoteFor: null,
        snapshot: blankDraft(null, settings),
      })
      navigate(`/factures/${inv.id}`)
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Création impossible')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Header
        title="Factures"
        right={
          <HeaderAction onClick={() => !busy && void onNew()}>
            <Icon name="plus" size={18} /> Nouvelle
          </HeaderAction>
        }
      />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
        {error && <ErrorBox message={error} onRetry={reload} />}
        {actionError && <ErrorBox message={actionError} />}

        {unpaid.length > 0 && (
          <button
            type="button"
            onClick={() => setFilter(overdue.length ? 'retard' : 'impayees')}
            className={`flex min-h-11 w-full items-center justify-between rounded-2xl px-4 py-3 text-left font-semibold ${overdue.length ? 'bg-red-100 text-red-900' : 'bg-sky-100 text-sky-900'}`}
          >
            <span>
              {unpaid.length} impayée{unpaid.length > 1 ? 's' : ''} · {formatCHF(unpaidTotal)}
              {overdue.length ? ` · ${overdue.length} en retard` : ''}
            </span>
            <span aria-hidden>›</span>
          </button>
        )}

        <SearchField value={search} onChange={setSearch} placeholder="Rechercher (client, n°, objet, devis…)" />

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

        {loading && invoices.length === 0 ? (
          <p className="p-6 text-center text-encre/50">Chargement…</p>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center text-encre/60">
            {invoices.length === 0 ? (
              <p>
                Aucune facture pour l’instant. Ouvrez un devis accepté et touchez « Créer la facture », ou créez une
                facture libre avec « + Nouvelle ».
              </p>
            ) : (
              <p>Aucune facture ne correspond.</p>
            )}
          </div>
        ) : (
          <ul className="space-y-2">
            {filtered.map((inv) => (
              <li key={inv.id}>
                <InvoiceRow invoice={inv} />
              </li>
            ))}
          </ul>
        )}

        <a
          href="#/export"
          className="flex min-h-12 items-center gap-3 rounded-2xl bg-white px-4 py-3 font-semibold text-vert shadow-sm ring-1 ring-vert/10"
        >
          <Icon name="download" size={20} />
          <span className="flex-1">Export comptable (CSV)</span>
          <Icon name="chevron" size={18} className="text-encre/30" />
        </a>
      </main>
    </>
  )
}
