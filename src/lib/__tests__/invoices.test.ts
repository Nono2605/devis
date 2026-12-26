import { describe, expect, it } from 'vitest'
import { SwissQRBill } from 'swissqrbill/svg'
import { isQRIBAN, isQRReferenceValid, isSCORReferenceValid } from 'swissqrbill/utils'
import { DEFAULT_SETTINGS } from '../../data/defaults'
import type { Invoice, Quote, Settings } from '../../types'
import {
  referenceDigits,
  creditNoteDraft,
  draftFromQuote,
  finalizeSnapshot,
  invoiceReference,
  invoicesCsv,
  invoiceState,
  issueProblems,
  invoiceClient,
  invoiceClientName,
  parseSwissAddress,
  qrBillData,
  normalizeSnapshot,
  qrDebtor,
} from '../invoices'
import { nextNumber } from '../numbering'

const QR_IBAN = 'CH44 3199 9123 0008 8901 2'
const IBAN = 'CH93 0076 2011 6238 5295 7'

const settings: Settings = {
  ...DEFAULT_SETTINGS,
  bank: { iban: IBAN, holder: 'Ginier & Co Sàrl', street: 'Rue Exemple', buildingNumber: '1', zip: '1200', city: 'Genève', country: 'CH' },
}

const quote: Quote = {
  id: 'q1',
  number: 'D-2026-007',
  status: 'accepte',
  clientId: 'c1',
  origin: { address: 'Rue A 1', zip: '1204', city: 'Genève', country: 'CH', floor: '', elevator: false },
  destination: { address: 'Rue B 2', zip: '1212', city: 'Lancy', country: 'CH', floor: '', elevator: false },
  moveDate: '2027-01-14',
  inventory: [],
  moveTime: '',
  moveEndTime: '',
  volume: '',
  notes: '',
  lines: [
    { id: 'l1', description: 'Déménageurs', quantity: 3.5, unit: 'h', unitPrice: 123.33 },
    { id: 'l2', description: '', quantity: 1, unit: '', unitPrice: 0 },
  ],
  discount: 0,
  vatRate: 8.1,
  validUntil: '',
  source: 'manual',
  noReminder: false,
  autoReminder: false,
  createdAt: '',
  updatedAt: '',
}
const client = { id: 'c1', name: 'Mme Dupont', phone: '', email: '', address: 'Rue de Test 12b, 1204 Genève', zip: '', city: '', country: 'CH', notes: '', createdAt: '', updatedAt: '' }

function issued(over: Partial<Invoice> = {}): Invoice {
  const snapshot = finalizeSnapshot(draftFromQuote(quote, client, settings), client, settings)
  return {
    id: 'i1',
    kind: 'invoice',
    number: 'F-2026-0001',
    quoteId: 'q1',
    clientId: 'c1',
    status: 'issued',
    issueDate: '2026-12-21',
    dueDate: '2027-01-20',
    paidAt: null,
    paymentMethod: null,
    snapshot,
    total: snapshot.totals.total,
    qrReference: invoiceReference('F-2026-0001', IBAN),
    creditNoteFor: null,
    createdAt: '',
    updatedAt: '',
    ...over,
  }
}

describe('références de paiement', () => {
  it('QR-IBAN → référence QR valide, comme en base', () => {
    expect(isQRIBAN(QR_IBAN.replace(/\s/g, ''))).toBe(true)
    expect(invoiceReference('21000000000313947143000901', QR_IBAN)).toBe('210000000003139471430009017')
    const ref = invoiceReference('F-2026-0001', QR_IBAN)
    expect(ref?.slice(0, 26)).toBe('00000000000000000020260001')
    expect(ref && isQRReferenceValid(ref)).toBe(true)
  })
  it('IBAN ordinaire → référence créancier RF valide', () => {
    expect(invoiceReference('539007547034', IBAN)).toBe('RF18539007547034')
    const ref = invoiceReference('F-2026-0123', IBAN)
    expect(ref).toMatch(/^RF\d{2}20260123$/)
    expect(ref && isSCORReferenceValid(ref)).toBe(true)
  })
  it('mois et année d\'émission puis numéro de facture', () => {
    expect(referenceDigits('F-2026-0002', '2026-12-21')).toBe('12260002')
    const ref = invoiceReference('F-2026-0002', IBAN, '2026-12-21')
    expect(ref).toMatch(/^RF\d{2}12260002$/)
    expect(ref && isSCORReferenceValid(ref)).toBe(true)
    const qr = invoiceReference('F-2026-0002', QR_IBAN, '2026-03-05')
    expect(qr?.slice(0, 26)).toBe('00000000000000000003260002')
    expect(qr && isQRReferenceValid(qr)).toBe(true)
    // facture de l'année précédente émise en janvier : l'année reste celle du numéro (référence unique)
    expect(referenceDigits('F-2026-0040', '2027-01-02')).toBe('01260040')
    // ancien calcul sans date
    expect(referenceDigits('F-2026-0002')).toBe('20260002')
  })
  it('sans IBAN : pas de référence', () => {
    expect(invoiceReference('F-2026-0001', '')).toBeNull()
  })
})

describe('adresse du débiteur', () => {
  it('reconnaît rue, numéro, NPA et localité', () => {
    expect(parseSwissAddress('Rue de Test 12b, 1204 Genève')).toEqual({ street: 'Rue de Test', buildingNumber: '12b', zip: '1204', city: 'Genève' })
    expect(parseSwissAddress('Chemin des Fleurs 3\nCH-1227 Carouge')).toEqual({ street: 'Chemin des Fleurs', buildingNumber: '3', zip: '1227', city: 'Carouge' })
    expect(parseSwissAddress('Avenue de France, 1202 Genève')).toEqual({ street: 'Avenue de France', buildingNumber: '', zip: '1202', city: 'Genève' })
  })
  it('null si incomplète', () => {
    expect(parseSwissAddress('Genève')).toBeNull()
    expect(parseSwissAddress('')).toBeNull()
  })
})

describe('brouillon et émission', () => {
  it('reprend le devis, sans lignes vides, totaux arrondis à 0.05', () => {
    const s = draftFromQuote(quote, client, settings)
    expect(s.lines).toHaveLength(1)
    expect(s.quoteNumber).toBe('D-2026-007')
    expect(s.subject).toBe('Déménagement du 14.01.2027 · Genève → Lancy')
    expect(Math.round(s.totals.total * 100) % 5).toBe(0)
    expect(s.totals.total).toBe(466.6) // 431.65 + TVA 34.95
  })
  it('signale ce qui manque avant l’émission', () => {
    const s = draftFromQuote(quote, client, settings)
    expect(issueProblems('invoice', s, settings)).toEqual([])
    const noBank = { ...settings, bank: { ...settings.bank, iban: 'CH00 1234', holder: '' } }
    expect(issueProblems('invoice', s, noBank)).toEqual([
      'IBAN invalide (Paramètres → Facturation).',
      'Titulaire du compte manquant (Paramètres → Facturation).',
    ])
    expect(issueProblems('credit_note', s, noBank)).toEqual([])
  })
  it('client facultatif : « Client de passage »', () => {
    const s = { ...draftFromQuote(quote, null, settings), client: invoiceClient(null) }
    expect(issueProblems('invoice', s, settings)).toEqual([])
    expect(invoiceClientName(s.client)).toBe('Client de passage')
    expect(qrBillData({ ...issued(), snapshot: s })?.debtor).toBeUndefined()
    expect(invoiceClientName(invoiceClient(client))).toBe(client.name)
  })
  it('avoir : reprend la facture et son numéro', () => {
    const c = creditNoteDraft(issued())
    expect(c.creditedNumber).toBe('F-2026-0001')
    expect(c.totals.total).toBe(issued().snapshot.totals.total)
  })
})

describe('états', () => {
  it('impayée, en retard, payée, annulée, avoir', () => {
    expect(invoiceState(issued(), '2027-01-20')).toBe('unpaid')
    expect(invoiceState(issued(), '2027-01-21')).toBe('overdue')
    expect(invoiceState(issued({ status: 'paid' }), '2027-02-01')).toBe('paid')
    expect(invoiceState(issued({ status: 'cancelled' }), '2027-02-01')).toBe('cancelled')
    expect(invoiceState(issued({ kind: 'credit_note' }), '2027-02-01')).toBe('credit')
    expect(invoiceState(issued({ status: 'draft' }), '2027-02-01')).toBe('draft')
  })
})

describe('bulletin QR', () => {
  it('produit des données acceptées par swissqrbill (débiteur reconnu)', () => {
    const d = qrBillData(issued())
    expect(d?.debtor?.zip).toBe('1204')
    expect(d?.reference).toMatch(/^RF/)
    expect(() => new SwissQRBill(d!, { language: 'FR' }).toString()).not.toThrow()
  })
  it('QR-IBAN avec référence QR', () => {
    const s2 = { ...settings, bank: { ...settings.bank, iban: QR_IBAN } }
    const snapshot = finalizeSnapshot(draftFromQuote(quote, client, s2), client, s2)
    const inv = issued({ snapshot, qrReference: invoiceReference('F-2026-0001', QR_IBAN) })
    expect(() => new SwissQRBill(qrBillData(inv)!, { language: 'FR' }).toString()).not.toThrow()
  })
  it('débiteur : adresse structurée, y compris à l’étranger', () => {
    const fr = { ...client, address: 'Rue de la Gare 5', zip: '74100', city: 'Annemasse', country: 'FR' }
    const s = finalizeSnapshot(draftFromQuote(quote, fr, settings), fr, settings)
    expect(s.client).toMatchObject({ address: 'Rue de la Gare 5', zip: '74100', city: 'Annemasse', country: 'FR' })
    const d = qrBillData(issued({ snapshot: s }))
    expect(d?.debtor).toMatchObject({ address: 'Rue de la Gare', buildingNumber: '5', zip: '74100', city: 'Annemasse', country: 'FR' })
    expect(() => new SwissQRBill(d!, { language: 'FR' }).toString()).not.toThrow()
  })
  it('débiteur : ancienne adresse sur une ligne, sinon aucun', () => {
    expect(qrDebtor({ name: 'A', phone: '', email: '', address: 'Rue X 3, 1205 Genève', zip: '', city: '', country: 'CH' })).toMatchObject({
      street: 'Rue X',
      zip: '1205',
      country: 'CH',
    })
    expect(qrDebtor({ name: 'A', phone: '', email: '', address: 'Rue X 3', zip: '', city: 'Genève', country: 'CH' })).toBeNull()
  })
  it('instantané ancien sans NPA ni ville : complété', () => {
    expect(normalizeSnapshot({ client: { name: 'A', address: 'Rue 1', phone: '', email: '' } }).client).toMatchObject({ zip: '', city: '', country: 'CH' })
  })
  it('pas de bulletin pour un avoir', () => {
    expect(qrBillData(issued({ kind: 'credit_note' }))).toBeNull()
  })
})

describe('export CSV', () => {
  it('filtre la période, avoirs en négatif, séparateur ;', () => {
    const csv = invoicesCsv(
      [
        issued(),
        issued({ id: 'a1', kind: 'credit_note', number: 'A-2026-0001', issueDate: '2026-12-22', qrReference: null }),
        issued({ id: 'x', number: 'F-2025-0009', issueDate: '2025-12-01' }),
        issued({ id: 'd', status: 'draft', number: null }),
        issued({ id: 'p', number: 'F-2026-0002', issueDate: '2026-12-23', status: 'paid', paidAt: '2026-12-23', paymentMethod: 'twint' }),
      ],
      '2026-01-01',
      '2026-12-31',
    )
    const lines = csv.replace('\uFEFF', '').trim().split('\r\n')
    expect(lines).toHaveLength(4)
    expect(lines[0]).toBe('Numéro;Type;Date;Échéance;Client;HT;TVA;TTC;Statut;Date de paiement;Moyen de paiement;Devis;Référence')
    expect(lines[1]).toContain('F-2026-0001;Facture;21.12.2026;20.01.2027;Mme Dupont;431.65;34.95;466.60;Impayée;')
    expect(lines[2]).toContain('A-2026-0001;Avoir;22.12.2026;')
    expect(lines[2]).toContain(';-431.65;-34.95;-466.60;Émis;')
    expect(lines.find((l) => l.startsWith('F-2026-0002'))).toContain(';Payée;23.12.2026;TWINT;')
  })
})

describe('numérotation locale', () => {
  it('F-AAAA-0001, sans trou, par année', () => {
    expect(nextNumber('F', 4, 2026, [])).toBe('F-2026-0001')
    expect(nextNumber('F', 4, 2026, ['F-2026-0001', null, 'F-2025-0042', 'A-2026-0007'])).toBe('F-2026-0002')
    expect(nextNumber('A', 4, 2026, ['A-2026-0007'])).toBe('A-2026-0008')
  })
})

describe('impayées (accueil)', () => {
  it('compte les émises non payées et celles en retard', async () => {
    const { unpaidStats } = await import('../invoices')
    const a = issued()
    const list = [a, issued({ id: 'b', dueDate: '2026-12-01' }), issued({ id: 'c', status: 'paid' }), issued({ id: 'd', status: 'draft' }), issued({ id: 'e', kind: 'credit_note' })]
    expect(unpaidStats(list, '2026-12-21')).toEqual({ count: 2, total: 933.2, overdue: 1 })
  })
})

describe('encaissé sur une période (accueil)', () => {
  it('factures payées dans la période, avoirs exclus', async () => {
    const { paidInPeriod } = await import('../invoices')
    const one = issued()
    const list = [
      issued({ id: 'p1', status: 'paid', paidAt: '2026-12-05' }),
      issued({ id: 'p2', status: 'paid', paidAt: '2026-11-30' }),
      issued({ id: 'u' }),
      issued({ id: 'c', kind: 'credit_note' }),
    ]
    expect(paidInPeriod(list, '2026-12-01', '2026-12-31')).toEqual({ count: 1, total: one.snapshot.totals.total })
  })
})
