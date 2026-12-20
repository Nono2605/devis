import { Document, Font, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import archivo400 from '@fontsource/archivo/files/archivo-latin-400-normal.woff?url'
import archivo600 from '@fontsource/archivo/files/archivo-latin-600-normal.woff?url'
import archivo700 from '@fontsource/archivo/files/archivo-latin-700-normal.woff?url'
import rammetto from '@fontsource/rammetto-one/files/rammetto-one-latin-400-normal.woff?url'
import mascotte from '../assets/mascotte.png'
import { formatCHF, formatDate, formatNumber } from '../lib/format'
import { computeTotals, lineTotal } from '../lib/totals'
import type { Place, Quote, Settings } from '../types'

Font.register({
  family: 'Archivo',
  fonts: [
    { src: archivo400, fontWeight: 400 },
    { src: archivo600, fontWeight: 600 },
    { src: archivo700, fontWeight: 700 },
  ],
})
Font.register({ family: 'Rammetto One', src: rammetto })
Font.registerHyphenationCallback((word) => [word])

const VERT = '#01432E'
const CREME = '#F5EBDB'
const ENCRE = '#12271e'

const s = StyleSheet.create({
  page: { fontFamily: 'Archivo', fontSize: 10, color: ENCRE, padding: 36, paddingBottom: 60 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 56, height: 56, objectFit: 'contain' },
  company: { fontFamily: 'Rammetto One', fontSize: 14, color: VERT },
  small: { fontSize: 8.5, color: '#4a5a52', lineHeight: 1.4 },
  titleBox: { alignItems: 'flex-end' },
  title: { fontFamily: 'Rammetto One', fontSize: 20, color: VERT },
  row: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  box: { flex: 1, backgroundColor: CREME, borderRadius: 6, padding: 10 },
  boxTitle: { fontSize: 8, fontWeight: 700, color: VERT, textTransform: 'uppercase', marginBottom: 4 },
  th: { flexDirection: 'row', backgroundColor: VERT, color: '#FBF8F3', fontWeight: 600, paddingVertical: 6, paddingHorizontal: 6, borderRadius: 4 },
  tr: { flexDirection: 'row', paddingVertical: 6, paddingHorizontal: 6, borderBottomWidth: 0.5, borderBottomColor: '#d9cfbf' },
  cDesc: { flex: 1 },
  cQty: { width: 60, textAlign: 'right' },
  cPrice: { width: 75, textAlign: 'right' },
  cTotal: { width: 80, textAlign: 'right' },
  totals: { marginTop: 10, marginLeft: 'auto', width: 230 },
  totalLine: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  grand: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, padding: 8, backgroundColor: VERT, color: '#FBF8F3', borderRadius: 4, fontWeight: 700, fontSize: 12 },
  section: { marginTop: 16 },
  sectionTitle: { fontWeight: 700, color: VERT, marginBottom: 4 },
  footer: { position: 'absolute', bottom: 24, left: 36, right: 36, flexDirection: 'row', justifyContent: 'space-between', fontSize: 8, color: '#6b7a72', borderTopWidth: 0.5, borderTopColor: '#d9cfbf', paddingTop: 6 },
})

function placeText(p: Place): string {
  const parts = [p.address.trim() || '—']
  if (p.floor.trim()) parts.push(`Étage : ${p.floor.trim()}`)
  parts.push(p.elevator ? 'Avec ascenseur' : 'Sans ascenseur')
  return parts.join('\n')
}

export function QuotePdf({ quote, settings }: { quote: Quote; settings: Settings }) {
  const t = computeTotals(quote.lines, quote.discount, quote.vatRate)
  const c = settings.company
  const lines = quote.lines.filter((l) => l.description.trim() || l.unitPrice)
  const contact = [c.phone, c.email, c.website].filter(Boolean).join(' · ')
  return (
    <Document title={`Devis ${quote.number}`} author={c.name} language="fr-CH">
      <Page size="A4" style={s.page}>
        <View style={s.header}>
          <View style={s.brand}>
            <Image style={s.logo} src={settings.logo || mascotte} />
            <View>
              <Text style={s.company}>{c.name}</Text>
              {c.address ? <Text style={s.small}>{c.address}</Text> : null}
              {contact ? <Text style={s.small}>{contact}</Text> : null}
              {c.ide ? <Text style={s.small}>IDE {c.ide}{quote.vatRate ? ' TVA' : ''}</Text> : null}
            </View>
          </View>
          <View style={s.titleBox}>
            <Text style={s.title}>Devis</Text>
            <Text>N° {quote.number}</Text>
            <Text style={s.small}>Date : {formatDate(quote.sentAt ?? quote.createdAt)}</Text>
            <Text style={s.small}>Valable jusqu’au : {formatDate(quote.validUntil)}</Text>
          </View>
        </View>

        <View style={s.row}>
          <View style={s.box}>
            <Text style={s.boxTitle}>Client</Text>
            <Text style={{ fontWeight: 600 }}>{quote.client.name || '—'}</Text>
            {quote.client.address ? <Text>{quote.client.address}</Text> : null}
            {quote.client.phone ? <Text>{quote.client.phone}</Text> : null}
            {quote.client.email ? <Text>{quote.client.email}</Text> : null}
          </View>
          <View style={s.box}>
            <Text style={s.boxTitle}>Déménagement</Text>
            <Text>Date : {quote.moveDate ? formatDate(quote.moveDate) : 'à convenir'}</Text>
            {quote.volume ? <Text>Volume estimé : {quote.volume}</Text> : null}
          </View>
        </View>

        <View style={s.row}>
          <View style={s.box}>
            <Text style={s.boxTitle}>Départ</Text>
            <Text>{placeText(quote.origin)}</Text>
          </View>
          <View style={s.box}>
            <Text style={s.boxTitle}>Arrivée</Text>
            <Text>{placeText(quote.destination)}</Text>
          </View>
        </View>

        <View style={s.th}>
          <Text style={s.cDesc}>Prestation</Text>
          <Text style={s.cQty}>Qté</Text>
          <Text style={s.cPrice}>Prix unit.</Text>
          <Text style={s.cTotal}>Montant</Text>
        </View>
        {lines.map((l) => (
          <View key={l.id} style={s.tr} wrap={false}>
            <Text style={s.cDesc}>{l.description}</Text>
            <Text style={s.cQty}>
              {formatQty(l.quantity)} {l.unit}
            </Text>
            <Text style={s.cPrice}>{formatNumber(l.unitPrice)}</Text>
            <Text style={s.cTotal}>{formatNumber(lineTotal(l))}</Text>
          </View>
        ))}

        <View style={s.totals} wrap={false}>
          <View style={s.totalLine}>
            <Text>Sous-total</Text>
            <Text>{formatCHF(t.subtotal)}</Text>
          </View>
          {t.discount > 0 ? (
            <View style={s.totalLine}>
              <Text>Rabais</Text>
              <Text>- {formatCHF(t.discount)}</Text>
            </View>
          ) : null}
          {t.vatRate ? (
            <>
              <View style={s.totalLine}>
                <Text>Total HT</Text>
                <Text>{formatCHF(t.totalHT)}</Text>
              </View>
              <View style={s.totalLine}>
                <Text>TVA {formatQty(t.vatRate)} %</Text>
                <Text>{formatCHF(t.totalVAT)}</Text>
              </View>
            </>
          ) : null}
          {t.rounding !== 0 ? (
            <View style={s.totalLine}>
              <Text>Arrondi</Text>
              <Text>{formatCHF(t.rounding)}</Text>
            </View>
          ) : null}
          <View style={s.grand}>
            <Text>Total{t.vatRate ? ' TTC' : ''}</Text>
            <Text>{formatCHF(t.total)}</Text>
          </View>
        </View>

        {quote.notes.trim() ? (
          <View style={s.section} wrap={false}>
            <Text style={s.sectionTitle}>Remarques</Text>
            <Text>{quote.notes}</Text>
          </View>
        ) : null}

        {settings.conditions.trim() ? (
          <View style={s.section}>
            <Text style={s.sectionTitle}>Conditions</Text>
            <Text style={s.small}>{settings.conditions}</Text>
          </View>
        ) : null}

        <View style={s.footer} fixed>
          <Text>
            {c.name}
            {c.website ? ` · ${c.website}` : ''}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Devis ${quote.number} · ${pageNumber}/${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}

function formatQty(n: number): string {
  return Number.isInteger(n) ? String(n) : formatNumber(n).replace(/0$/, '')
}
