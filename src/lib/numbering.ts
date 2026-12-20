/** Prochain numéro de devis local : D-AAAA-NNN (remis à 1 chaque année). */
export function nextQuoteNumber(year: number, existing: string[]): string {
  const prefix = `D-${year}-`
  const max = existing.reduce((acc, n) => {
    if (!n.startsWith(prefix)) return acc
    const v = Number.parseInt(n.slice(prefix.length), 10)
    return Number.isFinite(v) && v > acc ? v : acc
  }, 0)
  return `${prefix}${String(max + 1).padStart(3, '0')}`
}
