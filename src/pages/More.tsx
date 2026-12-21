import { useSession } from '../App'
import { Header } from '../components/Header'
import { Icon, type IconName } from '../components/Icons'
import { dataMode } from '../data'
import { signOut } from '../data/auth'

/** Onglet « Plus » : clients, export comptable, réglages, compte. */
export default function MorePage() {
  const session = useSession()
  const isOwner = session.member.role === 'owner'
  const initial = (session.member.name.trim()[0] ?? '?').toUpperCase()

  return (
    <>
      <Header title="Plus" />
      <main className="mx-auto max-w-3xl space-y-5 p-3 pb-6">
        <section className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-vert font-titre text-lg text-creme-2">
            {initial}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{session.member.name}</p>
            <p className="truncate text-sm text-encre/60">
              {dataMode === 'demo' ? 'Mode démo, sans compte' : `${session.email} · ${isOwner ? 'patron' : 'employé'}`}
            </p>
          </div>
          {dataMode === 'supabase' && (
            <button
              type="button"
              onClick={() => signOut()}
              className="flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-encre/70 hover:bg-creme"
            >
              <Icon name="logout" size={20} />
              Déconnexion
            </button>
          )}
        </section>

        <Group title="Équipe et planning">
          <Row href="#/planning" icon="calendar" tone="vert" label="Planning" detail="Déménagements acceptés, export vers le calendrier" />
          <Row href="#/heures" icon="clock" tone="terre" label="Heures" detail="Heures de l’équipe, totaux par semaine et par mois" />
        </Group>

        <Group title="Gestion">
          <Row href="#/clients" icon="users" tone="vert" label="Clients" detail="Fiches, historique, devis et factures" />
          <Row href="#/export" icon="download" tone="ciel" label="Export comptable" detail="Factures, dépenses, photos des tickets, heures" />
        </Group>

        <Group title={isOwner ? 'Réglages' : 'Réglages (lecture seule)'}>
          <Row href="#/parametres/entreprise" icon="building" tone="vert" label="Entreprise et TVA" detail="Coordonnées, logo du PDF, TVA" />
          <Row href="#/parametres/devis" icon="quote" tone="vert" label="Devis et relances" detail="Validité, relances, catalogue, messages, conditions" />
          <Row href="#/parametres/facturation" icon="card" tone="ciel" label="Facturation" detail="IBAN, bulletin QR, délai, messages" />
          <Row href="#/parametres/depenses" icon="tag" tone="terre" label="Dépenses" detail="Catégories des tickets" />
          <Row href="#/parametres/equipe" icon="users" tone="terre" label="Équipe" detail="Employés proposés pour les heures" />
          <Row href="#/parametres/sauvegarde" icon="save" tone="encre" label="Sauvegarde et import" detail="Export complet, reprise de l’ancienne version" />
        </Group>

        <div className="flex flex-col items-center gap-1 pt-2 text-xs text-encre/40">
          <img src="/icone.svg" alt="" className="h-12 w-12 opacity-80" />
          Devis Ginier & Co · v{__APP_VERSION__} · {dataMode === 'supabase' ? 'Supabase' : 'démo'}
        </div>
      </main>
    </>
  )
}

const TONES = {
  vert: 'bg-vert/10 text-vert',
  ciel: 'bg-ciel/10 text-ciel',
  terre: 'bg-terre/10 text-terre',
  encre: 'bg-encre/8 text-encre/70',
} as const

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-1.5 px-1 text-xs font-bold tracking-wide text-encre/50 uppercase">{title}</h2>
      <ul className="divide-y divide-vert/10 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">{children}</ul>
    </section>
  )
}

function Row({ href, icon, tone, label, detail }: { href: string; icon: IconName; tone: keyof typeof TONES; label: string; detail: string }) {
  return (
    <li>
      <a href={href} className="flex min-h-16 items-center gap-3 px-4 py-2.5 hover:bg-creme-2 active:bg-creme">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONES[tone]}`}>
          <Icon name={icon} size={22} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{label}</span>
          <span className="block truncate text-sm text-encre/55">{detail}</span>
        </span>
        <Icon name="chevron" size={18} className="shrink-0 text-encre/30" />
      </a>
    </li>
  )
}
