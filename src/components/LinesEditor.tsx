import { emptyLine } from '../data/defaults'
import { formatCHF } from '../lib/format'
import { lineTotal } from '../lib/totals'
import type { CartonSize, CatalogItem, QuoteLine } from '../types'
import { cartonLine, normalizeCartons, UNITS } from '../lib/lines'
import { NumberInput } from './NumberInput'
import { Button } from './ui'

export function LinesEditor({
  lines,
  catalog,
  cartons,
  onChange,
  withActions = true,
}: {
  lines: QuoteLine[]
  catalog: CatalogItem[]
  /** Cartons des Réglages : menu « + Cartons… » (une ligne par taille) */
  cartons?: CartonSize[]
  onChange: (lines: QuoteLine[]) => void
  /** Boutons « Depuis le catalogue » et « Ajouter une ligne » en tête ; false s'ils sont placés ailleurs (LineActions) */
  withActions?: boolean
}) {
  const update = (id: string, patch: Partial<QuoteLine>) =>
    onChange(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  const remove = (id: string) => onChange(lines.filter((l) => l.id !== id))
  const move = (index: number, delta: number) => {
    const next = [...lines]
    const [item] = next.splice(index, 1)
    if (!item) return
    next.splice(index + delta, 0, item)
    onChange(next)
  }

  return (
    <div className="space-y-3">
      {withActions && <LineActions lines={lines} catalog={catalog} cartons={cartons} onChange={onChange} />}
      {lines.length === 0 && <p className="py-2 text-center text-sm text-encre/50">Aucune ligne : ajoutez une prestation.</p>}
      {lines.map((line, i) => (
        <div key={line.id} className="rounded-xl border border-vert/15 bg-creme-2/60 p-3">
          <input
            value={line.description}
            onChange={(e) => update(line.id, { description: e.target.value })}
            placeholder="Description de la prestation"
            aria-label="Description"
            className="mb-2 min-h-11 w-full rounded-xl border border-vert/20 bg-white px-3 text-[16px] outline-none focus:border-vert"
          />
          <div className="grid grid-cols-[1fr_1fr_1.4fr] gap-2">
            <label className="text-xs text-encre/60">
              Quantité
              <NumberInput value={line.quantity} onChange={(n) => update(line.id, { quantity: n })} className="bg-white" />
            </label>
            <label className="text-xs text-encre/60">
              Unité
              <UnitSelect value={line.unit} onChange={(unit) => update(line.id, { unit })} />
            </label>
            <label className="text-xs text-encre/60">
              Prix unitaire (CHF)
              <NumberInput money value={line.unitPrice} onChange={(n) => update(line.id, { unitPrice: n })} className="bg-white" />
            </label>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <div className="flex gap-1">
              <Button variant="ghost" className="px-3" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Monter">
                ↑
              </Button>
              <Button
                variant="ghost"
                className="px-3"
                disabled={i === lines.length - 1}
                onClick={() => move(i, 1)}
                aria-label="Descendre"
              >
                ↓
              </Button>
              <Button variant="ghost" className="px-3 text-red-700" onClick={() => remove(line.id)} aria-label="Supprimer la ligne">
                🗑
              </Button>
            </div>
            <div className="font-semibold">{formatCHF(lineTotal(line))}</div>
          </div>
        </div>
      ))}

    </div>
  )
}

/** « + Depuis le catalogue… » puis « + Ajouter une ligne » (au-dessus des lignes) */
export function LineActions({
  lines,
  catalog,
  cartons,
  onChange,
}: {
  lines: QuoteLine[]
  catalog: CatalogItem[]
  cartons?: CartonSize[]
  onChange: (lines: QuoteLine[]) => void
}) {
  const sizes = cartons ? normalizeCartons(cartons) : []
  const kept = () => lines.filter((l) => l.description.trim() || l.unitPrice)
  return (
    <div className="flex flex-wrap gap-2">
      {catalog.length > 0 && (
        <select
          value=""
          onChange={(e) => {
            const item = catalog.find((c) => c.id === e.target.value)
            if (item)
              onChange([
                ...kept(),
                emptyLine({ description: item.description, unit: item.unit, unitPrice: item.unitPrice }),
              ])
          }}
          className="min-h-11 rounded-xl border border-vert/25 bg-white px-3 font-semibold text-vert"
          aria-label="Ajouter depuis le catalogue"
        >
          <option value="">+ Depuis le catalogue…</option>
          {catalog.map((c) => (
            <option key={c.id} value={c.id}>
              {c.description} — {formatCHF(c.unitPrice)}
              {c.unit ? ` / ${c.unit}` : ''}
            </option>
          ))}
        </select>
      )}
      {sizes.length > 0 && (
        <select
          value=""
          onChange={(e) => {
            const c = sizes.find((x) => x.size === e.target.value)
            if (c) onChange([...kept(), cartonLine(c)])
          }}
          className="min-h-11 rounded-xl border border-vert/25 bg-white px-3 font-semibold text-vert"
          aria-label="Ajouter des cartons"
        >
          <option value="">+ Cartons…</option>
          {sizes.map((c) => (
            <option key={c.size} value={c.size}>
              Carton {c.size}
              {c.dims.trim() ? ` (${c.dims.trim()})` : ''} — {formatCHF(c.price)} / pièce
            </option>
          ))}
        </select>
      )}
      <Button variant="secondary" onClick={() => onChange([...lines, emptyLine()])}>
        + Ajouter une ligne
      </Button>
    </div>
  )
}

/** Unité choisie dans une liste (évite les fautes de frappe) ; une ancienne unité libre reste affichée */
export function UnitSelect({ value, onChange }: { value: string; onChange: (unit: string) => void }) {
  const unit = value.trim()
  return (
    <select
      value={unit}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Unité"
      className="min-h-11 w-full rounded-xl border border-vert/20 bg-white px-2 text-[16px] outline-none focus:border-vert"
    >
      <option value="">—</option>
      {UNITS.map((u) => (
        <option key={u} value={u}>
          {u}
        </option>
      ))}
      {unit && !UNITS.includes(unit) ? <option value={unit}>{unit}</option> : null}
    </select>
  )
}
