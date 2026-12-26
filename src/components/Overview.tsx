/**
 * Éléments communs des fiches « en cartes » (demande, devis) : cadre, titres, étiquettes,
 * carte de lieu (départ vert, arrivée terre) et chiffre clé du résumé.
 */
import type { ReactNode } from 'react'
import { addressLines, formatAddress, type PostalAddress } from '../lib/address'
import { mapsUrl } from '../lib/planning'
import { Icon, type IconName } from './Icons'

export const box = 'rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10'
export const caps = 'text-[11px] font-semibold uppercase tracking-wider'
export const label = `${caps} text-encre/50`

export function Tag({ icon, children }: { icon?: IconName; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-creme px-2 py-1 text-sm">
      {icon && <Icon name={icon} size={15} className="shrink-0 text-encre/60" />}
      {children}
    </span>
  )
}

export interface RouteTag {
  icon?: IconName
  text: string
}

/**
 * Carte d'un lieu : départ (vert) ou arrivée (terre), adresse en grand, étiquettes (étage, ascenseur…), lien Plans.
 * `action` (ex. « Modifier ») s'affiche en haut à droite ; `editor`, s'il est donné, remplace le contenu.
 */
export function RouteCard({
  kind,
  title,
  address,
  tags = [],
  empty = 'Non indiquée',
  action,
  editor,
}: {
  kind: 'depart' | 'arrivee'
  title?: string
  address: PostalAddress | null
  tags?: RouteTag[]
  empty?: ReactNode
  action?: ReactNode
  editor?: ReactNode
}) {
  const departure = kind === 'depart'
  const [street, ...rest] = address ? addressLines(address) : []
  const full = address ? formatAddress(address) : ''
  return (
    <section className={`${box} min-w-0 border-t-4 ${departure ? 'border-emerald-600' : 'border-terre'}`}>
      <div className="flex min-h-9 items-center gap-2">
        <span className={`h-3 w-3 shrink-0 rounded-full ${departure ? 'bg-emerald-600' : 'bg-terre'}`} />
        <h2 className={`${caps} flex-1 ${departure ? 'text-emerald-700' : 'text-terre'}`}>{title ?? (departure ? 'Départ' : 'Arrivée')}</h2>
        {full && !editor && (
          <a href={mapsUrl(full)} target="_blank" rel="noreferrer" className="-my-1 flex min-h-11 items-center gap-1 px-1 text-sm font-semibold text-ciel">
            <Icon name="pin" size={16} /> Plans
          </a>
        )}
        {action}
      </div>
      {editor ?? (
        <>
          {street ? (
            <>
              <p className="mt-0.5 text-lg leading-snug font-bold break-words">{street}</p>
              {rest.length > 0 && <p className="break-words">{rest.join(', ')}</p>}
            </>
          ) : (
            <p className="mt-0.5 text-sm text-encre/60">{empty}</p>
          )}
          {tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {tags.map((t) => (
                <Tag key={t.text} icon={t.icon}>
                  {t.text}
                </Tag>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}

/** Deux lieux reliés : côte à côte avec → sur grand écran, l'un sous l'autre avec ↓ sur téléphone */
export function Route({ from, to }: { from: ReactNode; to: ReactNode }) {
  return (
    <div className="grid items-stretch gap-1 sm:grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)] sm:gap-0">
      {from}
      <div aria-hidden className="flex items-center justify-center text-encre/35">
        <span className="text-xl sm:hidden">↓</span>
        <span className="hidden text-2xl sm:inline">→</span>
      </div>
      {to}
    </div>
  )
}

export function Fact({ title, value, sub }: { title: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className={label}>{title}</p>
      <p className="text-lg leading-tight font-bold break-words">{value}</p>
      {sub && <p className="text-sm break-words text-encre/60">{sub}</p>}
    </div>
  )
}
