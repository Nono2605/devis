import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useSession } from '../App'
import { dataMode } from '../data'
import { signOut } from '../data/auth'
import type { Route } from '../router'
import { Icon, type IconName } from './Icons'

/**
 * Menu latéral.
 * - Téléphone et tablette : tiroir qui s'ouvre avec le bouton ☰ ou en glissant depuis le bord gauche,
 *   et se ferme en touchant le fond, en glissant vers la gauche, avec Échap ou en choisissant une page.
 * - Grand écran (≥ 1024 px) : toujours visible à gauche.
 */

const MenuContext = createContext<() => void>(() => {})

/** Bouton ☰ des barres du haut (caché sur grand écran, où le menu est toujours visible) */
export function MenuButton({ light = true }: { light?: boolean }) {
  const open = useContext(MenuContext)
  return (
    <button
      type="button"
      onClick={open}
      aria-label="Ouvrir le menu"
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl lg:hidden ${light ? 'hover:bg-vert-2' : 'hover:bg-creme'}`}
    >
      <Icon name="menu" />
    </button>
  )
}

type Tone = 'vert' | 'ciel' | 'terre'

interface Item {
  href: string
  label: string
  icon: IconName
  tone: Tone
  match: Route['name'][]
  badge?: number
}

const ACTIVE: Record<Tone, string> = {
  vert: 'bg-vert text-creme-2',
  ciel: 'bg-ciel text-white',
  terre: 'bg-terre text-white',
}
const ICON: Record<Tone, string> = {
  vert: 'text-vert',
  ciel: 'text-ciel',
  terre: 'text-terre',
}

const WIDTH = 288 // px, w-72
const EDGE = 24 // zone du bord gauche qui ouvre le menu au glissement

export function SideNavLayout({
  route,
  badges,
  children,
}: {
  route: Route
  badges: { toRemind: number; overdue: number; newRequests: number }
  children: ReactNode
}) {
  const session = useSession()
  const [open, setOpen] = useState(false)
  const [drag, setDrag] = useState<number | null>(null) // décalage en px pendant le glissement (0 = ouvert)
  const touch = useRef<{ x: number; y: number; mode: 'open' | 'close'; locked: boolean | null; last: number | null } | null>(null)
  const panel = useRef<HTMLElement>(null)
  const opener = useRef<HTMLElement | null>(null)

  const openMenu = useCallback(() => {
    opener.current = document.activeElement as HTMLElement | null
    setOpen(true)
  }, [])
  const close = useCallback(() => setOpen(false), [])

  // Fermer en changeant de page
  useEffect(() => setOpen(false), [route])

  // Échap, focus dans le menu, pas de défilement de la page derrière
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panel.current?.querySelector<HTMLElement>('[aria-current="page"], a')?.focus({ preventScroll: true })
    const back = opener.current
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      back?.focus?.({ preventScroll: true })
    }
  }, [open])

  // Glissement : depuis le bord gauche pour ouvrir, vers la gauche pour fermer
  useEffect(() => {
    const isWide = () => window.matchMedia('(min-width: 1024px)').matches
    function onStart(e: TouchEvent) {
      const t = e.touches[0]
      if (!t || isWide()) return
      if (!open && t.clientX <= EDGE) touch.current = { x: t.clientX, y: t.clientY, mode: 'open', locked: null, last: null }
      else if (open) touch.current = { x: t.clientX, y: t.clientY, mode: 'close', locked: null, last: null }
    }
    function onMove(e: TouchEvent) {
      const st = touch.current
      const t = e.touches[0]
      if (!st || !t) return
      const dx = t.clientX - st.x
      const dy = t.clientY - st.y
      if (st.locked === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) st.locked = Math.abs(dx) > Math.abs(dy)
      if (!st.locked) return
      st.last = st.mode === 'open' ? Math.min(0, -WIDTH + dx) : Math.min(0, dx)
      setDrag(st.last)
    }
    function onEnd() {
      const st = touch.current
      touch.current = null
      if (st?.locked && st.last !== null) setOpen(st.last > -WIDTH / 2)
      setDrag(null)
    }
    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: true })
    document.addEventListener('touchend', onEnd)
    document.addEventListener('touchcancel', onEnd)
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', onEnd)
    }
  }, [open])

  const main: Item[] = [
    { href: '#/', label: 'Accueil', icon: 'home', tone: 'vert', match: ['home'], badge: badges.toRemind },
    { href: '#/demandes', label: 'Demandes', icon: 'inbox', tone: 'terre', match: ['requests', 'request'], badge: badges.newRequests },
    { href: '#/devis', label: 'Devis', icon: 'quote', tone: 'vert', match: ['list', 'quote', 'newQuote'] },
    { href: '#/factures', label: 'Factures', icon: 'invoice', tone: 'ciel', match: ['invoices', 'invoice'], badge: badges.overdue },
    { href: '#/depenses', label: 'Dépenses', icon: 'wallet', tone: 'terre', match: ['expenses', 'expense'] },
  ]
  const team: Item[] = [
    { href: '#/planning', label: 'Planning', icon: 'calendar', tone: 'vert', match: ['planning'] },
    { href: '#/employes', label: 'Employés', icon: 'users', tone: 'vert', match: ['employees', 'employee'] },
    { href: '#/heures', label: 'Heures', icon: 'clock', tone: 'terre', match: ['hours', 'hoursEntry'] },
  ]
  const manage: Item[] = [
    { href: '#/clients', label: 'Clients', icon: 'users', tone: 'vert', match: ['clients', 'client', 'newClient'] },
    ...(session.member.role === 'owner' || dataMode === 'demo'
      ? [{ href: '#/revenus', label: 'Revenus', icon: 'chart', tone: 'vert', match: ['revenue'] } satisfies Item]
      : []),
    { href: '#/export', label: 'Export comptable', icon: 'download', tone: 'ciel', match: ['export'] },
    { href: '#/plus', label: 'Réglages', icon: 'settings', tone: 'vert', match: ['more', 'settings'] },
  ]

  const shown = open || drag !== null
  const offset = drag ?? (open ? 0 : -WIDTH)
  const initial = (session.member.name.trim()[0] ?? '?').toUpperCase()

  return (
    <MenuContext.Provider value={openMenu}>
      {/* Fond assombri (téléphone) */}
      <div
        aria-hidden
        onClick={close}
        className={`fixed inset-0 z-50 bg-encre/50 lg:hidden ${shown ? '' : 'pointer-events-none'} ${drag === null ? 'transition-opacity duration-300' : ''}`}
        style={{ opacity: shown ? 1 + offset / WIDTH : 0 }}
      />

      <aside
        ref={panel}
        id="menu-principal"
        aria-label="Menu principal"
        role={open ? 'dialog' : undefined}
        aria-modal={open ? true : undefined}
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-creme-2 shadow-2xl will-change-transform max-lg:translate-x-(--nav-x) lg:z-30 lg:shadow-none lg:ring-1 lg:ring-vert/10 ${
          drag === null ? 'transition-transform duration-300 ease-out' : ''
        } ${shown ? '' : 'max-lg:invisible'}`}
        style={{ '--nav-x': `${offset}px` } as React.CSSProperties}
      >
        <div className="pt-safe relative overflow-hidden bg-vert text-creme-2">
          <img src="/mascotte-creme.svg" alt="" className="pointer-events-none absolute -right-5 -bottom-8 h-28 w-28 opacity-20" />
          <div className="relative flex items-start justify-between px-4 pt-3 pb-3">
            <img src="/logo-creme.svg" alt="Ginier & Co" className="h-8 w-auto" />
            <button type="button" onClick={close} aria-label="Fermer le menu" className="-mt-1.5 -mr-2 flex h-11 w-11 items-center justify-center rounded-xl hover:bg-vert-2 lg:hidden">
              <Icon name="close" />
            </button>
          </div>
          <div className="relative flex items-center gap-3 px-4 pb-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-creme font-titre text-vert">{initial}</span>
            <div className="min-w-0">
              <p className="truncate font-semibold">{session.member.name}</p>
              <p className="truncate text-xs text-creme/70">
                {dataMode === 'demo' ? 'Mode démo' : session.member.role === 'owner' ? 'Patron' : 'Employé'}
              </p>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3" aria-label="Pages">
          <NavGroup items={main} route={route} />
          <NavGroup title="Équipe" items={team} route={route} />
          <NavGroup title="Gestion" items={manage} route={route} />
        </nav>

        <div className="pb-safe border-t border-vert/10 px-3 py-2">
          {dataMode === 'supabase' && (
            <button
              type="button"
              onClick={() => signOut()}
              className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-encre/70 hover:bg-creme"
            >
              <Icon name="logout" size={20} /> Déconnexion
            </button>
          )}
          <p className="px-3 py-1 text-xs text-encre/40">Devis Ginier & Co · v{__APP_VERSION__}</p>
        </div>
      </aside>

      {/* Pendant que le tiroir est ouvert, la page derrière n'est ni cliquable ni lue par VoiceOver */}
      <div className="lg:pl-72" inert={open}>
        {children}
      </div>
    </MenuContext.Provider>
  )
}

function NavGroup({ title, items, route }: { title?: string; items: Item[]; route: Route }) {
  return (
    <div>
      {title && <h2 className="mb-1 px-3 text-xs font-bold tracking-wide text-encre/45 uppercase">{title}</h2>}
      <ul className="space-y-0.5">
        {items.map((it) => {
          const active = it.match.includes(route.name)
          return (
            <li key={it.href}>
              <a
                href={it.href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-3 font-semibold transition-colors ${
                  active ? ACTIVE[it.tone] : 'text-encre/80 hover:bg-creme active:bg-creme'
                }`}
              >
                <Icon name={it.icon} size={22} className={active ? '' : ICON[it.tone]} />
                <span className="flex-1">{it.label}</span>
                {it.badge ? (
                  <span className={`min-w-6 rounded-full px-1.5 text-center text-xs leading-6 font-bold ${active ? 'bg-white/25' : 'bg-terre text-white'}`}>
                    {it.badge}
                  </span>
                ) : null}
              </a>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
