import { useEffect, useState } from 'react'

export type Route =
  | { name: 'list' }
  | { name: 'quote'; id: string }
  | { name: 'settings' }

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/'
  const quote = /^\/devis\/([^/]+)$/.exec(path)
  if (quote?.[1]) return { name: 'quote', id: decodeURIComponent(quote[1]) }
  if (path === '/parametres') return { name: 'settings' }
  return { name: 'list' }
}

export function navigate(path: string) {
  window.location.hash = path
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash))
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(window.location.hash))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}
