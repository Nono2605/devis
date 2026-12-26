/**
 * Demandes du site : présentation lisible des champs du formulaire et pré-remplissage du devis.
 * Les noms de champs sont ceux de ginier-co.ch/devis.html ; un champ inconnu s'affiche quand même (« Autres »).
 */
import { INVENTORY_FIELD, inventoryFromForm } from './inventory'
import { countryCode, shortPlace, type PostalAddress } from './address'
import { cartonLines } from './lines'
import type { CartonSize, Client, Quote, QuoteRequest } from '../types'

/**
 * Où en est la demande, d'après son devis :
 * nouvelle (aucun devis), brouillon (devis pas encore envoyé) et annule (devis annulé, à refaire)
 * restent « à traiter » ; traitée dès que le devis est envoyé ; sans suite si on le décide.
 */
export type RequestState = 'nouvelle' | 'brouillon' | 'annule' | 'traitee' | 'sans_suite'

export const REQUEST_STATE: Record<RequestState, { label: string; tone: string }> = {
  nouvelle: { label: 'Nouvelle', tone: 'bg-terre text-white' },
  brouillon: { label: 'Devis en brouillon', tone: 'bg-amber-100 text-amber-900' },
  annule: { label: 'Devis annulé', tone: 'bg-red-100 text-red-800' },
  traitee: { label: 'Traitée · devis envoyé', tone: 'bg-vert/10 text-vert' },
  sans_suite: { label: 'Sans suite', tone: 'bg-encre/10 text-encre/60' },
}

export function requestState(r: Pick<QuoteRequest, 'status' | 'quoteId' | 'quote'>): RequestState {
  if (r.status === 'sans_suite') return 'sans_suite'
  const q = r.quoteId ? r.quote : null
  if (!q) return 'nouvelle'
  if (q.status === 'annule') return 'annule'
  return q.status === 'brouillon' && !q.sentAt ? 'brouillon' : 'traitee'
}

/** Nouvelle ou devis pas encore envoyé : dans « À traiter » */
export const isPending = (r: Pick<QuoteRequest, 'status' | 'quoteId' | 'quote'>) => {
  const st = requestState(r)
  return st === 'nouvelle' || st === 'brouillon' || st === 'annule'
}

export interface RequestSection {
  title: string
  fields: { key: string; label: string }[]
}

export const REQUEST_SECTIONS: RequestSection[] = [
  {
    title: 'Demande',
    fields: [
      { key: 'Prestation', label: 'Prestation' },
      { key: 'Profil', label: 'Client' },
      { key: 'Date_souhaitee', label: 'Date souhaitée' },
      { key: 'Date_precision', label: 'Précision sur la date' },
    ],
  },
  {
    title: 'Adresses et accès',
    fields: [
      { key: 'Adresse_depart', label: 'Départ' },
      { key: 'NPA_depart', label: 'NPA au départ' },
      { key: 'Ville_depart', label: 'Ville au départ' },
      { key: 'Pays_depart', label: 'Pays au départ' },
      { key: 'Etage_depart', label: 'Étage au départ' },
      { key: 'Ascenseur_depart', label: 'Ascenseur au départ' },
      { key: 'Adresse_arrivee', label: 'Arrivée' },
      { key: 'NPA_arrivee', label: 'NPA à l’arrivée' },
      { key: 'Ville_arrivee', label: 'Ville à l’arrivée' },
      { key: 'Pays_arrivee', label: 'Pays à l’arrivée' },
      { key: 'Etage_arrivee', label: 'Étage à l’arrivée' },
      { key: 'Ascenseur_arrivee', label: 'Ascenseur à l’arrivée' },
      { key: 'Stationnement', label: 'Stationnement du camion' },
    ],
  },
  {
    title: 'Volume',
    fields: [
      { key: 'Type_logement', label: 'Logement' },
      { key: 'Nombre_pieces', label: 'Pièces' },
      { key: 'Surface_m2', label: 'Surface (m²)' },
      { key: 'Volume_m3', label: 'Volume estimé (m³)' },
      { key: 'Nombre_meubles', label: 'Nombre de meubles' },
      { key: 'Descriptif_meubles', label: 'Meubles' },
      { key: 'Besoin_cartons', label: 'Besoin de cartons' },
    ],
  },
  {
    title: 'Services demandés',
    fields: [
      { key: 'Meubles', label: 'Meubles et cartons' },
      { key: 'Amenagement', label: 'Aménagement' },
    ],
  },
  { title: 'Précisions du client', fields: [{ key: 'Precisions', label: 'Précisions' }] },
]

/** Coordonnées et inventaire : déjà affichés à part */
const CONTACT_KEYS = ['Nom', 'Telephone', 'email', INVENTORY_FIELD]

export interface ShownSection {
  title: string
  rows: { label: string; value: string }[]
}

/** Sections à afficher (vides retirées) ; les champs non prévus vont dans « Autres informations ». */
export function requestSections(r: QuoteRequest): ShownSection[] {
  const known = new Set([...CONTACT_KEYS, ...REQUEST_SECTIONS.flatMap((s) => s.fields.map((f) => f.key))])
  // nombres de cartons par taille (« Cartons_XL ») : sous « Besoin de cartons », quelles que soient les tailles
  const cartons = Object.entries(r.data).filter(([k, v]) => k.startsWith('Cartons_') && v.trim())
  const shown: ShownSection[] = REQUEST_SECTIONS.map((s) => ({
    title: s.title,
    rows: s.fields.flatMap((f) => {
      const value = r.data[f.key]?.trim()
      const row = value ? [{ label: f.label, value }] : []
      if (f.key !== 'Besoin_cartons') return row
      return [
        ...row,
        ...cartons.map(([k, v]) => {
          const name = k.slice('Cartons_'.length).replace(/_/g, ' ')
          return { label: /carton/i.test(name) ? name : `Cartons ${name}`, value: v.trim() }
        }),
      ]
    }),
  }))
  const other = Object.entries(r.data)
    .filter(([k, v]) => !known.has(k) && !k.startsWith('Cartons_') && v.trim())
    .map(([k, v]) => ({ label: k.replace(/_/g, ' '), value: v.trim() }))
  if (other.length) shown.push({ title: 'Autres informations', rows: other })
  return shown.filter((s) => s.rows.length > 0)
}

/** Un lieu de la demande (départ ou arrivée), prêt à afficher */
export interface RequestPlace {
  address: PostalAddress
  /** « 3e étage », « Rez-de-chaussée » ; vide si non indiqué */
  floor: string
  /** « Sans ascenseur », « Ascenseur petit (2–4 personnes) » ; vide si non indiqué */
  elevator: string
}

/** Vue d'ensemble de la demande, pour la fiche : chaque champ connu à sa place, le reste dans « other » */
export interface RequestOverview {
  service: string
  profile: string
  /** date reconnue (yyyy-mm-dd) ou vide ; sinon le texte du client est dans dateText */
  date: string
  dateText: string
  datePrecision: string
  volume: string
  departure: RequestPlace | null
  arrival: RequestPlace | null
  parking: string
  /** cases « Logement et volume » */
  housing: { label: string; value: string }[]
  furnitureText: string
  cartons: string
  services: string[]
  notes: string
  other: { label: string; value: string }[]
}

/** « 3 » → « 3e étage », « 1 » → « 1er étage », « 5e et + » → « 5e étage et + », texte libre tel quel */
export function floorLabel(v: string | undefined): string {
  const s = (v ?? '').trim()
  if (!s) return ''
  if (/^\d+$/.test(s)) return s === '1' ? '1er étage' : `${s}e étage`
  if (/^5e et \+$/.test(s)) return '5e étage et +'
  return s
}

/** « Aucun » → « Sans ascenseur », « Petit (…) » → « Ascenseur petit (…) », texte libre tel quel */
export function elevatorLabel(v: string | undefined): string {
  const s = (v ?? '').trim()
  if (!s) return ''
  if (/^(aucun|non)\b/i.test(s)) return 'Sans ascenseur'
  if (/^(petit|grand)\b/i.test(s)) return `Ascenseur ${s.charAt(0).toLowerCase()}${s.slice(1)}`
  if (/^oui$/i.test(s)) return 'Ascenseur'
  return /ascenseur|monte/i.test(s) ? s : `Ascenseur : ${s}`
}

function placeOverview(d: Record<string, string>, side: 'depart' | 'arrivee'): RequestPlace | null {
  const address = placeFromForm(d, side)
  const floor = floorLabel(d[`Etage_${side}`])
  const elevator = elevatorLabel(d[`Ascenseur_${side}`])
  if (!address.address && !address.zip && !address.city && !floor && !elevator) return null
  return { address, floor, elevator }
}

const OVERVIEW_KEYS = [
  ...CONTACT_KEYS,
  'Prestation', 'Profil', 'Date_souhaitee', 'Date_precision', 'Volume_m3', 'Stationnement',
  ...['Adresse', 'NPA', 'Ville', 'Pays', 'Etage', 'Ascenseur'].flatMap((k) => [`${k}_depart`, `${k}_arrivee`]),
  'Type_logement', 'Nombre_pieces', 'Surface_m2', 'Nombre_meubles', 'Descriptif_meubles', 'Besoin_cartons',
  'Meubles', 'Amenagement', 'Precisions',
]

export function requestOverview(r: QuoteRequest): RequestOverview {
  const d = r.data
  const get = (k: string) => d[k]?.trim() ?? ''
  const rawDate = get('Date_souhaitee') || r.desiredDate.trim()
  const date = dateFromForm(rawDate)
  const rooms = get('Nombre_pieces')
  const surface = get('Surface_m2')
  const housing = [
    { label: 'Logement', value: get('Type_logement') },
    { label: 'Pièces', value: rooms },
    { label: 'Surface', value: /^\d+$/.test(surface) ? `${surface} m²` : surface },
    { label: 'Meubles', value: get('Nombre_meubles') },
  ].filter((x) => x.value)
  const cartonList = Object.entries(d)
    .filter(([k, v]) => k.startsWith('Cartons_') && v.trim())
    .map(([k, v]) => {
      const name = k.slice('Cartons_'.length).replace(/_/g, ' ')
      return `${v.trim()} × ${/carton/i.test(name) ? name : `carton ${name}`}`
    })
  const needs = get('Besoin_cartons')
  const cartons = cartonList.length ? cartonList.join(' · ') : needs && !/^non$/i.test(needs) ? needs : ''
  const split = (v: string) => v.split(/\s*,\s*/).filter(Boolean)
  const known = new Set(OVERVIEW_KEYS)
  return {
    service: get('Prestation'),
    profile: get('Profil'),
    date,
    dateText: date ? '' : rawDate,
    datePrecision: get('Date_precision'),
    volume: volumeFromForm(d),
    departure: placeOverview(d, 'depart'),
    arrival: placeOverview(d, 'arrivee'),
    parking: get('Stationnement'),
    housing,
    furnitureText: get('Descriptif_meubles'),
    cartons,
    services: [...split(get('Meubles')), ...split(get('Amenagement'))],
    notes: get('Precisions'),
    other: Object.entries(d)
      .filter(([k, v]) => !known.has(k) && !k.startsWith('Cartons_') && v.trim())
      .map(([k, v]) => ({ label: k.replace(/_/g, ' '), value: v.trim() })),
  }
}

/** Résumé d'une ligne pour la liste : prestation et trajet. */
export function requestSummary(r: QuoteRequest): string {
  const from = shortPlace(placeFromForm(r.data, 'depart'))
  const to = shortPlace(placeFromForm(r.data, 'arrivee'))
  const route = from && to ? `${from} → ${to}` : from || to || ''
  return [r.data.Prestation?.trim(), route].filter(Boolean).join(' · ')
}

/** « Rez-de-chaussée » → « rez », « 5e et + » → « 5+ », « 3 » → « 3 » ; vide sinon. */
export function floorFromForm(v: string | undefined): string {
  const s = (v ?? '').trim()
  if (!s) return ''
  if (/^rez/i.test(s)) return 'rez'
  const n = /^(\d+)/.exec(s)?.[1]
  if (!n) return s
  return /\+/.test(s) ? `${n}+` : n
}

/** Ascenseur, sauf « Aucun » ou champ vide. */
export function elevatorFromForm(v: string | undefined): boolean {
  const s = (v ?? '').trim()
  return !!s && !/^aucun/i.test(s) && !/^non/i.test(s)
}

/** Date saisie librement : 2027-03-15, 15.03.2027, 15/03/2027, 15-3-27 → « yyyy-mm-dd », sinon ''. */
export function dateFromForm(v: string | undefined): string {
  const s = (v ?? '').trim()
  let y: number, m: number, d: number
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
  const ch = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/.exec(s)
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])]
  else if (ch) [d, m, y] = [Number(ch[1]), Number(ch[2]), Number(ch[3])]
  else return ''
  if (y < 100) y += 2000
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return ''
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/**
 * Volume du devis (en m³) d'après la demande : seulement si le client l'a indiqué (« 30 » → « 30 m³ »).
 * Jamais la surface ni les pièces : le volume est estimé par l'entreprise (voir housingFromForm).
 */
export function volumeFromForm(data: Record<string, string>): string {
  const v = data.Volume_m3?.trim().replace(/\s+/g, ' ')
  if (!v) return ''
  const n = /^(\d+(?:[.,]\d+)?)\s*(m3|m³|mc)?$/i.exec(v)
  return n ? `${n[1]!.replace(',', '.')} m³` : v
}

/** Logement décrit par le client, pour estimer le volume : « Appartement · 4 pièces · 90 m² · environ 20 meubles » */
export function housingFromForm(data: Record<string, string>): string {
  const type = data.Type_logement?.trim()
  const furniture = data.Nombre_meubles?.trim()
  return [type, roomsAndSurface(data), furniture ? `${furniture} meubles` : ''].filter(Boolean).join(' · ')
}

/** « 4 pièces · 90 m² » */
function roomsAndSurface(data: Record<string, string>): string {
  const rooms = data.Nombre_pieces?.trim()
  const surface = data.Surface_m2?.trim()
  const roomsText = !rooms ? '' : /^\d+([.,]5)?$/.test(rooms) ? `${rooms} pièces` : /^\d+ et plus$/.test(rooms) ? rooms.replace(' et plus', ' pièces et plus') : rooms
  // « 90 » ou « Plus de 300 » (menu du formulaire) → m² ; texte libre (site) tel quel
  const surfaceText = !surface ? '' : /^(plus de )?\d+$/i.test(surface) ? `${surface.replace(/^Plus/, 'plus')} m²` : surface
  return [roomsText, surfaceText]
    .filter(Boolean)
    .join(' · ')
}

/** Adresse d'un formulaire : champs séparés (formulaire envoyé) ou adresse seule (site). */
export function placeFromForm(d: Record<string, string>, side: 'depart' | 'arrivee'): PostalAddress {
  return {
    address: d[`Adresse_${side}`]?.trim() ?? '',
    zip: d[`NPA_${side}`]?.trim() ?? '',
    city: d[`Ville_${side}`]?.trim() ?? '',
    country: countryCode(d[`Pays_${side}`]),
  }
}

/**
 * Remplit le devis à partir de la demande : adresses, étages, ascenseurs, date, volume, inventaire.
 * Les détails (meubles, précisions…) ne vont PAS dans les remarques du devis, qui sont imprimées
 * sur le PDF du client : ils restent visibles à côté, dans « Demande du client ».
 */
export function prefillQuote(q: Quote, r: QuoteRequest, cartons: CartonSize[] = []): Quote {
  const d = r.data
  return {
    ...q,
    source: 'site',
    origin: { ...placeFromForm(d, 'depart'), floor: floorFromForm(d.Etage_depart), elevator: elevatorFromForm(d.Ascenseur_depart) },
    destination: {
      ...placeFromForm(d, 'arrivee'),
      floor: floorFromForm(d.Etage_arrivee),
      elevator: elevatorFromForm(d.Ascenseur_arrivee),
    },
    // cartons demandés : une ligne par taille avec le nombre et le prix des Réglages
    lines: [...q.lines.filter((l) => l.description.trim() || l.unitPrice), ...cartonLines(d, cartons)],
    moveDate: dateFromForm(r.desiredDate || d.Date_souhaitee) || q.moveDate,
    volume: volumeFromForm(d) || q.volume,
    // inventaire des objets rempli par le client (facultatif)
    inventory: q.inventory.length ? q.inventory : inventoryFromForm(d),
  }
}

const phoneDigits = (p: string) => {
  const digits = p.replace(/\D/g, '')
  // 0041 79… / +41 79… / 079… → 79…
  return digits.replace(/^(00)?41/, '').replace(/^0/, '')
}

/** Client existant ayant le même téléphone (formats différents admis) ou le même e-mail. */
export function matchClient(clients: Client[], r: { phone: string; email: string }): Client | null {
  const phone = phoneDigits(r.phone)
  const email = r.email.trim().toLowerCase()
  return (
    clients.find((c) => (phone.length >= 6 && phoneDigits(c.phone) === phone) || (email && c.email.trim().toLowerCase() === email)) ??
    null
  )
}

/** Fiche client tirée de la demande : nom, téléphone, e-mail et adresse (celle du départ, où il habite) */
export function requestClientInfo(r: QuoteRequest): Pick<Client, 'name' | 'phone' | 'email' | 'address' | 'zip' | 'city' | 'country'> {
  const home = placeFromForm(r.data, 'depart')
  return {
    name: r.name.trim() || r.data.Nom?.trim() || '',
    phone: r.phone.trim(),
    email: r.email.trim(),
    ...(home.address || home.city ? home : { address: '', zip: '', city: '', country: 'CH' }),
  }
}

/** Client existant complété avec la demande : seuls les champs vides sont remplis (le même objet si rien ne change) */
export function completeClient(c: Client, info: ReturnType<typeof requestClientInfo>): Client {
  const next = { ...c }
  if (!c.name.trim() && info.name) next.name = info.name
  if (!c.phone.trim() && info.phone) next.phone = info.phone
  if (!c.email.trim() && info.email) next.email = info.email
  if (!c.address.trim() && !c.zip.trim() && !c.city.trim() && (info.address || info.city)) {
    next.address = info.address
    next.zip = info.zip
    next.city = info.city
    next.country = info.country
  }
  const changed = (['name', 'phone', 'email', 'address', 'zip', 'city', 'country'] as const).some((k) => next[k] !== c[k])
  return changed ? next : c
}

/** D'où vient la demande */
export function requestSource(r: QuoteRequest): string {
  return r.source === 'lien' ? 'Formulaire envoyé' : 'Site'
}
