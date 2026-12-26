import { InventoryList } from '../components/InventoryEditor'
import { inventoryFromForm, itemCount } from '../lib/inventory'
import { useEffect, useState } from 'react'
import { useSession } from '../App'
import { BackLink, Header } from '../components/Header'
import { Icon } from '../components/Icons'
import { ErrorBox } from '../components/QuoteCard'
import { RequestOverview } from '../components/RequestOverview'
import { Button, Card } from '../components/ui'
import { data } from '../data'
import { useRequest, useSettings } from '../data/hooks'
import { formatDateTime } from '../lib/format'
import { whatsappUrl } from '../lib/phone'
import { REQUEST_STATE, requestSource, requestState } from '../lib/requests'
import { navigate } from '../router'
import type { Quote, RequestStatus } from '../types'

export default function RequestDetail({ id }: { id: string }) {
  const { member } = useSession()
  const { settings } = useSettings()
  const { data: request, loading, error, reload } = useRequest(id)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  // devis lié à la demande : brouillon à reprendre ou devis à voir
  const [linked, setLinked] = useState<Quote | null>(null)
  const quoteId = request?.quoteId ?? null
  useEffect(() => {
    let active = true
    if (!quoteId) {
      setLinked(null)
      return
    }
    data
      .getQuote(quoteId)
      .then((q) => active && setLinked(q))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [quoteId])

  async function setStatus(status: RequestStatus) {
    setBusy(true)
    setProblem('')
    try {
      await data.setRequestStatus(id, status)
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Mise à jour impossible')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!confirm('Supprimer définitivement cette demande ?')) return
    setBusy(true)
    try {
      await data.deleteRequest(id)
      navigate('/demandes')
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Suppression impossible')
      setBusy(false)
    }
  }

  const header = <Header title="Demande" left={<BackLink href="#/demandes" />} />
  if (error)
    return (
      <>
        {header}
        <main className="mx-auto max-w-3xl p-3">
          <ErrorBox message={error} onRetry={reload} />
        </main>
      </>
    )
  if (!request)
    return (
      <>
        {header}
        <main className="mx-auto max-w-3xl p-3 text-sm text-encre/60">{loading ? 'Chargement…' : 'Demande introuvable.'}</main>
      </>
    )

  const state = requestState(request)
  const st = REQUEST_STATE[state]
  const company = settings.company.name.trim()
  const inventory = inventoryFromForm(request.data)
  const photoText = `Bonjour ${request.name}, merci pour votre demande de devis${company ? ` auprès de ${company}` : ''}. Pour vous faire une offre précise, pourriez-vous nous envoyer quelques photos des meubles et des pièces ? Merci !`
  const canWhatsApp = !!request.phone.replace(/\D/g, '')

  return (
    <>
      <Header
        title={request.name || 'Demande'}
        subtitle={`${requestSource(request)} · ${formatDateTime(request.createdAt)}`}
        left={<BackLink href="#/demandes" />}
        right={<span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${st.tone}`}>{st.label}</span>}
      />
      {/* mobile : action, demande, puis client ; grand écran : demande à gauche, action et client à droite */}
      <main className="mx-auto flex max-w-3xl flex-col gap-3 p-3 pb-10 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-4 lg:p-4">
        <div className="space-y-3 lg:col-start-2 lg:row-start-1">
        {problem && <ErrorBox message={problem} />}

        {request.quoteId && linked?.status === 'brouillon' ? (
          <a
            href={`#/devis/nouveau?demande=${encodeURIComponent(request.id)}`}
            className="flex min-h-12 items-center gap-3 rounded-2xl bg-terre/10 px-4 py-3 font-semibold text-terre ring-1 ring-terre/25"
          >
            <Icon name="quote" size={20} /> <span className="flex-1">Reprendre le brouillon {linked.number}</span> <Icon name="chevron" size={18} />
          </a>
        ) : request.quoteId && linked?.status === 'annule' ? (
          <div className="space-y-2 rounded-2xl bg-red-50 p-3 ring-1 ring-red-200">
            <p className="text-sm text-red-900">
              Le devis {linked.number} a été annulé. La demande est de nouveau à traiter : vous pouvez refaire un devis.
            </p>
            <Button className="w-full" disabled={busy} onClick={() => navigate(`/devis/nouveau?demande=${encodeURIComponent(request.id)}`)}>
              <Icon name="quote" size={20} /> Refaire un devis
            </Button>
            <a href={`#/devis/${encodeURIComponent(linked.id)}`} className="flex min-h-11 items-center justify-center text-sm font-semibold text-red-900 underline">
              Voir le devis annulé {linked.number}
            </a>
          </div>
        ) : request.quoteId && linked ? (
          <a
            href={`#/devis/${encodeURIComponent(request.quoteId)}`}
            className="flex min-h-12 items-center gap-3 rounded-2xl bg-vert/10 px-4 py-3 font-semibold text-vert ring-1 ring-vert/20"
          >
            <Icon name="quote" size={20} /> <span className="flex-1">Voir le devis {linked.number}</span> <Icon name="chevron" size={18} />
          </a>
        ) : (
          <Button className="w-full" disabled={busy} onClick={() => navigate(`/devis/nouveau?demande=${encodeURIComponent(request.id)}`)}>
            <Icon name="quote" size={20} /> Créer le devis
          </Button>
        )}

        </div>

        <div className="min-w-0 space-y-3 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <RequestOverview request={request} />
          {inventory.length > 0 && (
            <Card title={`Inventaire du client (${itemCount(inventory)} objet${itemCount(inventory) > 1 ? 's' : ''})`}>
              <InventoryList items={inventory} />
              <p className="mt-2 text-xs text-encre/50">Repris dans le devis créé depuis cette demande (modifiable).</p>
            </Card>
          )}
          {request.photos.length > 0 && (
            <Card title={`Photos du client (${request.photos.length})`}>
              <RequestPhotos paths={request.photos} />
            </Card>
          )}
        </div>

        <div className="space-y-3 lg:col-start-2 lg:row-start-2">
        <Card title="Client">
          <p className="text-lg font-bold leading-tight">{request.name}</p>
          {request.data.Profil?.trim() && <p className="text-sm text-encre/60">{request.data.Profil.trim()}</p>}
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            {request.phone && (
              <a href={`tel:${request.phone.replace(/[^\d+]/g, '')}`} className="flex min-h-11 items-center gap-2 rounded-xl border border-vert/25 px-3 text-sm font-semibold text-vert">
                <Icon name="phone" size={18} /> {request.phone}
              </a>
            )}
            {request.email && (
              <a href={`mailto:${request.email}`} className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-vert/25 px-3 text-sm font-semibold text-vert">
                <Icon name="mail" size={18} /> <span className="truncate">{request.email}</span>
              </a>
            )}
            {canWhatsApp && (
              <a
                href={whatsappUrl(request.phone, photoText)}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-11 items-center gap-2 rounded-xl bg-[#1f8f4e] px-3 text-sm font-semibold text-white"
              >
                <Icon name="camera" size={18} /> Demander des photos
              </a>
            )}
          </div>
        </Card>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
          {state === 'sans_suite' ? (
            <Button variant="secondary" disabled={busy} onClick={() => void setStatus(request.quoteId ? 'devis' : 'nouvelle')}>
              Remettre « à traiter »
            </Button>
          ) : state !== 'traitee' ? (
            <Button variant="secondary" disabled={busy} onClick={() => void setStatus('sans_suite')}>
              Ne pas donner suite
            </Button>
          ) : null}
          {member.role === 'owner' && (
            <Button variant="danger" disabled={busy} onClick={() => void remove()}>
              <Icon name="trash" size={18} /> Supprimer
            </Button>
          )}
        </div>
        <p className="px-1 text-xs text-encre/50">
          Données personnelles envoyées par le client via le site : à n’utiliser que pour sa demande. Supprimez une demande dont vous
          n’avez plus besoin.
        </p>
        </div>
      </main>
    </>
  )
}

/** Photos jointes par le client : vignettes, touchées → photo en grand (nouvel onglet). Liens signés d'une heure. */
function RequestPhotos({ paths }: { paths: string[] }) {
  const [urls, setUrls] = useState<Record<string, string | null>>({})
  const key = paths.join('|')
  useEffect(() => {
    let active = true
    for (const path of key.split('|'))
      data
        .requestPhotoUrl(path)
        .then((url) => active && setUrls((u) => ({ ...u, [path]: url })))
        .catch(() => active && setUrls((u) => ({ ...u, [path]: null })))
    return () => {
      active = false
    }
  }, [key])
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {paths.map((path, i) => {
        const url = urls[path]
        return (
          <li key={path} className="aspect-square overflow-hidden rounded-xl bg-creme">
            {url ? (
              <a href={url} target="_blank" rel="noreferrer" aria-label={`Photo ${i + 1} en grand`}>
                <img src={url} alt={`Photo ${i + 1} du client`} loading="lazy" className="h-full w-full object-cover" />
              </a>
            ) : (
              <span className="flex h-full items-center justify-center p-1 text-center text-xs text-encre/50">
                {url === null ? 'Photo indisponible' : 'Chargement…'}
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
