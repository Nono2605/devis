import { DEFAULT_CARTONS, normalizeCartons } from '../lib/lines'
import { addDays, toISODate } from '../lib/format'
import { uid } from '../lib/id'
import type { Client, Employee, Place, Quote, QuoteLine, Settings } from '../types'

/**
 * Conditions types d'un déménagement (modèle modifiable dans Paramètres).
 * Aucun montant ni délai chiffré : le tarif horaire est celui des lignes du devis.
 * À faire relire avant usage.
 */
export const DEFAULT_CONDITIONS = [
  '• Ce devis est établi d’après les informations fournies (volume, accès, étages, ascenseur, distance de portage). Toute différence constatée le jour du déménagement peut entraîner un ajustement du prix.',
  '• Heures supplémentaires : le temps de travail qui dépasse celui prévu en raison d’éléments non annoncés (volume ou objets supplémentaires, accès difficile, attente, cartons non prêts) est facturé au tarif horaire indiqué dans ce devis.',
  '• Accès et stationnement : le client veille à ce que le camion puisse stationner près des lieux de chargement et de déchargement. Les autorisations de stationnement et les frais qui en découlent sont à sa charge, sauf mention contraire.',
  '• Emballage : sauf si l’emballage est compris dans ce devis, les cartons doivent être préparés, fermés et prêts au début du déménagement.',
  '• Objets de valeur : bijoux, argent, documents importants et objets personnels de valeur sont transportés par le client.',
  '• Objets lourds ou spéciaux (piano, coffre-fort, aquarium, œuvres d’art…) : ils ne sont compris que s’ils figurent dans ce devis.',
  '• Démontage et remontage des meubles : uniquement s’ils sont mentionnés dans ce devis.',
  '• Dommages : tout dommage doit être signalé à l’équipe à la fin du déménagement, puis confirmé par écrit dans les plus brefs délais.',
  '• Report ou annulation : merci de nous prévenir le plus tôt possible. Des frais peuvent être facturés en cas d’annulation tardive.',
  '• Le devis est valable jusqu’à la date indiquée. Le paiement s’effectue selon les modalités de la facture.',
  '• Droit suisse applicable.',
].join('\n')

/** Coordonnées et tarifs sont à compléter dans Paramètres. */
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
  conditions: DEFAULT_CONDITIONS,
  catalog: [],
  cartons: DEFAULT_CARTONS,
  autoReminder: { enabled: false },
  messages: {
    send:
      'Bonjour {client},\n\nVoici votre devis {numero} d’un montant de {total}, valable jusqu’au {validite}.\n\nN’hésitez pas à me contacter pour toute question.\n\nMeilleures salutations,\n{entreprise}',
    reminder:
      'Bonjour {client},\n\nJe me permets de revenir vers vous concernant le devis {numero} ({total}). Avez-vous pu en prendre connaissance ?\n\nMeilleures salutations,\n{entreprise}',
    invoice:
      'Bonjour {client},\n\nVeuillez trouver ci-joint la facture {numero} d’un montant de {total}, payable jusqu’au {echeance}. Le bulletin QR figure au bas de la facture.\n\nMerci pour votre confiance.\n\nMeilleures salutations,\n{entreprise}',
    paymentReminder:
      'Bonjour {client},\n\nSauf erreur de notre part, la facture {numero} de {total}, échue le {echeance}, n’a pas encore été réglée. Pourriez-vous procéder au paiement prochainement ? Si le paiement a déjà été effectué, merci de ne pas tenir compte de ce message.\n\nMeilleures salutations,\n{entreprise}',
  },
  bank: { iban: '', holder: '', street: '', buildingNumber: '', zip: '', city: '', country: 'CH' },
  paymentDays: 30,
  invoiceFooter: '',
  expenseCategories: [
    'Carburant',
    'Péages et parking',
    'Location de véhicule',
    'Cartons et matériel',
    'Entretien des véhicules',
    'Repas',
    'Déchetterie',
    'Autre',
  ],
  employees: [],
}

export function emptyLine(partial: Partial<QuoteLine> = {}): QuoteLine {
  return { id: uid(), description: '', quantity: 1, unit: '', unitPrice: 0, ...partial }
}

/** Valeurs initiales d'un nouveau devis (TVA par défaut, validité). */
export function quoteDefaults(settings: Settings, now = new Date()) {
  return {
    vatRate: settings.vat.enabled ? settings.vat.rate : null,
    validUntil: addDays(toISODate(now), settings.validityDays),
  }
}

export function blankQuote(id: string, number: string, settings: Settings): Quote {
  const iso = new Date().toISOString()
  return {
    id,
    number,
    status: 'brouillon',
    clientId: null,
    origin: blankPlace(),
    destination: blankPlace(),
    moveDate: '',
    moveTime: '',
    moveEndTime: '',
    volume: '',
    notes: '',
    lines: [emptyLine()],
    inventory: [],
    discount: 0,
    ...quoteDefaults(settings),
    source: 'manual',
    noReminder: false,
    autoReminder: false,
    createdAt: iso,
    updatedAt: iso,
  }
}

export function blankPlace(partial: Partial<Place> = {}): Place {
  return { address: '', zip: '', city: '', country: 'CH', floor: '', elevator: false, ...partial }
}

export function blankClient(partial: Partial<Client> = {}): Client {
  const iso = new Date().toISOString()
  return {
    id: uid(),
    name: '',
    phone: '',
    email: '',
    address: '',
    zip: '',
    city: '',
    country: 'CH',
    notes: '',
    createdAt: iso,
    updatedAt: iso,
    ...partial,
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
    autoReminder: { ...DEFAULT_SETTINGS.autoReminder, ...(p.autoReminder ?? {}) },
    bank: { ...DEFAULT_SETTINGS.bank, ...(p.bank ?? {}) },
    catalog: Array.isArray(p.catalog) ? p.catalog : [],
    cartons: normalizeCartons(p.cartons),
    expenseCategories:
      Array.isArray(p.expenseCategories) && p.expenseCategories.length
        ? p.expenseCategories.filter((c): c is string => typeof c === 'string')
        : DEFAULT_SETTINGS.expenseCategories,
    employees: Array.isArray(p.employees)
      ? p.employees
          .filter((e): e is Employee => !!e && typeof e === 'object' && typeof (e as Employee).id === 'string')
          .map((e) => ({
            id: e.id,
            name: String(e.name ?? ''),
            active: e.active !== false,
            ...(typeof e.phone === 'string' && e.phone.trim() ? { phone: e.phone } : {}),
            ...(typeof e.email === 'string' && e.email.trim() ? { email: e.email } : {}),
            ...(typeof e.role === 'string' && e.role.trim() ? { role: e.role } : {}),
            ...(typeof e.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.startDate) ? { startDate: e.startDate } : {}),
          }))
      : [],
  }
}
