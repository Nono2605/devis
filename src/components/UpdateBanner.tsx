import { useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'
import { Icon } from './Icons'

/** Vérifie les mises à jour toutes les 30 minutes, et à chaque retour dans l'app */
const CHECK_EVERY = 30 * 60 * 1000

/**
 * Mise à jour de l'app installée sur l'écran d'accueil (iPhone).
 * Une app installée reste souvent ouverte en arrière-plan et ne revérifie pas seule : on demande au
 * service worker de chercher une nouvelle version au retour dans l'app. Si une version est prête :
 * - au retour dans l'app → mise à jour immédiate (personne n'est en train de saisir) ;
 * - sinon → bandeau « Nouvelle version » avec un bouton.
 * Les saisies en cours sont enregistrées avant le rechargement (enregistrement à la fermeture de page).
 */
export function UpdateBanner() {
  const [ready, setReady] = useState(false)
  const update = useRef<((reload?: boolean) => Promise<void>) | null>(null)
  const readyRef = useRef(false)

  useEffect(() => {
    let reg: ServiceWorkerRegistration | undefined
    let timer: number | undefined
    update.current = registerSW({
      immediate: true,
      onNeedRefresh() {
        readyRef.current = true
        setReady(true)
      },
      onRegisteredSW(_url, r) {
        reg = r
        timer = window.setInterval(() => void r?.update().catch(() => undefined), CHECK_EVERY)
      },
    })
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      // pas de rechargement pendant un envoi ou une saisie dans une fenêtre (partage du PDF, etc.) : le bandeau suffit
      const busy = !!document.querySelector('[role="dialog"][aria-modal="true"]')
      if (readyRef.current && !busy) void update.current?.(true)
      else if (!readyRef.current) void reg?.update().catch(() => undefined)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(timer)
    }
  }, [])

  if (!ready) return null
  return (
    <div className="pt-safe pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-3">
      <div role="status" className="pointer-events-auto mt-2 flex w-full max-w-md items-center gap-3 rounded-2xl bg-encre px-4 py-2.5 text-sm text-white shadow-xl">
        <Icon name="download" size={20} className="shrink-0" />
        <span className="flex-1">Nouvelle version de l’app disponible.</span>
        <button
          type="button"
          onClick={() => void update.current?.(true)}
          className="min-h-11 shrink-0 rounded-xl bg-creme px-3 font-semibold text-vert"
        >
          Mettre à jour
        </button>
      </div>
    </div>
  )
}
