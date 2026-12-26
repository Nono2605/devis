import { addressLines } from '../lib/address'
import { Document, Line, Page, Svg, Text, View } from '@react-pdf/renderer'
import { formatReference } from 'swissqrbill/utils'
import { invoiceClientName, invoiceTitle, qrBillData } from '../lib/invoices'
import { formatDate } from '../lib/format'
import type { Invoice, Settings } from '../types'
import { Brand, LinesTable, s, TotalsBlock } from './common'
import { BILL_WIDTH, qrBillShapes } from './qrBill'
import { QrBillSvg } from './QrBillSvg'

/**
 * Facture ou avoir. Tout vient du snapshot (figé à l'émission), sauf le logo.
 * Facture émise : bulletin QR (105 mm) en bas de la page 1, via le gabarit `layout` de la page,
 * qui raccourcit la zone de contenu de la page 1 (la suite passe en page 2).
 */
export function InvoicePdf({ invoice: inv, settings }: { invoice: Invoice; settings: Settings }) {
  const snap = inv.snapshot
  const c = snap.company
  const title = invoiceTitle(inv)
  const draft = inv.status === 'draft'
  const qr = draft ? null : qrBillData(inv)
  const shapes = qr ? qrBillShapes(qr) : null
  const label = inv.kind === 'credit_note' ? 'Montant crédité' : `Total à payer${snap.totals.vatRate ? ' TTC' : ''}`

  return (
    <Document title={`${title} ${inv.number ?? 'brouillon'}`} author={c.name} language="fr-CH">
      <Page
        size="A4"
        style={[s.page, { padding: 0, paddingTop: 0, paddingBottom: 0 }]}
        layout={({ children, pageNumber, totalPages }) => (
          <View style={{ flexGrow: 1 }}>
            <View style={{ flexGrow: 1, paddingTop: 36, paddingHorizontal: 36 }}>
              <View style={{ flexGrow: 1, flexShrink: 1 }}>{children}</View>
              <View style={[s.footer, { position: 'relative', left: 0, right: 0, bottom: 0, marginTop: 8, marginBottom: 18 }]}>
                <Text>
                  {c.name}
                  {c.website ? ` · ${c.website}` : ''}
                </Text>
                <Text>{`${title} ${inv.number ?? 'brouillon'} · ${pageNumber ?? 1}/${totalPages ?? 1}`}</Text>
              </View>
            </View>
            {shapes && pageNumber === 1 ? (
              // Bulletin QR en bas de la page 1 : la zone de contenu de cette page est raccourcie d'autant
              <View style={{ width: BILL_WIDTH }}>
                <Text style={{ fontSize: 7, color: '#555', textAlign: 'center', marginBottom: 2 }}>À détacher avant le versement</Text>
                <Svg width={BILL_WIDTH} height={1} style={{ width: BILL_WIDTH, height: 1 }}>
                  <Line x1={0} y1={0.5} x2={BILL_WIDTH} y2={0.5} stroke="black" strokeWidth={0.75} strokeDasharray="2.25 2.25" />
                </Svg>
                <QrBillSvg shapes={shapes} />
              </View>
            ) : null}
          </View>
        )}
      >
        <View style={s.header}>
          <Brand company={c} logo={settings.logo} withVat={!!snap.totals.vatRate} />
          <View style={s.titleBox}>
            <Text style={s.title}>{title}</Text>
            <Text>{inv.number ? `N° ${inv.number}` : 'BROUILLON — non valable'}</Text>
            <Text style={s.small}>Date : {formatDate(inv.issueDate) || '—'}</Text>
            {inv.kind === 'invoice' && inv.dueDate ? <Text style={s.small}>Échéance : {formatDate(inv.dueDate)}</Text> : null}
            {snap.quoteNumber ? <Text style={s.small}>Devis : {snap.quoteNumber}</Text> : null}
            {snap.creditedNumber ? <Text style={s.small}>Annule la facture {snap.creditedNumber}</Text> : null}
          </View>
        </View>

        <View style={s.row}>
          <View style={s.box}>
            <Text style={s.boxTitle}>Client</Text>
            <Text style={{ fontWeight: 600 }}>{invoiceClientName(snap.client)}</Text>
            {addressLines(snap.client).map((l) => (
              <Text key={l}>{l}</Text>
            ))}
            {snap.client.phone ? <Text>{snap.client.phone}</Text> : null}
            {snap.client.email ? <Text>{snap.client.email}</Text> : null}
          </View>
          <View style={s.box}>
            <Text style={s.boxTitle}>Objet</Text>
            <Text>{snap.subject || title}</Text>
            {inv.qrReference ? (
              <>
                <Text style={[s.boxTitle, { marginTop: 8 }]}>Référence de paiement</Text>
                <Text>{formatReference(inv.qrReference)}</Text>
              </>
            ) : null}
          </View>
        </View>

        <LinesTable lines={snap.lines} />
        <TotalsBlock t={snap.totals} label={label} />

        {snap.notes.trim() ? (
          <View style={s.section} wrap={false}>
            <Text style={s.sectionTitle}>Remarques</Text>
            <Text>{snap.notes}</Text>
          </View>
        ) : null}

        {inv.kind === 'invoice' && inv.dueDate ? (
          <View style={s.section} wrap={false}>
            <Text>
              Payable jusqu’au {formatDate(inv.dueDate)}
              {shapes ? ' au moyen du bulletin QR.' : '.'}
            </Text>
          </View>
        ) : null}
        {inv.kind === 'credit_note' ? (
          <View style={s.section} wrap={false}>
            <Text>Cet avoir annule la facture {snap.creditedNumber ?? ''}.</Text>
          </View>
        ) : null}

        {snap.footer.trim() ? (
          <View style={s.section} wrap={false}>
            <Text style={s.small}>{snap.footer}</Text>
          </View>
        ) : null}

      </Page>
    </Document>
  )
}
