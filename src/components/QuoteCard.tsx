import { formatCHF, formatDate } from '../lib/format'
import type { QuoteSummary } from '../types'
import { StatusBadge } from './ui'

export function QuoteCard({ quote, showClient = true }: { quote: QuoteSummary; showClient?: boolean }) {
  const r = quote.reminderCount
  return (
    <a
      href={`#/devis/${quote.id}`}
      className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10 active:bg-creme"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold">
            {showClient ? quote.clientName || 'Client non renseigné' : quote.number}
          </div>
          <div className="text-sm text-encre/60">
            {showClient ? quote.number : quote.destAddress || quote.originAddress || '—'}
            {quote.moveDate ? ` · ${formatDate(quote.moveDate)}` : ''}
            {r ? ` · ${r} relance${r > 1 ? 's' : ''}` : ''}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-semibold text-vert">{formatCHF(quote.total)}</div>
          <StatusBadge status={quote.status} />
        </div>
      </div>
    </a>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-2xl bg-red-100 p-3 text-sm text-red-900">
      <span>{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="min-h-11 rounded-xl bg-white px-3 font-semibold">
          Réessayer
        </button>
      )}
    </div>
  )
}
