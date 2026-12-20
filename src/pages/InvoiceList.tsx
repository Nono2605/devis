import { useMemo, useState } from 'react'
import { Header } from '../components/Header'
import { InvoiceRow, today } from '../components/InvoiceBits'
import { ErrorBox } from '../components/QuoteCard'
import { Button, Card, Field } from '../components/ui'
import { data } from '../data'
import { useInvoices, useSettings } from '../data/hooks'
import { formatCHF } from '../lib/format'
import { blankDraft, invoicesCsv, invoiceState } from '../lib/invoices'
import { downloadBlob } from '../pdf/generate'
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
  const year = today().slice(0, 4)
  const [from, setFrom] = useState(`${year}-01-01`)
  const [to, setTo] = useState(`${year}-12-31`)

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
  const exportCount = invoices.filter((i) => i.status !== 'draft' && i.issueDate && i.issueDate >= from && i.issueDate <= to).length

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

  function onExport() {
    const csv = invoicesCsv(invoices, from, to)
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `factures-${from}-${to}.csv`)
  }

  return (
    <>
      <Header
        title="Factures"
        right={
          <Button onClick={onNew} disabled={busy} className="bg-creme text-vert hover:bg-white">
            + Nouvelle
          </Button>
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

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher (client, n°, objet, devis…)"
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

        <Card title="Export comptable (CSV)">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Du" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            <Field label="Au" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <p className="my-2 text-sm text-encre/60">
            Factures et avoirs émis sur la période (avoirs en négatif). S’ouvre dans Excel.
          </p>
          <Button variant="secondary" onClick={onExport} disabled={exportCount === 0 || !from || !to}>
            ⬇️ Exporter {exportCount} document{exportCount > 1 ? 's' : ''}
          </Button>
        </Card>
      </main>
    </>
  )
}
