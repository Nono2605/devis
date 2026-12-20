import { useEffect, useRef, useState } from 'react'
import { ClientFields } from '../components/ClientPicker'
import { Header } from '../components/Header'
import { ErrorBox, QuoteCard } from '../components/QuoteCard'
import { Button, Card } from '../components/ui'
import { data } from '../data'
import { useClientEvents, useClientInvoices, useClientQuotes, useData, useMemberNames } from '../data/hooks'
import { InvoiceRow } from '../components/InvoiceBits'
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

  const back = (
    <a href="#/clients" className="flex h-11 w-11 items-center justify-center rounded-xl text-2xl hover:bg-vert-2" aria-label="Retour">
      ‹
    </a>
  )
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

  async function newQuote() {
    try {
      const q = await data.createQuote({ clientId: client.id })
      navigate(`/devis/${q.id}`)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Création impossible')
    }
  }

  const accepted = quotes.filter((q) => q.status === 'accepte').reduce((s, q) => s + q.total, 0)

  return (
    <>
      <Header title={client.name || 'Client'} left={back} right={<span className="text-xs text-creme/80">{status}</span>} />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
        <Card title="Coordonnées">
          <ClientFields client={client} onChange={edit} withNotes />
        </Card>

        <Card
          title={`Devis (${quotes.length})`}
          actions={
            <Button variant="secondary" onClick={newQuote}>
              + Devis
            </Button>
          }
        >
          {quotes.length === 0 ? (
            <p className="text-sm text-encre/60">Aucun devis pour ce client.</p>
          ) : (
            <>
              {accepted > 0 && <p className="mb-2 text-sm text-encre/70">Total accepté : {formatCHF(accepted)}</p>}
              <ul className="space-y-2">
                {quotes.map((q) => (
                  <li key={q.id}>
                    <QuoteCard quote={q} showClient={false} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        <Card title="Factures">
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
        </Card>

        <Card title="Historique">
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
        </Card>
      </main>
    </>
  )
}
