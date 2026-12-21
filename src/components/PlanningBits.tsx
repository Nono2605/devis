import { data } from '../data'
import { movesToIcs, type MoveEvent } from '../lib/planning'
import { downloadBlob } from '../pdf/generate'
import type { QuoteSummary } from '../types'

const appUrl = (quoteId: string) => `${window.location.origin}${window.location.pathname}#/devis/${encodeURIComponent(quoteId)}`

/**
 * Télécharge un fichier .ics avec les déménagements donnés.
 * Sur iPhone, Safari propose alors « Ajouter au calendrier ».
 */
export async function downloadMovesIcs(moves: Pick<QuoteSummary, 'id' | 'total'>[], filename: string): Promise<void> {
  const clients = new Map<string, Awaited<ReturnType<typeof data.getClient>>>()
  const events: MoveEvent[] = []
  for (const m of moves) {
    const quote = await data.getQuote(m.id)
    if (!quote?.moveDate) continue
    let client = null
    if (quote.clientId) {
      if (!clients.has(quote.clientId)) clients.set(quote.clientId, await data.getClient(quote.clientId))
      client = clients.get(quote.clientId) ?? null
    }
    events.push({ quote, client, url: appUrl(quote.id), total: m.total })
  }
  if (events.length === 0) throw new Error('Aucun déménagement daté à ajouter.')
  downloadBlob(new Blob([movesToIcs(events)], { type: 'text/calendar;charset=utf-8' }), filename)
}
