/**
 * Lecture d'un message de client (WhatsApp, SMS, e-mail) collé dans l'app, sans IA : on y repère ce qui a une
 * forme reconnaissable (téléphone, e-mail, date, adresses, étages, pièces, objets et dimensions…).
 * Ne marche pas à tous les coups : tout ce qui est trouvé est montré avant de remplir le devis. Logique pure, testée.
 */
import type { InventoryItem, Place, Quote } from '../types'
import { blankItem, INVENTORY_MAX } from './inventory'

export interface MessagePlace {
  address: string
  zip: string
  city: string
  /** « 3 », « rez » ; '' si non indiqué */
  floor: string
  /** null : non indiqué */
  elevator: boolean | null
}

export interface ParsedMessage {
  name: string
  phone: string
  email: string
  /** yyyy-mm-dd */
  date: string
  /** HH:MM */
  time: string
  origin: MessagePlace | null
  destination: MessagePlace | null
  rooms: string
  surface: string
  /** « 25 m³ » */
  volume: string
  items: InventoryItem[]
}

// ------------------------------------------------------------------ outils

const L = 'A-Za-zÀ-ÖØ-öø-ÿ'
const UP = 'A-ZÀ-ÖØ-Þ'
const WORD = `[${L}'’\\-]`

/** Retire les accents et met en minuscules (comparaisons) */
const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Remplace un passage déjà lu par des espaces (mêmes positions, pour la suite de la lecture) */
const blank = (text: string, start: number, end: number) => text.slice(0, start) + ' '.repeat(end - start) + text.slice(end)

const NUMBER_WORDS: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
  onze: 11, douze: 12, quinze: 15, vingt: 20, trente: 30, quarante: 40, cinquante: 50,
}

const MONTHS: Record<string, number> = {
  janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8,
  septembre: 9, octobre: 10, novembre: 11, decembre: 12, janv: 1, fevr: 2, fev: 2, avr: 4, juil: 7, sept: 9, oct: 10, nov: 11, dec: 12,
}

const pad = (n: number) => String(n).padStart(2, '0')

// ------------------------------------------------------------------ préparation du texte

/** En-tête d'un message exporté de WhatsApp : « [26.12.26, 14:03:12] Marie Dupont: … » ou « 26/12/2026 14:03 - Marie: … » */
const WA_HEADER = /^\s*\[?\d{1,2}[./]\d{1,2}[./]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?\]?\s*(?:-\s*)?([^:\n]{1,40}):\s?/

/** Texte nettoyé (en-têtes WhatsApp et heures d'envoi retirés) et nom de l'expéditeur s'il est écrit */
export function cleanMessage(raw: string): { text: string; sender: string } {
  let sender = ''
  const lines = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”«»]/g, '"')
    .split('\n')
    .map((line) => {
      const m = WA_HEADER.exec(line)
      if (!m) return line
      const who = m[1]!.trim()
      // expéditeur enregistré sous son numéro : pas un nom
      if (!sender && !/\d{3}/.test(who) && !/^(vous|you|moi)$/i.test(who)) sender = who
      return line.slice(m[0].length)
    })
    // capture d'écran lue : heure d'envoi et coches en fin de ligne, lignes « 14:03 » seules
    .map((line) => line.replace(/\s+\d{1,2}:\d{2}\s*[✓✔√v/]*\s*$/u, ''))
    .filter((line) => !/^\s*\d{1,2}:\d{2}\s*$/.test(line))
  return { text: lines.join('\n'), sender }
}

// ------------------------------------------------------------------ contact

const PHONE = /(?:(?:\+|00)\s?41[\s.\-/]?(?:\(0\))?\s?\d{2}|(?:\+|00)\s?33[\s.\-/]?\d|\b0\d{2})(?:[\s.\-/]?\d){7}\b/g
const EMAIL = /[\w.+\-]+@[\w\-]+(?:\.[\w\-]+)+/g

function findName(text: string, sender: string): string {
  if (sender) return sender
  const intro = new RegExp(`(?:je m'appelle|je suis|ici|c'est|de la part de)\\s+((?:M\\.|Mme|Madame|Monsieur)?\\s*[${UP}]${WORD}+(?:\\s+[${UP}]${WORD}+){0,2})`, 'u').exec(text)
  if (intro) return intro[1]!.trim()
  // signature : ligne de 1 à 4 mots en majuscule après « Cordialement », « Merci »…
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const i = lines.findIndex((l) => /^(cordialement|meilleures? salutations|salutations|bien a vous|bien à vous|merci( beaucoup| d'avance)?|belle journée|bonne journée|bonne soirée)[\s,.!]*$/i.test(l))
  const sign = i >= 0 ? lines[i + 1] : undefined
  if (sign && new RegExp(`^(?:M\\.|Mme|Madame|Monsieur)?\\s*[${UP}]${WORD}+(?:\\s+[${UP}]${WORD}+){0,3}$`, 'u').test(sign)) return sign
  return ''
}

// ------------------------------------------------------------------ date et heure

/** Date au format ISO si elle existe ; année absente : la prochaine date à venir */
function isoDate(day: number, month: number, year: number | null, today: string): string {
  if (month < 1 || month > 12 || day < 1 || day > 31) return ''
  const make = (y: number) => {
    const d = new Date(Date.UTC(y, month - 1, day))
    return d.getUTCMonth() === month - 1 ? `${y}-${pad(month)}-${pad(day)}` : ''
  }
  if (year !== null) return make(year < 100 ? 2000 + year : year)
  const y = Number(today.slice(0, 4))
  const iso = make(y)
  return iso && iso >= today ? iso : make(y + 1)
}

function findDate(text: string, today: string): string {
  const found: string[] = []
  const written = new RegExp(
    `\\b(1er|\\d{1,2})\\s+(${Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|')})\\.?(?:\\s+(\\d{4}))?\\b`,
    'g',
  )
  for (const m of fold(text).matchAll(written)) {
    const day = m[1] === '1er' ? 1 : Number(m[1])
    const iso = isoDate(day, MONTHS[m[2]!]!, m[3] ? Number(m[3]) : null, today)
    if (iso) found.push(iso)
  }
  for (const m of text.matchAll(/\b(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|\d{4}))?\b(?![.,]?\d)/g)) {
    const iso = isoDate(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : null, today)
    if (iso) found.push(iso)
  }
  // la première date à venir (une date passée est sans doute celle d'un ancien message)
  return found.find((d) => d >= today) ?? ''
}

function findTime(text: string): string {
  const t = fold(text)
  const withWord = /\b(?:a|vers|des|pour|debut|commencer|rendez-vous|rdv)\s+(\d{1,2})\s*(?:h|:)\s*(\d{2})?/.exec(t)
  const plain = withWord ?? /\b(\d{1,2})\s*h\s*(\d{2})?\b/.exec(t)
  if (!plain) return ''
  const h = Number(plain[1])
  const min = plain[2] ? Number(plain[2]) : 0
  if (h < 5 || h > 20 || min > 59) return ''
  return `${pad(h)}:${pad(min)}`
}

// ------------------------------------------------------------------ logement

function findHousing(text: string): { rooms: string; surface: string; volume: string; rest: string } {
  let rest = text
  let rooms = ''
  let surface = ''
  let volume = ''
  const r = /\b(\d{1,2}(?:[.,]5)?)\s*(?:pi[eè]ces?|pces?|pcs)\b/i.exec(rest)
  if (r) {
    rooms = r[1]!.replace(',', '.')
    rest = blank(rest, r.index, r.index + r[0].length)
  } else if (/\bstudio\b/i.test(rest)) rooms = '1'
  const s = /\b(\d{2,4})\s*(?:m2|m²|m\^2|mètres? carrés?|metres? carres?)/i.exec(rest)
  if (s) {
    surface = s[1]!
    rest = blank(rest, s.index, s.index + s[0].length)
  }
  const v = /\b(\d{1,3}(?:[.,]\d)?)\s*(?:m3|m³|m\^3|mètres? cubes?|metres? cubes?)/i.exec(rest)
  if (v) {
    volume = `${v[1]!.replace(',', '.')} m³`
    rest = blank(rest, v.index, v.index + v[0].length)
  }
  return { rooms, surface, volume, rest }
}

// ------------------------------------------------------------------ adresses

/** Mots d'une rue, avec ou sans majuscule au début (la ville, elle, doit commencer par une majuscule) */
const STREET_WORDS = [
  'rue', 'ruelle', 'chemin', 'ch\\.', 'avenue', 'av\\.', 'route', 'rte\\.?', 'boulevard', 'bd\\.?', 'place', 'pl\\.', 'quai',
  'all[ée]e', 'impasse', 'imp\\.', 'sentier', 'promenade', 'prom\\.', 'passage', 'square', 'esplanade', 'cours', 'rampe',
  'mont[ée]e', 'clos', 'faubourg', 'grand-rue',
]
const STREET = `(?:${STREET_WORDS.map((w) => `[${w[0]!.toUpperCase()}${w[0]}]${w.slice(1)}`).join('|')})`
const NAME_PART = `[${L}'\\-. ]{2,40}?`
const CITY = `[${UP}][${L}'\\-]+(?:[\\s-](?:(?:sur|sous|en|les|la|le|de|du|des)[\\s-])?[${UP}][${L}'\\-]*){0,3}`

/** « Rue de Lausanne 12 », « 12 rue de Lausanne », suivi ou non de « , 1201 Genève » */
const ADDRESS = new RegExp(
  `(?:\\b(${STREET}\\s+${NAME_PART}\\s+\\d{1,4}[a-z]?)\\b|\\b(\\d{1,4}[a-z]?,?\\s+${STREET}\\s+${NAME_PART})(?=\\s*(?:[,.;\\n]|\\d{4}\\b|\\s(?:à|a|au|et|avec|sans|en|chez)\\b|$)))(?:\\s*[,-]?\\s*(?:(?:CH|F)-)?(\\d{4,5})\\s+(${CITY}))?`,
  'gu',
)
const ZIP_CITY = new RegExp(`\\b(?:(?:CH|F)-)?([1-9]\\d{3}|\\d{5})\\s+(${CITY})`, 'gu')

const ARRIVAL = /(arriv[ée]e|vers|destination|nouvel(?:le)?\s+(?:appart\w*|logement|adresse|maison|domicile)|emm[ée]nag|jusqu|livr\w*|aller\s+[àa]|pour\s+aller|au\s+nouveau|[àa]\s+l'arriv[ée]e|on\s+va|nous\s+allons|je\s+vais|futur\w*)/gi
const DEPARTURE = /(d[ée]part|depuis|actuel\w*|j'habite|habite|nous\s+habitons|quitte\w*|enl[èe]vement|chargement|ancien\w*|de\s+chez)/gi

/** Dernier mot-clé de départ ou d'arrivée avant la position */
function roleBefore(text: string, pos: number): 'depart' | 'arrivee' | null {
  const before = text.slice(Math.max(0, pos - 80), pos)
  let last: { at: number; role: 'depart' | 'arrivee' } | null = null
  for (const m of before.matchAll(ARRIVAL)) if (!last || m.index >= last.at) last = { at: m.index, role: 'arrivee' }
  for (const m of before.matchAll(DEPARTURE)) if (!last || m.index > last.at) last = { at: m.index, role: 'depart' }
  return last?.role ?? null
}

function floorIn(t: string): string {
  const f = fold(t)
  if (/\b(rez(?:-de-chaussee| de chaussee)?|rdc)\b/.test(f)) return 'rez'
  const ordinals: Record<string, string> = { premier: '1', deuxieme: '2', second: '2', troisieme: '3', quatrieme: '4', cinquieme: '5', sixieme: '6' }
  const o = /\b(premier|deuxieme|second|troisieme|quatrieme|cinquieme|sixieme)\s+etage/.exec(f)
  if (o) return ordinals[o[1]!]!
  const n = /\b(\d{1,2})\s*(?:e|eme|er|ere)?\s*etage/.exec(f) ?? /\b(?:au|du)\s+(\d{1,2})\s*(?:e|eme|er|ere)\b/.exec(f)
  return n ? String(Number(n[1])) : ''
}

function elevatorIn(t: string): boolean | null {
  const f = fold(t)
  if (/(sans|pas d'|pas de|aucun|pas d )\s*ascenseur/.test(f)) return false
  if (/ascenseur/.test(f)) return true
  return null
}

/** Étage et ascenseur autour d'une adresse : d'abord juste après, sinon juste avant */
function accessNear(text: string, start: number, end: number, prevEnd: number, nextStart: number): Pick<MessagePlace, 'floor' | 'elevator'> {
  const after = text.slice(end, Math.min(nextStart, end + 110))
  // avant : seulement dans la même phrase (le reste appartient au lieu précédent)
  const before = text.slice(Math.max(prevEnd, start - 110), start).split(/[.!?\n]\s/).pop() ?? ''
  const floor = floorIn(after) || floorIn(before)
  const a = elevatorIn(after)
  return { floor, elevator: a !== null ? a : elevatorIn(before) }
}

interface Found {
  start: number
  end: number
  place: MessagePlace
}

function cleanStreet(s: string): string {
  const t = s.replace(/\s+/g, ' ').replace(/^(\d{1,4}[a-z]?),?\s+(.+)$/i, '$2 $1').trim()
  return t.charAt(0).toUpperCase() + t.slice(1)
}

function findPlaces(text: string): { origin: MessagePlace | null; destination: MessagePlace | null; rest: string } {
  const found: Found[] = []
  let rest = text
  for (const m of text.matchAll(ADDRESS)) {
    const street = (m[1] ?? m[2] ?? '').trim()
    if (!street) continue
    found.push({ start: m.index, end: m.index + m[0].length, place: { address: cleanStreet(street), zip: m[3] ?? '', city: m[4]?.trim() ?? '', floor: '', elevator: null } })
    rest = blank(rest, m.index, m.index + m[0].length)
  }
  // NPA et ville seuls (« 1225 Chêne-Bourg ») : un lieu sans rue
  for (const m of rest.matchAll(ZIP_CITY)) {
    found.push({ start: m.index, end: m.index + m[0].length, place: { address: '', zip: m[1]!, city: m[2]!.trim(), floor: '', elevator: null } })
    rest = blank(rest, m.index, m.index + m[0].length)
  }
  // « de Genève à Lausanne » quand rien d'autre n'a été trouvé
  if (found.length === 0) {
    const m = new RegExp(`\\b(?:de|depuis)\\s+(${CITY})\\s+(?:à|a|vers|jusqu'à|pour)\\s+(${CITY})`, 'u').exec(text)
    if (m && !/^(M|Mme|Madame|Monsieur|Marie)$/.test(m[1]!)) {
      const at2 = m.index + m[0].lastIndexOf(m[2]!)
      found.push({ start: m.index, end: m.index + m[1]!.length + 5, place: { address: '', zip: '', city: m[1]!, floor: '', elevator: null } })
      found.push({ start: at2, end: at2 + m[2]!.length, place: { address: '', zip: '', city: m[2]!, floor: '', elevator: null } })
    }
  }
  found.sort((a, b) => a.start - b.start)
  for (let i = 0; i < found.length; i++) {
    const f = found[i]!
    Object.assign(f.place, accessNear(text, f.start, f.end, found[i - 1]?.end ?? 0, found[i + 1]?.start ?? text.length))
  }
  // départ / arrivée : selon les mots qui précèdent, sinon dans l'ordre du message
  let origin: MessagePlace | null = null
  let destination: MessagePlace | null = null
  const undecided: MessagePlace[] = []
  for (const f of found) {
    const role = roleBefore(text, f.start)
    if (role === 'arrivee' && !destination) destination = f.place
    else if (role === 'depart' && !origin) origin = f.place
    else undecided.push(f.place)
  }
  for (const p of undecided) {
    if (!origin) origin = p
    else if (!destination) destination = p
  }
  return { origin, destination, rest }
}

// ------------------------------------------------------------------ objets

/** Objets reconnus (forme du mot sans accents, pluriel admis) → nom affiché */
const OBJECTS: [RegExp, string][] = [
  [/\bcanapes?(?: d'angle| lit)?\b/, 'Canapé'],
  [/\bclic-?clac\b/, 'Clic-clac'],
  [/\bsommiers?\b/, 'Sommier'],
  [/\bmatelas\b/, 'Matelas'],
  [/\blits?(?: superpose| bebe| double| simple)?s?\b/, 'Lit'],
  [/\barmoires?\b/, 'Armoire'],
  [/\bpenderies?\b/, 'Penderie'],
  [/\bdressings?\b/, 'Dressing'],
  [/\bcommodes?\b/, 'Commode'],
  [/\btables?\b/, 'Table'],
  [/\bchaises?\b/, 'Chaise'],
  [/\btabourets?\b/, 'Tabouret'],
  [/\bfauteuils?\b/, 'Fauteuil'],
  [/\bbureaux?\b/, 'Bureau'],
  [/\bbibliotheques?\b/, 'Bibliothèque'],
  [/\betageres?\b/, 'Étagère'],
  [/\bbuffets?\b/, 'Buffet'],
  [/\bvaisseliers?\b/, 'Vaisselier'],
  [/\bconsoles?\b/, 'Console'],
  [/\bmeubles?\b/, 'Meuble'],
  [/\b(?:televisions?|teles?|tv)\b/, 'Télévision'],
  [/\b(?:frigos?|refrigerateurs?|frigidaires?)\b/, 'Réfrigérateur'],
  [/\bcongelateurs?\b/, 'Congélateur'],
  [/\b(?:lave-linge|machines? a laver)\b/, 'Lave-linge'],
  [/\bseche-linge\b/, 'Sèche-linge'],
  [/\blave-vaisselle\b/, 'Lave-vaisselle'],
  [/\bmicro-?ondes?\b/, 'Micro-ondes'],
  [/\bpianos?\b/, 'Piano'],
  [/\bvelos?\b/, 'Vélo'],
  [/\bmiroirs?\b/, 'Miroir'],
  [/\btableaux?\b/, 'Tableau'],
  [/\btapis\b/, 'Tapis'],
  [/\blampadaires?\b/, 'Lampadaire'],
  [/\bplantes?\b/, 'Plante'],
  [/\baquariums?\b/, 'Aquarium'],
  [/\bcoffres?(?:-forts?)?\b/, 'Coffre'],
  [/\bberceaux?\b/, 'Berceau'],
  [/\bcartons?\b/, 'Cartons'],
  [/\bcaisses?\b/, 'Caisse'],
]

/** Dimensions « 200x60x220 », « 2m x 60 cm », « 1.80 x 0.90 » → cm */
const DIMS = /(\d+(?:[.,]\d+)?)\s*(cm|m)?\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(cm|m)?(?:\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(cm|m)?)?/i

function toCm(value: string | undefined, unit: string | undefined, fallbackUnit: string | undefined): string {
  if (!value) return ''
  const n = Number(value.replace(',', '.'))
  const u = (unit ?? fallbackUnit ?? '').toLowerCase()
  // « 1.80 » sans unité : des mètres
  const cm = u === 'm' || (!u && n < 10 && /[.,]/.test(value)) ? n * 100 : n
  return String(Math.round(cm))
}

function quantityBefore(before: string): number | null {
  const f = fold(before).trim()
  const n = /(?:^|\s)(\d{1,3})\s*(?:x\s*)?(?:\S+\s+){0,2}$/.exec(f)
  if (n) return Number(n[1])
  const w = /(?:^|\s)([a-z]+)\s+(?:\S+\s+){0,2}$/.exec(f)
  if (w && NUMBER_WORDS[w[1]!]) return NUMBER_WORDS[w[1]!]!
  return null
}

const FLAG_WORDS = /\b(?:tr[eè]s\s+)?fragiles?\b|(?<=^|\s)[àa]\s+d[ée]monter\b|\bd[ée]montables?\b|(?<=^|\s)[àa]\s+remonter\b/gi
const FILLER = /(?<=^|\s)(?:[àa]\s+(?:d[ée]m[ée]nager|transporter|prendre|bouger|emporter)|environ|env\.?|approx\.?|j'ai|il y a|nous avons|on a|aussi|[ée]galement)\b/gi

function findItems(text: string): InventoryItem[] {
  const items: InventoryItem[] = []
  const segments = text
    .split(/\n|;|•|[.!?](?=\s)|(?<=\D),(?=\D)|,\s+(?=\D)|\s+et\s+|\s+\+\s+/)
    .map((s) => s.replace(/^\s*[-*–·]\s*/, '').trim())
    .filter(Boolean)
  for (const seg of segments) {
    const f = fold(seg)
    const hit = OBJECTS.map(([re, label]) => ({ m: re.exec(f), label })).find((x) => x.m)
    const dims = DIMS.exec(seg)
    const fragile = /fragile|en verre|\bverre\b|marbre/i.test(f)
    const dismantle = /a demonter|demontable|a remonter/.test(f)
    if (!hit?.m) {
      // « 200x60x220, à démonter » après un objet : complète l'objet précédent
      const prev = items[items.length - 1]
      if (prev && (dims || fragile || dismantle) && seg.length < 60) {
        if (dims && !prev.length) Object.assign(prev, dimsOf(dims))
        prev.fragile ||= fragile
        prev.dismantle ||= dismantle
      }
      continue
    }
    const at = hit.m.index
    let name = seg.slice(at)
    if (dims) name = name.replace(dims[0], ' ')
    name = name
      .replace(FLAG_WORDS, ' ')
      .replace(FILLER, ' ')
      .replace(/\b(?:x\s*\d{1,3}|\d{1,3}\s*x)\b/gi, ' ')
      .replace(/\s*\(\s*\)\s*/g, ' ')
      .replace(/[\s,.:;!?()-]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60)
    if (!name) name = hit.label
    name = name.charAt(0).toUpperCase() + name.slice(1)
    const after = /\bx\s*(\d{1,3})\b|\((\d{1,3})\)/i.exec(seg.slice(at))
    const qty = quantityBefore(seg.slice(0, at)) ?? (after ? Number(after[1] ?? after[2]) : 1)
    items.push(blankItem({ name, quantity: Math.max(1, Math.min(999, qty)), ...(dims ? dimsOf(dims) : {}), fragile, dismantle }))
  }
  return items
}

function dimsOf(d: RegExpExecArray): Pick<InventoryItem, 'length' | 'width' | 'height'> {
  const unit = d[6] ?? d[4] ?? d[2]
  return { length: toCm(d[1], d[2], unit), width: toCm(d[3], d[4], unit), height: toCm(d[5], d[6], unit) }
}

// ------------------------------------------------------------------ lecture complète

export function parseClientMessage(raw: string, today: string): ParsedMessage {
  const { text, sender } = cleanMessage(raw)
  let rest = text
  const phone = (text.match(PHONE) ?? [])[0]?.trim() ?? ''
  const email = (text.match(EMAIL) ?? [])[0] ?? ''
  rest = rest.replace(PHONE, (m) => ' '.repeat(m.length)).replace(EMAIL, (m) => ' '.repeat(m.length))
  const name = findName(text, sender)
  const housing = findHousing(rest)
  rest = housing.rest
  // dimensions retirées avant de chercher la date (« 1.80 x 0.90 » n'est pas une date)
  const noDims = rest.replace(new RegExp(DIMS.source, 'gi'), (m) => ' '.repeat(m.length))
  const places = findPlaces(noDims)
  const date = findDate(places.rest, today)
  const time = findTime(places.rest)
  // objets : sur le texte sans les adresses (mais avec les dimensions)
  const forItems = Array.from(rest, (c, i) => (places.rest[i] !== noDims[i] ? ' ' : c)).join('')
  const items = findItems(forItems)
  return {
    name,
    phone,
    email,
    date,
    time,
    origin: places.origin,
    destination: places.destination,
    rooms: housing.rooms,
    surface: housing.surface,
    volume: housing.volume,
    items,
  }
}

/** Liste de ce qui a été trouvé, pour l'aperçu avant de remplir */
export function foundSummary(p: ParsedMessage): { label: string; value: string }[] {
  const place = (x: MessagePlace) =>
    [
      [x.address, [x.zip, x.city].filter(Boolean).join(' ')].filter(Boolean).join(', '),
      x.floor ? (x.floor === 'rez' ? 'rez' : `${x.floor}e étage`) : '',
      x.elevator === true ? 'ascenseur' : x.elevator === false ? 'sans ascenseur' : '',
    ]
      .filter(Boolean)
      .join(' · ')
  const rows: { label: string; value: string }[] = []
  if (p.name) rows.push({ label: 'Nom', value: p.name })
  if (p.phone) rows.push({ label: 'Téléphone', value: p.phone })
  if (p.email) rows.push({ label: 'E-mail', value: p.email })
  if (p.date) rows.push({ label: 'Date', value: p.date.split('-').reverse().join('.') + (p.time ? ` à ${p.time}` : '') })
  else if (p.time) rows.push({ label: 'Heure', value: p.time })
  if (p.origin) rows.push({ label: 'Départ', value: place(p.origin) })
  if (p.destination) rows.push({ label: 'Arrivée', value: place(p.destination) })
  const housing = [p.rooms ? `${p.rooms} pièces` : '', p.surface ? `${p.surface} m²` : '', p.volume].filter(Boolean).join(' · ')
  if (housing) rows.push({ label: 'Logement', value: housing })
  if (p.items.length)
    rows.push({
      label: `Objets (${p.items.reduce((s, i) => s + i.quantity, 0)})`,
      value: p.items.map((i) => `${i.quantity > 1 ? `${i.quantity} × ` : ''}${i.name}`).join(', '),
    })
  return rows
}

/** Volume du devis tiré du message : « 25 m³ », sinon « 3.5 pièces · 80 m² » */
export function volumeText(p: ParsedMessage): string {
  return p.volume || [p.rooms ? `${p.rooms} pièces` : '', p.surface ? `${p.surface} m²` : ''].filter(Boolean).join(' · ')
}

/** Lieu du devis complété par le message, sans rien écraser de ce qui est déjà saisi */
function mergePlace(place: Place, found: MessagePlace | null): Place {
  if (!found) return place
  const next = { ...place }
  const empty = !place.address.trim() && !place.zip.trim() && !place.city.trim()
  if (empty) {
    next.address = found.address
    next.zip = found.zip
    next.city = found.city
  }
  if (!place.floor.trim() && found.floor) next.floor = found.floor
  // l'ascenseur (oui / non) n'a pas d'état « vide » : repris seulement pour un lieu encore vide
  if (empty && found.elevator !== null) next.elevator = found.elevator
  return next
}

/** Devis rempli avec ce que le message contient : seulement les champs encore vides ; objets ajoutés à l'inventaire */
export function applyToQuote(q: Quote, p: ParsedMessage): Quote {
  const volume = volumeText(p)
  return {
    ...q,
    origin: mergePlace(q.origin, p.origin),
    destination: mergePlace(q.destination, p.destination),
    moveDate: q.moveDate || p.date,
    moveTime: q.moveTime || p.time,
    volume: q.volume.trim() ? q.volume : volume,
    inventory: [...q.inventory, ...p.items].slice(0, INVENTORY_MAX),
  }
}
