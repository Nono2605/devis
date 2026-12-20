import type { DocumentProps } from '@react-pdf/renderer'
import { createElement, type ReactElement } from 'react'
import type { Client, Quote, Settings } from '../types'

/** Génère le PDF du devis (module chargé à la demande pour alléger l'app). */
export async function generateQuotePdf(quote: Quote, client: Client | null, settings: Settings): Promise<Blob> {
  const [{ pdf }, { QuotePdf }] = await Promise.all([import('@react-pdf/renderer'), import('./QuotePdf')])
  // QuotePdf rend un <Document> : le cast reflète ce que reçoit réellement pdf()
  const doc = createElement(QuotePdf, { quote, client, settings }) as unknown as ReactElement<DocumentProps>
  return pdf(doc).toBlob()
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
