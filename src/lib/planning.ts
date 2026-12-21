/** Planning des déménagements et fichier calendrier (.ics). Logique pure, testée. */
import { formatAddress, hasAddress } from './address'
import type { Client, Quote, QuoteLine, QuoteSummary } from '../types'
import { formatCHF } from './format'
import { formatMinutes, toMinutes } from './hours'

/** Heure utilisée quand le rendez-vous n'est pas précisé */
export const DEFAULT_START = '08:00'

/** Déménagements planifiés : devis acceptés avec une date (option : aussi ceux en attente) */
export function plannedMoves(quotes: QuoteSummary[], withPending = false): QuoteSummary[] {
  return quotes
    .filter((q) => q.moveDate && (q.status === 'accepte' || (withPending && (q.status === 'envoye' || q.status === 'relance'))))
    .sort((a, b) => a.moveDate.localeCompare(b.moveDate) || (a.moveTime || DEFAULT_START).localeCompare(b.moveTime || DEFAULT_START))
}

/** Durée utilisée quand le devis ne contient aucune ligne en heures (forfait) */
export const DEFAULT_DURATION = 240

const HOUR_UNIT = /^(h|hr|hrs|hre|hres|heure|heures)\.?$/i
const MINUTE_UNIT = /^(min|mins|minute|minutes)\.?$/i

/**
 * Durée prévue d'après les lignes du devis comptées en heures (unité « h », « heure(s) ») ou en minutes.
 * On prend la plus longue ligne, pas la somme : « Camion 5 h » et « 3 déménageurs 5 h » durent 5 h, pas 10.
 * null si le devis n'a pas de ligne en heures (forfait).
 */
export function quoteDuration(lines: Pick<QuoteLine, 'quantity' | 'unit'>[]): number | null {
  let max = 0
  for (const l of lines) {
    const unit = l.unit.trim()
    const minutes = HOUR_UNIT.test(unit) ? l.quantity * 60 : MINUTE_UNIT.test(unit) ? l.quantity : 0
    if (minutes > max) max = minutes
  }
  return max > 0 ? Math.round(max) : null
}

/** Fin = début + durée (« 13:00 ») ; passe le lendemain si besoin */
export function endTime(start: string, minutes: number): string {
  const t = (toMinutes(start) ?? toMinutes(DEFAULT_START) ?? 480) + minutes
  const m = ((t % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/**
 * Horaire de travail déduit du devis (saisie des heures) : date du déménagement, début au rendez-vous
 * (sinon 08:00), fin = début + durée des lignes en heures (sinon 4 h). Sans pause.
 */
export function workTimesFromQuote(q: Pick<Quote, 'moveDate' | 'moveTime' | 'lines'>): {
  date: string
  start: string
  end: string
  minutes: number
  fromLines: boolean
} {
  const start = q.moveTime || DEFAULT_START
  const lines = quoteDuration(q.lines)
  const minutes = lines ?? DEFAULT_DURATION
  return { date: q.moveDate, start, end: endTime(start, minutes), minutes, fromLines: lines !== null }
}

/** « 08:00 », ou « 08:00 – 13:00 » avec la durée du devis */
export function timeLabel(q: Pick<QuoteSummary, 'moveTime'>, minutes?: number | null): string {
  const start = q.moveTime || DEFAULT_START
  return minutes ? `${start} – ${endTime(start, minutes)}` : start
}

/** Les 6 semaines (42 jours, lundi en premier) affichées pour le mois `yyyy-mm` */
export function monthGrid(month: string): string[] {
  const [y = 1970, m = 1] = month.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const offset = (first.getDay() + 6) % 7
  const out: string[] = []
  for (let i = 0; i < 42; i++) {
    const d = new Date(y, m - 1, 1 - offset + i)
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
  }
  return out
}

// --- iCalendar ---------------------------------------------------------------

function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Coupe les lignes à 75 octets (RFC 5545), sans couper un caractère UTF-8 */
function fold(line: string): string {
  const enc = new TextEncoder()
  if (enc.encode(line).length <= 75) return line
  const parts: string[] = []
  let cur = ''
  let size = 0
  for (const ch of line) {
    const n = enc.encode(ch).length
    if (size + n > (parts.length ? 74 : 75)) {
      parts.push(cur)
      cur = ''
      size = 0
    }
    cur += ch
    size += n
  }
  parts.push(cur)
  return parts.join('\r\n ')
}

const localStamp = (date: string, time: string) => `${date.replace(/-/g, '')}T${time.replace(':', '')}00`

function addMinutes(date: string, time: string, minutes: number): { date: string; time: string } {
  const [y = 1970, m = 1, d = 1] = date.split('-').map(Number)
  const t = toMinutes(time) ?? 480
  const dt = new Date(y, m - 1, d, 0, t + minutes)
  const p = (n: number) => String(n).padStart(2, '0')
  return { date: `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`, time: `${p(dt.getHours())}:${p(dt.getMinutes())}` }
}

/** Fuseau Europe/Zurich (heure d'été : dernier dimanche de mars → dernier dimanche d'octobre) */
const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Zurich',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
]

export interface MoveEvent {
  quote: Quote
  client: Client | null
  /** Lien vers le devis dans l'app */
  url?: string
  total?: number
}

function place(label: string, p: Quote['origin']): string {
  const text = formatAddress(p)
  if (!text) return ''
  const extra = [p.floor ? `étage ${p.floor}` : '', p.elevator ? 'ascenseur' : p.floor ? 'sans ascenseur' : ''].filter(Boolean).join(', ')
  return `${label} : ${text}${extra ? ` (${extra})` : ''}`
}

/** Texte de l'événement : client, contact, adresses, volume, montant, remarques */
export function eventDescription({ quote: q, client, url, total }: MoveEvent): string {
  return [
    client?.name ? `Client : ${client.name}` : '',
    client?.phone ? `Tél. : ${client.phone}` : '',
    client?.email ? `E-mail : ${client.email}` : '',
    place('Départ', q.origin),
    place('Arrivée', q.destination),
    q.volume ? `Volume : ${q.volume}` : '',
    total !== undefined ? `Devis ${q.number} : ${formatCHF(total)}` : `Devis ${q.number}`,
    q.moveTime ? '' : `Heure non précisée (${DEFAULT_START} par défaut)`,
    quoteDuration(q.lines) ? `Durée prévue : ${formatMinutes(quoteDuration(q.lines) ?? 0)} (selon le devis)` : 'Durée non indiquée dans le devis (forfait) : 4 h par défaut',
    q.notes.trim() ? `Remarques : ${q.notes.trim()}` : '',
    url ? `Ouvrir dans l'app : ${url}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * Message WhatsApp pour prévenir un employé du rendez-vous : date, heure, durée, client, adresses
 * (avec lien Plans), volume, remarques. Jamais les prix.
 */
export function teamMessage(
  q: Pick<Quote, 'number' | 'moveDate' | 'moveTime' | 'lines' | 'origin' | 'destination' | 'volume' | 'notes'>,
  contact: { name: string; phone: string },
  employeeName = '',
): string {
  const start = q.moveTime || DEFAULT_START
  const minutes = quoteDuration(q.lines)
  const end = endTime(start, minutes ?? DEFAULT_DURATION)
  const where = (label: string, p: Quote['origin']) => {
    const text = formatAddress(p)
    if (!text) return ''
    const extra = [p.floor ? `étage ${p.floor}` : '', p.elevator ? 'ascenseur' : p.floor ? 'sans ascenseur' : ''].filter(Boolean).join(', ')
    return `📍 ${label} : ${text}${extra ? ` (${extra})` : ''}\n${mapsUrl(text)}`
  }
  const first = employeeName.trim().split(/\s+/)[0] ?? ''
  return [
    `Bonjour${first ? ` ${first}` : ''},`,
    '',
    `Déménagement le ${q.moveDate ? dayLabel(q.moveDate).toLowerCase() : '(date à confirmer)'} à ${start}` +
      (q.moveTime ? '' : ' (heure à confirmer)') +
      `, fin prévue vers ${end}${minutes ? '' : ' (durée estimée)'}.`,
    contact.name.trim() ? `👤 Client : ${contact.name.trim()}${contact.phone.trim() ? `, ${contact.phone.trim()}` : ''}` : '',
    where('Départ', q.origin),
    where('Arrivée', q.destination),
    q.volume.trim() ? `📦 Volume : ${q.volume.trim()}` : '',
    q.notes.trim() ? `📝 ${q.notes.trim()}` : '',
    '',
    `Réf. ${q.number}. Merci de confirmer.`,
  ]
    .filter((l, i, a) => l !== '' || (i > 0 && a[i - 1] !== ''))
    .join('\n')
    .trim()
}

export function eventTitle(q: Quote, client: Client | null): string {
  return `Déménagement ${client?.name || 'client'} (${q.number})`
}

/**
 * Fichier .ics (iPhone, Google, Outlook) avec un événement par déménagement.
 * Début : heure du rendez-vous, sinon 08:00. Fin : début + durée des lignes en heures du devis, sinon 4 h.
 * L'UID suit le devis : réimporter met à jour l'événement au lieu de le dupliquer (selon l'application).
 */
export function movesToIcs(events: MoveEvent[], now: Date = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ginier & Co//Devis//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...VTIMEZONE]
  for (const ev of events) {
    const q = ev.quote
    if (!q.moveDate) continue
    const start = q.moveTime || DEFAULT_START
    const end = addMinutes(q.moveDate, start, quoteDuration(q.lines) ?? DEFAULT_DURATION)
    lines.push(
      'BEGIN:VEVENT',
      `UID:${q.id}@devis.ginier-co.ch`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Europe/Zurich:${localStamp(q.moveDate, start)}`,
      `DTEND;TZID=Europe/Zurich:${localStamp(end.date, end.time)}`,
      `SUMMARY:${escapeText(eventTitle(q, ev.client))}`,
      ...(hasAddress(q.origin) ? [`LOCATION:${escapeText(formatAddress(q.origin))}`] : []),
      `DESCRIPTION:${escapeText(eventDescription(ev))}`,
      ...(ev.url ? [`URL:${ev.url}`] : []),
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(eventTitle(q, ev.client))}`,
      'TRIGGER:-PT12H',
      'END:VALARM',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

/** Lien Google Maps / Plans pour une adresse */
export function mapsUrl(address: string): string {
  return `https://maps.apple.com/?q=${encodeURIComponent(address.replace(/\s*\n\s*/g, ', '))}`
}

export function dayLabel(isoDate: string): string {
  const [y = 1970, m = 1, d = 1] = isoDate.split('-').map(Number)
  const s = new Intl.DateTimeFormat('fr-CH', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(y, m - 1, d))
  return s.charAt(0).toUpperCase() + s.slice(1)
}

