import { round05, round2 } from './format'
import type { QuoteLine } from '../types'

export interface Totals {
  subtotal: number
  discount: number
  totalHT: number
  vatRate: number | null
  totalVAT: number
  totalRaw: number
  rounding: number
  total: number
}

export function lineTotal(line: Pick<QuoteLine, 'quantity' | 'unitPrice'>): number {
  return round2((line.quantity || 0) * (line.unitPrice || 0))
}

/**
 * Sous-total des lignes, moins le rabais = total HT.
 * TVA éventuelle calculée sur le HT, total final arrondi à 0.05.
 */
export function computeTotals(
  lines: Pick<QuoteLine, 'quantity' | 'unitPrice'>[],
  discount: number,
  vatRate: number | null,
): Totals {
  const subtotal = round2(lines.reduce((sum, l) => sum + lineTotal(l), 0))
  const appliedDiscount = round2(Math.min(Math.max(discount || 0, 0), Math.max(subtotal, 0)))
  const totalHT = round2(subtotal - appliedDiscount)
  const totalVAT = vatRate ? round2((totalHT * vatRate) / 100) : 0
  const totalRaw = round2(totalHT + totalVAT)
  const total = round05(totalRaw)
  return {
    subtotal,
    discount: appliedDiscount,
    totalHT,
    vatRate: vatRate || null,
    totalVAT,
    totalRaw,
    rounding: round2(total - totalRaw),
    total,
  }
}
