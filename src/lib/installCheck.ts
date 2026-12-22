/**
 * Vérifie que les Edge Functions collées dans Supabase sont à jour : chaque fonction donne sa version
 * (empreinte du code) ; l'app la compare à celle de supabase/dashboard/*.ts (src/lib/functionVersions.ts).
 */
import { FUNCTION_VERSIONS } from './functionVersions'

export type FunctionName = keyof typeof FUNCTION_VERSIONS

export interface FunctionCheck {
  name: FunctionName
  ok: boolean
  /** Ce qui est constaté et quoi faire, en clair */
  message: string
}

const PASTE = (name: string) => `recoller supabase/dashboard/${name}.ts dans Supabase → Edge Functions → ${name}`

/** Interprète la réponse de la fonction (séparé de l'appel réseau pour être testé). */
export function readFunctionCheck(name: FunctionName, status: number, body: unknown): FunctionCheck {
  const b = (body && typeof body === 'object' ? body : {}) as { version?: unknown; error?: unknown }
  const version = typeof b.version === 'string' ? b.version : ''
  if (status === 404 && !version) return { name, ok: false, message: `Fonction introuvable : la créer et y coller supabase/dashboard/${name}.ts.` }
  if (status === 401) return { name, ok: false, message: 'Refusée : désactiver « Enforce JWT verification » dans les réglages de la fonction.' }
  if (!version) return { name, ok: false, message: `Ancienne version : ${PASTE(name)}.` }
  if (version !== FUNCTION_VERSIONS[name]) return { name, ok: false, message: `Pas la dernière version (${version}) : ${PASTE(name)}.` }
  if (name === 'notify' && status === 503)
    return { name, ok: false, message: 'À jour, mais secrets VAPID manquants (Edge Functions → Secrets) : pas de notifications.' }
  if (status >= 400) return { name, ok: false, message: `À jour, mais erreur ${status}${typeof b.error === 'string' ? ` : ${b.error}` : ''}.` }
  return { name, ok: true, message: `À jour (version ${version}).` }
}

export async function checkFunction(base: string, name: FunctionName): Promise<FunctionCheck> {
  try {
    const res = await fetch(`${base}/${name}`, { cache: 'no-store' })
    const body: unknown = await res.json().catch(() => null)
    return readFunctionCheck(name, res.status, body)
  } catch {
    // une ancienne « demande » refuse la lecture depuis l'app (CORS) : le navigateur ne montre alors aucune réponse
    return { name, ok: false, message: `Pas de réponse lisible : ancienne version ou fonction absente, ${PASTE(name)} (ou pas de connexion internet).` }
  }
}

export const FUNCTION_NAMES = Object.keys(FUNCTION_VERSIONS) as FunctionName[]
