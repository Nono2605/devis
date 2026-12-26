import { shortDayLabel } from '../lib/format'
import { requestOverview, type RequestPlace } from '../lib/requests'
import type { QuoteRequest } from '../types'
import { box, Fact, label, Route, RouteCard, Tag, type RouteTag } from './Overview'

function PlaceCard({ kind, place, parking, title }: { kind: 'depart' | 'arrivee'; place: RequestPlace | null; parking: string; title?: string }) {
  const tags: RouteTag[] = []
  if (place?.floor) tags.push({ icon: 'building', text: place.floor })
  if (place?.elevator) tags.push({ text: place.elevator })
  if (kind === 'depart' && parking) tags.push({ icon: 'truck', text: `Camion : ${parking}` })
  return (
    <RouteCard
      kind={kind}
      title={title}
      address={place?.address ?? null}
      tags={tags}
      empty={place ? 'Adresse non indiquée' : 'Non indiquée'}
    />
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
        <Route
          from={<PlaceCard kind="depart" place={o.departure} parking={o.parking} />}
          to={<PlaceCard kind="arrivee" place={o.arrival} parking="" />}
        />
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
