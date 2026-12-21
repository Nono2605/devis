/** Ce qui se modifie dans un devis (pour savoir s'il a changé depuis l'ouverture). */
import type { Quote } from '../types'

export type QuoteContent = Pick<
  Quote,
  'clientId' | 'origin' | 'destination' | 'moveDate' | 'moveTime' | 'volume' | 'notes' | 'discount' | 'vatRate' | 'validUntil'
> & { lines: Omit<Quote['lines'][number], 'id'>[] }

export function quoteContent(q: Quote): QuoteContent {
  return {
    clientId: q.clientId,
    origin: q.origin,
    destination: q.destination,
    moveDate: q.moveDate,
    moveTime: q.moveTime,
    volume: q.volume,
    notes: q.notes,
    // une ligne vide ajoutée puis laissée ne compte pas
    lines: q.lines.filter((l) => l.description.trim() || l.unitPrice).map(({ id: _id, ...l }) => l),
    discount: q.discount,
    vatRate: q.vatRate,
    validUntil: q.validUntil,
  }
}

export const sameContent = (a: Quote, b: Quote) => JSON.stringify(quoteContent(a)) === JSON.stringify(quoteContent(b))

/** Le devis `target` avec le contenu modifiable de `source` (pour revenir à l'état d'ouverture) */
export function restoreContent(target: Quote, source: Quote): Quote {
  return {
    ...target,
    clientId: source.clientId,
    origin: source.origin,
    destination: source.destination,
    moveDate: source.moveDate,
    moveTime: source.moveTime,
    volume: source.volume,
    notes: source.notes,
    lines: source.lines,
    discount: source.discount,
    vatRate: source.vatRate,
    validUntil: source.validUntil,
  }
}
