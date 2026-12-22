/**
 * Lignes de prestations : unités proposées, ligne « Main d'œuvre » d'un nouveau devis,
 * lignes de cartons reprises d'une demande. Les prix viennent des Réglages (catalogue, cartons) ;
 * sinon 0 : aucun tarif n'est inventé.
 */
import { uid } from './id'
import type { CartonSize, CatalogItem, QuoteLine } from '../types'

/** Unités du menu déroulant (« h » sert au calcul de la durée dans le planning) */
export const UNITS = ['h', 'forfait', 'carton', 'pièce', 'jour', 'km', 'm³', 'lot']

/** Cartons par défaut (dimensions courantes, prix à saisir dans Réglages → Cartons) */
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

/** Champ du formulaire pour une taille : « Cartons_M » */
export const cartonField = (size: CartonSize['size']) => `Cartons_${size}`

/** Cartons lus dans les réglages (ou envoyés par la fonction) : toujours S, M, L, complétés par défaut */
export function normalizeCartons(raw: unknown): CartonSize[] {
  const list = Array.isArray(raw) ? (raw as Partial<CartonSize>[]) : []
  return DEFAULT_CARTONS.map((d) => {
    const c = list.find((x) => x && typeof x === 'object' && x.size === d.size) ?? {}
    return {
      size: d.size,
      name: typeof c.name === 'string' ? c.name : d.name,
      dims: typeof c.dims === 'string' ? c.dims : d.dims,
      use: typeof c.use === 'string' ? c.use : d.use,
      price: Number(c.price) >= 0 ? Number(c.price) || 0 : 0,
    }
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

/** Ligne « Carton M (50 × 35 × 35 cm) » au prix des Réglages */
export function cartonLine(c: CartonSize, quantity = 1): QuoteLine {
  return emptyLine({
    description: `Carton ${c.size}${c.dims.trim() ? ` (${c.dims.trim()})` : ''}`,
    quantity,
    unit: 'carton',
    unitPrice: c.price,
  })
}

/** Taille d'une ligne de cartons (« Carton M (…) », unité carton), sinon null */
export function cartonSizeOf(line: QuoteLine): CartonSize['size'] | null {
  if (line.unit.trim() !== 'carton') return null
  const m = /^Carton ([SML])\b/.exec(line.description.trim())
  return m ? (m[1] as CartonSize['size']) : null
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
  return normalizeCartons(cartons).flatMap((c) => {
    const quantity = count(data[cartonField(c.size)])
    if (!quantity) return []
    return [cartonLine(c, quantity)]
  })
}
