import { COUNTRIES, type PostalAddress } from '../lib/address'
import { Field, inputClass } from './ui'

/** Rue et numéro, NPA, ville, pays */
export function AddressFields({
  value,
  onChange,
  streetLabel = 'Rue et numéro',
}: {
  value: PostalAddress
  onChange: (a: Partial<PostalAddress>) => void
  streetLabel?: string
}) {
  const known = COUNTRIES.some(([k]) => k === value.country)
  return (
    <div className="space-y-2">
      <Field
        label={streetLabel}
        value={value.address}
        placeholder="ex. Rue du Rhône 12"
        autoComplete="off"
        onChange={(e) => onChange({ address: e.target.value })}
      />
      <div className="grid grid-cols-[7rem_1fr] gap-2">
        <Field
          label="NPA"
          value={value.zip}
          inputMode="numeric"
          placeholder="1204"
          autoComplete="off"
          onChange={(e) => onChange({ zip: e.target.value })}
        />
        <Field label="Ville" value={value.city} placeholder="Genève" autoComplete="off" onChange={(e) => onChange({ city: e.target.value })} />
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-encre/70">Pays</span>
        <select className={inputClass} value={value.country || 'CH'} onChange={(e) => onChange({ country: e.target.value })}>
          {COUNTRIES.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
          {!known && value.country ? <option value={value.country}>{value.country}</option> : null}
        </select>
      </label>
    </div>
  )
}
