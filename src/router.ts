import { useEffect, useState } from 'react'

export type Route =
  | { name: 'list' }
  | { name: 'quote'; id: string }
  | { name: 'clients' }
  | { name: 'client'; id: string }
  | { name: 'settings' }

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/'
  const quote = /^\/devis\/([^/]+)$/.exec(path)
  if (quote?.[1]) return { name: 'quote', id: decodeURIComponent(quote[1]) }
  const client = /^\/clients\/([^/]+)$/.exec(path)
  if (client?.[1]) return { name: 'client', id: decodeURIComponent(client[1]) }
  if (path === '/clients') return { name: 'clients' }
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
