import type { Place } from '../types'
import { Field, Toggle } from './ui'

/** Adresse, étage et ascenseur (départ ou arrivée) */
export function PlaceFields({ title, place, onChange }: { title: string; place: Place; onChange: (p: Partial<Place>) => void }) {
  return (
    <fieldset className="space-y-2 rounded-xl bg-creme-2 p-3">
      <legend className="px-1 text-sm font-semibold text-vert">{title}</legend>
      <Field label="Adresse" value={place.address} onChange={(e) => onChange({ address: e.target.value })} />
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
