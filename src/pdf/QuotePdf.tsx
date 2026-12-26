import { addressLines } from '../lib/address'
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import { dimsLabel, filledItems, formatM3, inventoryVolume, itemCount, itemFlags } from '../lib/inventory'
import { formatDate } from '../lib/format'
import { computeTotals } from '../lib/totals'
import type { Client, Place, Quote, Settings } from '../types'
import { Brand, LinesTable, s, TotalsBlock } from './common'

const inv = StyleSheet.create({
  qty: { width: 34 },
  name: { flex: 1.4, paddingRight: 6 },
  dims: { width: 105, paddingRight: 6 },
  notes: { flex: 1.6 },
})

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
  const inventory = filledItems(quote.inventory ?? [])
  const count = itemCount(inventory)
  const vol = inventoryVolume(inventory)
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

      {/* Inventaire (facultatif) : sur une page à part, après le devis */}
      {inventory.length > 0 ? (
        <Page size="A4" style={s.page}>
          <View style={s.header}>
            <Brand company={c} logo={settings.logo} withVat={!!quote.vatRate} />
            <View style={s.titleBox}>
              <Text style={s.title}>Inventaire</Text>
              <Text>Devis N° {quote.number}</Text>
              {client?.name ? <Text style={s.small}>{client.name}</Text> : null}
              <Text style={s.small}>Déménagement : {quote.moveDate ? formatDate(quote.moveDate) : 'à convenir'}</Text>
            </View>
          </View>

          <View style={s.th}>
            <Text style={inv.qty}>Qté</Text>
            <Text style={inv.name}>Objet</Text>
            <Text style={inv.dims}>Dimensions (cm)</Text>
            <Text style={inv.notes}>Remarques</Text>
          </View>
          {inventory.map((i) => {
            const notes = [...itemFlags(i), i.description.trim()].filter(Boolean).join(' · ')
            return (
              <View key={i.id} style={s.tr} wrap={false}>
                <Text style={inv.qty}>{i.quantity}</Text>
                <Text style={inv.name}>{i.name}</Text>
                <Text style={inv.dims}>{dimsLabel(i).replace(/ cm$/, '') || '—'}</Text>
                <Text style={inv.notes}>{notes || ''}</Text>
              </View>
            )
          })}
          <View style={[s.totalLine, { marginTop: 8 }]} wrap={false}>
            <Text style={{ fontWeight: 700 }}>
              {count} objet{count > 1 ? 's' : ''}
            </Text>
            {vol.measured > 0 ? (
              <Text style={s.small}>
                Volume des objets mesurés : environ {formatM3(vol.m3)}
                {vol.unmeasured > 0 ? ` (${vol.unmeasured} sans dimensions)` : ''}
              </Text>
            ) : null}
          </View>

        <View style={s.footer} fixed>
          <Text>
            {c.name}
            {c.website ? ` · ${c.website}` : ''}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Devis ${quote.number} · ${pageNumber}/${totalPages}`} />
        </View>
        </Page>
      ) : null}
    </Document>
  )
}
