/** Prochain numéro local PRÉFIXE-AAAA-NNN… (remis à 1 chaque année), comme next_number() en base. */
export function nextNumber(prefix: string, width: number, year: number, existing: (string | null)[]): string {
  const start = `${prefix}-${year}-`
  const max = existing.reduce<number>((acc, n) => {
    if (!n?.startsWith(start)) return acc
    const v = Number.parseInt(n.slice(start.length), 10)
    return Number.isFinite(v) && v > acc ? v : acc
  }, 0)
  return `${start}${String(max + 1).padStart(width, '0')}`
}

/** Devis : D-AAAA-NNN */
export function nextQuoteNumber(year: number, existing: string[]): string {
  return nextNumber('D', 3, year, existing)
}
