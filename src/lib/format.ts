/**
 * Arrondi « au plus proche » robuste aux erreurs binaires
 * (83.325 × 100 = 8332.4999… en virgule flottante → doit donner 8333).
 */
function roundTo(value: number, factor: number): number {
  const scaled = Number((value * factor).toFixed(6))
  return (Math.sign(scaled) * Math.round(Math.abs(scaled))) / factor
}

/** Arrondi commercial suisse à 0.05 */
export function round05(value: number): number {
  return roundTo(value, 20)
}

export function round2(value: number): number {
  return roundTo(value, 100)
}

/** 1234.5 → "1'234.50" */
export function formatNumber(value: number): string {
  const negative = value < 0
  const [int = '0', dec = '00'] = Math.abs(round2(value)).toFixed(2).split('.')
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, "'")
  return `${negative ? '-' : ''}${grouped}.${dec}`
}

/** 1234.5 → "CHF 1'234.50" */
export function formatCHF(value: number): string {
  return `CHF ${formatNumber(value)}`
}

/** "2027-03-05" ou ISO → "05.03.2027" */
export function formatDate(value: string | undefined | null): string {
  if (!value) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (m && value.length === 10) return `${m[3]}.${m[2]}.${m[1]}`
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${formatDate(iso)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function pad(n: number): string {
  return n.toString().padStart(2, '0')
}

/** Date locale au format yyyy-mm-dd */
export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const date = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
  date.setDate(date.getDate() + days)
  return toISODate(date)
}

/** Lit un nombre saisi en français/suisse ("1'234,50", "12.5") */
export function parseAmount(input: string): number {
  const cleaned = input.replace(/['’\s]/g, '').replace(',', '.')
  const n = Number.parseFloat(cleaned)
  return Number.isFinite(n) ? n : 0
}

/** « Jeu. 14.01.2027 » (date au format yyyy-mm-dd) */
export function shortDayLabel(iso: string): string {
  const [y = 1970, m = 1, d = 1] = iso.split('-').map(Number)
  const day = new Date(y, m - 1, d).toLocaleDateString('fr-CH', { weekday: 'short' }).replace('.', '')
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}. ${formatDate(iso)}`
}
