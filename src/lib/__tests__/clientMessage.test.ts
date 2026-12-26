import { describe, expect, it } from 'vitest'
import { cleanMessage, foundSummary, parseClientMessage } from '../clientMessage'

const TODAY = '2026-12-26'

describe('lecture d’un message de client', () => {
  it('message WhatsApp complet', () => {
    const msg = `[26.12.26, 14:03:12] Marie Dupont: Bonjour, je souhaiterais un devis pour un déménagement le 15 mars à 8h.
[26.12.26, 14:03:40] Marie Dupont: Départ : Rue de Lausanne 12, 1201 Genève, 3e étage sans ascenseur.
Arrivée : Chemin des Vignes 4, 1225 Chêne-Bourg, rez.
C'est un 3.5 pièces d'environ 80 m2.
- 1 canapé d'angle
- 2 lits 160x200
- une armoire 200x60x220 à démonter
- 6 chaises
- un piano droit (fragile)
- environ 30 cartons
Mon numéro : 079 123 45 67, marie.dupont@example.ch`
    const p = parseClientMessage(msg, TODAY)
    expect(p.name).toBe('Marie Dupont')
    expect(p.phone).toBe('079 123 45 67')
    expect(p.email).toBe('marie.dupont@example.ch')
    expect(p.date).toBe('2027-03-15')
    expect(p.time).toBe('08:00')
    expect(p.origin).toEqual({ address: 'Rue de Lausanne 12', zip: '1201', city: 'Genève', floor: '3', elevator: false })
    expect(p.destination).toEqual({ address: 'Chemin des Vignes 4', zip: '1225', city: 'Chêne-Bourg', floor: 'rez', elevator: null })
    expect(p.rooms).toBe('3.5')
    expect(p.surface).toBe('80')
    expect(p.items.map((i) => [i.name, i.quantity, i.length, i.width, i.height, i.fragile, i.dismantle])).toEqual([
      ['Canapé d\'angle', 1, '', '', '', false, false],
      ['Lits', 2, '160', '200', '', false, false],
      ['Armoire', 1, '200', '60', '220', false, true],
      ['Chaises', 6, '', '', '', false, false],
      ['Piano droit', 1, '', '', '', true, false],
      ['Cartons', 30, '', '', '', false, false],
    ])
  })

  it('message en une phrase, ordre inversé et mots-clés', () => {
    const p = parseClientMessage(
      "Salut, on va au 12 avenue de France, 1202 Genève (ascenseur) et on quitte notre appart Route de Chêne 30, 1208 Genève au 2ème étage. J'ai une armoire et un canapé. Ce serait pour le 03.02.2027. Merci, Paul",
      TODAY,
    )
    expect(p.destination).toMatchObject({ address: 'Avenue de France 12', zip: '1202', city: 'Genève', elevator: true })
    expect(p.origin).toMatchObject({ address: 'Route de Chêne 30', zip: '1208', city: 'Genève', floor: '2' })
    expect(p.date).toBe('2027-02-03')
    expect(p.items.map((i) => i.name)).toEqual(['Armoire', 'Canapé'])
  })

  it('villes seules, dimensions en mètres, quantité écrite après', () => {
    const p = parseClientMessage('Bonjour, déménagement de Genève à Lausanne fin janvier. Table 1.80 x 0.90, chaises x4, frigo. 0041 79 555 12 34', TODAY)
    expect(p.origin).toMatchObject({ address: '', city: 'Genève' })
    expect(p.destination).toMatchObject({ address: '', city: 'Lausanne' })
    expect(p.phone).toBe('0041 79 555 12 34')
    expect(p.date).toBe('')
    expect(p.items.map((i) => [i.name, i.quantity, i.length, i.width])).toEqual([
      ['Table', 1, '180', '90'],
      ['Chaises', 4, '', ''],
      ['Frigo', 1, '', ''],
    ])
  })

  it('date déjà passée cette année : l’année suivante ; ancienne date écrite : ignorée', () => {
    expect(parseClientMessage('le 2 janvier', TODAY).date).toBe('2027-01-02')
    expect(parseClientMessage('le 28 décembre', TODAY).date).toBe('2026-12-28')
    expect(parseClientMessage('déménagé le 03.05.2025', TODAY).date).toBe('')
    expect(parseClientMessage('3.5 pièces, 2.5 m3', TODAY).date).toBe('')
  })

  it('capture d’écran lue : heures d’envoi retirées, signature', () => {
    const { text } = cleanMessage('Bonjour je déménage 14:03 ✓✓\n14:05\nMerci')
    expect(text).toBe('Bonjour je déménage\nMerci')
    expect(parseClientMessage('Bonjour, devis svp\nCordialement\nJean Muller', TODAY).name).toBe('Jean Muller')
    expect(parseClientMessage('Bonjour, je m\'appelle Sophie Rochat, 078 900 11 22', TODAY).name).toBe('Sophie Rochat')
  })

  it('rien de reconnaissable : tout vide', () => {
    const p = parseClientMessage('Bonjour, vous êtes disponibles ?', TODAY)
    expect(foundSummary(p)).toEqual([])
  })
})

describe('remplissage du devis', () => {
  it('ne remplit que les champs vides et ajoute les objets', async () => {
    const { blankQuote, DEFAULT_SETTINGS } = await import('../../data/defaults')
    const { applyToQuote } = await import('../clientMessage')
    const base = blankQuote('q1', 'D-1', DEFAULT_SETTINGS)
    const q = { ...base, moveDate: '2027-01-10', origin: { ...base.origin, address: 'Rue déjà saisie 1', city: 'Genève' } }
    const p = parseClientMessage('Départ rue de Carouge 5, 1205 Genève 2e étage avec ascenseur, arrivée 1290 Versoix. Le 3 février. 4.5 pièces. 2 armoires', TODAY)
    const r = applyToQuote(q, p)
    expect(r.origin.address).toBe('Rue déjà saisie 1')
    expect(r.origin.floor).toBe('2')
    expect(r.origin.elevator).toBe(base.origin.elevator)
    expect(r.destination).toMatchObject({ address: '', zip: '1290', city: 'Versoix' })
    expect(r.moveDate).toBe('2027-01-10')
    expect(r.volume).toBe('4.5 pièces')
    expect(r.inventory.map((i) => [i.name, i.quantity])).toEqual([['Armoires', 2]])
  })
})
