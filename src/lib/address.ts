/**
 * Adresses postales : rue et numéro, NPA, ville, pays (code ISO à 2 lettres, Suisse par défaut).
 * Le pays n'est écrit que s'il n'est pas la Suisse.
 */

export interface PostalAddress {
  /** Rue et numéro */
  address: string
  zip: string
  city: string
  /** Code ISO (CH, FR…) */
  country: string
}

export const COUNTRIES: [code: string, name: string][] = [
  ['CH', 'Suisse'],
  ['FR', 'France'],
  ['DE', 'Allemagne'],
  ['IT', 'Italie'],
  ['AT', 'Autriche'],
  ['LI', 'Liechtenstein'],
  ['BE', 'Belgique'],
  ['LU', 'Luxembourg'],
  ['ES', 'Espagne'],
  ['PT', 'Portugal'],
  ['NL', 'Pays-Bas'],
  ['GB', 'Royaume-Uni'],
]

export function countryName(code: string | undefined): string {
  const c = (code ?? '').trim().toUpperCase()
  return COUNTRIES.find(([k]) => k === c)?.[1] ?? c
}

/** « Suisse », « suisse », « CH » → « CH » ; vide → CH ; inconnu → texte tel quel. */
export function countryCode(v: string | undefined): string {
  const s = (v ?? '').trim()
  if (!s) return 'CH'
  const low = s.toLowerCase()
  const hit = COUNTRIES.find(([k, n]) => k.toLowerCase() === low || n.toLowerCase() === low)
  return hit ? hit[0] : s
}

/** Complète une adresse lue en base, dans un ancien fichier ou dans le navigateur. */
export function postal(a: Partial<PostalAddress> | null | undefined): PostalAddress {
  return {
    address: a?.address ?? '',
    zip: a?.zip ?? '',
    city: a?.city ?? '',
    country: (a?.country || 'CH').toUpperCase(),
  }
}

/** Lignes d'une adresse : « Rue du Rhône 1 », « 1204 Genève », pays hors Suisse. */
export function addressLines(a: Partial<PostalAddress> | null | undefined): string[] {
  const p = postal(a)
  const town = [p.zip.trim(), p.city.trim()].filter(Boolean).join(' ')
  return [p.address.trim(), town, p.country !== 'CH' && (p.address.trim() || town) ? countryName(p.country) : ''].filter(Boolean)
}

/** Sur une ligne : « Rue du Rhône 1, 1204 Genève » */
export function formatAddress(a: Partial<PostalAddress> | null | undefined, sep = ', '): string {
  return addressLines(a).join(sep)
}

export function hasAddress(a: Partial<PostalAddress> | null | undefined): boolean {
  return addressLines(a).length > 0
}

/** Ville seule (ou la rue si la ville manque), pour les listes et les objets de facture. */
export function shortPlace(a: Partial<PostalAddress> | null | undefined): string {
  const p = postal(a)
  return p.city.trim() || p.address.trim()
}
