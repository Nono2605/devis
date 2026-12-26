import { addressLines, formatAddress } from '../lib/address'
import { shortDayLabel } from '../lib/format'
import { mapsUrl } from '../lib/planning'
import { requestOverview, type RequestPlace } from '../lib/requests'
import type { QuoteRequest } from '../types'
import { Icon, type IconName } from './Icons'

const box = 'rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10'
const caps = 'text-[11px] font-semibold uppercase tracking-wider'
const label = `${caps} text-encre/50`

function Tag({ icon, children }: { icon?: IconName; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-creme px-2 py-1 text-sm">
      {icon && <Icon name={icon} size={15} className="shrink-0 text-encre/60" />}
      {children}
    </span>
  )
}

/** Carte d'un lieu : départ (vert) ou arrivée (terre), adresse en grand, étage et ascenseur, lien Plans */
function PlaceCard({ kind, place, parking, title }: { kind: 'depart' | 'arrivee'; place: RequestPlace | null; parking: string; title?: string }) {
  const departure = kind === 'depart'
  const lines = place ? addressLines(place.address) : []
  const [street, ...rest] = lines
  const full = place ? formatAddress(place.address) : ''
  return (
    <section className={`${box} border-t-4 ${departure ? 'border-emerald-600' : 'border-terre'} min-w-0`}>
      <div className="flex items-center gap-2">
        <span className={`h-3 w-3 shrink-0 rounded-full ${departure ? 'bg-emerald-600' : 'bg-terre'}`} />
        <h2 className={`${caps} flex-1 ${departure ? 'text-emerald-700' : 'text-terre'}`}>{title ?? (departure ? 'Départ' : 'Arrivée')}</h2>
        {full && (
          <a href={mapsUrl(full)} target="_blank" rel="noreferrer" className="-my-2 flex min-h-11 items-center gap-1 px-1 text-sm font-semibold text-ciel">
            <Icon name="pin" size={16} /> Plans
          </a>
        )}
      </div>
      {place ? (
        <>
          {street && <p className="mt-1 text-lg font-bold leading-snug break-words">{street}</p>}
          {rest.length > 0 && <p className="break-words">{rest.join(', ')}</p>}
          {!street && <p className="mt-1 text-sm text-encre/60">Adresse non indiquée</p>}
          {(place.floor || place.elevator || (departure && parking)) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {place.floor && <Tag icon="building">{place.floor}</Tag>}
              {place.elevator && <Tag>{place.elevator}</Tag>}
              {departure && parking && <Tag icon="truck">{`Camion : ${parking}`}</Tag>}
            </div>
          )}
        </>
      ) : (
        <p className="mt-1 text-sm text-encre/60">Non indiquée</p>
      )}
    </section>
  )
}

function Fact({ title, value, sub }: { title: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <p className={label}>{title}</p>
      <p className="text-lg font-bold leading-tight break-words">{value}</p>
      {sub && <p className="text-sm text-encre/60 break-words">{sub}</p>}
    </div>
  )
}

/**
 * Fiche lisible d'une demande : résumé (prestation, date, volume), trajet départ → arrivée,
 * logement et volume, services, précisions du client. Coordonnées et photos sont affichées à part.
 */
export function RequestOverview({ request }: { request: QuoteRequest }) {
  const o = requestOverview(request)
  const moving = o.arrival !== null || o.service !== 'Aménagement d’intérieur'
  const dateValue = o.date ? shortDayLabel(o.date) : o.dateText
  const facts = [
    o.service && <Fact key="s" title="Prestation" value={o.service} />,
    (dateValue || o.datePrecision) && (
      <Fact key="d" title="Date souhaitée" value={dateValue || 'À convenir'} sub={o.datePrecision || undefined} />
    ),
    o.volume && <Fact key="v" title="Volume estimé" value={`≈ ${o.volume}`} />,
  ].filter(Boolean)
  const details = o.housing.length > 0 || o.furnitureText || o.cartons || o.services.length > 0 || o.notes || o.other.length > 0

  return (
    <div className="space-y-3">
      {facts.length > 0 && <section className={`${box} grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap`}>{facts}</section>}

      {moving ? (
        <div className="grid items-stretch gap-1 sm:grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)] sm:gap-0">
          <PlaceCard kind="depart" place={o.departure} parking={o.parking} />
          <div aria-hidden className="flex items-center justify-center text-encre/35">
            <span className="text-xl sm:hidden">↓</span>
            <span className="hidden text-2xl sm:inline">→</span>
          </div>
          <PlaceCard kind="arrivee" place={o.arrival} parking="" />
        </div>
      ) : (
        <PlaceCard kind="depart" place={o.departure} parking={o.parking} title="Adresse" />
      )}

      {details && (
        <section className={`${box} space-y-4`}>
          {(o.housing.length > 0 || o.cartons) && (
            <div>
              <h2 className={`${label} mb-2`}>Logement et volume</h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]">
                {o.housing.map((h) => (
                  <div key={h.label} className="min-w-0 rounded-xl bg-creme-2 px-3 py-2 ring-1 ring-vert/5">
                    <p className="text-sm text-encre/60">{h.label}</p>
                    <p className="font-bold break-words">{h.value}</p>
                  </div>
                ))}
                {o.cartons && (
                  <div className="col-span-full min-w-0 rounded-xl bg-creme-2 px-3 py-2 ring-1 ring-vert/5">
                    <p className="text-sm text-encre/60">Cartons</p>
                    <p className="font-bold break-words">{o.cartons}</p>
                  </div>
                )}
              </div>
            </div>
          )}
          {o.furnitureText && (
            <div>
              <h2 className={`${label} mb-1`}>Meubles</h2>
              <p className="whitespace-pre-line break-words">{o.furnitureText}</p>
            </div>
          )}
          {o.services.length > 0 && (
            <div>
              <h2 className={`${label} mb-2`}>Services demandés</h2>
              <div className="flex flex-wrap gap-1.5">
                {o.services.map((s) => (
                  <Tag key={s} icon="check">
                    {s}
                  </Tag>
                ))}
              </div>
            </div>
          )}
          {o.notes && (
            <div>
              <h2 className={`${label} mb-1`}>Précisions du client</h2>
              <p className="whitespace-pre-line break-words rounded-lg border-l-4 border-terre bg-creme-2 px-3 py-2 italic">{o.notes}</p>
            </div>
          )}
          {o.other.length > 0 && (
            <div>
              <h2 className={`${label} mb-1`}>Autres informations</h2>
              <dl className="space-y-1.5 text-sm">
                {o.other.map((row) => (
                  <div key={row.label} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
                    <dt className="text-encre/60">{row.label}</dt>
                    <dd className="whitespace-pre-line break-words">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </section>
      )}
      {!facts.length && !o.departure && !o.arrival && !details && (
        <p className={`${box} text-sm text-encre/60`}>Aucun détail en plus des coordonnées.</p>
      )}
    </div>
  )
}
