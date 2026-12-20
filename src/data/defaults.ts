import { addDays, toISODate } from '../lib/format'
import { uid } from '../lib/id'
import type { Quote, QuoteLine, Settings } from '../types'

/** Coordonnées, tarifs et conditions sont à compléter dans Paramètres. */
export const DEFAULT_SETTINGS: Settings = {
  company: {
    name: 'Ginier & Co Sàrl',
    address: '',
    phone: '',
    email: '',
    website: 'ginier-co.ch',
    ide: '',
  },
  logo: '',
  vat: { enabled: false, rate: 8.1 },
  validityDays: 30,
  reminderDays: 5,
  conditions: '',
  catalog: [],
  messages: {
    send:
      'Bonjour {client},\n\nVoici votre devis {numero} d’un montant de {total}, valable jusqu’au {validite}.\n\nN’hésitez pas à me contacter pour toute question.\n\nMeilleures salutations,\n{entreprise}',
    reminder:
      'Bonjour {client},\n\nJe me permets de revenir vers vous concernant le devis {numero} ({total}). Avez-vous pu en prendre connaissance ?\n\nMeilleures salutations,\n{entreprise}',
  },
}

export function emptyLine(partial: Partial<QuoteLine> = {}): QuoteLine {
  return { id: uid(), description: '', quantity: 1, unit: '', unitPrice: 0, ...partial }
}

export function newQuote(number: string, settings: Settings): Quote {
  const now = new Date()
  const iso = now.toISOString()
  return {
    id: uid(),
    number,
    status: 'brouillon',
    client: { name: '', phone: '', email: '', address: '' },
    origin: { address: '', floor: '', elevator: false },
    destination: { address: '', floor: '', elevator: false },
    moveDate: '',
    volume: '',
    notes: '',
    lines: [emptyLine()],
    discount: 0,
    vatRate: settings.vat.enabled ? settings.vat.rate : null,
    validUntil: addDays(toISODate(now), settings.validityDays),
    events: [{ id: uid(), type: 'created', at: iso }],
    createdAt: iso,
    updatedAt: iso,
  }
}

/** Complète un objet partiel (import, ancienne version) avec les valeurs par défaut. */
export function mergeSettings(partial: unknown): Settings {
  const p = (partial && typeof partial === 'object' ? partial : {}) as Partial<Settings>
  return {
    ...DEFAULT_SETTINGS,
    ...p,
    company: { ...DEFAULT_SETTINGS.company, ...(p.company ?? {}) },
    vat: { ...DEFAULT_SETTINGS.vat, ...(p.vat ?? {}) },
    messages: { ...DEFAULT_SETTINGS.messages, ...(p.messages ?? {}) },
    catalog: Array.isArray(p.catalog) ? p.catalog : [],
  }
}
