import { useState } from 'react'
import { data } from '../data'
import { useRequestLinks, useSettings } from '../data/hooks'
import { formatDate, formatDateTime } from '../lib/format'
import { mailtoUrl, normalizePhoneForWhatsApp, whatsappUrl } from '../lib/phone'
import { linkMessage, linkUrl } from '../lib/publicForm'
import type { RequestLink } from '../types'
import { Icon } from './Icons'
import { Button, Field, Sheet } from './ui'

function smsUrl(phone: string, text: string): string {
  const n = normalizePhoneForWhatsApp(phone)
  return `sms:${n ? `+${n}` : ''}?&body=${encodeURIComponent(text)}`
}

const linkState = (l: RequestLink): 'rempli' | 'expiré' | 'en attente' =>
  l.usedAt ? 'rempli' : new Date(l.expiresAt).getTime() < Date.now() ? 'expiré' : 'en attente'

/** Les façons d'envoyer un lien : WhatsApp, SMS, e-mail, partage, copie. */
function SendLink({ link }: { link: RequestLink }) {
  const { settings } = useSettings()
  const [copied, setCopied] = useState(false)
  const url = linkUrl(link.token)
  const text = linkMessage(link.name, url, settings.company.name)
  const btn = 'flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold'

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      window.prompt('Copiez le lien :', url)
    }
  }

  return (
    <div className="space-y-2">
      <p className="break-all rounded-xl bg-white p-3 text-sm text-encre/70 ring-1 ring-vert/15">{url}</p>
      <div className="grid grid-cols-2 gap-2">
        <a href={whatsappUrl(link.phone, text)} target="_blank" rel="noreferrer" className={`${btn} bg-[#1f8f4e] text-white`}>
          WhatsApp
        </a>
        <a href={smsUrl(link.phone, text)} className={`${btn} border border-vert/25 bg-white text-vert`}>
          SMS
        </a>
        {link.email && (
          <a href={mailtoUrl(link.email, 'Votre demande de devis', text)} className={`${btn} border border-vert/25 bg-white text-vert`}>
            <Icon name="mail" size={18} /> E-mail
          </a>
        )}
        {'share' in navigator && (
          <button type="button" className={`${btn} border border-vert/25 bg-white text-vert`} onClick={() => void navigator.share({ text }).catch(() => undefined)}>
            Partager…
          </button>
        )}
        <button type="button" className={`${btn} border border-vert/25 bg-white text-vert`} onClick={() => void copy()}>
          {copied ? '✓ Copié' : 'Copier le lien'}
        </button>
      </div>
      <p className="text-xs text-encre/50">
        Valable 48 h (jusqu’au {formatDateTime(link.expiresAt)}), pour une seule demande : une fois le formulaire envoyé, le lien ne marche plus. La demande remplie arrive dans cette page,
        avec une notification.
      </p>
    </div>
  )
}

/** « Envoyer un formulaire » : crée un lien personnel puis propose de l'envoyer. */
export function NewLinkSheet({
  open,
  onClose,
  initial = { name: '', phone: '', email: '' },
}: {
  open: boolean
  onClose: () => void
  initial?: { name: string; phone: string; email: string }
}) {
  const [who, setWho] = useState(initial)
  const [link, setLink] = useState<RequestLink | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function close() {
    setWho(initial)
    setLink(null)
    setError('')
    onClose()
  }

  async function create() {
    setBusy(true)
    setError('')
    try {
      setLink(await data.createRequestLink(who))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Création du lien impossible')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={close} title="Envoyer un formulaire">
      {link ? (
        <SendLink link={link} />
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-encre/70">
            Pour un client qui ne passe pas par le site (bouche à oreille, appel…) : il reçoit un lien vers le formulaire de demande,
            le remplit sur son téléphone, et la demande arrive ici. Tout est facultatif : le nom et le téléphone pré-remplissent le
            formulaire et le message.
          </p>
          <Field label="Nom du client" value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} autoComplete="off" />
          <Field label="Téléphone" type="tel" value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} />
          <Field label="E-mail" type="email" value={who.email} onChange={(e) => setWho({ ...who, email: e.target.value })} />
          {error && <p className="text-sm text-red-700">{error}</p>}
          <Button className="w-full" disabled={busy} onClick={() => void create()}>
            {busy ? 'Création…' : 'Créer le lien'}
          </Button>
        </div>
      )}
    </Sheet>
  )
}

/** Liens envoyés pas encore remplis (et ceux expirés récemment) : renvoyer ou retirer. */
export function PendingLinks() {
  const { data: links } = useRequestLinks()
  const [open, setOpen] = useState<RequestLink | null>(null)
  const recent = Date.now() - 14 * 24 * 3600 * 1000
  const shown = links.filter((l) => !l.usedAt && new Date(l.expiresAt).getTime() > recent)
  if (!shown.length) return null

  async function remove(l: RequestLink) {
    if (!confirm('Retirer ce lien ? Le formulaire ne s’ouvrira plus.')) return
    try {
      await data.deleteRequestLink(l.id)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Suppression impossible')
    }
  }

  return (
    <section>
      <h2 className="px-1 pb-1 pt-2 font-titre text-lg text-vert">Formulaires envoyés, en attente</h2>
      <ul className="divide-y divide-vert/10 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
        {shown.map((l) => {
          const st = linkState(l)
          return (
            <li key={l.id} className="flex items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{l.name || l.phone || 'Sans nom'}</span>
                <span className="block text-xs text-encre/55">
                  Envoyé le {formatDate(l.createdAt.slice(0, 10))} · {st === 'expiré' ? 'expiré' : `valable jusqu’au ${formatDateTime(l.expiresAt)}`}
                </span>
              </span>
              {st === 'en attente' && (
                <Button variant="ghost" className="shrink-0 px-3 text-sm" onClick={() => setOpen(l)}>
                  Renvoyer
                </Button>
              )}
              <button type="button" aria-label="Retirer le lien" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-encre/50 hover:bg-creme" onClick={() => void remove(l)}>
                <Icon name="trash" size={18} />
              </button>
            </li>
          )
        })}
      </ul>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={`Lien pour ${open?.name || open?.phone || 'le client'}`}>
        {open && <SendLink link={open} />}
      </Sheet>
    </section>
  )
}
