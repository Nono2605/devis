/**
 * Demandes de devis du site : contrôle de ce qu'envoie le formulaire (Edge Function « demande »,
 * sans dépendance, testée avec Vitest) et texte de la notification.
 */
import type { PushMessage } from './notifyRules.ts'

export const LIMITS = {
  /** nombre de champs au plus */
  fields: 60,
  /** caractères par champ */
  fieldLength: 3000,
  /** caractères en tout */
  total: 50000,
  /** caractères du champ « Inventaire » (liste des objets en JSON, jusqu'à 150 objets) */
  inventoryLength: 30000,
}

/** Champs techniques du formulaire (Web3Forms, anti-robot) : jamais enregistrés. */
const IGNORED = new Set(['access_key', 'botcheck', 'subject', 'from_name', 'redirect', 'lien', 'g-recaptcha-response', 'h-captcha-response'])

export interface ParsedRequest {
  name: string
  phone: string
  email: string
  desiredDate: string
  data: Record<string, string>
}

export type ParseResult =
  | { ok: true; request: ParsedRequest }
  /** robot pris au piège (case cachée cochée) : on répond « OK » sans rien enregistrer */
  | { ok: false; spam: true }
  | { ok: false; spam: false; error: string }

function clean(v: unknown): string {
  const text = Array.isArray(v) ? v.map((x) => clean(x)).filter(Boolean).join(', ') : typeof v === 'number' || typeof v === 'boolean' ? String(v) : typeof v === 'string' ? v : ''
  // caractères de contrôle retirés (sauf retours à la ligne et tabulations)
  // eslint-disable-next-line no-control-regex
  return text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim()
}

function pick(data: Record<string, string>, ...keys: string[]): string {
  for (const k of keys) {
    const hit = Object.keys(data).find((d) => d.toLowerCase() === k.toLowerCase())
    if (hit && data[hit]) return data[hit]
  }
  return ''
}

export function parseRequest(payload: unknown): ParseResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    return { ok: false, spam: false, error: 'Formulaire illisible' }
  const raw = payload as Record<string, unknown>
  const bot = raw.botcheck
  if (bot !== undefined && bot !== null && bot !== false && clean(bot) !== '' && clean(bot) !== 'false') return { ok: false, spam: true }

  const data: Record<string, string> = {}
  let total = 0
  for (const [key, value] of Object.entries(raw)) {
    if (IGNORED.has(key)) continue
    if (!/^[\p{L}\p{N}_ .'()-]{1,60}$/u.test(key)) return { ok: false, spam: false, error: `Champ inconnu : ${key.slice(0, 40)}` }
    const text = clean(value)
    if (!text) continue
    if (text.length > (key === 'Inventaire' ? LIMITS.inventoryLength : LIMITS.fieldLength)) return { ok: false, spam: false, error: `Champ « ${key} » trop long` }
    total += text.length
    data[key] = text
  }
  if (Object.keys(data).length > LIMITS.fields) return { ok: false, spam: false, error: 'Trop de champs' }
  if (total > LIMITS.total) return { ok: false, spam: false, error: 'Demande trop longue' }

  const name = pick(data, 'Nom', 'name', 'Nom_complet')
  const phone = pick(data, 'Telephone', 'Téléphone', 'phone', 'tel')
  const email = pick(data, 'email', 'Email', 'E-mail', 'Courriel')
  if (!name) return { ok: false, spam: false, error: 'Le nom est obligatoire' }
  if (!phone && !email) return { ok: false, spam: false, error: 'Un téléphone ou un e-mail est obligatoire' }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, spam: false, error: 'E-mail invalide' }
  if (phone && phone.replace(/\D/g, '').length < 6) return { ok: false, spam: false, error: 'Téléphone invalide' }

  return {
    ok: true,
    request: {
      name: name.slice(0, 200),
      phone: phone.slice(0, 60),
      email: email.slice(0, 200),
      desiredDate: pick(data, 'Date_souhaitee', 'date').slice(0, 100),
      data,
    },
  }
}

/** Notification « nouvelle demande » : nom, prestation et ville de départ, sans plus. */
export function requestMessage(id: string, r: ParsedRequest): PushMessage {
  const what = pick(r.data, 'Prestation')
  const from = pick(r.data, 'Adresse_depart')
  const to = pick(r.data, 'Adresse_arrivee')
  const route = from && to ? `${from} → ${to}` : from || to
  const parts = [what, route, r.desiredDate ? `le ${r.desiredDate}` : ''].filter(Boolean)
  return {
    title: `Nouvelle demande : ${r.name}`.slice(0, 80),
    body: (parts.join(' · ') || 'Demande de devis reçue depuis le site.').slice(0, 180),
    url: `#/demandes/${id}`,
    tag: `demande-${id}`,
  }
}

/** Empreinte de l'adresse IP (SHA-256 salé), pour limiter les envois sans garder l'adresse. */
export async function ipHash(ip: string, salt: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${ip}`)))
  return Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Origines autorisées (le site), modifiables par le secret ALLOWED_ORIGINS (séparées par des virgules). */
export function allowedOrigins(env: string | undefined): string[] {
  const list = (env ?? '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean)
  return list.length ? list : ['https://ginier-co.ch', 'https://www.ginier-co.ch']
}

/** Jeton d'un lien de formulaire : 64 caractères hexadécimaux (voir request_links). */
export function isLinkToken(t: string): boolean {
  return /^[0-9a-f]{64}$/.test(t)
}

/** Photos jointes au formulaire envoyé par lien */
export const PHOTO_LIMITS = {
  /** photos au plus par demande */
  count: 8,
  /** octets au plus par photo (JPEG réduit par le téléphone : ~200-500 Ko) */
  bytes: 5 * 1024 * 1024,
}

/** Chemin d'une photo dans « request-photos » : <id du lien>/<uuid>.jpg */
export function linkPhotoPath(linkId: string, uuid: string): string {
  return `${linkId}/${uuid}.jpg`
}

/** Le chemin désigne-t-il bien une photo de CE lien ? (jamais celle d'un autre lien) */
export function isLinkPhotoPath(linkId: string, path: unknown): path is string {
  if (typeof path !== 'string' || !linkId) return false
  const [folder, file, ...rest] = path.split('/')
  return rest.length === 0 && folder === linkId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/.test(file ?? '')
}

/** Chemins des photos envoyés avec le formulaire : ceux du lien, sans doublon, 8 au plus */
export function linkPhotoPaths(linkId: string, raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return [...new Set(raw.filter((p): p is string => isLinkPhotoPath(linkId, p)))].slice(0, PHOTO_LIMITS.count)
}

/** Problème d'une photo envoyée (vide, trop lourde, pas un JPEG), ou null */
export function photoProblem(bytes: Uint8Array): string | null {
  if (bytes.length === 0) return 'Photo vide'
  if (bytes.length > PHOTO_LIMITS.bytes) return 'Photo trop lourde (5 Mo au plus)'
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return 'Format non accepté (JPEG seulement)'
  return null
}
