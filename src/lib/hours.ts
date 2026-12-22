/** Heures de travail : durées, totaux par employé, semaines, export. Logique pure, testée. */
import type { WorkEntry } from '../types'
import { addDays, formatDate } from './format'
import { csvCell } from './invoices'

/** « 08:30 » → 510 (minutes depuis minuit) ; null si invalide */
export function toMinutes(t: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

/** Minutes travaillées (fin − début − pause) ; 0 si incohérent */
export function workedMinutes(e: Pick<WorkEntry, 'start' | 'end' | 'breakMinutes'>): number {
  const a = toMinutes(e.start)
  const b = toMinutes(e.end)
  if (a === null || b === null || b <= a) return 0
  return Math.max(0, b - a - (e.breakMinutes || 0))
}

/** 510 → « 8 h 30 », 480 → « 8 h » */
export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
}

/** 510 → « 8.50 » (heures décimales, pour Excel et la paie) */
export function decimalHours(min: number): string {
  return (Math.round((min / 60) * 100) / 100).toFixed(2)
}

/** Problème de saisie, ou null si tout est cohérent */
export function entryProblem(e: Pick<WorkEntry, 'date' | 'start' | 'end' | 'breakMinutes'>): string | null {
  if (!e.date) return 'Indiquez la date.'
  const a = toMinutes(e.start)
  const b = toMinutes(e.end)
  if (a === null) return 'Indiquez l’heure de début.'
  if (b === null) return 'Indiquez l’heure de fin.'
  if (b <= a) return 'La fin doit être après le début (pas de journée sur deux dates).'
  if (e.breakMinutes < 0) return 'La pause ne peut pas être négative.'
  if (e.breakMinutes >= b - a) return 'La pause est plus longue que la journée.'
  return null
}

/**
 * Doublon : la même personne déjà saisie pour le même devis le même jour (une seule saisie par personne,
 * devis et jour ; un déménagement sur deux jours garde une saisie par jour). Sans devis lié : pas de contrôle.
 * Renvoie le message à afficher, ou null.
 */
export function duplicateWork(
  candidates: Pick<WorkEntry, 'id' | 'employeeId' | 'employeeName' | 'quoteId' | 'date'>[],
  existing: Pick<WorkEntry, 'id' | 'employeeId' | 'quoteId' | 'date'>[],
): string | null {
  const key = (e: Pick<WorkEntry, 'employeeId' | 'quoteId' | 'date'>) => `${e.employeeId}|${e.quoteId}|${e.date}`
  const names: string[] = []
  const seen = new Set<string>()
  for (const c of candidates) {
    if (!c.quoteId) continue
    const k = key(c)
    const taken = seen.has(k) || existing.some((x) => x.id !== c.id && x.quoteId && key(x) === k)
    seen.add(k)
    if (taken && !names.includes(c.employeeName)) names.push(c.employeeName || 'cette personne')
  }
  if (names.length === 0) return null
  return `Heures déjà saisies pour ${names.join(', ')} sur ce devis ce jour-là : modifiez la saisie existante au lieu d’en ajouter une.`
}

/** Lundi de la semaine de `isoDate` */
export function weekStart(isoDate: string): string {
  const [y = 1970, m = 1, d = 1] = isoDate.split('-').map(Number)
  const day = new Date(y, m - 1, d).getDay() // 0 = dimanche
  return addDays(isoDate, -((day + 6) % 7))
}

/** Numéro de semaine ISO 8601 */
export function isoWeek(isoDate: string): number {
  const [y = 1970, m = 1, d = 1] = isoDate.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  const day = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
}

export interface EmployeeTotal {
  employeeId: string
  name: string
  minutes: number
  days: number
}

/** Totaux par employé (jours distincts travaillés), du plus grand au plus petit */
export function totalsByEmployee(entries: WorkEntry[]): EmployeeTotal[] {
  const map = new Map<string, { name: string; minutes: number; days: Set<string> }>()
  for (const e of entries) {
    const cur = map.get(e.employeeId) ?? { name: e.employeeName, minutes: 0, days: new Set<string>() }
    cur.minutes += workedMinutes(e)
    cur.days.add(e.date)
    if (e.employeeName) cur.name = e.employeeName
    map.set(e.employeeId, cur)
  }
  return [...map.entries()]
    .map(([employeeId, v]) => ({ employeeId, name: v.name, minutes: v.minutes, days: v.days.size }))
    .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name))
}

export function sumMinutes(entries: WorkEntry[]): number {
  return entries.reduce((s, e) => s + workedMinutes(e), 0)
}

/** Tri : date décroissante, puis début, puis nom */
export function byDateDesc(a: WorkEntry, b: WorkEntry): number {
  return b.date.localeCompare(a.date) || a.start.localeCompare(b.start) || a.employeeName.localeCompare(b.employeeName)
}

/** Export CSV pour la paie : une ligne par saisie, puis le total par employé. */
export function hoursCsv(entries: WorkEntry[], from: string, to: string, quoteNumbers: Map<string, string> = new Map()): string {
  const list = entries
    .filter((e) => e.date >= from && e.date <= to)
    .sort((a, b) => a.employeeName.localeCompare(b.employeeName) || a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
  const header = ['Employé', 'Date', 'Début', 'Fin', 'Pause (min)', 'Heures', 'Devis', 'Remarque']
  const rows = list.map((e) => [
    e.employeeName,
    formatDate(e.date),
    e.start,
    e.end,
    String(e.breakMinutes),
    decimalHours(workedMinutes(e)),
    (e.quoteId && quoteNumbers.get(e.quoteId)) || '',
    e.note.replace(/\s*\n\s*/g, ' '),
  ])
  const totals = totalsByEmployee(list).map((t) => [`Total ${t.name}`, '', '', '', '', decimalHours(t.minutes), '', `${t.days} jour${t.days > 1 ? 's' : ''}`])
  const all = [header, ...rows, ...(totals.length ? [[], ...totals] : [])]
  return '\uFEFF' + all.map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n'
}
