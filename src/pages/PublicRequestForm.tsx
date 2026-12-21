import { useEffect, useState, type ReactNode } from 'react'
import { Icon } from '../components/Icons'
import { Button, Field, TextArea } from '../components/ui'
import {
  ELEVATORS,
  FITTING_OPTIONS,
  FLOORS,
  FURNITURE_OPTIONS,
  linkInfo,
  PARKING,
  SERVICES,
  submitLinkForm,
  type LinkInfo,
} from '../lib/publicForm'

/**
 * Formulaire de demande de devis ouvert par un client depuis un lien (#/formulaire/<jeton>), sans compte.
 * Mêmes champs que le formulaire du site.
 */
export default function PublicRequestForm({ token }: { token: string }) {
  const [info, setInfo] = useState<LinkInfo | null>(null)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    let active = true
    void linkInfo(token).then((i) => active && setInfo(i))
    return () => {
      active = false
    }
  }, [token])

  const company = info?.status === 'ok' ? info.company : { name: '', phone: '' }

  return (
    <div className="min-h-dvh bg-creme pb-safe">
      <header className="pt-safe bg-vert text-creme-2">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-4">
          <img src="/logo-creme.svg" alt={company.name || 'Ginier & Co'} className="h-10 w-auto" />
          <div className="min-w-0">
            <h1 className="font-titre text-xl leading-tight">Demande de devis</h1>
            {company.name && <p className="truncate text-sm text-creme-2/80">{company.name}</p>}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-2xl p-3">
        {!info ? (
          <p className="p-6 text-center text-encre/60">Chargement…</p>
        ) : sent ? (
          <Message icon="check" title="Merci, votre demande est envoyée !">
            Nous l’étudions et revenons vers vous rapidement avec un devis.
            {company.phone ? ` Une question ? ${company.phone}` : ''}
          </Message>
        ) : info.status !== 'ok' ? (
          <Message icon={info.status === 'used' ? 'check' : 'close'} title={info.message}>
            {info.status === 'used'
              ? 'Nous avons bien reçu vos informations.'
              : info.status === 'error'
                ? 'Réessayez dans un moment.'
                : 'Demandez-nous un nouveau lien si besoin.'}
          </Message>
        ) : (
          <RequestForm token={token} info={info} onSent={() => setSent(true)} onClosed={setInfo} />
        )}
      </main>
    </div>
  )
}

function Message({ icon, title, children }: { icon: 'check' | 'close'; title: string; children: ReactNode }) {
  return (
    <div className="mt-4 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-vert/10">
      <span className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full ${icon === 'check' ? 'bg-vert/10 text-vert' : 'bg-terre/10 text-terre'}`}>
        <Icon name={icon} size={30} />
      </span>
      <h2 className="font-titre text-xl text-vert">{title}</h2>
      <p className="mt-2 text-encre/70">{children}</p>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10">
      <h2 className="mb-3 font-titre text-base text-vert">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

function Choice({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-encre/70">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={value === o}
            onClick={() => onChange(value === o ? '' : o)}
            className={`min-h-11 rounded-xl px-3 text-sm font-semibold ring-1 ${value === o ? 'bg-vert text-creme-2 ring-vert' : 'bg-creme-2 text-vert ring-vert/20'}`}
          >
            {o}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function Select({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-encre/70">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full rounded-xl border border-vert/20 bg-creme-2 px-3 text-[16px] outline-none focus:border-vert"
      >
        <option value="">—</option>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  )
}

function Checks({ label, options, value, onChange }: { label: string; options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-encre/70">{label}</legend>
      <div className="grid gap-1 sm:grid-cols-2">
        {options.map((o) => (
          <label key={o} className="flex min-h-11 items-center gap-3 rounded-xl px-2 hover:bg-creme">
            <input
              type="checkbox"
              className="h-5 w-5 accent-[#01432e]"
              checked={value.includes(o)}
              onChange={(e) => onChange(e.target.checked ? [...value, o] : value.filter((x) => x !== o))}
            />
            <span>{o}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function RequestForm({
  token,
  info,
  onSent,
  onClosed,
}: {
  token: string
  info: Extract<LinkInfo, { status: 'ok' }>
  onSent: () => void
  onClosed: (i: LinkInfo) => void
}) {
  const [f, setF] = useState<Record<string, string>>({ Nom: info.name, Telephone: info.phone, email: info.email })
  const [furniture, setFurniture] = useState<string[]>([])
  const [fitting, setFitting] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const v = (k: string) => f[k] ?? ''
  const set = (k: string) => (value: string) => setF((x) => ({ ...x, [k]: value }))
  const input = (k: string) => ({ value: v(k), onChange: (e: { target: { value: string } }) => set(k)(e.target.value) })
  const moving = v('Prestation') !== 'Aménagement d’intérieur'

  async function submit() {
    setError('')
    if (!v('Nom').trim()) return setError('Indiquez votre nom.')
    if (!v('Telephone').trim() && !v('email').trim()) return setError('Indiquez un téléphone ou un e-mail pour vous répondre.')
    setBusy(true)
    const fields: Record<string, string> = {}
    for (const [k, value] of Object.entries(f)) if (value.trim()) fields[k] = value.trim()
    if (furniture.length) fields.Meubles = furniture.join(', ')
    if (fitting.length) fields.Amenagement = fitting.join(', ')
    const problem = await submitLinkForm(token, fields)
    setBusy(false)
    if (!problem) return onSent()
    if (problem.status === 'used' || problem.status === 'expired' || problem.status === 'invalid') return onClosed(problem)
    setError(problem.message)
  }

  return (
    <form
      className="space-y-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <p className="px-1 pt-1 text-encre/70">
        {info.name ? `Bonjour ${info.name}, ` : 'Bonjour, '}quelques informations pour préparer votre devis. Tout est facultatif sauf vos
        coordonnées.
      </p>

      <Section title="Votre demande">
        <Choice label="Vous êtes" options={['Particulier', 'Entreprise']} value={v('Profil')} onChange={set('Profil')} />
        <Choice label="Prestation" options={SERVICES} value={v('Prestation')} onChange={set('Prestation')} />
        <Field label="Date souhaitée" placeholder="ex. 15.03.2027 ou début mars" {...input('Date_souhaitee')} />
      </Section>

      <Section title={moving ? 'Départ' : 'Adresse'}>
        <Field label="Adresse" autoComplete="street-address" {...input('Adresse_depart')} />
        <div className="grid grid-cols-2 gap-3">
          <Select label="Étage" options={FLOORS} value={v('Etage_depart')} onChange={set('Etage_depart')} />
          <Select label="Ascenseur" options={ELEVATORS} value={v('Ascenseur_depart')} onChange={set('Ascenseur_depart')} />
        </div>
      </Section>

      {moving && (
        <Section title="Arrivée">
          <Field label="Adresse" {...input('Adresse_arrivee')} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Étage" options={FLOORS} value={v('Etage_arrivee')} onChange={set('Etage_arrivee')} />
            <Select label="Ascenseur" options={ELEVATORS} value={v('Ascenseur_arrivee')} onChange={set('Ascenseur_arrivee')} />
          </div>
          <Select label="Stationnement du camion" options={PARKING} value={v('Stationnement')} onChange={set('Stationnement')} />
        </Section>
      )}

      <Section title="Volume">
        <Choice label="Logement" options={['Appartement', 'Maison']} value={v('Type_logement')} onChange={set('Type_logement')} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nombre de pièces" inputMode="decimal" {...input('Nombre_pieces')} />
          <Field label="Surface (m²)" inputMode="numeric" {...input('Surface_m2')} />
        </div>
        <Field label="Nombre de meubles (environ)" inputMode="numeric" {...input('Nombre_meubles')} />
        <TextArea label="Meubles et objets lourds ou fragiles" placeholder="ex. piano, armoire 3 portes, frigo américain…" {...input('Descriptif_meubles')} />
        <div className="grid grid-cols-3 gap-3">
          <Field label="Cartons S" inputMode="numeric" {...input('Cartons_S')} />
          <Field label="Cartons M" inputMode="numeric" {...input('Cartons_M')} />
          <Field label="Cartons L" inputMode="numeric" {...input('Cartons_L')} />
        </div>
      </Section>

      <Section title="Services en plus">
        <Checks label="Meubles et cartons" options={FURNITURE_OPTIONS} value={furniture} onChange={setFurniture} />
        <Checks label="Aménagement" options={FITTING_OPTIONS} value={fitting} onChange={setFitting} />
      </Section>

      <Section title="Précisions">
        <TextArea label="Autre chose à nous dire ?" {...input('Precisions')} />
      </Section>

      <Section title="Vos coordonnées">
        <Field label="Nom et prénom *" autoComplete="name" {...input('Nom')} />
        <Field label="Téléphone" type="tel" autoComplete="tel" {...input('Telephone')} />
        <Field label="E-mail" type="email" autoComplete="email" {...input('email')} />
      </Section>

      {error && <p className="rounded-xl bg-terre/10 p-3 text-sm text-terre">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? 'Envoi…' : 'Envoyer ma demande'}
      </Button>
      <div className="pb-6" />
    </form>
  )
}
