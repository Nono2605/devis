import type { ReactNode } from 'react'
import { box, label } from './Overview'

/** Progression d'un formulaire par étapes : chaque étape se rouvre d'un toucher */
export function StepProgress({ steps, step, onGo }: { steps: readonly { key: string; label: string }[]; step: number; onGo: (i: number) => void }) {
  return (
    <nav aria-label="Étapes" className="sticky top-[calc(env(safe-area-inset-top)+3.5rem)] z-20 border-b border-vert/10 bg-creme-2/95 backdrop-blur">
      <ol className="mx-auto flex max-w-3xl gap-1 px-3 py-2">
        {steps.map((s, i) => (
          <li key={s.key} className="flex-1">
            <button
              type="button"
              onClick={() => onGo(i)}
              aria-current={i === step ? 'step' : undefined}
              aria-label={`${i + 1}. ${s.label}`}
              className="flex w-full flex-col items-center gap-1 py-1"
            >
              <span className={`h-1.5 w-full rounded-full ${i < step ? 'bg-vert' : i === step ? 'bg-terre' : 'bg-vert/15'}`} />
              <span className={`hidden text-[11px] sm:block ${i === step ? 'font-bold text-vert' : 'text-encre/50'}`}>{s.label}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** Partie du récapitulatif, avec « Modifier » qui rouvre l'étape */
export function StepPart({ title, onEdit, children }: { title: string; onEdit: () => void; children: ReactNode }) {
  return (
    <section className={box}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className={label}>{title}</h3>
        <button type="button" onClick={onEdit} className="-mr-2 min-h-11 rounded-xl px-3 text-sm font-semibold text-vert hover:bg-vert/10">
          Modifier
        </button>
      </div>
      {children}
    </section>
  )
}
