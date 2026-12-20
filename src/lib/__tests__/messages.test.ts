import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, newQuote } from '../../data/defaults'
import { fillTemplate, quoteVariables } from '../messages'
import { nextQuoteNumber } from '../numbering'
import { needsReminder } from '../reminders'

describe('fillTemplate', () => {
  it('remplace les variables connues et garde les inconnues', () => {
    expect(fillTemplate('Bonjour {client}, devis {numero} {inconnue}', { client: 'Mme Dupont', numero: 'D-2027-001' })).toBe(
      'Bonjour Mme Dupont, devis D-2027-001 {inconnue}',
    )
  })

  it('remplace plusieurs occurrences', () => {
    expect(fillTemplate('{a}-{a}', { a: 'x' })).toBe('x-x')
  })

  it('variables d’un devis', () => {
    const q = newQuote('D-2027-004', DEFAULT_SETTINGS)
    q.client.name = '  Jean Martin '
    q.lines = [{ id: '1', description: 'Forfait', quantity: 1, unit: '', unitPrice: 1234.52 }]
    q.validUntil = '2027-02-01'
    const v = quoteVariables(q, DEFAULT_SETTINGS)
    expect(v.client).toBe('Jean Martin')
    expect(v.total).toBe("CHF 1'234.50")
    expect(v.validite).toBe('01.02.2027')
    expect(v.numero).toBe('D-2027-004')
  })
})

describe('nextQuoteNumber', () => {
  it('incrémente dans l’année et repart à 1 la nouvelle année', () => {
    expect(nextQuoteNumber(2027, [])).toBe('D-2027-001')
    expect(nextQuoteNumber(2027, ['D-2027-001', 'D-2027-009', 'D-2026-120'])).toBe('D-2027-010')
    expect(nextQuoteNumber(2028, ['D-2027-150'])).toBe('D-2028-001')
    expect(nextQuoteNumber(2027, ['D-2027-999'])).toBe('D-2027-1000')
  })
})

describe('needsReminder', () => {
  const base = newQuote('D-2027-001', DEFAULT_SETTINGS)
  const sent = {
    ...base,
    status: 'envoye' as const,
    sentAt: '2027-01-01T10:00:00Z',
    events: [...base.events, { id: 'e', type: 'sent' as const, at: '2027-01-01T10:00:00Z' }],
  }
  it('après N jours sans réponse', () => {
    expect(needsReminder(sent, 5, new Date('2027-01-05T10:00:00Z'))).toBe(false)
    expect(needsReminder(sent, 5, new Date('2027-01-06T10:00:00Z'))).toBe(true)
  })
  it('compte depuis la dernière relance', () => {
    const relance = {
      ...sent,
      status: 'relance' as const,
      events: [...sent.events, { id: 'r', type: 'reminder' as const, at: '2027-01-06T10:00:00Z' }],
    }
    expect(needsReminder(relance, 5, new Date('2027-01-08T10:00:00Z'))).toBe(false)
  })
  it('jamais pour un brouillon ou un devis accepté', () => {
    expect(needsReminder(base, 0)).toBe(false)
    expect(needsReminder({ ...sent, status: 'accepte' }, 0)).toBe(false)
  })
})
