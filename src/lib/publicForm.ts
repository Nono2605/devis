/**
 * Formulaire de demande ouvert par un client à partir d'un lien envoyé depuis l'app (#/formulaire/<jeton>).
 * Sans compte : passe par l'Edge Function « demande » (?lien=<jeton>). En mode démo, tout reste dans le navigateur.
 * Les noms de champs sont ceux du formulaire du site, pour que la demande s'affiche et pré-remplisse le devis pareil.
 */
import { LOCAL_KEYS } from '../data/local'
import { functionsUrl, supabase } from '../data/supabaseClient'
import { uid } from './id'
import { usableCartons } from './lines'
import type { CartonSize, QuoteRequest, RequestLink, Settings } from '../types'

export type LinkProblem = { status: 'used' | 'expired' | 'invalid' | 'error'; message: string }
/** Cartons montrés au client : sans les prix */
export type PublicCarton = Omit<CartonSize, 'price'>
export type LinkInfo =
  | { status: 'ok'; name: string; phone: string; email: string; company: { name: string; phone: string }; cartons: PublicCarton[] }
  | LinkProblem

/** Cartons du formulaire (sans prix) ; réglages absents ou ancienne fonction : S, M, L par défaut */
const publicCartons = (raw: unknown): PublicCarton[] => usableCartons(raw).map(({ size, name, dims, use }) => ({ size, name, dims, use }))

export const FLOORS = ['Rez-de-chaussée', '1', '2', '3', '4', '5e et +']
export const ELEVATORS = ['Aucun', 'Petit (2–4 personnes)', 'Grand (monte-charge)']
/** Choix des menus déroulants (nombres) du formulaire client */
const range = (from: number, to: number, step = 1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => String(from + i * step))
export const ROOMS = [...range(1, 8, 0.5).map((n) => n), '8 et plus']
export const SURFACES = [...range(10, 200, 10), '250', '300', 'Plus de 300']
export const FURNITURE_COUNTS = [...range(1, 20), '25', '30', '40', '50', 'Plus de 50']
export const CARTON_COUNTS = [...range(1, 20), '25', '30', '40', '50', 'Plus de 50']

export const PARKING = ['Devant l’entrée', 'À moins de 50 m', 'Plus de 50 m / accès difficile']
export const SERVICES = ['Déménagement', 'Transport de marchandise', 'Débarras', 'Aménagement d’intérieur']
export const FURNITURE_OPTIONS = ['Démontage au départ', 'Remontage à l’arrivée', 'Emballage par nos soins']

export const FITTING_OPTIONS = ['Pose de luminaires', 'Fixation TV au mur', 'Étagères / meubles muraux', 'Montage de meubles neufs']

/** Lien de partage d'un jeton, sur l'adresse de l'app. */
export function linkUrl(token: string, base = `${window.location.origin}${window.location.pathname}`): string {
  return `${base}#/formulaire/${token}`
}

function readLocal<T>(key: string): T[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(v) ? (v as T[]) : []
  } catch {
    return []
  }
}

function demoLink(token: string): RequestLink | undefined {
  return readLocal<RequestLink>(LOCAL_KEYS.requestLinks).find((l) => l.token === token)
}

function demoStatus(link: RequestLink | undefined): LinkProblem | null {
  if (!link) return { status: 'invalid', message: 'Lien invalide' }
  if (link.usedAt) return { status: 'used', message: 'Ce formulaire a déjà été envoyé. Merci !' }
  if (new Date(link.expiresAt).getTime() < Date.now()) return { status: 'expired', message: 'Ce lien a expiré' }
  return null
}

async function call(token: string, init?: RequestInit): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(`${functionsUrl}/demande?lien=${encodeURIComponent(token)}`, init)
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
  return { status: res.status, body }
}

function failure(status: number, body: Record<string, unknown>): LinkProblem {
  const message = typeof body.error === 'string' ? body.error : 'Service indisponible, réessayez plus tard.'
  if (status === 410) return { status: body.used ? 'used' : 'expired', message }
  if (status === 404) return { status: 'invalid', message }
  return { status: 'error', message }
}

export async function linkInfo(token: string): Promise<LinkInfo> {
  if (!/^[0-9a-f]{64}$/.test(token)) return { status: 'invalid', message: 'Lien invalide' }
  if (!supabase) {
    const link = demoLink(token)
    const problem = demoStatus(link)
    if (problem || !link) return problem ?? { status: 'invalid', message: 'Lien invalide' }
    let company = { name: '', phone: '' }
    let cartons = publicCartons(null)
    try {
      const s = JSON.parse(localStorage.getItem(LOCAL_KEYS.settings) ?? '{}') as Partial<Settings>
      company = { name: s.company?.name ?? '', phone: s.company?.phone ?? '' }
      cartons = publicCartons(s.cartons)
    } catch {
      // réglages illisibles : sans nom d'entreprise, cartons par défaut
    }
    return { status: 'ok', name: link.name, phone: link.phone, email: link.email, company, cartons }
  }
  try {
    const { status, body } = await call(token)
    if (status === 200 && body.ok) {
      const c = (body.company ?? {}) as { name?: string; phone?: string }
      return {
        status: 'ok',
        name: String(body.name ?? ''),
        phone: String(body.phone ?? ''),
        email: String(body.email ?? ''),
        company: { name: c.name ?? '', phone: c.phone ?? '' },
        // ancienne fonction sans « cartons » : tailles par défaut
        cartons: publicCartons(body.cartons),
      }
    }
    return failure(status, body)
  } catch {
    return { status: 'error', message: 'Pas de connexion. Vérifiez internet et réessayez.' }
  }
}

/** Envoie la demande ; renvoie null si tout va bien, sinon le message à afficher. */
export async function submitLinkForm(token: string, fields: Record<string, string>, photos: string[] = []): Promise<LinkProblem | null> {
  if (!supabase) {
    const link = demoLink(token)
    const problem = demoStatus(link)
    if (problem || !link) return problem
    const now = new Date().toISOString()
    const request: QuoteRequest = {
      id: uid(),
      createdAt: now,
      updatedAt: now,
      status: 'nouvelle',
      name: fields.Nom ?? '',
      phone: fields.Telephone ?? '',
      email: fields.email ?? '',
      desiredDate: fields.Date_souhaitee ?? '',
      data: Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim())),
      quoteId: null,
      source: 'lien',
      photos,
    }
    localStorage.setItem(LOCAL_KEYS.requests, JSON.stringify([...readLocal<QuoteRequest>(LOCAL_KEYS.requests), request]))
    localStorage.setItem(
      LOCAL_KEYS.requestLinks,
      JSON.stringify(
        readLocal<RequestLink>(LOCAL_KEYS.requestLinks).map((l) => (l.token === token ? { ...l, usedAt: now, requestId: request.id } : l)),
      ),
    )
    return null
  }
  try {
    const { status, body } = await call(token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(photos.length ? { ...fields, photos } : fields),
    })
    if (status === 200 && body.ok) return null
    return failure(status, body)
  } catch {
    return { status: 'error', message: 'Pas de connexion. Vérifiez internet et réessayez.' }
  }
}

/** Photos que le client peut joindre (comme la fonction « demande ») */
export const MAX_LINK_PHOTOS = 8

/**
 * Envoie une photo (déjà réduite en JPEG) pour ce lien ; renvoie son chemin, ou le problème à afficher.
 * Les photos partent une à une avant la demande ; la demande liste ensuite leurs chemins.
 */
export async function uploadLinkPhoto(token: string, photo: Blob): Promise<{ path: string } | LinkProblem> {
  if (!supabase) {
    const problem = demoStatus(demoLink(token))
    if (problem) return problem
    const bytes = new Uint8Array(await photo.arrayBuffer())
    let bin = ''
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    const path = `demo/${uid()}.jpg`
    try {
      const all = readLocal<{ path: string; dataUrl: string }>(LOCAL_KEYS.requestPhotos)
      localStorage.setItem(LOCAL_KEYS.requestPhotos, JSON.stringify([...all, { path, dataUrl: `data:image/jpeg;base64,${btoa(bin)}` }]))
    } catch {
      return { status: 'error', message: 'Photo non enregistrée : stockage du navigateur plein (mode démo).' }
    }
    return { path }
  }
  try {
    const res = await fetch(`${functionsUrl}/demande?lien=${encodeURIComponent(token)}&photo`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg' },
      body: photo,
    })
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (res.status === 200 && typeof body.path === 'string') return { path: body.path }
    return failure(res.status, body)
  } catch {
    return { status: 'error', message: 'Pas de connexion : photo non envoyée. Réessayez.' }
  }
}

/** Retire une photo déjà envoyée (le client change d'avis) ; un échec n'empêche rien : elle ne sera pas jointe. */
export async function removeLinkPhoto(token: string, path: string): Promise<void> {
  if (!supabase) {
    const all = readLocal<{ path: string; dataUrl: string }>(LOCAL_KEYS.requestPhotos)
    localStorage.setItem(LOCAL_KEYS.requestPhotos, JSON.stringify(all.filter((p) => p.path !== path)))
    return
  }
  await fetch(`${functionsUrl}/demande?lien=${encodeURIComponent(token)}&photo=${encodeURIComponent(path)}`, { method: 'DELETE' }).catch(() => undefined)
}

/** Message d'envoi du lien (WhatsApp, SMS…) */
export function linkMessage(name: string, url: string, company: string): string {
  const hello = name.trim() ? `Bonjour ${name.trim()},` : 'Bonjour,'
  return `${hello}\n\nPour préparer votre devis${company.trim() ? ` ${company.trim()}` : ''}, merci de remplir ce court formulaire (adresses, accès, volume) :\n${url}\n\nMerci et à bientôt !`
}
