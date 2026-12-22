/**
 * Lignes de prestations : unités proposées, ligne « Main d'œuvre » d'un nouveau devis,
 * lignes de cartons reprises d'une demande. Les prix viennent des Réglages (catalogue, cartons) ;
 * sinon 0 : aucun tarif n'est inventé.
 */
import { uid } from './id'
import type { CartonSize, CatalogItem, QuoteLine } from '../types'

/** Unités du menu déroulant (« h » sert au calcul de la durée dans le planning) */
export const UNITS = ['h', 'forfait', 'carton', 'pièce', 'jour', 'km', 'm³', 'lot']

/** Cartons par défaut (dimensions courantes, prix à saisir dans Réglages → Prestations → Cartons) */
export const DEFAULT_CARTONS: CartonSize[] = [
  {
    size: 'S',
    name: 'Petit',
    dims: '40 × 30 × 30 cm',
    use: 'livres, vaisselle, objets lourds',
    price: 0,
  },
  {
    size: 'M',
    name: 'Moyen',
    dims: '50 × 35 × 35 cm',
    use: 'objets courants, cuisine, salle de bain',
    price: 0,
  },
  {
    size: 'L',
    name: 'Grand',
    dims: '60 × 40 × 40 cm',
    use: 'linge, coussins, objets légers',
    price: 0,
  },
]

/** Champ du formulaire pour un carton : « Cartons_M », « Cartons_Carton standard » */
export const cartonField = (size: string) => `Cartons_${size}`

/**
 * Description d'un carton (Réglages → Prestations → Cartons, champ « Description » ; anciennement une taille courte « M »),
 * utilisable comme nom de champ du formulaire : lettres, chiffres, espace, tiret, point, apostrophe ; 40 caractères au plus.
 */
export const cleanCartonSize = (s: string) =>
  s
    .replace(/’/g, "'")
    .replace(/[^\p{L}\p{N} .'-]/gu, '')
    .slice(0, 40)

/** Nom affiché : la description si elle dit déjà « carton » (« Carton standard »), sinon « Carton M » */
export const cartonLabel = (c: Pick<CartonSize, 'size'>) => (/carton/i.test(c.size) ? c.size.trim() : `Carton ${c.size.trim()}`)

/**
 * Cartons lus dans les réglages (ou envoyés par la fonction). Jamais réglés : S, M, L par défaut.
 * Sinon la liste telle qu'elle est (on peut en ajouter, en retirer, changer les tailles), champs complétés.
 */
export function normalizeCartons(raw: unknown): CartonSize[] {
  if (!Array.isArray(raw)) return DEFAULT_CARTONS.map((c) => ({ ...c }))
  return (raw as unknown[])
    .filter((c): c is Partial<CartonSize> => !!c && typeof c === 'object')
    .map((c) => ({
      size: cleanCartonSize(typeof c.size === 'string' ? c.size : ''),
      name: typeof c.name === 'string' ? c.name : '',
      dims: typeof c.dims === 'string' ? c.dims : '',
      use: typeof c.use === 'string' ? c.use : '',
      price: Number(c.price) >= 0 ? Number(c.price) || 0 : 0,
    }))
}

/** Cartons proposés (formulaire, devis) : description renseignée, une seule fois chacune */
export function usableCartons(raw: unknown): CartonSize[] {
  const seen = new Set<string>()
  return normalizeCartons(raw)
    .map((c) => ({ ...c, size: c.size.trim() }))
    .filter((c) => {
    const key = c.size.toLowerCase()
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

// (pas d'import de data/defaults : celui-ci importe ce fichier)
const emptyLine = (partial: Partial<QuoteLine> = {}): QuoteLine => ({ id: uid(), description: '', quantity: 1, unit: '', unitPrice: 0, ...partial })

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/g, 'oe')
    .toLowerCase()

/** Ligne « Main d'œuvre » mise d'office dans un nouveau devis (prix du catalogue s'il y en a un) */
export function labourLine(catalog: CatalogItem[]): QuoteLine {
  const item = catalog.find((c) => /main d.?oeuvre/.test(fold(c.description)))
  return item
    ? emptyLine({
        description: item.description,
        unit: item.unit || 'h',
        unitPrice: item.unitPrice,
      })
    : emptyLine({ description: 'Main d’œuvre', unit: 'h' })
}

/** « 20 » → 20, « Plus de 50 » → 50, vide ou texte → 0 */
function count(v: string | undefined): number {
  const n = /\d+/.exec(v ?? '')?.[0]
  return n ? Number(n) : 0
}

/** Ligne « Carton M (50 × 35 × 35 cm) » ou « Carton standard (…) » au prix des Réglages */
export function cartonLine(c: CartonSize, quantity = 1): QuoteLine {
  return emptyLine({
    description: `${cartonLabel(c)}${c.dims.trim() ? ` (${c.dims.trim()})` : ''}`,
    quantity,
    unit: 'carton',
    unitPrice: c.price,
  })
}

/** Taille (parmi celles des Réglages) d'une ligne « Carton M (…) » en unité carton, sinon null */
export function cartonSizeOf(line: QuoteLine, cartons: CartonSize[]): string | null {
  if (line.unit.trim() !== 'carton') return null
  const text = line.description.trim()
  const hit = cartons.find((c) => c.size.trim() && (text === cartonLabel(c) || text.startsWith(`${cartonLabel(c)} (`)))
  return hit ? hit.size : null
}

/** Change la taille d'une ligne de cartons (description et prix des Réglages), garde l'id et la quantité */
export function withCartonSize(line: QuoteLine, c: CartonSize): QuoteLine {
  const next = cartonLine(c, line.quantity)
  return { ...next, id: line.id }
}

/** Lignes « Carton S/M/L » avec le nombre demandé par le client et le prix des Réglages. */
export function cartonLines(data: Record<string, string>, cartons: CartonSize[]): QuoteLine[] {
  const wanted = data.Besoin_cartons === 'Oui' || /fourniture de cartons/i.test(data.Meubles ?? '')
  if (!wanted) return []
  return usableCartons(cartons).flatMap((c) => {
    const quantity = count(data[cartonField(c.size.trim())])
    if (!quantity) return []
    return [cartonLine(c, quantity)]
  })
}
