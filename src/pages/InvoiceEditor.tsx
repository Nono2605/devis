import { GuardedBack } from '../components/LeaveGuard'
import { addressLines } from '../lib/address'
import { useCallback, useEffect, useRef, useState } from 'react'
import { formatReference } from 'swissqrbill/utils'
import { ClientPicker } from '../components/ClientPicker'
import { BackLink, Header } from '../components/Header'
import { InvoiceStateBadge, today } from '../components/InvoiceBits'
import { LinesEditor } from '../components/LinesEditor'
import { NumberInput } from '../components/NumberInput'
import { ErrorBox } from '../components/QuoteCard'
import { CompactSection, Missing } from '../components/QuoteFields'
import { Icon } from '../components/Icons'
import { box, Fact, label, LinesList, PageColumns, PriceBlock } from '../components/Overview'
import { ShareSheet } from '../components/ShareSheet'
import { Button, Card, Field, TextArea, Toggle } from '../components/ui'
import { data } from '../data'
import { useMemberNames, useSettings } from '../data/hooks'
import { formatCHF, formatDate, formatDateTime } from '../lib/format'
import {
  cleanIban,
  correctedDraft,
  creditNoteDraft,
  dueDate,
  finalizeSnapshot,
  invoiceClient,
  invoiceState,
  invoiceTitle,
  invoiceVariables,
  issueProblems,
  qrDebtor,
  recompute,
} from '../lib/invoices'
import { fillTemplate } from '../lib/messages'
import { downloadBlob, generateInvoicePdf, invoiceFileName } from '../pdf/generate'
import { backTarget, navigate } from '../router'
import {
  CHANNEL_LABELS,
  PAYMENT_METHODS,
  paymentMethodLabel,
  type Channel,
  type Client,
  type Invoice,
  type InvoiceEvent,
  type InvoiceSnapshot,
  type PaymentMethod,
} from '../types'
import { INVOICE_EVENT_LABELS } from './eventLabels'

const errorMessage = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)

const CREDIT_NOTE_MESSAGE =
  'Bonjour {client},\n\nVeuillez trouver ci-joint l’avoir {numero} d’un montant de {total}.\n\nMeilleures salutations,\n{entreprise}'

interface Loaded {
  invoice: Invoice
  client: Client | null
  events: InvoiceEvent[]
  /** Facture annulée par cet avoir, ou avoir qui annule cette facture */
  related: Invoice | null
}

async function load(id: string): Promise<Loaded | null> {
  const invoice = await data.getInvoice(id)
  if (!invoice) return null
  const [client, events, related] = await Promise.all([
    invoice.clientId ? data.getClient(invoice.clientId) : Promise.resolve(null),
    data.listInvoiceEvents(id),
    invoice.creditNoteFor
      ? data.getInvoice(invoice.creditNoteFor)
      : invoice.status === 'cancelled' && invoice.clientId
        ? data.listClientInvoices(invoice.clientId).then((l) => l.find((i) => i.creditNoteFor === id) ?? null)
        : Promise.resolve(null),
  ])
  return { invoice, client, events, related }
}

export default function InvoiceEditor({ id }: { id: string }) {
  const [state, setState] = useState<Loaded | null | undefined>(undefined)
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    try {
      setState(await load(id))
    } catch (e) {
      setError(errorMessage(e, 'Chargement impossible'))
    }
  }, [id])

  useEffect(() => {
    void reload()
  }, [reload])

  if (error)
    return (
      <>
        <Header title="Facture" left={<BackButton />} />
        <main className="mx-auto max-w-3xl p-3">
          <ErrorBox message={error} onRetry={() => window.location.reload()} />
        </main>
      </>
    )
  if (state === undefined) return <Header title="Chargement…" left={<BackButton />} />
  if (state === null)
    return (
      <>
        <Header title="Facture introuvable" left={<BackButton />} />
        <main className="mx-auto max-w-3xl p-4">
          <p className="mb-4">Cette facture n’existe pas ou le brouillon a été supprimé.</p>
          <Button onClick={() => navigate('/factures')}>Retour aux factures</Button>
        </main>
      </>
    )
  return state.invoice.status === 'draft' ? (
    <DraftEditor key={state.invoice.updatedAt} initial={state} onIssued={reload} />
  ) : (
    <IssuedView state={state} onChange={reload} />
  )
}

function BackButton() {
  return <BackLink href={backTarget()} />
}

// ------------------------------------------------------------------ Brouillon

type SaveState = 'saved' | 'pending' | 'saving' | 'error'

function DraftEditor({ initial, onIssued }: { initial: Loaded; onIssued: () => Promise<void> }) {
  const { settings } = useSettings()
  const [invoice, setInvoice] = useState<Invoice>(initial.invoice)
  const [client, setClient] = useState<Client | null>(initial.client)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const latest = useRef(invoice)
  /** Brouillon à l'ouverture : « Ne pas enregistrer » y revient */
  const original = useRef(initial.invoice)
  const timer = useRef<number | undefined>(undefined)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const clientTimer = useRef<number | undefined>(undefined)

  const persist = useCallback((): Promise<void> => {
    window.clearTimeout(timer.current)
    timer.current = undefined
    setSaveState('saving')
    const run = queue.current.then(async () => {
      try {
        await data.saveInvoiceDraft(latest.current)
        if (timer.current === undefined) setSaveState('saved')
      } catch (e) {
        setSaveState('error')
        throw e
      }
    })
    queue.current = run.catch(() => undefined)
    return run
  }, [])

  const change = useCallback(
    (updater: (i: Invoice) => Invoice, immediate = false) => {
      const next = updater(latest.current)
      latest.current = next
      setInvoice(next)
      setSaveState('pending')
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void persist().catch(() => undefined), immediate ? 0 : 700)
    },
    [persist],
  )

  useEffect(() => {
    const flush = () => {
      if (timer.current !== undefined) void persist().catch(() => undefined)
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [persist])

  const snap = invoice.snapshot
  const setSnap = (patch: Partial<InvoiceSnapshot>, immediate = false) =>
    change((i) => ({ ...i, snapshot: recompute({ ...i.snapshot, ...patch }) }), immediate)

  function selectClient(c: Client | null) {
    setClient(c)
    change((i) => ({ ...i, clientId: c?.id ?? null, snapshot: { ...i.snapshot, client: invoiceClient(c) } }), true)
  }

  function editClient(c: Client) {
    setClient(c)
    change((i) => ({ ...i, snapshot: { ...i.snapshot, client: invoiceClient(c) } }))
    window.clearTimeout(clientTimer.current)
    clientTimer.current = window.setTimeout(() => {
      data.updateClient(c).catch((e: unknown) => setActionError(`Client non enregistré : ${errorMessage(e, 'erreur')}`))
    }, 700)
  }

  const isCredit = invoice.kind === 'credit_note'
  /** Partie du brouillon ouverte en modification (une à la fois) */
  const [editing, setEditing] = useState<'client' | 'subject' | 'lines' | 'price' | 'notes' | null>(null)
  const title = invoiceTitle(invoice)
  const final = finalizeSnapshot(snap, client, settings)
  const problems = issueProblems(invoice.kind, final, settings)
  const t = snap.totals

  async function onPreview() {
    setBusy(true)
    try {
      const preview = { ...latest.current, snapshot: finalizeSnapshot(latest.current.snapshot, client, settings) }
      downloadBlob(await generateInvoicePdf(preview, settings), invoiceFileName(preview))
    } catch (e) {
      console.error(e)
      setActionError('Impossible de générer le PDF.')
    } finally {
      setBusy(false)
    }
  }

  async function onIssue() {
    const what = isCredit
      ? `Émettre l’avoir ? Il recevra son numéro et la facture ${snap.creditedNumber ?? ''} sera annulée. Ni l’un ni l’autre ne pourront plus être modifiés.`
      : 'Émettre la facture ? Elle recevra son numéro et ne pourra plus être modifiée (une correction passera par un avoir).'
    if (!confirm(what)) return
    setBusy(true)
    setActionError('')
    try {
      await persist()
      const day = today()
      await data.issueInvoice(
        invoice.id,
        finalizeSnapshot(latest.current.snapshot, client, settings),
        day,
        isCredit ? null : dueDate(day, settings),
      )
      await onIssued()
    } catch (e) {
      setActionError(errorMessage(e, 'Émission impossible'))
      setBusy(false)
    }
  }

  async function onDelete() {
    if (!confirm(`Supprimer ce brouillon ${isCredit ? 'd’avoir' : 'de facture'} ?`)) return
    window.clearTimeout(timer.current)
    timer.current = undefined
    try {
      await queue.current
      await data.deleteInvoiceDraft(invoice.id)
      navigate('/factures')
    } catch (e) {
      setActionError(errorMessage(e, 'Suppression impossible'))
    }
  }

  return (
    <>
      <Header
        title={`${title} (brouillon)`}
        left={
          <GuardedBack
            href={backTarget()}
            dirty={
              invoice.clientId !== original.current.clientId ||
              JSON.stringify(invoice.snapshot) !== JSON.stringify(original.current.snapshot)
            }
            message="Ce brouillon a été modifié."
            onSave={persist}
            onDiscard={async () => {
              latest.current = { ...latest.current, clientId: original.current.clientId, snapshot: original.current.snapshot }
              setInvoice(latest.current)
              await persist()
            }}
          />
        }
        right={<SaveIndicator state={saveState} />}
      />
      <PageColumns
        top={
          <>
            {saveState === 'error' && (
              <ErrorBox
                message="L’enregistrement a échoué (connexion ?). Vos modifications sont conservées à l’écran."
                onRetry={() => void persist().catch(() => undefined)}
              />
            )}
            {actionError && (
              <div onClick={() => setActionError('')}>
                <ErrorBox message={actionError} />
              </div>
            )}

            <div className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
              {isCredit ? (
                <>Brouillon d’avoir : il annulera entièrement la facture {snap.creditedNumber}. Ajoutez le motif dans les remarques.</>
              ) : (
                <>
                  Brouillon : modifiable (heures réelles, frais…). Il reçoit son numéro à l’émission
                  {snap.quoteNumber ? ` · d’après le devis ${snap.quoteNumber}` : ''}.
                </>
              )}
            </div>

            {problems.length > 0 && (
              <Card title="À compléter avant l’émission">
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  {problems.map((p) => (
                    <li key={p}>
                      {p.includes('Paramètres') ? (
                        <a href="#/parametres/facturation" className="text-vert underline">
                          {p}
                        </a>
                      ) : (
                        p
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            <div className="grid grid-cols-2 gap-2">
              <Button className="col-span-2" onClick={onIssue} disabled={busy || problems.length > 0}>
                {isCredit ? 'Émettre l’avoir' : 'Émettre la facture'}
              </Button>
              <Button variant="secondary" onClick={onPreview} disabled={busy}>
                📄 Aperçu PDF
              </Button>
              <Button variant="danger" onClick={onDelete} disabled={busy}>
                Supprimer
              </Button>
            </div>
          </>
        }
        main={
          <>
            <section className={box}>
              <CompactSection
                title={isCredit ? 'Avoir' : 'Facture'}
                editing={editing === 'subject'}
                onEdit={() => setEditing('subject')}
                onDone={() => setEditing(null)}
                edit={
                  <Field
                    label="Objet de la facture"
                    value={snap.subject}
                    placeholder="ex. Déménagement du 14.01.2027"
                    onChange={(e) => setSnap({ subject: e.target.value })}
                  />
                }
              >
                <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap">
                  <div className="col-span-2">
                    <Fact title="Objet" value={snap.subject.trim() || <Missing>à compléter</Missing>} />
                  </div>
                  {snap.quoteNumber && <Fact title="Devis" value={snap.quoteNumber} />}
                  {!isCredit && <Fact title="Échéance" value={`${settings.paymentDays} jours`} sub="à partir de l’émission" />}
                  <Fact title={isCredit ? 'Montant crédité' : 'Total'} value={<span className="text-vert tabular-nums">{formatCHF(t.total)}</span>} />
                </div>
              </CompactSection>
            </section>

            <section className={`${box} divide-y divide-vert/10 py-3`}>
              <CompactSection
                title="Prestations"
                canEdit={!isCredit}
                editing={editing === 'lines'}
                onEdit={() => setEditing('lines')}
                onDone={() => setEditing(null)}
                edit={<LinesEditor lines={snap.lines} catalog={settings.catalog} cartons={settings.cartons} onChange={(lines) => setSnap({ lines })} />}
              >
                <LinesList lines={snap.lines} empty={<Missing>Aucune prestation</Missing>} />
              </CompactSection>

              <CompactSection
                title="Prix"
                canEdit={!isCredit}
                editing={editing === 'price'}
                onEdit={() => setEditing('price')}
                onDone={() => setEditing(null)}
                edit={
                  <div className="space-y-2">
                    <label className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium">Rabais (CHF)</span>
                      <NumberInput money value={snap.discount} onChange={(n) => setSnap({ discount: n })} className="max-w-36" />
                    </label>
                    <Toggle
                      label={`TVA ${snap.vatRate ?? settings.vat.rate} %`}
                      checked={snap.vatRate !== null}
                      onChange={(v) => setSnap({ vatRate: v ? settings.vat.rate : null }, true)}
                    />
                    <TotalsList snap={snap} label={`Total à payer${t.vatRate ? ' TTC' : ''}`} />
                  </div>
                }
              >
                <PriceBlock totals={t} label={isCredit ? 'Montant crédité' : `Total à payer${t.vatRate ? ' TTC' : ''}`} />
              </CompactSection>
            </section>

            <section className={box}>
              <CompactSection
                title={isCredit ? 'Motif / remarques' : 'Remarques'}
                editing={editing === 'notes'}
                onEdit={() => setEditing('notes')}
                onDone={() => setEditing(null)}
                edit={
                  <TextArea
                    value={snap.notes}
                    onChange={(e) => setSnap({ notes: e.target.value })}
                    placeholder={isCredit ? 'ex. Erreur sur le nombre d’heures' : 'Visibles sur la facture'}
                    rows={3}
                  />
                }
              >
                {snap.notes.trim() ? (
                  <p className="whitespace-pre-line">{snap.notes.trim()}</p>
                ) : (
                  <p className="text-sm">
                    <Missing>{isCredit ? 'Aucun motif (conseillé)' : 'Aucune remarque'}</Missing>
                  </p>
                )}
              </CompactSection>
            </section>
          </>
        }
        side={
          <section className={box}>
            <CompactSection
              title="Client"
              canEdit={!isCredit}
              editing={editing === 'client'}
              onEdit={() => setEditing('client')}
              onDone={() => setEditing(null)}
              edit={<ClientPicker client={client} onSelect={selectClient} onEdit={editClient} />}
            >
              {snap.client.name.trim() ? (
                <ClientCard name={snap.client.name} lines={addressLines(snap.client)} phone={client?.phone || snap.client.phone} email={client?.email || snap.client.email} />
              ) : (
                <p className="text-sm">
                  <Missing>Aucun client choisi</Missing>
                </p>
              )}
              {!isCredit && snap.client.name.trim() && !qrDebtor(snap.client) && (
                <p className="mt-2 text-xs text-encre/60">Sans adresse complète (rue, NPA et ville), la case « Payable par » du bulletin QR reste vide.</p>
              )}
            </CompactSection>
          </section>
        }
      />
    </>
  )
}

// ------------------------------------------------------------------ Émise

type SheetMode = 'send' | 'reminder' | null

function IssuedView({ state, onChange }: { state: Loaded; onChange: () => Promise<void> }) {
  const { settings } = useSettings()
  const { invoice: inv, events, related } = state
  const snap = inv.snapshot
  const [sheet, setSheet] = useState<SheetMode>(null)
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const [payDate, setPayDate] = useState<string | null>(null)
  const [payMethod, setPayMethod] = useState<PaymentMethod | null>(null)
  const st = invoiceState(inv, today())
  const isCredit = inv.kind === 'credit_note'
  const title = invoiceTitle(inv)
  const reminders = events.filter((e) => e.type === 'payment_reminder').length

  async function run(action: () => Promise<unknown>, fallback: string) {
    setBusy(true)
    setActionError('')
    try {
      await action()
      await onChange()
    } catch (e) {
      setActionError(errorMessage(e, fallback))
      // l'action a pu aboutir en partie (paiement enregistré sans le moyen) : on recharge quand même
      await onChange().catch(() => undefined)
    } finally {
      setBusy(false)
    }
  }

  async function onPdf() {
    setBusy(true)
    try {
      downloadBlob(await generateInvoicePdf(inv, settings), invoiceFileName(inv))
    } catch (e) {
      console.error(e)
      setActionError('Impossible de générer le PDF.')
    } finally {
      setBusy(false)
    }
  }

  async function onCreditNote() {
    if (!confirm(`Créer un avoir pour annuler la facture ${inv.number} ? Vous pourrez ensuite établir une facture corrigée.`)) return
    setBusy(true)
    try {
      const credit = await data.createInvoice({
        kind: 'credit_note',
        quoteId: inv.quoteId,
        clientId: inv.clientId,
        creditNoteFor: inv.id,
        snapshot: creditNoteDraft(inv),
      })
      navigate(`/factures/${credit.id}`)
    } catch (e) {
      setActionError(errorMessage(e, 'Création de l’avoir impossible'))
      setBusy(false)
    }
  }

  async function onCorrected() {
    setBusy(true)
    try {
      const draft = await data.createInvoice({
        kind: 'invoice',
        quoteId: inv.quoteId,
        clientId: inv.clientId,
        creditNoteFor: null,
        snapshot: correctedDraft(inv),
      })
      navigate(`/factures/${draft.id}`)
    } catch (e) {
      setActionError(errorMessage(e, 'Création impossible'))
      setBusy(false)
    }
  }

  async function onSent(channel: Channel, message: string) {
    const type = sheet === 'reminder' ? 'payment_reminder' : 'sent'
    setSheet(null)
    try {
      await data.addInvoiceEvent(inv.id, { type, channel, message })
      await onChange()
    } catch (e) {
      setActionError(`Envoi non enregistré dans l’historique : ${errorMessage(e, 'erreur')}`)
    }
  }

  const template =
    sheet === 'reminder' ? settings.messages.paymentReminder : isCredit ? CREDIT_NOTE_MESSAGE : settings.messages.invoice
  const unpaid = st === 'unpaid' || st === 'overdue'
  const startPayment = () => {
    setPayDate(today())
    setPayMethod(null)
  }
  const payBox = payDate !== null && (
    <div className="col-span-2 space-y-3 rounded-2xl bg-white p-3 ring-1 ring-vert/15">
      <Field label="Date du paiement" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
      <div>
        <span className="mb-1 block text-sm font-medium text-encre/70">Moyen de paiement</span>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Moyen de paiement">
          {PAYMENT_METHODS.map((m) => (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={payMethod === m.value}
              onClick={() => setPayMethod(m.value)}
              className={`min-h-11 rounded-xl border px-2 font-semibold ${
                payMethod === m.value ? 'border-vert bg-vert text-creme-2' : 'border-vert/20 bg-creme-2 text-vert'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <Button
          className="flex-1"
          disabled={busy || !payDate || !payMethod}
          onClick={() =>
            void run(() => data.setInvoicePaid(inv.id, payDate, payMethod), 'Mise à jour impossible').then(() => setPayDate(null))
          }
        >
          Confirmer le paiement
        </Button>
        <Button variant="ghost" onClick={() => setPayDate(null)}>
          Annuler
        </Button>
      </div>
    </div>
  )

  return (
    <>
      <Header title={inv.number ?? title} left={<BackButton />} />
      <PageColumns
        top={
          <>
            {actionError && (
              <div onClick={() => setActionError('')}>
                <ErrorBox message={actionError} />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <InvoiceStateBadge invoice={inv} />
              {reminders > 0 && (
                <span className="text-sm text-encre/60">
                  {reminders} rappel{reminders > 1 ? 's' : ''}
                </span>
              )}
            </div>

            {st === 'cancelled' && (
              <div className="rounded-2xl bg-encre/5 p-3 text-sm">
                Facture annulée
                {related ? (
                  <>
                    {' '}
                    par l’avoir{' '}
                    <a className="font-semibold text-vert underline" href={`#/factures/${related.id}`}>
                      {related.number ?? '(brouillon)'}
                    </a>
                  </>
                ) : null}
                . Elle reste conservée telle quelle.
              </div>
            )}
            {isCredit && related && (
              <div className="rounded-2xl bg-violet-50 p-3 text-sm text-violet-900">
                Cet avoir annule la facture{' '}
                <a className="font-semibold underline" href={`#/factures/${related.id}`}>
                  {related.number}
                </a>
                .
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {unpaid && (
                <>
                  <Button variant={st === 'overdue' ? 'warning' : 'primary'} className="col-span-2" onClick={() => setSheet(st === 'overdue' ? 'reminder' : 'send')}>
                    {st === 'overdue' ? '🔔 Rappel de paiement (en retard)' : 'Envoyer la facture'}
                  </Button>
                  {payDate === null ? (
                    <Button variant="secondary" className="col-span-2" onClick={startPayment} disabled={busy}>
                      ✅ Marquer payée
                    </Button>
                  ) : (
                    payBox
                  )}
                </>
              )}
              {st === 'cancelled' && (
                <Button className="col-span-2" onClick={onCorrected} disabled={busy}>
                  Créer une facture corrigée
                </Button>
              )}
              <Button variant="secondary" onClick={onPdf} disabled={busy}>
                📄 PDF
              </Button>
              <Button variant="secondary" onClick={() => setSheet(st === 'overdue' ? 'send' : unpaid ? 'reminder' : 'send')}>
                {unpaid ? (st === 'overdue' ? 'Renvoyer' : 'Rappel') : 'Envoyer'}
              </Button>
            </div>
          </>
        }
        main={
          <>
            <section className={box}>
              <h2 className={`${label} mb-2`}>{title}</h2>
              <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap">
                {snap.subject && (
                  <div className="col-span-2">
                    <Fact title="Objet" value={snap.subject} />
                  </div>
                )}
                <Fact title="Date" value={formatDate(inv.issueDate)} />
                {!isCredit && inv.dueDate && (
                  <Fact title="Échéance" value={<span className={st === 'overdue' ? 'text-red-700' : ''}>{formatDate(inv.dueDate)}</span>} />
                )}
                {st === 'paid' && (
                  <Fact title="Payée le" value={formatDate(inv.paidAt)} sub={inv.paymentMethod ? paymentMethodLabel(inv.paymentMethod) : undefined} />
                )}
                <Fact title={isCredit ? 'Montant crédité' : 'Total'} value={<span className="text-vert tabular-nums">{formatCHF(snap.totals.total)}</span>} />
              </div>
            </section>

            <section className={`${box} divide-y divide-vert/10 py-3`}>
              <div className="pb-3">
                <h2 className={`${label} mb-1.5`}>Prestations</h2>
                <LinesList lines={snap.lines} empty={<span className="text-encre/60">Aucune prestation.</span>} />
              </div>
              <div className="pt-3">
                <h2 className={`${label} mb-1.5`}>Prix</h2>
                <PriceBlock totals={snap.totals} label={isCredit ? 'Montant crédité' : `Total${snap.totals.vatRate ? ' TTC' : ''}`} />
              </div>
            </section>

            {snap.notes.trim() && (
              <section className={box}>
                <h2 className={`${label} mb-1.5`}>{isCredit ? 'Motif / remarques' : 'Remarques'}</h2>
                <p className="whitespace-pre-line">{snap.notes.trim()}</p>
              </section>
            )}
          </>
        }
        side={
          <>
            <section className={box}>
              <h2 className={`${label} mb-2`}>Client</h2>
              <ClientCard
                name={snap.client.name || '—'}
                lines={addressLines(snap.client)}
                phone={state.client?.phone || snap.client.phone}
                email={state.client?.email || snap.client.email}
              />
            </section>

            {(inv.qrReference || (!isCredit && snap.bank.iban) || (inv.quoteId && snap.quoteNumber)) && (
              <section className={box}>
                <h2 className={`${label} mb-2`}>Paiement</h2>
                <dl className="space-y-1 text-sm">
                  {inv.quoteId && snap.quoteNumber && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-encre/70">Devis</dt>
                      <dd>
                        <a className="font-semibold text-vert underline" href={`#/devis/${inv.quoteId}`}>
                          {snap.quoteNumber}
                        </a>
                      </dd>
                    </div>
                  )}
                  {inv.qrReference && <Row label="Référence" value={formatReference(inv.qrReference)} />}
                  {!isCredit && snap.bank.iban && <Row label="Compte" value={cleanIban(snap.bank.iban).replace(/(.{4})/g, '$1 ').trim()} />}
                </dl>
              </section>
            )}

            <InvoiceHistory events={events} />

            <div className="flex flex-wrap gap-2 pt-1">
              {inv.kind === 'invoice' && st !== 'cancelled' && (
                <Button variant="danger" onClick={onCreditNote} disabled={busy}>
                  Annuler par un avoir
                </Button>
              )}
              {st === 'paid' && (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => confirm('Revenir à « non payée » ?') && void run(() => data.setInvoicePaid(inv.id, null), 'Mise à jour impossible')}
                >
                  Annuler le paiement
                </Button>
              )}
            </div>
          </>
        }
      />

      <ShareSheet
        open={sheet !== null}
        title={sheet === 'reminder' ? 'Rappel de paiement' : `Envoyer ${isCredit ? 'l’avoir' : 'la facture'}`}
        initialMessage={sheet ? fillTemplate(template, invoiceVariables(inv, settings)) : ''}
        subject={`${title} ${inv.number ?? ''} — ${snap.company.name}`}
        fileName={invoiceFileName(inv)}
        makePdf={() => generateInvoicePdf(inv, settings)}
        phone={state.client?.phone || snap.client.phone}
        email={state.client?.email || snap.client.email}
        onClose={() => setSheet(null)}
        onSent={onSent}
      />
    </>
  )
}

// ------------------------------------------------------------------ Éléments

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-encre/70">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  )
}

const contactChip = 'flex min-h-11 items-center gap-2 rounded-xl border border-vert/25 px-3 text-sm font-semibold text-vert'

/** Client : nom, adresse, boutons appel et e-mail */
function ClientCard({ name, lines, phone, email }: { name: string; lines: string[]; phone?: string; email?: string }) {
  return (
    <div>
      <p className="text-lg leading-tight font-bold">{name}</p>
      {lines.length > 0 && <p className="text-sm text-encre/60">{lines.join(', ')}</p>}
      {(phone || email) && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
          {phone && (
            <a href={`tel:${phone.replace(/\s/g, '')}`} className={contactChip}>
              <Icon name="phone" size={18} /> {phone}
            </a>
          )}
          {email && (
            <a href={`mailto:${email}`} className={`${contactChip} min-w-0`}>
              <Icon name="mail" size={18} /> <span className="truncate">{email}</span>
            </a>
          )}
        </div>
      )}
    </div>
  )
}

function TotalsList({ snap, label }: { snap: InvoiceSnapshot; label: string }) {
  const t = snap.totals
  return (
    <dl className="space-y-1 border-t border-vert/10 pt-2 text-sm">
      <Row label="Sous-total" value={formatCHF(t.subtotal)} />
      {t.discount > 0 && <Row label="Rabais" value={`- ${formatCHF(t.discount)}`} />}
      {t.vatRate && (
        <>
          <Row label="Total HT" value={formatCHF(t.totalHT)} />
          <Row label={`TVA ${t.vatRate} %`} value={formatCHF(t.totalVAT)} />
        </>
      )}
      <div className="flex justify-between pt-1 text-lg font-bold text-vert">
        <dt>{label}</dt>
        <dd>{formatCHF(t.total)}</dd>
      </div>
    </dl>
  )
}

function InvoiceHistory({ events }: { events: InvoiceEvent[] }) {
  const names = useMemberNames()
  const list = [...events].reverse()
  return (
    <Card title="Historique">
      {list.length === 0 && <p className="text-sm text-encre/60">Aucune action enregistrée.</p>}
      <ol className="space-y-3">
        {list.map((e) => (
          <li key={e.id} className="border-l-2 border-vert/30 pl-3">
            <div className="text-sm font-semibold">
              {INVOICE_EVENT_LABELS[e.type]}
              {e.channel ? ` · ${CHANNEL_LABELS[e.channel]}` : ''}
            </div>
            <div className="text-xs text-encre/60">
              {formatDateTime(e.at)}
              {e.userId && names.get(e.userId) ? ` · ${names.get(e.userId)}` : ''}
            </div>
            {e.message &&
              (e.type === 'sent' || e.type === 'payment_reminder' ? (
                <details className="mt-1 text-sm">
                  <summary className="cursor-pointer text-vert">Message envoyé</summary>
                  <p className="mt-1 whitespace-pre-wrap rounded-lg bg-creme-2 p-2">{e.message}</p>
                </details>
              ) : (
                <p className="mt-1 text-sm">{e.message}</p>
              ))}
          </li>
        ))}
      </ol>
    </Card>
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

