/**
 * Règles des factures (pures, testées) : contenu d'un brouillon, contrôles avant émission,
 * référence de paiement, données du bulletin QR, états, export CSV.
 */
import { postal, shortPlace } from './address'
import type { Data as QrData } from 'swissqrbill/types'
import { isIBANValid } from 'swissqrbill/utils'
import { addDays, formatCHF, formatDate } from './format'
import { computeTotals } from './totals'
import { paymentMethodLabel, type Client, type Invoice, type InvoiceClient, type InvoiceSnapshot, type Quote, type Settings } from '../types'
import { uid } from './id'

export const cleanIban = (iban: string) => iban.replace(/\s+/g, '').toUpperCase()

/** Libellé du document */
export function invoiceTitle(inv: Pick<Invoice, 'kind'>): string {
  return inv.kind === 'credit_note' ? 'Avoir' : 'Facture'
}

/**
 * Chiffres de la référence : mois et année d'émission, puis numéro de la facture.
 * F-2026-0002 émise en décembre 2026 → « 12260002 » (12/26, facture 0002).
 * L'année vient du numéro (unique avec la séquence) ; sans date, on garde année + séquence.
 */
export function referenceDigits(number: string, issueDate?: string | null): string {
  const m = /^[A-Z]-(\d{4})-(\d+)$/.exec(number)
  const month = issueDate?.slice(5, 7)
  if (m?.[1] && m[2] && month && /^\d{2}$/.test(month)) return `${month}${m[1].slice(2)}${m[2]}`
  return number.replace(/\D/g, '')
}

/**
 * Référence de paiement à partir du numéro et de la date d'émission (voir referenceDigits).
 * Même calcul qu'en base (public.invoice_reference) :
 *  - QR-IBAN → référence QR (27 chiffres, contrôle modulo 10 récursif) ;
 *  - IBAN ordinaire → référence créancier ISO 11649 « RF » + 2 chiffres de contrôle + chiffres
 *    (les 2 chiffres après RF sont obligatoires : ils permettent à la banque de détecter une faute de frappe) ;
 *  - pas d'IBAN → pas de référence.
 */
export function invoiceReference(number: string, iban: string, issueDate?: string | null): string | null {
  const digits = referenceDigits(number, issueDate)
  const account = cleanIban(iban)
  if (!digits || !account) return null
  if (/^(CH|LI)\d{2}3[01]\d{3}/.test(account)) {
    const body = digits.padStart(26, '0')
    const table = [0, 9, 4, 6, 8, 2, 7, 1, 3, 5]
    let carry = 0
    for (const ch of body) carry = table[(carry + Number(ch)) % 10] ?? 0
    return body + String((10 - carry) % 10)
  }
  const check = 98 - Number(BigInt(`${digits}271500`) % 97n)
  return `RF${String(check).padStart(2, '0')}${digits}`
}

/** Adresse libre → rue, numéro, NPA, localité (pour le bulletin QR). null si non reconnue. */
export function parseSwissAddress(
  text: string,
): { street: string; buildingNumber: string; zip: string; city: string } | null {
  const parts = text
    .split(/[\n,]+/)
    .map((p) => p.trim())
    .filter(Boolean)
  const zipIdx = parts.findIndex((p) => /^(?:CH-)?\d{4}\s+\S/.test(p))
  if (zipIdx < 1) return null
  const m = /^(?:CH-)?(\d{4})\s+(.+)$/.exec(parts[zipIdx] ?? '')
  const streetLine = parts[zipIdx - 1] ?? ''
  if (!m?.[1] || !m[2] || !streetLine) return null
  const s = /^(.*?\D)\s+(\d+\s?[a-zA-Z]?)$/.exec(streetLine)
  return {
    street: (s?.[1] ?? streetLine).trim(),
    buildingNumber: (s?.[2] ?? '').replace(/\s/g, ''),
    zip: m[1],
    city: m[2].trim(),
  }
}

/** Nom affiché quand la facture n'a pas de client (vente sans fiche) */
export const WALK_IN_CLIENT = 'Client de passage'

/** Nom du client de la facture, ou « Client de passage » */
export function invoiceClientName(c: Pick<InvoiceClient, 'name'>): string {
  return c.name.trim() || WALK_IN_CLIENT
}

export function invoiceClient(client: Client | null): InvoiceClient {
  return {
    name: client?.name ?? '',
    ...postal(client),
    phone: client?.phone ?? '',
    email: client?.email ?? '',
  }
}

/** Débiteur du bulletin QR : champs structurés, sinon adresse libre (anciennes fiches). */
export function qrDebtor(
  c: InvoiceClient,
): { street: string; buildingNumber: string; zip: string; city: string; country: string } | null {
  const p = postal(c)
  if (p.zip.trim() && p.city.trim() && p.address.trim()) {
    const street = p.address.trim().split(/\n/)[0]?.trim() ?? ''
    const s = /^(.*?\D)\s+(\d+\s?[a-zA-Z]?)$/.exec(street)
    return {
      street: (s?.[1] ?? street).trim(),
      buildingNumber: (s?.[2] ?? '').replace(/\s/g, ''),
      zip: p.zip.trim(),
      city: p.city.trim(),
      country: p.country,
    }
  }
  const parsed = parseSwissAddress(p.address)
  return parsed ? { ...parsed, country: 'CH' } : null
}

/** Snapshot lu en base ou dans un fichier : complète les champs manquants. */
export function normalizeSnapshot(raw: unknown): InvoiceSnapshot {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<InvoiceSnapshot>
  const s: Omit<InvoiceSnapshot, 'totals'> = {
    subject: r.subject ?? '',
    lines: Array.isArray(r.lines) ? r.lines.map((l) => ({ ...l, quantity: Number(l.quantity) || 0, unitPrice: Number(l.unitPrice) || 0 })) : [],
    discount: Number(r.discount) || 0,
    vatRate: r.vatRate === null || r.vatRate === undefined ? null : Number(r.vatRate),
    notes: r.notes ?? '',
    client: { name: '', phone: '', email: '', ...(r.client ?? {}), ...postal(r.client) },
    company: { name: '', address: '', phone: '', email: '', website: '', ide: '', ...(r.company ?? {}) },
    bank: { iban: '', holder: '', street: '', buildingNumber: '', zip: '', city: '', country: 'CH', ...(r.bank ?? {}) },
    footer: r.footer ?? '',
    quoteNumber: r.quoteNumber ?? null,
    creditedNumber: r.creditedNumber ?? null,
  }
  // les totaux enregistrés font foi (facture émise) ; sinon on les calcule
  return r.totals ? { ...s, totals: r.totals } : withTotals(s)
}

function withTotals(s: Omit<InvoiceSnapshot, 'totals'>): InvoiceSnapshot {
  return { ...s, totals: computeTotals(s.lines, s.discount, s.vatRate) }
}

/** Recalcule les totaux après une modification du brouillon. */
export function recompute(s: InvoiceSnapshot): InvoiceSnapshot {
  return withTotals(s)
}

function copyLines(lines: InvoiceSnapshot['lines']) {
  return lines.filter((l) => l.description.trim() || l.unitPrice).map((l) => ({ ...l, id: uid() }))
}

/** Brouillon pré-rempli depuis un devis accepté (lignes modifiables : heures réelles…). */
export function draftFromQuote(quote: Quote, client: Client | null, settings: Settings): InvoiceSnapshot {
  const route = [shortPlace(quote.origin), shortPlace(quote.destination)].filter(Boolean).join(' → ')
  const subject = ['Déménagement', quote.moveDate ? `du ${formatDate(quote.moveDate)}` : '', route ? `· ${route}` : '']
    .filter(Boolean)
    .join(' ')
  return withTotals({
    subject,
    lines: copyLines(quote.lines),
    discount: quote.discount,
    vatRate: quote.vatRate,
    notes: '',
    client: invoiceClient(client),
    company: settings.company,
    bank: settings.bank,
    footer: settings.invoiceFooter,
    quoteNumber: quote.number,
    creditedNumber: null,
  })
}

/** Facture vierge (sans devis). */
export function blankDraft(client: Client | null, settings: Settings): InvoiceSnapshot {
  return withTotals({
    subject: '',
    lines: [{ id: uid(), description: '', quantity: 1, unit: '', unitPrice: 0 }],
    discount: 0,
    vatRate: settings.vat.enabled ? settings.vat.rate : null,
    notes: '',
    client: invoiceClient(client),
    company: settings.company,
    bank: settings.bank,
    footer: settings.invoiceFooter,
    quoteNumber: null,
    creditedNumber: null,
  })
}

/** Avoir : reprend toute la facture (annulation complète). */
export function creditNoteDraft(inv: Invoice): InvoiceSnapshot {
  return withTotals({
    ...inv.snapshot,
    lines: copyLines(inv.snapshot.lines),
    notes: '',
    creditedNumber: inv.number,
  })
}

/** Nouvelle facture corrigée, à partir d'une facture annulée. */
export function correctedDraft(inv: Invoice): InvoiceSnapshot {
  return withTotals({ ...inv.snapshot, lines: copyLines(inv.snapshot.lines), creditedNumber: null })
}

/** Contenu figé à l'émission : coordonnées actuelles de l'entreprise, de la banque et du client. */
export function finalizeSnapshot(s: InvoiceSnapshot, client: Client | null, settings: Settings): InvoiceSnapshot {
  return withTotals({
    ...s,
    lines: s.lines.filter((l) => l.description.trim() || l.unitPrice),
    client: client ? invoiceClient(client) : s.client,
    company: settings.company,
    bank: { ...settings.bank, iban: cleanIban(settings.bank.iban), country: settings.bank.country || 'CH' },
    footer: settings.invoiceFooter,
  })
}

/** Ce qui manque pour émettre. Vide = prêt. */
export function issueProblems(kind: Invoice['kind'], s: InvoiceSnapshot, settings: Settings): string[] {
  const p: string[] = []
  if (!s.lines.some((l) => l.description.trim())) p.push('Ajoutez au moins une prestation.')
  if (kind === 'credit_note') return p
  if (!(s.totals.total > 0)) p.push('Le montant doit être supérieur à zéro.')
  const b = settings.bank
  if (!b.iban.trim()) p.push('IBAN manquant (Paramètres → Facturation).')
  else if (!isIBANValid(cleanIban(b.iban))) p.push('IBAN invalide (Paramètres → Facturation).')
  if (!b.holder.trim()) p.push('Titulaire du compte manquant (Paramètres → Facturation).')
  if (!b.street.trim() || !b.zip.trim() || !b.city.trim())
    p.push('Adresse du créancier incomplète : rue, NPA et localité (Paramètres → Facturation).')
  if (!/^[A-Z]{2}$/.test((b.country || 'CH').toUpperCase())) p.push('Code pays du créancier invalide (ex. CH).')
  return p
}

export function dueDate(issueDate: string, settings: Settings): string {
  return addDays(issueDate, Math.max(0, Math.round(settings.paymentDays || 0)))
}

/** État affiché, avec « en retard » calculé à la date du jour. */
export type InvoiceState = 'draft' | 'unpaid' | 'overdue' | 'paid' | 'cancelled' | 'credit'

export function invoiceState(inv: Pick<Invoice, 'kind' | 'status' | 'dueDate'>, today: string): InvoiceState {
  if (inv.status === 'draft') return 'draft'
  if (inv.kind === 'credit_note') return 'credit'
  if (inv.status === 'paid') return 'paid'
  if (inv.status === 'cancelled') return 'cancelled'
  return inv.dueDate && inv.dueDate < today ? 'overdue' : 'unpaid'
}

export const INVOICE_STATE_LABELS: Record<InvoiceState, string> = {
  draft: 'Brouillon',
  unpaid: 'Impayée',
  overdue: 'En retard',
  paid: 'Payée',
  cancelled: 'Annulée',
  credit: 'Avoir',
}

/** Données du bulletin QR (swissqrbill). null pour un avoir ou une facture sans IBAN. */
export function qrBillData(inv: Invoice): QrData | null {
  const s = inv.snapshot
  if (inv.kind !== 'invoice' || !s.bank.iban) return null
  const debtor = qrDebtor(s.client)
  const data: QrData = {
    currency: 'CHF',
    amount: s.totals.total,
    creditor: {
      account: cleanIban(s.bank.iban),
      name: s.bank.holder,
      address: s.bank.street,
      ...(s.bank.buildingNumber ? { buildingNumber: s.bank.buildingNumber } : {}),
      zip: s.bank.zip,
      city: s.bank.city,
      country: (s.bank.country || 'CH').toUpperCase(),
    },
    message: `${invoiceTitle(inv)} ${inv.number ?? ''}`.trim(),
  }
  if (inv.qrReference) data.reference = inv.qrReference
  if (debtor && s.client.name.trim()) {
    data.debtor = {
      name: s.client.name.trim(),
      address: debtor.street,
      ...(debtor.buildingNumber ? { buildingNumber: debtor.buildingNumber } : {}),
      zip: debtor.zip,
      city: debtor.city,
      country: debtor.country,
    }
  }
  return data
}

/** Variables des messages (envoi, rappel de paiement). */
export function invoiceVariables(inv: Invoice, settings: Settings): Record<string, string> {
  return {
    client: inv.snapshot.client.name.trim(),
    numero: inv.number ?? '',
    total: formatCHF(inv.snapshot.totals.total),
    echeance: formatDate(inv.dueDate),
    date_facture: formatDate(inv.issueDate),
    entreprise: settings.company.name,
  }
}

export const INVOICE_MESSAGE_VARIABLES: { key: string; label: string }[] = [
  { key: 'client', label: 'Nom du client' },
  { key: 'numero', label: 'N° de facture' },
  { key: 'total', label: 'Montant' },
  { key: 'echeance', label: 'Échéance' },
  { key: 'date_facture', label: 'Date de la facture' },
  { key: 'entreprise', label: "Nom de l'entreprise" },
]

export const csvCell = (v: string) => (/[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
export const csvAmount = (n: number) => n.toFixed(2)

/**
 * Export comptable des factures et avoirs émis entre deux dates (incluses).
 * Séparateur « ; » (Excel suisse), BOM UTF-8 pour les accents. Les avoirs sont en négatif.
 */
export function invoicesCsv(invoices: Invoice[], from: string, to: string): string {
  const header = ['Numéro', 'Type', 'Date', 'Échéance', 'Client', 'HT', 'TVA', 'TTC', 'Statut', 'Date de paiement', 'Moyen de paiement', 'Devis', 'Référence']
  const rows = invoices
    .filter((i) => i.status !== 'draft' && i.issueDate && i.issueDate >= from && i.issueDate <= to)
    .sort((a, b) => (a.issueDate ?? '').localeCompare(b.issueDate ?? '') || (a.number ?? '').localeCompare(b.number ?? ''))
    .map((i) => {
      const t = i.snapshot.totals
      const sign = i.kind === 'credit_note' ? -1 : 1
      return [
        i.number ?? '',
        invoiceTitle(i),
        formatDate(i.issueDate),
        formatDate(i.dueDate),
        invoiceClientName(i.snapshot.client),
        csvAmount(sign * t.totalHT),
        csvAmount(sign * t.totalVAT),
        csvAmount(sign * t.total),
        i.kind === 'credit_note' ? 'Émis' : (({ issued: 'Impayée', paid: 'Payée', cancelled: 'Annulée', draft: 'Brouillon' }) as const)[i.status],
        formatDate(i.paidAt),
        i.status === 'paid' ? paymentMethodLabel(i.paymentMethod) : '',
        i.snapshot.quoteNumber ?? '',
        i.qrReference ?? '',
      ]
    })
  return '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n'
}

/** Factures émises non payées (accueil) : nombre, total et nombre en retard. */
/**
 * Facture payée qui verrouille le devis (la base applique la même règle).
 * Pour modifier le devis : annuler la facture par un avoir, ou annuler le paiement.
 */
export function quoteLockInvoice(invoices: Invoice[], quoteId: string): Invoice | null {
  return invoices.find((i) => i.quoteId === quoteId && i.kind === 'invoice' && i.status === 'paid') ?? null
}

/** Factures émises (non payées) du devis : à annuler par un avoir avant de rouvrir le devis. */
export function invoicesBlockingReopen(invoices: Invoice[], quoteId: string): Invoice[] {
  return invoices.filter((i) => i.quoteId === quoteId && i.kind === 'invoice' && i.status === 'issued')
}

export function unpaidStats(invoices: Invoice[], today: string): { count: number; total: number; overdue: number } {
  let count = 0
  let total = 0
  let overdue = 0
  for (const inv of invoices) {
    const st = invoiceState(inv, today)
    if (st !== 'unpaid' && st !== 'overdue') continue
    count++
    total += inv.snapshot.totals.total
    if (st === 'overdue') overdue++
  }
  return { count, total: Math.round(total * 100) / 100, overdue }
}

/** Encaissé sur une période : factures payées dont la date de paiement est dans [from, to]. */
export function paidInPeriod(invoices: Invoice[], from: string, to: string): { count: number; total: number } {
  let count = 0
  let total = 0
  for (const inv of invoices) {
    if (inv.kind !== 'invoice' || inv.status !== 'paid' || !inv.paidAt) continue
    const d = inv.paidAt.slice(0, 10)
    if (d < from || d > to) continue
    count++
    total += inv.snapshot.totals.total
  }
  return { count, total: Math.round(total * 100) / 100 }
}
