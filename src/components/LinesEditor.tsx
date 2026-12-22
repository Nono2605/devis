import { useState } from 'react'
import { createPortal } from 'react-dom'
import { emptyLine } from '../data/defaults'
import { formatCHF } from '../lib/format'
import { lineTotal } from '../lib/totals'
import type { CartonSize, CatalogItem, QuoteLine } from '../types'
import { cartonLine, cartonSizeOf, DEFAULT_CARTONS, labourLine, normalizeCartons, UNITS, withCartonSize } from '../lib/lines'
import { NumberInput } from './NumberInput'
import { Icon } from './Icons'
import { Button, Sheet } from './ui'

/**
 * Prestations : une ligne simple par prestation (description, quantité × prix, total) ; on la touche pour la modifier.
 * « + Ajouter » en bas propose main d'œuvre, cartons, catalogue ou ligne vide.
 * Une ligne de cartons se règle par taille (S, M, L des Réglages) et quantité.
 */
export function LinesEditor({
  lines,
  catalog,
  cartons,
  onChange,
}: {
  lines: QuoteLine[]
  catalog: CatalogItem[]
  /** Cartons des Réglages (tailles, dimensions, prix) */
  cartons?: CartonSize[]
  onChange: (lines: QuoteLine[]) => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const sizes = normalizeCartons(cartons ?? [])

  const update = (id: string, patch: Partial<QuoteLine>) => onChange(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  const replace = (line: QuoteLine) => onChange(lines.map((l) => (l.id === line.id ? line : l)))
  const remove = (id: string) => {
    onChange(lines.filter((l) => l.id !== id))
    setOpen(null)
  }
  const move = (index: number, delta: number) => {
    const next = [...lines]
    const [item] = next.splice(index, 1)
    if (!item) return
    next.splice(index + delta, 0, item)
    onChange(next)
  }
  /** Ajoute une ligne (en retirant les lignes restées vides) et l'ouvre */
  const add = (line: QuoteLine) => {
    onChange([...lines.filter((l) => l.id === open || l.description.trim() || l.unitPrice), line])
    setOpen(line.id)
    setAdding(false)
  }

  return (
    <div className="space-y-2">
      {lines.length === 0 && <p className="py-2 text-center text-sm text-encre/50">Aucune prestation : touchez « Ajouter ».</p>}
      {lines.map((line, i) => {
        const size = cartonSizeOf(line)
        const expanded = open === line.id
        return (
          <div key={line.id} className={`rounded-xl border ${expanded ? 'border-vert/40 bg-creme-2/60' : 'border-vert/15 bg-white'}`}>
            <button
              type="button"
              onClick={() => setOpen(expanded ? null : line.id)}
              aria-expanded={expanded}
              className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className={`block truncate ${line.description.trim() ? '' : 'italic text-encre/50'}`}>
                  {line.description.trim() || 'Sans description'}
                </span>
                <span className="text-xs text-encre/60">
                  {line.quantity} {line.unit} × {formatCHF(line.unitPrice)}
                </span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{formatCHF(lineTotal(line))}</span>
              <Icon name="chevron" size={18} className={`shrink-0 text-encre/40 transition ${expanded ? 'rotate-90' : ''}`} />
            </button>

            {expanded && (
              <div className="space-y-2 border-t border-vert/10 px-3 pb-3 pt-2">
                {size ? (
                  <>
                    <div className="text-xs text-encre/60">Carton</div>
                    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Taille du carton">
                      {sizes.map((c) => (
                        <button
                          key={c.size}
                          type="button"
                          role="radio"
                          aria-checked={c.size === size}
                          onClick={() => replace(withCartonSize(line, c))}
                          className={`min-h-14 rounded-xl border px-2 py-1 text-center ${
                            c.size === size ? 'border-vert bg-vert text-creme-2' : 'border-vert/20 bg-white text-encre'
                          }`}
                        >
                          <span className="block font-bold">{c.size}</span>
                          <span className="block text-[11px] leading-tight opacity-80">{c.dims || c.name}</span>
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs text-encre/60">
                        Quantité
                        <NumberInput value={line.quantity} onChange={(n) => update(line.id, { quantity: n })} className="bg-white" />
                      </label>
                      <label className="text-xs text-encre/60">
                        Prix par carton (CHF)
                        <NumberInput money value={line.unitPrice} onChange={(n) => update(line.id, { unitPrice: n })} className="bg-white" />
                      </label>
                    </div>
                  </>
                ) : (
                  <>
                    <input
                      value={line.description}
                      onChange={(e) => update(line.id, { description: e.target.value })}
                      placeholder="Description de la prestation"
                      aria-label="Description"
                      autoFocus={!line.description}
                      className="min-h-11 w-full rounded-xl border border-vert/20 bg-white px-3 text-[16px] outline-none focus:border-vert"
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
                  </>
                )}
                <div className="flex items-center justify-between">
                  <div className="flex gap-1">
                    <Button variant="ghost" className="px-3" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Monter">
                      ↑
                    </Button>
                    <Button variant="ghost" className="px-3" disabled={i === lines.length - 1} onClick={() => move(i, 1)} aria-label="Descendre">
                      ↓
                    </Button>
                    <Button variant="ghost" className="px-3 text-red-700" onClick={() => remove(line.id)} aria-label="Supprimer la ligne">
                      <Icon name="trash" size={20} />
                    </Button>
                  </div>
                  <Button variant="secondary" onClick={() => setOpen(null)}>
                    OK
                  </Button>
                </div>
              </div>
            )}
          </div>
        )
      })}

      <Button variant="secondary" className="w-full" onClick={() => setAdding(true)}>
        <Icon name="plus" size={20} /> Ajouter
      </Button>

      {/* dans <body> : au-dessus des barres fixées en haut et en bas */}
      {createPortal(
        <Sheet open={adding} onClose={() => setAdding(false)} title="Ajouter une prestation">
          <div className="grid gap-2">
            <AddChoice title="Main d’œuvre" detail="En heures, au prix du catalogue" onClick={() => add(labourLine(catalog))} />
            <AddChoice
              title="Cartons"
              detail={`Choisir la taille (${sizes.map((c) => c.size).join(', ')}) et la quantité`}
              onClick={() => add(cartonLine(sizes.find((c) => c.size === 'M') ?? sizes[0] ?? DEFAULT_CARTONS[1]!))}
            />
            <AddChoice title="Ligne vide" detail="À remplir à la main" onClick={() => add(emptyLine())} />
            {catalog.length > 0 && (
              <>
                <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-encre/50">Catalogue</div>
                {catalog.map((c) => (
                  <AddChoice
                    key={c.id}
                    title={c.description || 'Sans description'}
                    detail={`${formatCHF(c.unitPrice)}${c.unit ? ` / ${c.unit}` : ''}`}
                    onClick={() => add(emptyLine({ description: c.description, unit: c.unit, unitPrice: c.unitPrice }))}
                  />
                ))}
              </>
            )}
          </div>
        </Sheet>,
        document.body,
      )}
    </div>
  )
}

function AddChoice({ title, detail, onClick }: { title: string; detail: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-vert/15 bg-white px-3 py-2 text-left hover:bg-creme"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-vert">{title}</span>
        <span className="block text-xs text-encre/60">{detail}</span>
      </span>
      <Icon name="plus" size={18} className="shrink-0 text-vert" />
    </button>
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
