import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigured = Boolean(url && anonKey)

/** Adresse des Edge Functions (formulaire public : appelé sans session). */
export const functionsUrl = url ? `${url.replace(/\/$/, '')}/functions/v1` : ''

/** Client Supabase (clé anon publique seulement ; la sécurité repose sur la RLS). */
export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url as string, anonKey as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  : null
