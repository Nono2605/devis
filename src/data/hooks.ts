import { useCallback, useEffect, useState } from 'react'
import type { Quote } from '../types'
import { DEFAULT_SETTINGS } from './defaults'
import { getQuote, getSettings, listQuotes, subscribe } from './store'

function useAsyncData<T>(load: () => Promise<T>, initial: T): { data: T; loading: boolean } {
  const [data, setData] = useState<T>(initial)
  const [loading, setLoading] = useState(true)
  const refresh = useCallback(() => {
    load().then((d) => {
      setData(d)
      setLoading(false)
    })
  }, [load])
  useEffect(() => {
    refresh()
    return subscribe(refresh)
  }, [refresh])
  return { data, loading }
}

export function useQuotes() {
  const { data, loading } = useAsyncData(listQuotes, [] as Quote[])
  return { quotes: data, loading }
}

export function useSettings() {
  const { data, loading } = useAsyncData(getSettings, DEFAULT_SETTINGS)
  return { settings: data, loading }
}

/** Charge un devis une seule fois (l'éditeur garde ensuite son propre état). */
export function useQuoteOnce(id: string) {
  const [quote, setQuote] = useState<Quote | null | undefined>(undefined)
  useEffect(() => {
    let active = true
    setQuote(undefined)
    getQuote(id).then((q) => active && setQuote(q))
    return () => {
      active = false
    }
  }, [id])
  return quote
}
