import type { ReactNode } from 'react'
import { Icon } from './Icons'
import { MenuButton } from './SideNav'

/**
 * Barre du haut. Écran principal : bouton ☰ du menu + titre. Sous-écran : flèche retour (`back`) + titre.
 * `left` remplace la flèche (bouton retour personnalisé).
 */
export function Header({
  title,
  subtitle,
  back,
  left,
  right,
}: {
  title: string
  subtitle?: string
  back?: string
  left?: ReactNode
  right?: ReactNode
}) {
  return (
    <header className="pt-safe sticky top-0 z-30 bg-vert text-creme-2 shadow-sm">
      <div className="mx-auto flex min-h-14 max-w-3xl items-center gap-1 px-2">
        {left ?? (back ? <BackLink href={back} /> : <MenuButton />)}
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-titre text-lg leading-tight">{title}</h1>
          {subtitle && <p className="truncate text-xs text-creme/70">{subtitle}</p>}
        </div>
        {right}
      </div>
    </header>
  )
}

export function BackLink({ href }: { href: string }) {
  return (
    <a href={href} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-vert-2" aria-label="Retour">
      <Icon name="back" />
    </a>
  )
}

/** Bouton d'action clair dans la barre du haut (« + Nouveau ») */
export function HeaderAction({ onClick, children, label }: { onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-full bg-creme px-3.5 text-sm font-semibold text-vert hover:bg-white"
    >
      {children}
    </button>
  )
}
