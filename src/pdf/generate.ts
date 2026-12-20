import type { DocumentProps } from '@react-pdf/renderer'
import { createElement, type ReactElement } from 'react'
import type { Client, Invoice, Quote, Settings } from '../types'

/** Génère le PDF du devis (module chargé à la demande pour alléger l'app). */
export async function generateQuotePdf(quote: Quote, client: Client | null, settings: Settings): Promise<Blob> {
  const [{ pdf }, { QuotePdf }] = await Promise.all([import('@react-pdf/renderer'), import('./QuotePdf')])
  // QuotePdf rend un <Document> : le cast reflète ce que reçoit réellement pdf()
  const doc = createElement(QuotePdf, { quote, client, settings }) as unknown as ReactElement<DocumentProps>
  return pdf(doc).toBlob()
}

/** PDF d'une facture ou d'un avoir (avec bulletin QR si émise). */
export async function generateInvoicePdf(invoice: Invoice, settings: Settings): Promise<Blob> {
  const [{ pdf }, { InvoicePdf }] = await Promise.all([import('@react-pdf/renderer'), import('./InvoicePdf')])
  const doc = createElement(InvoicePdf, { invoice, settings }) as unknown as ReactElement<DocumentProps>
  return pdf(doc).toBlob()
}

const slug = (t: string) => t.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')

export function invoiceFileName(inv: Invoice): string {
  const kind = inv.kind === 'credit_note' ? 'Avoir' : 'Facture'
  const client = slug(inv.snapshot.client.name)
  return `${kind}-${inv.number ?? 'brouillon'}${client ? `-${client}` : ''}.pdf`
}

export function pdfFileName(quote: Quote, c: Client | null): string {
  const client = (c?.name ?? '').trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
  return `Devis-${quote.number}${client ? `-${client}` : ''}.pdf`
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
