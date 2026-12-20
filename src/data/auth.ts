import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import type { Member } from '../types'
import { dataMode } from '.'
import { supabase } from './supabaseClient'

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'notMember'; email: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; userId: string | null; email: string; member: Member }

const DEMO_MEMBER: Member = { userId: 'demo', role: 'owner', name: 'Mode démo' }

async function loadMember(session: Session): Promise<AuthState> {
  if (!supabase) return { status: 'signedOut' }
  const { data, error } = await supabase
    .from('members')
    .select('user_id, role, name')
    .eq('user_id', session.user.id)
    .maybeSingle()
  const email = session.user.email ?? ''
  if (error) return { status: 'error', message: error.message }
  if (!data) return { status: 'notMember', email }
  const row = data as { user_id: string; role: Member['role']; name: string }
  return {
    status: 'ready',
    userId: row.user_id,
    email,
    member: { userId: row.user_id, role: row.role, name: row.name || email },
  }
}

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>(
    dataMode === 'demo' ? { status: 'ready', userId: null, email: '', member: DEMO_MEMBER } : { status: 'loading' },
  )

  useEffect(() => {
    if (!supabase) return
    let active = true
    let currentUser: string | null | undefined
    const apply = (session: Session | null) => {
      const userId = session?.user.id ?? null
      if (userId === currentUser) return // simple rafraîchissement du jeton
      currentUser = userId
      if (!session) {
        setState({ status: 'signedOut' })
        return
      }
      setState({ status: 'loading' })
      // hors du callback d'auth (recommandé par Supabase pour éviter un blocage)
      setTimeout(() => {
        loadMember(session).then((s) => active && setState(s))
      }, 0)
    }
    supabase.auth.getSession().then(({ data }) => active && apply(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => apply(session))
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  return state
}

export async function signIn(email: string, password: string): Promise<string | null> {
  if (!supabase) return 'Supabase n’est pas configuré.'
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  if (!error) return null
  if (error.message.includes('Invalid login credentials')) return 'E-mail ou mot de passe incorrect.'
  if (error.message.includes('Failed to fetch')) return 'Pas de connexion internet.'
  return error.message
}

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut()
}
