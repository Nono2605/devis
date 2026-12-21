import { addressLines } from '../lib/address'
import { Document, Page, Text, View } from '@react-pdf/renderer'
import { formatDate } from '../lib/format'
import { computeTotals } from '../lib/totals'
import type { Client, Place, Quote, Settings } from '../types'
import { Brand, LinesTable, s, TotalsBlock } from './common'

function placeText(p: Place): string {
  const lines = addressLines(p)
  const parts = [lines.length ? lines.join('\n') : '—']
  if (p.floor.trim()) parts.push(`Étage : ${p.floor.trim()}`)
  parts.push(p.elevator ? 'Avec ascenseur' : 'Sans ascenseur')
  return parts.join('\n')
}

export function QuotePdf({ quote, client, settings }: { quote: Quote; client: Client | null; settings: Settings }) {
  const t = computeTotals(quote.lines, quote.discount, quote.vatRate)
  const c = settings.company
  return (
    <Document title={`Devis ${quote.number}`} author={c.name} language="fr-CH">
      <Page size="A4" style={s.page}>
        <View style={s.header}>
          <Brand company={c} logo={settings.logo} withVat={!!quote.vatRate} />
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
            <Text style={{ fontWeight: 600 }}>{client?.name || '—'}</Text>
            {addressLines(client).map((l) => (
              <Text key={l}>{l}</Text>
            ))}
            {client?.phone ? <Text>{client?.phone}</Text> : null}
            {client?.email ? <Text>{client?.email}</Text> : null}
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

        <LinesTable lines={quote.lines} />
        <TotalsBlock t={t} />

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
