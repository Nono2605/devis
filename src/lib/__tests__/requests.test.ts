import { describe, expect, it } from 'vitest'
import { allowedOrigins, parseRequest, requestMessage } from '../../../supabase/functions/_shared/requestRules.ts'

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
