/**
 * Règles de la relance automatique par e-mail (sans dépendance : utilisé par
 * l'Edge Function « reminders » sous Deno et testé avec Vitest).
 */

export interface ReminderCandidate {
  id: string
  number: string
  status: string
  total: number
  validUntil: string | null // yyyy-mm-dd
  moveDate: string | null
  noReminder: boolean
  autoReminder: boolean
  sentAt: string | null
  clientName: string
  clientEmail: string
  events: { type: string; at: string; auto: boolean }[]
}

export type SkipReason =
  | 'statut'
  | 'option_desactivee'
  | 'ne_plus_relancer'
  | 'sans_email'
  | 'maximum_atteint'
  | 'trop_tot'
  | 'expire'

export interface Decision {
  quote: ReminderCandidate
  send: boolean
  reason?: SkipReason
}

export interface RuleOptions {
  /** Jours sans réponse avant relance (Paramètres → « Relancer après ») */
  days: number
  /** Nombre maximal de relances automatiques par devis */
  max: number
  now: Date
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Date du jour à Genève (yyyy-mm-dd), pour comparer avec la validité du devis. */
export function todayInZurich(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich' }).format(now)
}

export function decide(q: ReminderCandidate, opts: RuleOptions): Decision {
  if (q.status !== 'envoye' && q.status !== 'relance') return { quote: q, send: false, reason: 'statut' }
  if (!q.autoReminder) return { quote: q, send: false, reason: 'option_desactivee' }
  if (q.noReminder) return { quote: q, send: false, reason: 'ne_plus_relancer' }
  if (!EMAIL.test(q.clientEmail.trim())) return { quote: q, send: false, reason: 'sans_email' }
  const autoCount = q.events.filter((e) => e.type === 'reminder' && e.auto).length
  if (autoCount >= opts.max) return { quote: q, send: false, reason: 'maximum_atteint' }
  if (q.validUntil && q.validUntil < todayInZurich(opts.now)) return { quote: q, send: false, reason: 'expire' }
  const contacts = q.events.filter((e) => e.type === 'sent' || e.type === 'reminder').map((e) => e.at)
  const last = contacts.sort().at(-1) ?? q.sentAt
  if (!last) return { quote: q, send: false, reason: 'trop_tot' }
  const elapsed = opts.now.getTime() - new Date(last).getTime()
  if (elapsed < opts.days * 24 * 60 * 60 * 1000) return { quote: q, send: false, reason: 'trop_tot' }
  return { quote: q, send: true }
}

// --- Mise en forme (identique à src/lib/format.ts et src/lib/messages.ts) ---

export function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{([a-z_]+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? (vars[key] ?? '') : match,
  )
}

export function formatCHF(value: number): string {
  const scaled = Number((Math.abs(value) * 100).toFixed(6))
  const [int = '0', dec = '00'] = (Math.round(scaled) / 100).toFixed(2).split('.')
  return `CHF ${value < 0 ? '-' : ''}${int.replace(/\B(?=(\d{3})+(?!\d))/g, "'")}.${dec}`
}

export function formatDate(value: string | null): string {
  const m = value ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null
  return m ? `${m[3]}.${m[2]}.${m[1]}` : ''
}

export function reminderEmail(
  q: ReminderCandidate,
  template: string,
  companyName: string,
): { subject: string; text: string } {
  const text = fillTemplate(template, {
    client: q.clientName.trim(),
    numero: q.number,
    total: formatCHF(q.total),
    validite: formatDate(q.validUntil),
    date_demenagement: formatDate(q.moveDate),
    entreprise: companyName,
  })
  return { subject: `Devis ${q.number} — ${companyName}`, text }
}
