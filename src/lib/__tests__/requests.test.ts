import { describe, expect, it } from 'vitest'
import {
  allowedOrigins,
  isLinkPhotoPath,
  linkPhotoPath,
  linkPhotoPaths,
  parseRequest,
  PHOTO_LIMITS,
  photoProblem,
  requestMessage,
} from '../../../supabase/functions/_shared/requestRules.ts'

const site = {
  access_key: 'cle-web3forms',
  subject: 'Nouvelle demande de devis',
  from_name: 'Site',
  botcheck: '',
  Profil: 'Particulier',
  Prestation: 'Déménagement',
  Adresse_depart: 'Rue du Rhône 1, Genève',
  Adresse_arrivee: 'Lausanne',
  Etage_depart: '3',
  Meubles: 'Démontage au départ, Remontage à l’arrivée',
  Cartons_S: '',
  Nom: '  Mme Martin ',
  Telephone: '079 123 45 67',
  email: '',
  Date_souhaitee: '15.03.2027',
}

describe('demandes du site', () => {
  it('garde les champs utiles, retire les champs techniques et les vides', () => {
    const r = parseRequest(site)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.request).toMatchObject({ name: 'Mme Martin', phone: '079 123 45 67', email: '', desiredDate: '15.03.2027' })
    expect(Object.keys(r.request.data)).not.toContain('access_key')
    expect(Object.keys(r.request.data)).not.toContain('Cartons_S')
    expect(r.request.data.Meubles).toContain('Remontage')
  })

  it('accepte les cartons décrits librement (« Carton d’archives »)', () => {
    const r = parseRequest({ ...site, "Cartons_Carton d'archives A4": '12', 'Cartons_Carton standard': '30' })
    expect(r.ok && r.request.data["Cartons_Carton d'archives A4"]).toBe('12')
    expect(r.ok && r.request.data['Cartons_Carton standard']).toBe('30')
  })

  it('réunit les cases cochées envoyées en liste', () => {
    const r = parseRequest({ ...site, Meubles: ['Démontage au départ', 'Fourniture de cartons'] })
    expect(r.ok && r.request.data.Meubles).toBe('Démontage au départ, Fourniture de cartons')
  })

  it('robot (case cachée cochée) : ignoré sans erreur', () => {
    expect(parseRequest({ ...site, botcheck: 'on' })).toEqual({ ok: false, spam: true })
    expect(parseRequest({ ...site, botcheck: ['on'] })).toEqual({ ok: false, spam: true })
  })

  it('refuse sans nom, sans moyen de contact, ou trop long', () => {
    expect(parseRequest({ ...site, Nom: '' })).toMatchObject({ ok: false, error: 'Le nom est obligatoire' })
    expect(parseRequest({ ...site, Telephone: '' })).toMatchObject({ ok: false, error: /téléphone ou un e-mail/ })
    expect(parseRequest({ ...site, Telephone: '', email: 'pas-un-mail' })).toMatchObject({ ok: false, error: 'E-mail invalide' })
    expect(parseRequest({ ...site, Precisions: 'x'.repeat(3001) })).toMatchObject({ ok: false })
    // l'inventaire (liste d'objets en JSON) peut être plus long qu'un champ ordinaire
    expect(parseRequest({ ...site, Inventaire: 'x'.repeat(20000) })).toMatchObject({ ok: true })
    expect(parseRequest({ ...site, Inventaire: 'x'.repeat(30001) })).toMatchObject({ ok: false })
    expect(parseRequest({ ...site, '<script>': 'x' })).toMatchObject({ ok: false })
    expect(parseRequest('texte')).toMatchObject({ ok: false })
    expect(parseRequest(null)).toMatchObject({ ok: false })
  })

  it('notification courte, qui ouvre la demande', () => {
    const r = parseRequest(site)
    if (!r.ok) throw new Error('attendu')
    const m = requestMessage('abc', r.request)
    expect(m).toEqual({
      title: 'Nouvelle demande : Mme Martin',
      body: 'Déménagement · Rue du Rhône 1, Genève → Lausanne · le 15.03.2027',
      url: '#/demandes/abc',
      tag: 'demande-abc',
    })
  })

  it('origines du site par défaut, ou celles du secret', () => {
    expect(allowedOrigins(undefined)).toEqual(['https://ginier-co.ch', 'https://www.ginier-co.ch'])
    expect(allowedOrigins(' https://a.ch/, https://b.ch ')).toEqual(['https://a.ch', 'https://b.ch'])
  })
})

import { blankQuote, DEFAULT_SETTINGS } from '../../data/defaults'
import { dateFromForm, floorFromForm, matchClient, prefillQuote, requestSections, requestSummary, volumeFromForm, housingFromForm, requestOverview, floorLabel, elevatorLabel } from '../requests'
import type { Client, QuoteRequest } from '../../types'

const request = (data: Record<string, string>, extra: Partial<QuoteRequest> = {}): QuoteRequest => ({
  id: 'r1',
  createdAt: '2027-01-10T08:00:00Z',
  updatedAt: '2027-01-10T08:00:00Z',
  status: 'nouvelle',
  name: 'Mme Martin',
  phone: '+41 79 123 45 67',
  email: 'martin@example.ch',
  desiredDate: data.Date_souhaitee ?? '',
  data,
  quoteId: null,
  source: 'site',
  photos: [],
  ...extra,
})

describe('devis pré-rempli depuis une demande', () => {
  it('étages, dates et volume du formulaire', () => {
    expect(floorFromForm('Rez-de-chaussée')).toBe('rez')
    expect(floorFromForm('5e et +')).toBe('5+')
    expect(floorFromForm('2')).toBe('2')
    expect(floorFromForm('')).toBe('')
    expect(dateFromForm('15.03.2027')).toBe('2027-03-15')
    expect(dateFromForm('5/3/27')).toBe('2027-03-05')
    expect(dateFromForm('2027-03-15')).toBe('2027-03-15')
    expect(dateFromForm('31.02.2027')).toBe('')
    expect(dateFromForm('début mars')).toBe('')
    // le volume du devis n'est jamais la surface : seulement les m³ donnés par le client
    expect(volumeFromForm({ Nombre_pieces: '4.5', Surface_m2: '90' })).toBe('')
    expect(volumeFromForm({ Volume_m3: '30' })).toBe('30 m³')
    expect(volumeFromForm({ Volume_m3: '35,5 m3' })).toBe('35.5 m³')
    expect(volumeFromForm({ Volume_m3: 'environ 40' })).toBe('environ 40')
    expect(housingFromForm({ Type_logement: 'Appartement', Nombre_pieces: '4.5', Surface_m2: '90', Nombre_meubles: '20' })).toBe(
      'Appartement · 4.5 pièces · 90 m² · 20 meubles',
    )
    expect(housingFromForm({ Nombre_pieces: '8 et plus', Surface_m2: 'Plus de 300' })).toBe('8 pièces et plus · plus de 300 m²')
    expect(housingFromForm({ Surface_m2: 'environ 80' })).toBe('environ 80')
  })

  it('adresses en champs séparés (formulaire envoyé) : NPA, ville, pays', () => {
    const r = request({
      Adresse_depart: 'Rue du Rhône 1',
      NPA_depart: '1204',
      Ville_depart: 'Genève',
      Adresse_arrivee: 'Grand-Rue 3',
      NPA_arrivee: '74100',
      Ville_arrivee: 'Annemasse',
      Pays_arrivee: 'France',
    })
    const q = prefillQuote(blankQuote('q1', '', DEFAULT_SETTINGS), r)
    expect(q.origin).toMatchObject({ address: 'Rue du Rhône 1', zip: '1204', city: 'Genève', country: 'CH' })
    expect(q.destination).toMatchObject({ address: 'Grand-Rue 3', zip: '74100', city: 'Annemasse', country: 'FR' })
    expect(requestSummary(r)).toBe('Genève → Annemasse')
  })

  it('remplit adresses, accès, date et volume, sans rien mettre dans les remarques du client', () => {
    const r = request({
      Adresse_depart: 'Rue du Rhône 1, Genève',
      Etage_depart: 'Rez-de-chaussée',
      Ascenseur_depart: 'Aucun',
      Adresse_arrivee: 'Lausanne',
      Etage_arrivee: '5e et +',
      Ascenseur_arrivee: 'Grand (monte-charge)',
      Date_souhaitee: '15.03.2027',
      Nombre_pieces: '3',
      Precisions: 'Piano au 2e',
    })
    const q = prefillQuote(blankQuote('q1', '', DEFAULT_SETTINGS), r)
    expect(q.origin).toEqual({ address: 'Rue du Rhône 1, Genève', zip: '', city: '', country: 'CH', floor: 'rez', elevator: false })
    expect(q.destination).toEqual({ address: 'Lausanne', zip: '', city: '', country: 'CH', floor: '5+', elevator: true })
    expect(q.moveDate).toBe('2027-03-15')
    // 3 pièces indiquées, aucun volume en m³ : le volume reste à estimer
    expect(q.volume).toBe('')
    expect(q.source).toBe('site')
    expect(q.notes).not.toContain('Piano')
  })

  it('reprend l’inventaire du client dans le devis, sans l’afficher en « Autres informations »', () => {
    const r = request({ Inventaire: '[{"n":"Armoire","q":2,"l":"200","w":"60","h":"220","m":true}]' })
    const q = prefillQuote(blankQuote('q1', '', DEFAULT_SETTINGS), r)
    expect(q.inventory.map((i) => [i.name, i.quantity, i.dismantle])).toEqual([['Armoire', 2, true]])
    expect(requestSections(r).flatMap((x) => x.rows.map((row) => row.label))).not.toContain('Inventaire')
    expect(requestOverview(r).other).toEqual([])
  })

  it('retrouve le client par téléphone (formats différents) ou e-mail', () => {
    const c = (id: string, phone: string, email = ''): Client => ({ id, name: id, phone, email, address: '', zip: '', city: '', country: 'CH', notes: '', createdAt: '', updatedAt: '' })
    const r = request({})
    expect(matchClient([c('a', '022 000 00 00'), c('b', '079 123 45 67')], r)?.id).toBe('b')
    expect(matchClient([c('a', '', 'MARTIN@example.ch ')], r)?.id).toBe('a')
    expect(matchClient([c('a', '079 999 99 99', 'autre@example.ch')], r)).toBeNull()
  })

  it('sections lisibles : vides retirées, champs inconnus gardés', () => {
    const r = request({ Prestation: 'Débarras', Adresse_depart: 'Genève', Champ_nouveau: 'oui', Nom: 'x' })
    const s = requestSections(r)
    expect(s.map((x) => x.title)).toEqual(['Demande', 'Adresses et accès', 'Autres informations'])
    expect(s[2]?.rows).toEqual([{ label: 'Champ nouveau', value: 'oui' }])
    expect(requestSummary(r)).toBe('Débarras · Genève')
  })

  it('cartons de toutes tailles sous « Besoin de cartons »', () => {
    const r = request({ Besoin_cartons: 'Oui', Cartons_S: '10', Cartons_Penderie: '2', 'Cartons_Carton standard': '5' })
    const volume = requestSections(r).find((x) => x.title === 'Volume')
    expect(volume?.rows).toEqual([
      { label: 'Besoin de cartons', value: 'Oui' },
      { label: 'Cartons S', value: '10' },
      { label: 'Cartons Penderie', value: '2' },
      { label: 'Carton standard', value: '5' },
    ])
    expect(requestSections(r).map((x) => x.title)).not.toContain('Autres informations')
  })
})

import { linkMessage, linkUrl } from '../publicForm'

describe('formulaire envoyé par lien', () => {
  it('lien vers le formulaire public de l’app et message prêt à envoyer', () => {
    const url = linkUrl('ab'.repeat(32), 'https://devis.example.ch/')
    expect(url).toBe(`https://devis.example.ch/#/formulaire/${'ab'.repeat(32)}`)
    expect(linkMessage('Mme Lin', url, 'Ginier & Co')).toBe(
      `Bonjour Mme Lin,\n\nPour préparer votre devis Ginier & Co, merci de remplir ce court formulaire (adresses, accès, volume) :\n${url}\n\nMerci et à bientôt !`,
    )
    expect(linkMessage('', url, '')).toMatch(/^Bonjour,\n\nPour préparer votre devis, merci/)
  })
})

import { isPending, requestState } from '../requests'

describe('état d’une demande', () => {
  const base = { status: 'nouvelle' as const, quoteId: null, quote: null }
  it('nouvelle, brouillon (à traiter), traitée une fois envoyée, sans suite', () => {
    expect(requestState(base)).toBe('nouvelle')
    const draft = { status: 'devis' as const, quoteId: 'q', quote: { number: 'D-2027-001', status: 'brouillon' as const, sentAt: null } }
    expect(requestState(draft)).toBe('brouillon')
    expect(isPending(draft)).toBe(true)
    const sent = { ...draft, quote: { ...draft.quote, status: 'envoye' as const, sentAt: '2027-01-02T10:00:00Z' } }
    expect(requestState(sent)).toBe('traitee')
    expect(isPending(sent)).toBe(false)
    expect(requestState({ ...draft, status: 'sans_suite' as const })).toBe('sans_suite')
    const cancelled = { ...draft, quote: { ...draft.quote, status: 'annule' as const, sentAt: '2027-01-02T10:00:00Z' } }
    expect(requestState(cancelled)).toBe('annule')
    expect(isPending(cancelled)).toBe(true)
    expect(isPending({ ...base, status: 'sans_suite' as const })).toBe(false)
    // devis supprimé : de nouveau à traiter
    expect(requestState({ status: 'devis' as const, quoteId: null, quote: null })).toBe('nouvelle')
  })
})


import { completeClient, requestClientInfo } from '../requests'

describe('client tiré de la demande', () => {
  const now = new Date().toISOString()
  const r: QuoteRequest = {
    id: 'r', createdAt: now, updatedAt: now, status: 'nouvelle', name: 'Mme Martin', phone: '079 123 45 67', email: 'm@ex.ch',
    desiredDate: '', quoteId: null, source: 'lien', photos: [],
    data: { Adresse_depart: 'Rue A 1', NPA_depart: '1204', Ville_depart: 'Genève' },
  }
  it('nouvelle fiche : nom, contact et adresse de départ', () => {
    expect(requestClientInfo(r)).toEqual({ name: 'Mme Martin', phone: '079 123 45 67', email: 'm@ex.ch', address: 'Rue A 1', zip: '1204', city: 'Genève', country: 'CH' })
  })
  it('client connu : complète les champs vides sans rien écraser', () => {
    const c: Client = { id: 'c', name: 'Martin', phone: '0791234567', email: '', address: '', zip: '', city: '', country: 'CH', notes: '', createdAt: '', updatedAt: '' }
    expect(completeClient(c, requestClientInfo(r))).toMatchObject({ name: 'Martin', phone: '0791234567', email: 'm@ex.ch', address: 'Rue A 1', city: 'Genève' })
    const full = { ...c, email: 'a@b.ch', address: 'Autre 2', city: 'Lancy' }
    expect(completeClient(full, requestClientInfo(r))).toBe(full)
  })
})

describe('photos du formulaire par lien', () => {
  const link = '11111111-2222-3333-4444-555555555555'
  const photo = `${link}/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg`
  it('garde seulement les photos de ce lien, sans doublon, 8 au plus', () => {
    expect(isLinkPhotoPath(link, photo)).toBe(true)
    expect(isLinkPhotoPath(link, `autre/${photo.split('/')[1]}`)).toBe(false)
    expect(isLinkPhotoPath(link, `${link}/../x.jpg`)).toBe(false)
    expect(isLinkPhotoPath(link, `${link}/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.png`)).toBe(false)
    const many = Array.from({ length: 10 }, (_, i) => `${link}/aaaaaaaa-bbbb-cccc-dddd-${String(i).padStart(12, '0')}.jpg`)
    expect(linkPhotoPaths(link, [photo, photo, 'x', 3, ...many])).toHaveLength(PHOTO_LIMITS.count)
    expect(linkPhotoPaths(link, 'pas une liste')).toEqual([])
    expect(linkPhotoPath(link, 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')).toBe(photo)
  })
  it('accepte un JPEG, refuse le reste', () => {
    expect(photoProblem(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1]))).toBeNull()
    expect(photoProblem(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toMatch(/JPEG/)
    expect(photoProblem(new Uint8Array([]))).toMatch(/vide/)
    expect(photoProblem(new Uint8Array(PHOTO_LIMITS.bytes + 1).fill(0xff))).toMatch(/lourde/)
  })
})

describe('vue d’ensemble de la demande', () => {
  it('range départ, arrivée, logement, services et le reste', () => {
    const o = requestOverview(
      request({
        Prestation: 'Déménagement',
        Profil: 'Particulier',
        Date_souhaitee: '2027-03-12',
        Date_precision: 'plutôt le matin',
        Adresse_depart: 'Rue de Carouge 24',
        NPA_depart: '1205',
        Ville_depart: 'Genève',
        Etage_depart: '3',
        Ascenseur_depart: 'Petit (2–4 personnes)',
        Adresse_arrivee: 'Chemin des Vignes 8',
        NPA_arrivee: '1260',
        Ville_arrivee: 'Nyon',
        Etage_arrivee: 'Rez-de-chaussée',
        Ascenseur_arrivee: 'Aucun',
        Stationnement: 'Devant l’entrée',
        Type_logement: 'Appartement',
        Nombre_pieces: '4.5',
        Surface_m2: '90',
        Volume_m3: '35',
        Besoin_cartons: 'Oui',
        'Cartons_Carton standard': '15',
        Cartons_L: '5',
        Meubles: 'Démontage au départ, Remontage à l’arrivée',
        Precisions: 'Piano',
        Champ_inconnu: 'x',
      }),
    )
    expect(o.date).toBe('2027-03-12')
    expect(o.volume).toBe('35 m³')
    expect(o.departure).toEqual({ address: { address: 'Rue de Carouge 24', zip: '1205', city: 'Genève', country: 'CH' }, floor: '3e étage', elevator: 'Ascenseur petit (2–4 personnes)' })
    expect(o.arrival?.floor).toBe('Rez-de-chaussée')
    expect(o.arrival?.elevator).toBe('Sans ascenseur')
    expect(o.parking).toBe('Devant l’entrée')
    expect(o.housing).toEqual([
      { label: 'Logement', value: 'Appartement' },
      { label: 'Pièces', value: '4.5' },
      { label: 'Surface', value: '90 m²' },
    ])
    expect(o.cartons).toBe('15 × Carton standard · 5 × carton L')
    expect(o.services).toEqual(['Démontage au départ', 'Remontage à l’arrivée'])
    expect(o.other).toEqual([{ label: 'Champ inconnu', value: 'x' }])
  })
  it('date libre gardée telle quelle, pas d’arrivée si rien d’indiqué', () => {
    const o = requestOverview(request({ Date_souhaitee: 'fin mars', Adresse_depart: 'Rue A 1, 1200 Genève' }))
    expect(o.date).toBe('')
    expect(o.dateText).toBe('fin mars')
    expect(o.arrival).toBeNull()
    expect(o.departure?.address.address).toBeTruthy()
  })
  it('étages et ascenseurs lisibles', () => {
    expect(floorLabel('1')).toBe('1er étage')
    expect(floorLabel('5e et +')).toBe('5e étage et +')
    expect(floorLabel('')).toBe('')
    expect(elevatorLabel('Grand (monte-charge)')).toBe('Ascenseur grand (monte-charge)')
    expect(elevatorLabel('Non')).toBe('Sans ascenseur')
    expect(elevatorLabel('Oui')).toBe('Ascenseur')
  })
})
