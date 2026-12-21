/**
 * Formulaire de demande ouvert par un client à partir d'un lien envoyé depuis l'app (#/formulaire/<jeton>).
 * Sans compte : passe par l'Edge Function « demande » (?lien=<jeton>). En mode démo, tout reste dans le navigateur.
 * Les noms de champs sont ceux du formulaire du site, pour que la demande s'affiche et pré-remplisse le devis pareil.
 */
import { LOCAL_KEYS } from '../data/local'
import { functionsUrl, supabase } from '../data/supabaseClient'
import { uid } from './id'
import type { QuoteRequest, RequestLink, Settings } from '../types'

export type LinkProblem = { status: 'used' | 'expired' | 'invalid' | 'error'; message: string }
export type LinkInfo = { status: 'ok'; name: string; phone: string; email: string; company: { name: string; phone: string } } | LinkProblem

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

/** Cartons de déménagement : tailles courantes (dimensions indicatives, longueur × largeur × hauteur). */
export const CARTONS: { key: 'Cartons_S' | 'Cartons_M' | 'Cartons_L'; size: string; name: string; dims: string; use: string }[] = [
  { key: 'Cartons_S', size: 'S', name: 'Petit', dims: '40 × 30 × 30 cm', use: 'livres, vaisselle, objets lourds' },
  { key: 'Cartons_M', size: 'M', name: 'Moyen', dims: '50 × 35 × 35 cm', use: 'objets courants, cuisine, salle de bain' },
  { key: 'Cartons_L', size: 'L', name: 'Grand', dims: '60 × 40 × 40 cm', use: 'linge, coussins, objets légers' },
]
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
    try {
      const s = JSON.parse(localStorage.getItem(LOCAL_KEYS.settings) ?? '{}') as Partial<Settings>
      company = { name: s.company?.name ?? '', phone: s.company?.phone ?? '' }
    } catch {
      // réglages illisibles : sans nom d'entreprise
    }
    return { status: 'ok', name: link.name, phone: link.phone, email: link.email, company }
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
      }
    }
    return failure(status, body)
  } catch {
    return { status: 'error', message: 'Pas de connexion. Vérifiez internet et réessayez.' }
  }
}

/** Envoie la demande ; renvoie null si tout va bien, sinon le message à afficher. */
export async function submitLinkForm(token: string, fields: Record<string, string>): Promise<LinkProblem | null> {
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
      body: JSON.stringify(fields),
    })
    if (status === 200 && body.ok) return null
    return failure(status, body)
  } catch {
    return { status: 'error', message: 'Pas de connexion. Vérifiez internet et réessayez.' }
  }
}

/** Message d'envoi du lien (WhatsApp, SMS…) */
export function linkMessage(name: string, url: string, company: string): string {
  const hello = name.trim() ? `Bonjour ${name.trim()},` : 'Bonjour,'
  return `${hello}\n\nPour préparer votre devis${company.trim() ? ` ${company.trim()}` : ''}, merci de remplir ce court formulaire (adresses, accès, volume) :\n${url}\n\nMerci et à bientôt !`
}
