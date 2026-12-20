import { emptyLine } from '../data/defaults'
import { formatCHF } from '../lib/format'
import { lineTotal } from '../lib/totals'
import type { CatalogItem, QuoteLine } from '../types'
import { NumberInput } from './NumberInput'
import { Button } from './ui'

export function LinesEditor({
  lines,
  catalog,
  onChange,
}: {
  lines: QuoteLine[]
  catalog: CatalogItem[]
  onChange: (lines: QuoteLine[]) => void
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
              <input
                value={line.unit}
                onChange={(e) => update(line.id, { unit: e.target.value })}
                placeholder="h, forfait…"
                className="min-h-11 w-full rounded-xl border border-vert/20 bg-white px-3 text-[16px] outline-none focus:border-vert"
              />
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

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => onChange([...lines, emptyLine()])}>
          + Ajouter une ligne
        </Button>
        {catalog.length > 0 && (
          <select
            value=""
            onChange={(e) => {
              const item = catalog.find((c) => c.id === e.target.value)
              if (item)
                onChange([
                  ...lines.filter((l) => l.description.trim() || l.unitPrice),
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
      </div>
    </div>
  )
}
