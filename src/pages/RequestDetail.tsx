import { useEffect, useState } from 'react'
import { useSession } from '../App'
import { BackLink, Header } from '../components/Header'
import { Icon } from '../components/Icons'
import { ErrorBox } from '../components/QuoteCard'
import { Button, Card } from '../components/ui'
import { data } from '../data'
import { useRequest, useSettings } from '../data/hooks'
import { formatDateTime } from '../lib/format'
import { whatsappUrl } from '../lib/phone'
import { REQUEST_STATE, requestSections, requestSource, requestState } from '../lib/requests'
import { navigate } from '../router'
import type { Quote, QuoteRequest, RequestStatus } from '../types'

/** Les détails de la demande, section par section (aussi affichés pendant la saisie du devis). */
export function RequestFields({ request }: { request: QuoteRequest }) {
  const sections = requestSections(request)
  if (sections.length === 0) return <p className="text-sm text-encre/60">Aucun détail en plus des coordonnées.</p>
  return (
    <div className="space-y-4">
      {sections.map((s) => (
        <div key={s.title}>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-encre/50">{s.title}</h3>
          <dl className="space-y-1.5 text-sm">
            {s.rows.map((row) => (
              <div key={row.label} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
                <dt className="text-encre/60">{row.label}</dt>
                <dd className="whitespace-pre-line break-words">{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  )
}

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
  const photoText = `Bonjour ${request.name}, merci pour votre demande de devis${company ? ` auprès de ${company}` : ''}. Pour vous faire une offre précise, pourriez-vous nous envoyer quelques photos des meubles et des pièces ? Merci !`
  const canWhatsApp = !!request.phone.replace(/\D/g, '')

  return (
    <>
      <Header title={request.name || 'Demande'} subtitle={`${requestSource(request)} · ${formatDateTime(request.createdAt)}`} left={<BackLink href="#/demandes" />} />
      <main className="mx-auto max-w-3xl space-y-3 p-3 pb-10">
        <div className="flex items-center gap-2 px-1">
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${st.tone}`}>{st.label}</span>
          {request.desiredDate && <span className="text-sm text-encre/60">Date souhaitée : {request.desiredDate}</span>}
        </div>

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

        <Card title="Coordonnées">
          <p className="font-semibold">{request.name}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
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

        <Card title="Ce que le client demande">
          <RequestFields request={request} />
        </Card>

        {request.photos.length > 0 && (
          <Card title={`Photos du client (${request.photos.length})`}>
            <RequestPhotos paths={request.photos} />
          </Card>
        )}

        <div className="grid gap-2 sm:grid-cols-2">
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
