import { round05 } from './format'
import type { QuoteLine } from '../types'

export interface Totals {
  subtotal: number
  discount: number
  totalHT: number
  vatRate: number | null
  totalVAT: number
  total: number
}

/**
 * En Suisse, pas de pièces de 1 et 2 centimes : chaque montant calculé
 * (ligne, sous-total, rabais, TVA, total) est arrondi à 0.05.
 */
export function lineTotal(line: Pick<QuoteLine, 'quantity' | 'unitPrice'>): number {
  return round05((line.quantity || 0) * (line.unitPrice || 0))
}

/**
 * Sous-total (somme des lignes déjà arrondies), moins le rabais = total HT.
 * TVA éventuelle calculée sur le HT et arrondie à 0.05.
 * Tous les montants étant des multiples de 0.05, le total l'est aussi.
 */
export function computeTotals(
  lines: Pick<QuoteLine, 'quantity' | 'unitPrice'>[],
  discount: number,
  vatRate: number | null,
): Totals {
  const subtotal = round05(lines.reduce((sum, l) => sum + lineTotal(l), 0))
  const appliedDiscount = round05(Math.min(Math.max(discount || 0, 0), Math.max(subtotal, 0)))
  const totalHT = round05(subtotal - appliedDiscount)
  const totalVAT = vatRate ? round05((totalHT * vatRate) / 100) : 0
  const total = round05(totalHT + totalVAT)
  return { subtotal, discount: appliedDiscount, totalHT, vatRate: vatRate || null, totalVAT, total }
}
