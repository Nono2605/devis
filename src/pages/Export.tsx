import { useMemo, useState } from 'react'
import { Header } from '../components/Header'
import { Icon } from '../components/Icons'
import { today } from '../components/InvoiceBits'
import { Button, Card, Field } from '../components/ui'
import { data } from '../data'
import { useExpenses, useInvoices, useMemberNames, useQuotes, useWorkEntries } from '../data/hooks'
import { addDays, formatCHF } from '../lib/format'
import { expenseStats, expensesCsv, inPeriod, photoFileNames } from '../lib/expenses'
import { formatMinutes, hoursCsv, sumMinutes } from '../lib/hours'
import { invoicesCsv } from '../lib/invoices'
import { downloadBlob } from '../pdf/generate'

type Preset = 'mois' | 'moisPrecedent' | 'annee' | 'anneePrecedente'

function period(p: Preset, day: string): { from: string; to: string } {
  const y = Number(day.slice(0, 4))
  const m = Number(day.slice(5, 7))
  const monthStart = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, '0')}-01`
  const monthEnd = (yy: number, mm: number) => addDays(mm === 12 ? `${yy + 1}-01-01` : monthStart(yy, mm + 1), -1)
  switch (p) {
    case 'mois':
      return { from: monthStart(y, m), to: monthEnd(y, m) }
    case 'moisPrecedent': {
      const [yy, mm] = m === 1 ? [y - 1, 12] : [y, m - 1]
      return { from: monthStart(yy, mm), to: monthEnd(yy, mm) }
    }
    case 'annee':
      return { from: `${y}-01-01`, to: `${y}-12-31` }
    case 'anneePrecedente':
      return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` }
  }
}

const PRESETS: { key: Preset; label: string }[] = [
  { key: 'mois', label: 'Ce mois' },
  { key: 'moisPrecedent', label: 'Mois dernier' },
  { key: 'annee', label: 'Cette année' },
  { key: 'anneePrecedente', label: 'L’an dernier' },
]

/** Export pour la fiduciaire : factures (CSV), dépenses (CSV) et photos des tickets (ZIP). */
export default function ExportPage() {
  const day = today()
  const [{ from, to }, setRange] = useState(() => period('annee', day))
  const [busy, setBusy] = useState('')
  const { data: invoices } = useInvoices()
  const { data: expenses } = useExpenses()
  const { data: work } = useWorkEntries()
  const { data: quotes } = useQuotes()
  const names = useMemberNames()

  const invoiceCount = invoices.filter((i) => i.status !== 'draft' && i.issueDate && i.issueDate >= from && i.issueDate <= to).length
  const periodExpenses = useMemo(() => expenses.filter((e) => inPeriod(e, from, to)), [expenses, from, to])
  const stats = expenseStats(periodExpenses)
  const photoCount = periodExpenses.filter((e) => e.photoPath).length
  const valid = !!from && !!to && from <= to
  const periodWork = useMemo(() => work.filter((w) => w.date >= from && w.date <= to), [work, from, to])

  function exportHours() {
    const csv = hoursCsv(work, from, to, new Map(quotes.map((q) => [q.id, q.number])))
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `heures-${from}-${to}.csv`)
  }

  function exportInvoices() {
    const csv = invoicesCsv(invoices, from, to)
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `factures-${from}-${to}.csv`)
  }

  function exportExpenses() {
    const csv = expensesCsv(expenses, from, to, {
      memberNames: names,
      quoteNumbers: new Map(quotes.map((q) => [q.id, q.number])),
    })
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `depenses-${from}-${to}.csv`)
  }

  async function exportPhotos() {
    const files = photoFileNames(periodExpenses)
    const withPhoto = periodExpenses.filter((e) => e.photoPath && files.has(e.id))
    const { zipSync } = await import('fflate')
    const entries: Record<string, Uint8Array> = {}
    const missing: string[] = []
    let n = 0
    for (const e of withPhoto) {
      setBusy(`Photos : ${++n} / ${withPhoto.length}…`)
      try {
        const url = await data.expensePhotoUrl(e.photoPath!)
        const res = await fetch(url)
        if (!res.ok) throw new Error(String(res.status))
        entries[files.get(e.id)!] = new Uint8Array(await res.arrayBuffer())
      } catch {
        missing.push(files.get(e.id)!)
      }
    }
    // la liste des dépenses accompagne les photos
    entries[`depenses-${from}-${to}.csv`] = new TextEncoder().encode(
      expensesCsv(expenses, from, to, { memberNames: names, quoteNumbers: new Map(quotes.map((q) => [q.id, q.number])) }),
    )
    const zip = zipSync(entries, { level: 0 })
    downloadBlob(new Blob([zip as BlobPart], { type: 'application/zip' }), `tickets-${from}-${to}.zip`)
    setBusy('')
    if (missing.length) alert(`${missing.length} photo(s) n’ont pas pu être récupérées :\n${missing.join('\n')}`)
  }

  return (
    <>
      <Header title="Export comptable" back="#/plus" />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
        <Card title="Période">
          <div className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1">
            {PRESETS.map((p) => {
              const r = period(p.key, day)
              const active = r.from === from && r.to === to
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setRange(r)}
                  className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${active ? 'bg-vert text-creme-2' : 'bg-white text-vert ring-1 ring-vert/20'}`}
                >
                  {p.label}
                </button>
              )
            })}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Du" type="date" value={from} onChange={(e) => setRange({ from: e.target.value, to })} />
            <Field label="Au" type="date" value={to} onChange={(e) => setRange({ from, to: e.target.value })} />
          </div>
        </Card>

        <ExportCard
          tone="ciel"
          icon="invoice"
          title="Factures et avoirs"
          detail={`${invoiceCount} document${invoiceCount > 1 ? 's' : ''} émis · avoirs en négatif`}
        >
          <Button variant="secondary" onClick={exportInvoices} disabled={!valid || invoiceCount === 0}>
            <Icon name="download" size={20} /> CSV des factures
          </Button>
        </ExportCard>

        <ExportCard
          tone="terre"
          icon="wallet"
          title="Dépenses"
          detail={`${stats.count} ticket${stats.count > 1 ? 's' : ''} · ${formatCHF(stats.total)} · ${photoCount} photo${photoCount > 1 ? 's' : ''}`}
        >
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={exportExpenses} disabled={!valid || stats.count === 0}>
              <Icon name="download" size={20} /> CSV des dépenses
            </Button>
            <Button variant="secondary" onClick={() => void exportPhotos()} disabled={!valid || photoCount === 0 || !!busy}>
              <Icon name="image" size={20} /> {busy || 'Photos des tickets (ZIP)'}
            </Button>
          </div>
        </ExportCard>

        <ExportCard
          tone="vert"
          icon="clock"
          title="Heures de l’équipe"
          detail={`${periodWork.length} saisie${periodWork.length > 1 ? 's' : ''} · ${formatMinutes(sumMinutes(periodWork))}`}
        >
          <Button variant="secondary" onClick={exportHours} disabled={!valid || periodWork.length === 0}>
            <Icon name="download" size={20} /> CSV des heures
          </Button>
        </ExportCard>

        <p className="px-1 text-sm text-encre/60">
          Les fichiers CSV s’ouvrent dans Excel (séparateur « ; »). Le ZIP contient les photos nommées par date, catégorie,
          fournisseur et montant, avec la liste des dépenses. Les justificatifs se conservent 10 ans.
        </p>
      </main>
    </>
  )
}

function ExportCard({
  tone,
  icon,
  title,
  detail,
  children,
}: {
  tone: 'ciel' | 'terre' | 'vert'
  icon: 'invoice' | 'wallet' | 'clock'
  title: string
  detail: string
  children: React.ReactNode
}) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10">
      <div className="mb-3 flex items-center gap-3">
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone === 'ciel' ? 'bg-ciel/10 text-ciel' : tone === 'terre' ? 'bg-terre/10 text-terre' : 'bg-vert/10 text-vert'}`}>
          <Icon name={icon} size={22} />
        </span>
        <div>
          <h2 className="font-titre text-base text-vert">{title}</h2>
          <p className="text-sm text-encre/60">{detail}</p>
        </div>
      </div>
      {children}
    </section>
  )
}
