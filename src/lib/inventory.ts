/** Inventaire des objets d'un déménagement : lecture, nettoyage, volume estimé, format du formulaire client. Logique pure, testée. */
import type { InventoryItem } from '../types'
import { uid } from './id'

/** Nom du champ du formulaire client qui porte l'inventaire (JSON compact) */
export const INVENTORY_FIELD = 'Inventaire'
/** Objets au plus par inventaire */
export const INVENTORY_MAX = 150

export function blankItem(partial: Partial<InventoryItem> = {}): InventoryItem {
  return { id: uid(), name: '', quantity: 1, length: '', width: '', height: '', description: '', fragile: false, dismantle: false, ...partial }
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '').trim().slice(0, max)

function quantity(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) && n >= 1 ? Math.min(999, Math.round(n)) : 1
}

/** Liste lue en base ou reçue : objets valables seulement (un nom), au plus INVENTORY_MAX */
export function cleanInventory(raw: unknown): InventoryItem[] {
  if (!Array.isArray(raw)) return []
  const out: InventoryItem[] = []
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    const name = text(o.name, 120)
    if (!name) continue
    out.push({
      id: text(o.id, 60) || uid(),
      name,
      quantity: quantity(o.quantity),
      length: text(o.length, 20),
      width: text(o.width, 20),
      height: text(o.height, 20),
      description: text(o.description, 500),
      fragile: o.fragile === true,
      dismantle: o.dismantle === true,
    })
    if (out.length >= INVENTORY_MAX) break
  }
  return out
}

/** Objets à garder : ceux qui ont un nom (les lignes vides de la saisie sont ignorées) */
export const filledItems = (items: InventoryItem[]) => items.filter((i) => i.name.trim())

/** Nombre de pièces : somme des quantités */
export const itemCount = (items: InventoryItem[]) => filledItems(items).reduce((s, i) => s + i.quantity, 0)

/** « 200 » → 200 ; « env. 80,5 » → 80.5 ; vide ou illisible → null */
function cm(v: string): number | null {
  const m = /(\d+(?:[.,]\d+)?)/.exec(v)
  if (!m) return null
  const n = Number(m[1]!.replace(',', '.'))
  return n > 0 ? n : null
}

/** Volume d'un objet en m³ (quantité comprise), si ses trois dimensions sont lisibles */
export function itemVolume(i: InventoryItem): number | null {
  const l = cm(i.length)
  const w = cm(i.width)
  const h = cm(i.height)
  if (l === null || w === null || h === null) return null
  return (l * w * h * i.quantity) / 1_000_000
}

/** Volume des objets dont les dimensions sont connues, et combien n'en ont pas */
export function inventoryVolume(items: InventoryItem[]): { m3: number; measured: number; unmeasured: number } {
  let m3 = 0
  let measured = 0
  let unmeasured = 0
  for (const i of filledItems(items)) {
    const v = itemVolume(i)
    if (v === null) unmeasured++
    else {
      m3 += v
      measured++
    }
  }
  return { m3, measured, unmeasured }
}

/** « 1.3 m³ » (une décimale, « < 0.1 m³ » pour les très petits) */
export function formatM3(m3: number): string {
  if (m3 > 0 && m3 < 0.1) return '< 0.1 m³'
  return `${(Math.round(m3 * 10) / 10).toFixed(1)} m³`
}

/** « 200 × 60 × 220 cm » avec les mesures connues ; '' si aucune */
export function dimsLabel(i: Pick<InventoryItem, 'length' | 'width' | 'height'>): string {
  const parts = [i.length, i.width, i.height].map((x) => x.trim())
  if (!parts.some(Boolean)) return ''
  return `${parts.map((x) => x || '?').join(' × ')} cm`
}

/** « Fragile · À démonter » */
export function itemFlags(i: Pick<InventoryItem, 'fragile' | 'dismantle'>): string[] {
  return [i.fragile ? 'Fragile' : '', i.dismantle ? 'À démonter' : ''].filter(Boolean)
}

/** Inventaire du formulaire client → texte du champ « Inventaire » (JSON compact, clés courtes) */
export function inventoryToForm(items: InventoryItem[]): string {
  const list = filledItems(items).slice(0, INVENTORY_MAX)
  if (list.length === 0) return ''
  return JSON.stringify(
    list.map((i) => {
      const o: Record<string, string | number | boolean> = { n: i.name.trim() }
      if (i.quantity !== 1) o.q = i.quantity
      if (i.length.trim()) o.l = i.length.trim()
      if (i.width.trim()) o.w = i.width.trim()
      if (i.height.trim()) o.h = i.height.trim()
      if (i.description.trim()) o.d = i.description.trim()
      if (i.fragile) o.f = true
      if (i.dismantle) o.m = true
      return o
    }),
  )
}

/** Champ « Inventaire » d'une demande → objets ; [] si absent ou illisible */
export function inventoryFromForm(data: Record<string, string>): InventoryItem[] {
  const raw = data[INVENTORY_FIELD]
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return cleanInventory(
      parsed.map((o) => {
        const r = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>
        return { name: r.n, quantity: r.q, length: r.l, width: r.w, height: r.h, description: r.d, fragile: r.f === true, dismantle: r.m === true }
      }),
    )
  } catch {
    return []
  }
}
