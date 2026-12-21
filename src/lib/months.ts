/** Petits utilitaires de mois « yyyy-mm » pour les écrans (navigation, libellés). */

export function shiftMonth(month: string, delta: number): string {
  const [y = 1970, m = 1] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function monthLabel(month: string): string {
  const [y = 1970, m = 1] = month.split('-').map(Number)
  const s = new Intl.DateTimeFormat('fr-CH', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1))
  return s.charAt(0).toUpperCase() + s.slice(1)
}
