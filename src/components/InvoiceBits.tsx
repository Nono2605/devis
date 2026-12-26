import { INVOICE_STATE_LABELS, invoiceClientName, invoiceState, invoiceTitle, type InvoiceState } from '../lib/invoices'
import { formatCHF, formatDate, toISODate } from '../lib/format'
import { paymentMethodLabel, type Invoice } from '../types'

const STATE_STYLES: Record<InvoiceState, string> = {
  draft: 'bg-encre/10 text-encre/70',
  unpaid: 'bg-sky-100 text-sky-800',
  overdue: 'bg-red-100 text-red-800',
  paid: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-encre/10 text-encre/50 line-through',
  credit: 'bg-violet-100 text-violet-800',
}

export const today = () => toISODate(new Date())

export function InvoiceStateBadge({ invoice }: { invoice: Invoice }) {
  const st = invoiceState(invoice, today())
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATE_STYLES[st]}`}>
      {INVOICE_STATE_LABELS[st]}
    </span>
  )
}

/** Ligne d'une liste de factures (lien vers la facture). */
export function InvoiceRow({ invoice: inv }: { invoice: Invoice }) {
  const st = invoiceState(inv, today())
  const detail =
    st === 'draft'
      ? `créé le ${formatDate(inv.createdAt.slice(0, 10))}`
      : st === 'paid'
        ? `payée le ${formatDate(inv.paidAt)}${inv.paymentMethod ? ` · ${paymentMethodLabel(inv.paymentMethod)}` : ''}`
        : st === 'unpaid' || st === 'overdue'
          ? `échéance ${formatDate(inv.dueDate)}`
          : `du ${formatDate(inv.issueDate)}`
  return (
    <a
      href={`#/factures/${inv.id}`}
      className="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-vert/10 hover:ring-vert/30"
    >
      <div className="min-w-0">
        <div className="truncate font-semibold">{invoiceClientName(inv.snapshot.client)}</div>
        <div className="truncate text-sm text-encre/60">
          {invoiceTitle(inv)} {inv.number ?? '(brouillon)'} · {detail}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="font-semibold">
          {inv.kind === 'credit_note' ? '- ' : ''}
          {formatCHF(inv.snapshot.totals.total)}
        </span>
        <InvoiceStateBadge invoice={inv} />
      </div>
    </a>
  )
}
