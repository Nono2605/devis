import { useMemo, useState } from 'react'
import { Header, HeaderAction } from '../components/Header'
import { NewLinkSheet, PendingLinks } from '../components/RequestLinks'
import { Icon } from '../components/Icons'
import { ErrorBox } from '../components/QuoteCard'
import { useRequests } from '../data/hooks'
import { formatDateTime } from '../lib/format'
import { isPending, REQUEST_STATE, requestSource, requestState, requestSummary } from '../lib/requests'

type Tab = 'nouvelles' | 'toutes'

/** Demandes de devis : formulaire du site et formulaires envoyés par lien. */
export default function RequestList() {
  const { data: requests, loading, error, reload } = useRequests()
  const fresh = useMemo(() => requests.filter(isPending), [requests])
  const [tab, setTab] = useState<Tab>('nouvelles')
  const shown = tab === 'nouvelles' ? fresh : requests
  const [sending, setSending] = useState(false)

  return (
    <>
      <Header
        title="Demandes"
        right={
          <HeaderAction onClick={() => setSending(true)}>
            <Icon name="plus" size={18} /> Formulaire
          </HeaderAction>
        }
      />
      <NewLinkSheet open={sending} onClose={() => setSending(false)} />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
        {error && <ErrorBox message={error} onRetry={reload} />}

        <div className="flex items-start gap-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200">
          <span className="shrink-0 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-white">À venir</span>
          <span>
            Le formulaire de ginier-co.ch n’est pas encore relié à l’app : ses demandes arrivent encore par e-mail. Les formulaires
            envoyés par lien (+ Formulaire) arrivent déjà ici.
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-vert/10" role="tablist">
          {(['nouvelles', 'toutes'] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`min-h-11 rounded-xl text-sm font-semibold ${tab === t ? 'bg-vert text-creme-2' : 'text-vert hover:bg-creme'}`}
            >
              {t === 'nouvelles' ? `À traiter${fresh.length ? ` (${fresh.length})` : ''}` : 'Toutes'}
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <div className="rounded-2xl bg-white p-4 text-sm text-encre/60 shadow-sm ring-1 ring-vert/10">
            {loading ? (
              'Chargement…'
            ) : tab === 'nouvelles' ? (
              <span className="flex items-center gap-2">
                <Icon name="check" size={20} className="text-vert" /> Aucune demande à traiter.
              </span>
            ) : (
              'Aucune demande reçue pour l’instant. Elles arrivent ici quand un client remplit le formulaire du site ou un formulaire envoyé par lien.'
            )}
          </div>
        ) : (
          <ul className="divide-y divide-vert/10 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
            {shown.map((r) => {
              const state = requestState(r)
              const st = REQUEST_STATE[state]
              const summary = requestSummary(r)
              return (
                <li key={r.id}>
                  <a href={`#/demandes/${encodeURIComponent(r.id)}`} className="flex min-h-16 items-center gap-3 px-3 py-2.5 hover:bg-creme">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${state === 'nouvelle' ? 'bg-terre/15 text-terre' : state === 'brouillon' ? 'bg-amber-100 text-amber-900' : state === 'annule' ? 'bg-red-100 text-red-800' : 'bg-vert/10 text-vert'}`}
                    >
                      <Icon name="inbox" size={21} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-semibold">{r.name || 'Sans nom'}</span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.tone}`}>{st.label}</span>
                      </span>
                      {summary && <span className="block truncate text-sm text-encre/70">{summary}</span>}
                      <span className="block text-xs text-encre/50">
                        {requestSource(r)} · {formatDateTime(r.createdAt)}
                        {r.desiredDate ? ` · souhaité : ${r.desiredDate}` : ''}
                      </span>
                    </span>
                    <Icon name="chevron" size={18} className="shrink-0 text-encre/30" />
                  </a>
                </li>
              )
            })}
          </ul>
        )}
        <PendingLinks />
      </main>
    </>
  )
}
