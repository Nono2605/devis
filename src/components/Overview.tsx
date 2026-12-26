/**
 * Éléments communs des fiches « en cartes » (demande, devis) : cadre, titres, étiquettes,
 * carte de lieu (départ vert, arrivée terre) et chiffre clé du résumé.
 */
import type { ReactNode } from 'react'
import { addressLines, formatAddress, type PostalAddress } from '../lib/address'
import { formatCHF } from '../lib/format'
import type { Totals } from '../lib/totals'
import type { Place, QuoteLine } from '../types'
import { floorLabel } from '../lib/requests'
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

/** « 3 » → « 3e étage », « rez » → « Rez-de-chaussée », « 5+ » → « 5e étage et + » */
export function quoteFloor(f: string): string {
  const s = f.trim()
  if (/^rez/i.test(s)) return 'Rez-de-chaussée'
  const plus = /^(\d+)\s*\+$/.exec(s)
  if (plus) return `${plus[1]}e étage et +`
  const n = /^(\d+)\s*(e|er|ème)?$/i.exec(s)
  if (n) return floorLabel(n[1])
  return s
}

/** Étiquettes d'un lieu de devis : étage, avec ou sans ascenseur */
export function placeTags(place: Pick<Place, 'floor' | 'elevator'>): RouteTag[] {
  const tags: RouteTag[] = []
  if (place.floor.trim()) tags.push({ icon: 'building', text: quoteFloor(place.floor) })
  if (place.elevator) tags.push({ text: 'Avec ascenseur' })
  else if (place.floor.trim() && !/^rez/i.test(place.floor.trim())) tags.push({ text: 'Sans ascenseur' })
  return tags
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

/**
 * Mise en page des fiches : sur téléphone, `top` (actions) puis `main` puis `side` ;
 * sur grand écran, `main` à gauche, `top` et `side` dans une colonne à droite.
 */
export function PageColumns({ top, main, side }: { top: ReactNode; main: ReactNode; side: ReactNode }) {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-3 p-3 pb-10 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-4 lg:p-4">
      <div className="space-y-3 lg:col-start-2 lg:row-start-1">{top}</div>
      <div className="min-w-0 space-y-3 lg:col-start-1 lg:row-span-2 lg:row-start-1">{main}</div>
      <div className="space-y-3 lg:col-start-2 lg:row-start-2">{side}</div>
    </main>
  )
}

/** « 6 h », « × 20 », « forfait » */
export function lineQty(l: Pick<QuoteLine, 'quantity' | 'unit'>): string {
  const unit = l.unit.trim()
  if (unit === 'forfait') return l.quantity === 1 ? 'forfait' : `${l.quantity} forfaits`
  if (!unit || unit === 'carton' || unit === 'pièce') return `× ${l.quantity}`
  return `${l.quantity} ${unit}`
}

/** Montant sans « CHF » (le total le porte) : « 1'080.00 » */
export const formatAmount = (n: number) => formatCHF(n).replace(/^CHF\s*/, '')

/** Lignes de prestations : description, quantité en gris, montant à droite */
export function LinesList({ lines, empty }: { lines: QuoteLine[]; empty: ReactNode }) {
  const shown = lines.filter((l) => l.description.trim() || l.unitPrice)
  if (!shown.length) return <p className="text-sm">{empty}</p>
  return (
    <ul className="divide-y divide-vert/5">
      {shown.map((l) => (
        <li key={l.id} className="flex items-baseline justify-between gap-3 py-1.5">
          <span className="min-w-0">
            <span className="font-medium">{l.description || 'Sans description'}</span>{' '}
            <span className="text-sm whitespace-nowrap text-encre/55">{lineQty(l)}</span>
          </span>
          <span className="shrink-0 tabular-nums">{formatAmount(l.quantity * l.unitPrice)}</span>
        </li>
      ))}
    </ul>
  )
}

/** Prix : détail (rabais, HT, TVA…) à gauche, total en grand à droite */
export function PriceBlock({ totals, label, details }: { totals: Totals; label: string; details?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0 space-y-0.5 text-sm text-encre/60">
        {totals.discount > 0 && <p>Rabais {formatCHF(totals.discount)}</p>}
        {totals.vatRate ? (
          <>
            <p>Total HT {formatCHF(totals.totalHT)}</p>
            <p>
              TVA {totals.vatRate} % {formatCHF(totals.totalVAT)}
            </p>
          </>
        ) : (
          <p>Sans TVA</p>
        )}
        {details}
      </div>
      <div className="shrink-0 text-right">
        <p className="text-[11px] font-semibold tracking-wider text-encre/50 uppercase">{label}</p>
        <p className="text-2xl font-bold whitespace-nowrap text-vert tabular-nums">{formatCHF(totals.total)}</p>
      </div>
    </div>
  )
}

export const contactChip = 'flex min-h-11 items-center gap-2 rounded-xl border border-vert/25 px-3 text-sm font-semibold text-vert'

/** Client : nom, adresse, boutons appel et e-mail */
export function ClientCard({ name, lines, phone, email }: { name: string; lines: string[]; phone?: string; email?: string }) {
  return (
    <div>
      <p className="text-lg leading-tight font-bold">{name}</p>
      {lines.length > 0 && <p className="text-sm text-encre/60">{lines.join(', ')}</p>}
      {(phone || email) && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
          {phone && (
            <a href={`tel:${phone.replace(/\s/g, '')}`} className={contactChip}>
              <Icon name="phone" size={18} /> {phone}
            </a>
          )}
          {email && (
            <a href={`mailto:${email}`} className={`${contactChip} min-w-0`}>
              <Icon name="mail" size={18} /> <span className="truncate">{email}</span>
            </a>
          )}
        </div>
      )}
    </div>
  )
}
