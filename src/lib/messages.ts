import { formatCHF, formatDate } from './format'
import { computeTotals } from './totals'
import type { Client, Quote, Settings } from '../types'

export const MESSAGE_VARIABLES: { key: string; label: string }[] = [
  { key: 'client', label: 'Nom du client' },
  { key: 'numero', label: 'N° du devis' },
  { key: 'total', label: 'Montant total' },
  { key: 'validite', label: 'Date de validité' },
  { key: 'date_demenagement', label: 'Date du déménagement' },
  { key: 'entreprise', label: "Nom de l'entreprise" },
]

/** Remplace {variable} ; les variables inconnues sont laissées telles quelles. */
export function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{([a-z_]+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? (vars[key] ?? '') : match,
  )
}

export function quoteVariables(quote: Quote, client: Client | null, settings: Settings): Record<string, string> {
  const totals = computeTotals(quote.lines, quote.discount, quote.vatRate)
  return {
    client: (client?.name ?? '').trim(),
    numero: quote.number,
    total: formatCHF(totals.total),
    validite: formatDate(quote.validUntil),
    date_demenagement: formatDate(quote.moveDate),
    entreprise: settings.company.name,
  }
}
