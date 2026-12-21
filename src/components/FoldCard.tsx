import { useId, useState, type ReactNode } from 'react'
import { Icon } from './Icons'

const KEY = 'ginier.v2.fold'

function readFold(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, boolean>
  } catch {
    return {}
  }
}

/**
 * Carte repliable : le titre et un résumé restent visibles, le contenu s'ouvre au toucher.
 * Fermée par défaut ; le choix ouvert/fermé est retenu sur l'appareil (par `name`).
 */
export function FoldCard({ name, title, summary, children }: { name: string; title: string; summary?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(() => readFold()[name] === true)
  const id = useId()

  function toggle() {
    const next = !open
    setOpen(next)
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...readFold(), [name]: next }))
    } catch {
      /* stockage plein ou indisponible : sans importance */
    }
  }

  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={toggle}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-creme/60"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-titre text-base text-vert">{title}</span>
          {summary && <span className="block truncate text-sm text-encre/60">{summary}</span>}
        </span>
        <Icon name="chevron" size={20} className={`shrink-0 text-vert transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div id={id} className="border-t border-vert/10 p-4">
          {children}
        </div>
      )}
    </section>
  )
}
