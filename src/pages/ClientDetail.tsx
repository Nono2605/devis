import { useEffect, useRef, useState } from 'react'
import { ClientFields } from '../components/ClientPicker'
import { BackLink, Header } from '../components/Header'
import { ErrorBox, QuoteCard } from '../components/QuoteCard'
import { Button } from '../components/ui'
import { box, ClientCard, Fact, label, PageColumns } from '../components/Overview'
import { CompactSection, Missing } from '../components/QuoteFields'
import { addressLines } from '../lib/address'
import { invoiceState } from '../lib/invoices'
import { data } from '../data'
import { useClientEvents, useClientInvoices, useClientQuotes, useData, useMemberNames } from '../data/hooks'
import { InvoiceRow, today } from '../components/InvoiceBits'
import { NewLinkSheet } from '../components/RequestLinks'
import { formatCHF, formatDateTime } from '../lib/format'
import { navigate } from '../router'
import { CHANNEL_LABELS, type Client } from '../types'
import { EVENT_LABELS } from './eventLabels'

export default function ClientDetail({ id }: { id: string }) {
  const { data: client, loading, error } = useData(() => data.getClient(id), null as Client | null, [id])
  const [initial, setInitial] = useState<Client | null>(null)
  useEffect(() => {
    if (client && !initial) setInitial(client)
  }, [client, initial])

  const back = <BackLink href="#/clients" />
  if (error) return <><Header title="Client" left={back} /><main className="p-3"><ErrorBox message={error} /></main></>
  if (loading && !initial) return <Header title="Chargement…" left={back} />
  if (!initial)
    return (
      <>
        <Header title="Client introuvable" left={back} />
        <main className="p-4">Ce client n’existe pas.</main>
      </>
    )
  return <ClientView initial={initial} back={back} />
}

function ClientView({ initial, back }: { initial: Client; back: React.ReactNode }) {
  const [client, setClient] = useState(initial)
  const [status, setStatus] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef(client)
  const { data: quotes } = useClientQuotes(client.id)
  const { data: invoices } = useClientInvoices(client.id)
  const { data: events } = useClientEvents(client.id)
  const names = useMemberNames()

  useEffect(
    () => () => {
      if (timer.current !== undefined) {
        window.clearTimeout(timer.current)
        void data.updateClient(latest.current)
      }
    },
    [],
  )

  function edit(c: Client) {
    setClient(c)
    latest.current = c
    setStatus('…')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(async () => {
      timer.current = undefined
      try {
        await data.updateClient(latest.current)
        setStatus('✓ Enregistré')
      } catch (e) {
        setStatus('⚠️ Non enregistré')
        alert(e instanceof Error ? e.message : 'Enregistrement impossible')
      }
    }, 700)
  }

  function newQuote() {
    navigate(`/devis/nouveau?client=${encodeURIComponent(client.id)}`)
  }

  const [sendingForm, setSendingForm] = useState(false)
  const [editing, setEditing] = useState(!initial.name.trim())
  const accepted = quotes.filter((q) => q.status === 'accepte').reduce((s, q) => s + q.total, 0)
  const pending = quotes.filter((q) => q.status === 'envoye' || q.status === 'relance').length
  const issued = invoices.filter((i) => i.status !== 'draft')
  const invoiced = issued.reduce((s, i) => s + (i.kind === 'credit_note' ? -1 : 1) * i.snapshot.totals.total, 0)
  const unpaid = issued.reduce((s, i) => {
    const st = invoiceState(i, today())
    return st === 'unpaid' || st === 'overdue' ? s + i.snapshot.totals.total : s
  }, 0)

  return (
    <>
      <Header title={client.name || 'Client'} left={back} right={<span className="text-xs text-creme/80">{status}</span>} />
      <NewLinkSheet
        key={sendingForm ? 'ouvert' : 'ferme'}
        open={sendingForm}
        onClose={() => setSendingForm(false)}
        initial={{ name: client.name, phone: client.phone, email: client.email }}
      />
      <PageColumns
        top={
          <>
            <section className={box}>
              <CompactSection
                title="Coordonnées"
                editing={editing}
                onEdit={() => setEditing(true)}
                onDone={() => setEditing(false)}
                edit={<ClientFields client={client} onChange={edit} withNotes />}
              >
                <ClientCard name={client.name || 'Sans nom'} lines={addressLines(client)} phone={client.phone} email={client.email} />
                {!client.phone && !client.email && (
                  <p className="mt-2 text-sm">
                    <Missing>Ni téléphone ni e-mail</Missing>
                  </p>
                )}
                {client.notes.trim() && (
                  <div className="mt-3 border-t border-vert/10 pt-3">
                    <p className={`${label} mb-1`}>Notes</p>
                    <p className="text-sm whitespace-pre-line">{client.notes.trim()}</p>
                  </div>
                )}
              </CompactSection>
            </section>
            <section className={box}>
              <div className="grid grid-cols-2 gap-x-6 gap-y-3">
                <Fact title="Devis" value={String(quotes.length)} sub={pending ? `${pending} en cours` : undefined} />
                <Fact title="Accepté" value={<span className="tabular-nums">{formatCHF(accepted)}</span>} />
                <Fact title="Facturé" value={<span className="tabular-nums">{formatCHF(invoiced)}</span>} />
                <Fact
                  title="À encaisser"
                  value={<span className={`tabular-nums ${unpaid > 0 ? 'text-red-700' : 'text-vert'}`}>{formatCHF(unpaid)}</span>}
                />
              </div>
            </section>
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={newQuote}>+ Nouveau devis</Button>
              <Button variant="secondary" onClick={() => setSendingForm(true)}>
                📨 Formulaire
              </Button>
            </div>
          </>
        }
        main={
          <>
            <section className={box}>
              <h2 className={`${label} mb-2`}>Devis ({quotes.length})</h2>
              {quotes.length === 0 ? (
                <p className="text-sm text-encre/60">Aucun devis pour ce client.</p>
              ) : (
                <ul className="space-y-2">
                  {quotes.map((q) => (
                    <li key={q.id}>
                      <QuoteCard quote={q} showClient={false} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={box}>
              <h2 className={`${label} mb-2`}>Factures ({invoices.length})</h2>
              {invoices.length === 0 ? (
                <p className="text-sm text-encre/60">Aucune facture.</p>
              ) : (
                <ul className="space-y-2">
                  {invoices.map((inv) => (
                    <li key={inv.id}>
                      <InvoiceRow invoice={inv} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        }
        side={
          <>

            <section className={box}>
              <h2 className={`${label} mb-2`}>Historique</h2>
              {events.length === 0 ? (
                <p className="text-sm text-encre/60">Aucune action enregistrée.</p>
              ) : (
                <ol className="space-y-3">
                  {events.map((e) => (
                    <li key={e.id} className="border-l-2 border-vert/30 pl-3">
                      <div className="text-sm font-semibold">
                        <a href={`#/devis/${e.quoteId}`} className="text-vert underline-offset-2 hover:underline">
                          {e.quoteNumber}
                        </a>{' '}
                        · {EVENT_LABELS[e.type]}
                        {e.channel ? ` · ${CHANNEL_LABELS[e.channel]}` : ''}
                      </div>
                      <div className="text-xs text-encre/60">
                        {formatDateTime(e.at)}
                        {e.userId && names.get(e.userId) ? ` · ${names.get(e.userId)}` : ''}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </>
        }
      />
    </>
  )
}
