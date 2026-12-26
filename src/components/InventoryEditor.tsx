import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { blankItem, dimsLabel, filledItems, formatM3, INVENTORY_MAX, inventoryVolume, itemCount, itemFlags } from '../lib/inventory'
import type { InventoryItem } from '../types'
import { Icon } from './Icons'
import { inputClass } from './ui'

/** Objets courants proposés d'un toucher (le nom reste modifiable) */
const SUGGESTIONS = [
  'Canapé',
  'Lit double',
  'Lit simple',
  'Armoire',
  'Commode',
  'Table',
  'Chaise',
  'Bureau',
  'Bibliothèque',
  'Meuble TV',
  'Télévision',
  'Réfrigérateur',
  'Lave-linge',
  'Lave-vaisselle',
  'Piano',
  'Vélo',
]

/** Entrée dans un champ : ne valide pas le formulaire autour (étape suivante du formulaire client) */
const noSubmit = (e: KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter') e.preventDefault()
}

const chip = (on: boolean) =>
  `inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold ring-1 ${
    on ? 'bg-vert text-creme-2 ring-vert' : 'bg-white text-vert ring-vert/20 hover:bg-creme'
  }`

/**
 * Inventaire des objets : une ligne par objet (nom × quantité, dimensions, remarques) ; on la touche pour la modifier.
 * Objets courants proposés d'un toucher. Utilisé dans le devis (étape et fiche) et dans le formulaire envoyé au client.
 */
export function InventoryEditor({
  items,
  onChange,
  forClient = false,
}: {
  items: InventoryItem[]
  onChange: (items: InventoryItem[]) => void
  /** Formulaire du client : textes à la 2e personne */
  forClient?: boolean
}) {
  const [open, setOpen] = useState<string | null>(null)
  const update = (id: string, patch: Partial<InventoryItem>) => onChange(items.map((i) => (i.id === id ? { ...i, ...patch } : i)))
  const remove = (id: string) => {
    onChange(items.filter((i) => i.id !== id))
    setOpen(null)
  }
  /** Ajoute un objet (en retirant ceux restés sans nom) et l'ouvre */
  const add = (name = '') => {
    if (items.length >= INVENTORY_MAX) return
    const item = blankItem({ name })
    onChange([...items.filter((i) => i.id === open || i.name.trim()), item])
    setOpen(item.id)
  }
  const filled = filledItems(items)
  const vol = inventoryVolume(items)
  const count = itemCount(items)
  const shown = new Set(filled.map((i) => i.name.trim().toLowerCase()))

  return (
    <div className="space-y-3">
      {items.length === 0 && (
        <p className="text-sm text-encre/60">
          {forClient
            ? 'Facultatif : listez les meubles et objets à déménager (surtout les grands ou fragiles). Cela nous aide à estimer le volume et le temps.'
            : 'Facultatif : liste des meubles et objets, avec dimensions. Il s’ajoute en annexe du PDF.'}
        </p>
      )}

      {items.length > 0 && (
        <ul className="space-y-2">
          {items.map((item) => {
            const expanded = open === item.id
            const dims = dimsLabel(item)
            const sub = [dims, ...itemFlags(item)].filter(Boolean).join(' · ')
            return (
              <li key={item.id} className={`rounded-xl border ${expanded ? 'border-vert/40 bg-creme-2/60' : 'border-vert/15 bg-white'}`}>
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? null : item.id)}
                  aria-expanded={expanded}
                  className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-semibold ${item.name.trim() ? '' : 'font-normal italic text-encre/50'}`}>
                      {item.name.trim() || 'Objet sans nom'}
                    </span>
                    {(sub || item.description.trim()) && (
                      <span className="block truncate text-xs text-encre/60">{[sub, item.description.trim()].filter(Boolean).join(' · ')}</span>
                    )}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-vert">× {item.quantity}</span>
                  <Icon name="chevron" size={18} className={`shrink-0 text-encre/40 transition ${expanded ? 'rotate-90' : ''}`} />
                </button>

                {expanded && (
                  <div className="space-y-3 border-t border-vert/10 px-3 pt-2 pb-3">
                    <label className="block">
                      <span className="mb-1 block text-sm font-medium text-encre/70">Objet</span>
                      <input
                        value={item.name}
                        onKeyDown={noSubmit}
                        onChange={(e) => update(item.id, { name: e.target.value })}
                        placeholder="ex. Armoire 3 portes"
                        autoFocus={!item.name}
                        maxLength={120}
                        className={`${inputClass} bg-white`}
                      />
                    </label>

                    <div>
                      <span className="mb-1 block text-sm font-medium text-encre/70">Quantité</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label="Un de moins"
                          disabled={item.quantity <= 1}
                          onClick={() => update(item.id, { quantity: Math.max(1, item.quantity - 1) })}
                          className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-xl font-bold text-vert ring-1 ring-vert/20 disabled:opacity-40"
                        >
                          −
                        </button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={999}
                          aria-label="Quantité"
                          onKeyDown={noSubmit}
                          value={item.quantity}
                          onChange={(e) => update(item.id, { quantity: Math.min(999, Math.max(1, Math.round(Number(e.target.value) || 1))) })}
                          className={`${inputClass} w-20 bg-white text-center`}
                        />
                        <button
                          type="button"
                          aria-label="Un de plus"
                          onClick={() => update(item.id, { quantity: Math.min(999, item.quantity + 1) })}
                          className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-xl font-bold text-vert ring-1 ring-vert/20"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div>
                      <span className="mb-1 block text-sm font-medium text-encre/70">Dimensions en cm (facultatif)</span>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            ['length', 'Longueur'],
                            ['width', 'Largeur'],
                            ['height', 'Hauteur'],
                          ] as const
                        ).map(([k, label]) => (
                          <label key={k} className="block">
                            <span className="mb-0.5 block text-xs text-encre/60">{label}</span>
                            <input
                              inputMode="decimal"
                              onKeyDown={noSubmit}
                              value={item[k]}
                              maxLength={20}
                              placeholder="cm"
                              onChange={(e) => update(item.id, { [k]: e.target.value })}
                              className={`${inputClass} bg-white text-center`}
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button type="button" aria-pressed={item.fragile} onClick={() => update(item.id, { fragile: !item.fragile })} className={chip(item.fragile)}>
                        {item.fragile && <Icon name="check" size={16} />} Fragile
                      </button>
                      <button
                        type="button"
                        aria-pressed={item.dismantle}
                        onClick={() => update(item.id, { dismantle: !item.dismantle })}
                        className={chip(item.dismantle)}
                      >
                        {item.dismantle && <Icon name="check" size={16} />} À démonter
                      </button>
                    </div>

                    <label className="block">
                      <span className="mb-1 block text-sm font-medium text-encre/70">Petite description (facultatif)</span>
                      <textarea
                        rows={2}
                        value={item.description}
                        maxLength={500}
                        placeholder="ex. très lourd, plateau en verre, au sous-sol…"
                        onChange={(e) => update(item.id, { description: e.target.value })}
                        className={`${inputClass} bg-white`}
                      />
                    </label>

                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => remove(item.id)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-red-700 hover:bg-red-50"
                      >
                        <Icon name="trash" size={18} /> Retirer
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpen(null)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-vert px-4 text-sm font-semibold text-creme-2"
                      >
                        <Icon name="check" size={18} /> OK
                      </button>
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {filled.length > 0 && (
        <p className="rounded-xl bg-creme px-3 py-2 text-sm">
          <span className="font-semibold">
            {count} objet{count > 1 ? 's' : ''}
          </span>
          {vol.measured > 0 && (
            <>
              {' '}
              · environ <span className="font-semibold">{formatM3(vol.m3)}</span>
              {vol.unmeasured === 1 ? ' (sans l’objet sans dimensions)' : vol.unmeasured > 1 ? ` (sans les ${vol.unmeasured} objets sans dimensions)` : ''}
            </>
          )}
        </p>
      )}

      <button
        type="button"
        onClick={() => add()}
        disabled={items.length >= INVENTORY_MAX}
        className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-vert/40 px-4 font-semibold text-vert hover:bg-creme disabled:opacity-40"
      >
        <Icon name="plus" size={18} /> Ajouter un objet
      </button>

      <div>
        <p className="mb-1.5 text-xs text-encre/60">Ajout rapide :</p>
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.filter((s) => !shown.has(s.toLowerCase())).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="min-h-10 rounded-full bg-creme px-3 text-sm text-vert hover:bg-creme-2"
            >
              + {s}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Inventaire en lecture : une ligne par objet (fiche devis, demande, récapitulatif) */
export function InventoryList({ items, empty }: { items: InventoryItem[]; empty?: ReactNode }) {
  const list = filledItems(items)
  if (list.length === 0) return <>{empty ?? null}</>
  const vol = inventoryVolume(list)
  const count = itemCount(list)
  return (
    <div>
      <ul className="divide-y divide-vert/10">
        {list.map((i) => {
          const sub = [dimsLabel(i), ...itemFlags(i)].filter(Boolean).join(' · ')
          return (
            <li key={i.id} className="flex items-start gap-3 py-2 first:pt-0">
              <span className="w-10 shrink-0 pt-0.5 font-semibold tabular-nums text-vert">{i.quantity} ×</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold break-words">{i.name}</span>
                {sub && <span className="block text-sm text-encre/60">{sub}</span>}
                {i.description.trim() && <span className="block text-sm break-words whitespace-pre-line text-encre/70">{i.description.trim()}</span>}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="mt-2 border-t border-vert/10 pt-2 text-sm text-encre/70">
        {count} objet{count > 1 ? 's' : ''}
        {vol.measured > 0 && ` · environ ${formatM3(vol.m3)} pour les objets mesurés`}
      </p>
    </div>
  )
}
