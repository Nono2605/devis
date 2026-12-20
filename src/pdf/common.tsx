/** Éléments communs aux PDF (devis, facture) : polices, couleurs, en-tête, lignes, totaux. */
import { Font, Image, StyleSheet, Text, View } from '@react-pdf/renderer'
import archivo400 from '@fontsource/archivo/files/archivo-latin-400-normal.woff?url'
import archivo600 from '@fontsource/archivo/files/archivo-latin-600-normal.woff?url'
import archivo700 from '@fontsource/archivo/files/archivo-latin-700-normal.woff?url'
import rammetto from '@fontsource/rammetto-one/files/rammetto-one-latin-400-normal.woff?url'
import defaultLogo from '../assets/logo.png'
import { formatCHF, formatNumber } from '../lib/format'
import { lineTotal, type Totals } from '../lib/totals'
import type { QuoteLine, Settings } from '../types'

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

export const VERT = '#01432E'
export const CREME = '#F5EBDB'
export const ENCRE = '#12271e'

export const s = StyleSheet.create({
  page: { fontFamily: 'Archivo', fontSize: 10, color: ENCRE, padding: 36, paddingBottom: 60 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 },
  brand: { flexDirection: 'column', alignItems: 'flex-start', gap: 6 },
  logo: { width: 130, height: 52, objectFit: 'contain', objectPosition: 'left' },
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

export function formatQty(n: number): string {
  return Number.isInteger(n) ? String(n) : formatNumber(n).replace(/0$/, '')
}

/** Logo et coordonnées de l'entreprise (en haut à gauche). */
export function Brand({ company: c, logo, withVat }: { company: Settings['company']; logo: string; withVat: boolean }) {
  const contact = [c.phone, c.email, c.website].filter(Boolean).join(' · ')
  return (
    <View style={s.brand}>
      <Image style={s.logo} src={logo || defaultLogo} />
      <View>
        <Text style={s.company}>{c.name}</Text>
        {c.address ? <Text style={s.small}>{c.address}</Text> : null}
        {contact ? <Text style={s.small}>{contact}</Text> : null}
        {c.ide ? (
          <Text style={s.small}>
            IDE {c.ide}
            {withVat ? ' TVA' : ''}
          </Text>
        ) : null}
      </View>
    </View>
  )
}

export function LinesTable({ lines }: { lines: QuoteLine[] }) {
  return (
    <>
      <View style={s.th}>
        <Text style={s.cDesc}>Prestation</Text>
        <Text style={s.cQty}>Qté</Text>
        <Text style={s.cPrice}>Prix unit.</Text>
        <Text style={s.cTotal}>Montant</Text>
      </View>
      {lines
        .filter((l) => l.description.trim() || l.unitPrice)
        .map((l) => (
          <View key={l.id} style={s.tr} wrap={false}>
            <Text style={s.cDesc}>{l.description}</Text>
            <Text style={s.cQty}>
              {formatQty(l.quantity)} {l.unit}
            </Text>
            <Text style={s.cPrice}>{formatNumber(l.unitPrice)}</Text>
            <Text style={s.cTotal}>{formatNumber(lineTotal(l))}</Text>
          </View>
        ))}
    </>
  )
}

export function TotalsBlock({ t, label }: { t: Totals; label?: string }) {
  return (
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
      <View style={s.grand}>
        <Text>{label ?? `Total${t.vatRate ? ' TTC' : ''}`}</Text>
        <Text>{formatCHF(t.total)}</Text>
      </View>
    </View>
  )
}
