import { formatAddress } from '../lib/address'
import { AddressFields } from './AddressFields'
import type { ReactNode } from 'react'
import { formatCHF } from '../lib/format'
import { computeTotals } from '../lib/totals'
import type { Place, Quote } from '../types'
import { Card, Field, Toggle } from './ui'

/** Adresse, étage et ascenseur (départ ou arrivée) */
/** Adresse, étage, ascenseur ; sans titre (étape qui le porte déjà) : champs sans encadré */
export function PlaceFields({ title, place, onChange }: { title?: string; place: Place; onChange: (p: Partial<Place>) => void }) {
  return (
    <fieldset className={title ? 'space-y-2 rounded-xl bg-creme-2 p-3' : 'space-y-2'}>
      {title && <legend className="px-1 text-sm font-semibold text-vert">{title}</legend>}
      <AddressFields value={place} onChange={onChange} />
      <Field
        label="Étage"
        value={place.floor}
        placeholder="ex. 3e, rez"
        onChange={(e) => onChange({ floor: e.target.value })}
      />
      <Toggle label="Ascenseur" checked={place.elevator} onChange={(v) => onChange({ elevator: v })} />
    </fieldset>
  )
}

/** « Rue du Rhône 12, 1204 Genève (étage 3, ascenseur) » ; vide sans adresse */
export function placeText(p: Place): string {
  const text = formatAddress(p)
  if (!text) return ''
  const extra = [p.floor ? `étage ${p.floor}` : '', p.elevator ? 'ascenseur' : p.floor ? 'sans ascenseur' : ''].filter(Boolean).join(', ')
  return `${text}${extra ? ` (${extra})` : ''}`
}

export function InfoLine({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="shrink-0 text-encre/70">{label}</dt>
      <dd className="min-w-0 text-right tabular-nums">{value}</dd>
    </div>
  )
}

/** Sous-total, rabais, TVA et total du devis (lecture seule) */
export function TotalsList({ quote }: { quote: Pick<Quote, 'lines' | 'discount' | 'vatRate'> }) {
  const t = computeTotals(quote.lines, quote.discount, quote.vatRate)
  return (
    <dl className="space-y-1 border-t border-vert/10 pt-2 text-sm">
      <InfoLine label="Sous-total" value={formatCHF(t.subtotal)} />
      {t.discount > 0 && <InfoLine label="Rabais" value={`- ${formatCHF(t.discount)}`} />}
      {t.vatRate && (
        <>
          <InfoLine label="Total HT" value={formatCHF(t.totalHT)} />
          <InfoLine label={`TVA ${t.vatRate} %`} value={formatCHF(t.totalVAT)} />
        </>
      )}
      <div className="flex justify-between pt-1 text-lg font-bold text-vert">
        <dt>Total{t.vatRate ? ' TTC' : ''}</dt>
        <dd className="tabular-nums">{formatCHF(t.total)}</dd>
      </div>
    </dl>
  )
}

const actionClass = 'min-h-10 rounded-xl px-3 text-sm font-semibold'

/** Carte affichée en lecture ; « Modifier » ouvre le formulaire de cette partie, « Terminé » le referme. */
export function EditableSection({
  title,
  editing,
  canEdit = true,
  onEdit,
  onDone,
  edit,
  children,
}: {
  title: string
  editing: boolean
  canEdit?: boolean
  onEdit: () => void
  onDone?: () => void
  /** Formulaire de la partie */
  edit?: ReactNode
  /** Affichage en lecture */
  children: ReactNode
}) {
  const open = editing && canEdit && edit !== undefined
  return (
    <Card
      title={title}
      actions={
        !canEdit ? undefined : open ? (
          <button type="button" onClick={onDone} className={`${actionClass} bg-vert text-creme-2 hover:bg-vert/90`}>
            ✓ Terminé
          </button>
        ) : (
          <button type="button" onClick={onEdit} className={`${actionClass} text-vert hover:bg-vert/10`}>
            Modifier
          </button>
        )
      }
    >
      {open ? edit : children}
    </Card>
  )
}

/**
 * Partie d'une fiche compacte (plusieurs parties dans un même cadre, séparées par un trait) :
 * titre en petites capitales, « Modifier » ouvre le formulaire de la partie, « Terminé » le referme.
 */
export function CompactSection({
  title,
  editing,
  canEdit = true,
  onEdit,
  onDone,
  edit,
  children,
}: {
  title: string
  editing: boolean
  canEdit?: boolean
  onEdit: () => void
  onDone: () => void
  edit: ReactNode
  children: ReactNode
}) {
  const open = editing && canEdit
  return (
    <section className="py-3 first:pt-0 last:pb-0">
      <div className="mb-1.5 flex min-h-9 items-center justify-between gap-2">
        <h2 className="text-[11px] font-semibold tracking-wider text-encre/50 uppercase">{title}</h2>
        {canEdit && <EditToggle title={title} open={open} onEdit={onEdit} onDone={onDone} />}
      </div>
      {open ? edit : children}
    </section>
  )
}

/** Bouton « Modifier » (crayon) ou « ✓ Terminé » pendant la modification */
export function EditToggle({ title, open, onEdit, onDone }: { title: string; open: boolean; onEdit: () => void; onDone: () => void }) {
  return open ? (
    <button type="button" onClick={onDone} className={`${actionClass} shrink-0 bg-vert text-creme-2 hover:bg-vert/90`}>
      ✓ Terminé
    </button>
  ) : (
    <button type="button" onClick={onEdit} aria-label={`Modifier : ${title}`} className={`${actionClass} -mr-2 inline-flex shrink-0 items-center gap-1 text-vert hover:bg-vert/10`}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
        <path d="M4 20h4L19 9l-4-4L4 16v4z" />
      </svg>
      Modifier
    </button>
  )
}

/** Texte grisé pour une information non renseignée */
export function Missing({ children = 'à compléter' }: { children?: ReactNode }) {
  return <span className="text-encre/45 italic">{children}</span>
}
