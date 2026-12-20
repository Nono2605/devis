import { useCallback, useEffect, useRef, useState } from 'react'
import { Header } from '../components/Header'
import { LinesEditor } from '../components/LinesEditor'
import { NumberInput } from '../components/NumberInput'
import { SendSheet, type SendMode } from '../components/SendSheet'
import { Button, Card, Field, StatusBadge, TextArea, Toggle } from '../components/ui'
import { useQuoteOnce, useSettings } from '../data/hooks'
import { canDeleteQuote, deleteQuote, duplicateQuote, makeEvent, saveQuote } from '../data/store'
import { formatCHF, formatDate, formatDateTime } from '../lib/format'
import { needsReminder, reminderCount } from '../lib/reminders'
import { computeTotals } from '../lib/totals'
import { downloadBlob, generateQuotePdf, pdfFileName } from '../pdf/generate'
import { navigate } from '../router'
import { CHANNEL_LABELS, type Channel, type EventType, type Place, type Quote } from '../types'

type SaveState = 'saved' | 'pending' | 'saving' | 'error'

const EVENT_LABELS: Record<EventType, string> = {
  created: 'Devis créé',
  edited: 'Devis modifié',
  sent: 'Envoyé',
  reminder: 'Relance',
  accepted: 'Accepté',
  refused: 'Refusé',
  cancelled: 'Annulé',
  reopened: 'Rouvert',
  note: 'Note',
}

export default function QuoteEditor({ id }: { id: string }) {
  const loaded = useQuoteOnce(id)
  if (loaded === undefined) return <Header title="Chargement…" left={<BackButton />} />
  if (loaded === null)
    return (
      <>
        <Header title="Devis introuvable" left={<BackButton />} />
        <main className="mx-auto max-w-3xl p-4">
          <p className="mb-4">Ce devis n’existe pas ou a été supprimé.</p>
          <Button onClick={() => navigate('/')}>Retour à la liste</Button>
        </main>
      </>
    )
  return <Editor initial={loaded} />
}

function BackButton() {
  return (
    <a href="#/" className="flex h-11 w-11 items-center justify-center rounded-xl text-2xl hover:bg-vert-2" aria-label="Retour">
      ‹
    </a>
  )
}

function Editor({ initial }: { initial: Quote }) {
  const { settings } = useSettings()
  const [quote, setQuote] = useState<Quote>(initial)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [tab, setTab] = useState<'devis' | 'historique'>('devis')
  const [sendMode, setSendMode] = useState<SendMode | null>(null)
  const [pdfBusy, setPdfBusy] = useState(false)

  const latest = useRef(quote)
  const timer = useRef<number | undefined>(undefined)
  const editedLogged = useRef(false)

  const persist = useCallback(async () => {
    window.clearTimeout(timer.current)
    setSaveState('saving')
    try {
      await saveQuote(latest.current)
      setSaveState('saved')
    } catch {
      setSaveState('error')
    }
  }, [])

  /** Applique une modification et programme l'enregistrement (anti-rebond). */
  const change = useCallback(
    (updater: (q: Quote) => Quote, immediate = false) => {
      let next = updater(latest.current)
      if (!immediate && next.status !== 'brouillon' && !editedLogged.current) {
        editedLogged.current = true
        next = { ...next, events: [...next.events, makeEvent({ type: 'edited' })] }
      }
      latest.current = next
      setQuote(next)
      setSaveState('pending')
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(persist, immediate ? 0 : 700)
    },
    [persist],
  )

  // Enregistre ce qui reste en attente en quittant l'écran
  useEffect(() => {
    const flush = () => {
      if (timer.current !== undefined) {
        window.clearTimeout(timer.current)
        void saveQuote(latest.current)
      }
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [])

  const totals = computeTotals(quote.lines, quote.discount, quote.vatRate)
  const set = <K extends keyof Quote>(key: K, value: Quote[K]) => change((q) => ({ ...q, [key]: value }))
  const setPlace = (key: 'origin' | 'destination', patch: Partial<Place>) =>
    change((q) => ({ ...q, [key]: { ...q[key], ...patch } }))

  function onSent(channel: Channel, message: string) {
    const mode = sendMode
    setSendMode(null)
    const now = new Date().toISOString()
    change(
      (q) =>
        mode === 'reminder'
          ? { ...q, status: 'relance', events: [...q.events, makeEvent({ type: 'reminder', channel, message })] }
          : {
              ...q,
              status: q.status === 'brouillon' || q.status === 'envoye' ? 'envoye' : q.status,
              sentAt: q.sentAt ?? now,
              events: [...q.events, makeEvent({ type: 'sent', channel, message })],
            },
      true,
    )
  }

  function setStatus(type: 'accepted' | 'refused' | 'cancelled' | 'reopened') {
    const now = new Date().toISOString()
    change((q) => {
      const events = [...q.events, makeEvent({ type })]
      switch (type) {
        case 'accepted':
          return { ...q, status: 'accepte', acceptedAt: now, events }
        case 'refused':
          return { ...q, status: 'refuse', refusedAt: now, events }
        case 'cancelled':
          return { ...q, status: 'annule', cancelledAt: now, events }
        case 'reopened':
          return {
            ...q,
            status: q.sentAt ? 'envoye' : 'brouillon',
            acceptedAt: undefined,
            refusedAt: undefined,
            cancelledAt: undefined,
            events,
          }
      }
    }, true)
  }

  async function onPdf() {
    setPdfBusy(true)
    try {
      const blob = await generateQuotePdf(latest.current, settings)
      downloadBlob(blob, pdfFileName(latest.current))
    } catch {
      alert('Impossible de générer le PDF.')
    } finally {
      setPdfBusy(false)
    }
  }

  async function onDuplicate() {
    await persist()
    const copy = await duplicateQuote(quote.id)
    if (copy) navigate(`/devis/${copy.id}`)
  }

  async function onDelete() {
    if (!confirm(`Supprimer définitivement le brouillon ${quote.number} ?`)) return
    window.clearTimeout(timer.current)
    timer.current = undefined
    await deleteQuote(quote.id)
    navigate('/')
  }

  function onCancel() {
    if (confirm(`Annuler le devis ${quote.number} ? Il restera dans l’historique.`)) setStatus('cancelled')
  }

  const toRemind = needsReminder(quote, settings.reminderDays)
  const reminders = reminderCount(quote)
  const open = quote.status === 'envoye' || quote.status === 'relance'
  const closed = quote.status === 'accepte' || quote.status === 'refuse' || quote.status === 'annule'

  return (
    <>
      <Header title={quote.number} left={<BackButton />} right={<SaveIndicator state={saveState} />} />

      {saveState === 'error' && (
        <div className="mx-auto mt-3 flex max-w-3xl items-center justify-between gap-2 rounded-2xl bg-red-100 p-3 text-sm text-red-900 sm:mx-auto">
          <span>L’enregistrement a échoué. Vos modifications sont conservées à l’écran.</span>
          <Button variant="danger" onClick={persist}>
            Réessayer
          </Button>
        </div>
      )}

      <main className="mx-auto max-w-3xl space-y-3 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <StatusBadge status={quote.status} />
            {reminders > 0 && (
              <span className="text-sm text-encre/60">
                {reminders} relance{reminders > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <div className="flex rounded-xl bg-white p-1 ring-1 ring-vert/15">
            {(['devis', 'historique'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`min-h-9 rounded-lg px-3 text-sm font-semibold ${tab === t ? 'bg-vert text-creme-2' : 'text-vert'}`}
              >
                {t === 'devis' ? 'Devis' : 'Historique'}
              </button>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-2 gap-2">
          {quote.status === 'brouillon' && (
            <Button className="col-span-2" onClick={() => setSendMode('send')}>
              Envoyer le devis
            </Button>
          )}
          {open && (
            <>
              <Button
                className={toRemind ? 'col-span-2 bg-amber-500 hover:bg-amber-600' : 'col-span-2'}
                onClick={() => setSendMode('reminder')}
              >
                🔔 Relancer{toRemind ? ' (sans réponse)' : ''}
              </Button>
              <Button variant="secondary" onClick={() => setStatus('accepted')}>
                ✅ Accepté
              </Button>
              <Button variant="secondary" onClick={() => setStatus('refused')}>
                ✖️ Refusé
              </Button>
            </>
          )}
          {closed && (
            <Button variant="secondary" className="col-span-2" onClick={() => setStatus('reopened')}>
              Rouvrir le devis
            </Button>
          )}
          <Button variant="secondary" onClick={onPdf} disabled={pdfBusy}>
            {pdfBusy ? 'PDF…' : '📄 PDF'}
          </Button>
          {open ? (
            <Button variant="secondary" onClick={() => setSendMode('send')}>
              Renvoyer
            </Button>
          ) : (
            <Button variant="secondary" onClick={onDuplicate}>
              Dupliquer
            </Button>
          )}
        </div>

        {tab === 'historique' ? (
          <History quote={quote} />
        ) : (
          <>
            <Card title="Client">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Nom"
                  value={quote.client.name}
                  onChange={(e) => set('client', { ...quote.client, name: e.target.value })}
                  autoComplete="off"
                />
                <Field
                  label="Téléphone"
                  type="tel"
                  value={quote.client.phone}
                  onChange={(e) => set('client', { ...quote.client, phone: e.target.value })}
                />
                <Field
                  label="E-mail"
                  type="email"
                  value={quote.client.email}
                  onChange={(e) => set('client', { ...quote.client, email: e.target.value })}
                />
                <Field
                  label="Adresse de facturation"
                  value={quote.client.address}
                  onChange={(e) => set('client', { ...quote.client, address: e.target.value })}
                />
              </div>
            </Card>

            <Card title="Déménagement">
              <div className="grid gap-4 sm:grid-cols-2">
                <PlaceFields title="Départ" place={quote.origin} onChange={(p) => setPlace('origin', p)} />
                <PlaceFields title="Arrivée" place={quote.destination} onChange={(p) => setPlace('destination', p)} />
                <Field label="Date" type="date" value={quote.moveDate} onChange={(e) => set('moveDate', e.target.value)} />
                <Field
                  label="Volume estimé"
                  value={quote.volume}
                  placeholder="ex. 25 m³"
                  onChange={(e) => set('volume', e.target.value)}
                />
              </div>
            </Card>

            <Card title="Prestations">
              <LinesEditor lines={quote.lines} catalog={settings.catalog} onChange={(lines) => set('lines', lines)} />
            </Card>

            <Card title="Total">
              <div className="space-y-2">
                <label className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium">Rabais (CHF)</span>
                  <NumberInput money value={quote.discount} onChange={(n) => set('discount', n)} className="max-w-36" />
                </label>
                <Toggle
                  label={`TVA ${quote.vatRate ?? settings.vat.rate} %`}
                  checked={quote.vatRate !== null}
                  onChange={(v) => set('vatRate', v ? settings.vat.rate : null)}
                />
                <dl className="space-y-1 border-t border-vert/10 pt-2 text-sm">
                  <Row label="Sous-total" value={formatCHF(totals.subtotal)} />
                  {totals.discount > 0 && <Row label="Rabais" value={`- ${formatCHF(totals.discount)}`} />}
                  {totals.vatRate && (
                    <>
                      <Row label="Total HT" value={formatCHF(totals.totalHT)} />
                      <Row label={`TVA ${totals.vatRate} %`} value={formatCHF(totals.totalVAT)} />
                    </>
                  )}
                  {totals.rounding !== 0 && <Row label="Arrondi" value={formatCHF(totals.rounding)} />}
                  <div className="flex justify-between pt-1 text-lg font-bold text-vert">
                    <dt>Total{totals.vatRate ? ' TTC' : ''}</dt>
                    <dd>{formatCHF(totals.total)}</dd>
                  </div>
                </dl>
                <Field
                  label="Valable jusqu’au"
                  type="date"
                  value={quote.validUntil}
                  onChange={(e) => set('validUntil', e.target.value)}
                />
              </div>
            </Card>

            <Card title="Remarques">
              <TextArea
                value={quote.notes}
                onChange={(e) => set('notes', e.target.value)}
                placeholder="Visibles sur le PDF (accès, objets fragiles, démontage…)"
                rows={4}
              />
            </Card>

            <div className="flex flex-wrap gap-2 pt-2">
              {canDeleteQuote(quote) ? (
                <Button variant="danger" onClick={onDelete}>
                  Supprimer le brouillon
                </Button>
              ) : (
                quote.status !== 'annule' && (
                  <Button variant="danger" onClick={onCancel}>
                    Annuler le devis
                  </Button>
                )
              )}
              {open && (
                <Button variant="ghost" onClick={onDuplicate}>
                  Dupliquer
                </Button>
              )}
            </div>
          </>
        )}
      </main>

      <SendSheet
        open={sendMode !== null}
        mode={sendMode ?? 'send'}
        quote={quote}
        settings={settings}
        onClose={() => setSendMode(null)}
        onSent={onSent}
      />
    </>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-encre/70">{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

function PlaceFields({ title, place, onChange }: { title: string; place: Place; onChange: (p: Partial<Place>) => void }) {
  return (
    <fieldset className="space-y-2 rounded-xl bg-creme-2 p-3">
      <legend className="px-1 text-sm font-semibold text-vert">{title}</legend>
      <Field label="Adresse" value={place.address} onChange={(e) => onChange({ address: e.target.value })} />
      <Field
        label="Étage"
        value={place.floor}
        placeholder="ex. 3e, rez"
        onChange={(e) => onChange({ floor: e.target.value })}
      />
      <Toggle label="Ascenseur" checked={place.elevator} onChange={(v) => onChange({ elevator: v })} />
    </fieldset>
  )
}

function SaveIndicator({ state }: { state: SaveState }) {
  const map: Record<SaveState, string> = {
    saved: '✓ Enregistré',
    pending: '…',
    saving: 'Enregistrement…',
    error: '⚠️ Non enregistré',
  }
  return <span className="shrink-0 text-xs text-creme/80">{map[state]}</span>
}

function History({ quote }: { quote: Quote }) {
  const events = [...quote.events].reverse()
  return (
    <Card title="Historique">
      <ol className="space-y-3">
        {events.map((e) => (
          <li key={e.id} className="border-l-2 border-vert/30 pl-3">
            <div className="text-sm font-semibold">
              {EVENT_LABELS[e.type]}
              {e.channel ? ` · ${CHANNEL_LABELS[e.channel]}` : ''}
            </div>
            <div className="text-xs text-encre/60">{formatDateTime(e.at)}</div>
            {e.message && (
              <details className="mt-1 text-sm">
                <summary className="cursor-pointer text-vert">Message envoyé</summary>
                <p className="mt-1 whitespace-pre-wrap rounded-lg bg-creme-2 p-2">{e.message}</p>
              </details>
            )}
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-encre/50">
        Créé le {formatDate(quote.createdAt)} · modifié le {formatDateTime(quote.updatedAt)}
      </p>
    </Card>
  )
}
