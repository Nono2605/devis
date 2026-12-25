/**
 * Edge Function « demande » : reçoit le formulaire de devis du site (ginier-co.ch/devis.html),
 * l'enregistre dans quote_requests et prévient les appareils abonnés (notification push).
 *
 * - POST, JSON ou formulaire classique. Pas de jeton : c'est un formulaire public.
 * - Protections : origine du site seulement (navigateurs), case anti-robot, tailles limitées,
 *   5 demandes par heure et par adresse IP (seule une empreinte est gardée), 60 par heure au total.
 * - Lien de formulaire envoyé par l'app (?lien=<jeton>, table request_links) : GET → le lien est-il valable
 *   (et pour qui), POST → la demande, acceptée depuis le formulaire de l'app. Un lien ne sert qu'une fois.
 * - Photos du formulaire par lien (facultatives) : POST ?lien=<jeton>&photo (corps : JPEG) → { path },
 *   DELETE ?lien=<jeton>&photo=<path> ; puis « photos »: [path…] dans le JSON de la demande. 8 au plus, 5 Mo chacune,
 *   rangées dans le stockage privé « request-photos » sous <id du lien>/.
 *
 * Secrets : ceux de « notify » (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT) pour la notification ;
 * ALLOWED_ORIGINS (facultatif) pour changer les adresses du site autorisées.
 * Déploiement : supabase functions deploy demande --no-verify-jwt
 */
import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  allowedOrigins,
  ipHash,
  isLinkPhotoPath,
  isLinkToken,
  linkPhotoPath,
  linkPhotoPaths,
  parseRequest,
  PHOTO_LIMITS,
  photoProblem,
  requestMessage,
} from '../_shared/requestRules.ts'
import { sendPush } from '../_shared/webpush.ts'
import { FUNCTION_VERSION } from '../_shared/version.ts'

const PER_IP_PER_HOUR = 5
const ALL_PER_HOUR = 60
/** Stockage privé des photos jointes par le client (migration 20270106090000_request_photos.sql) */
const PHOTOS = 'request-photos'

Deno.serve(async (req) => {
  const origins = allowedOrigins(Deno.env.get('ALLOWED_ORIGINS'))
  const origin = req.headers.get('Origin')?.replace(/\/$/, '') ?? ''
  // lien personnel : c'est le jeton qui autorise, pas l'adresse de la page (formulaire servi par l'app)
  const token = new URL(req.url).searchParams.get('lien') ?? ''
  const viaLink = token !== ''
  const cors: Record<string, string> = {
    'Access-Control-Allow-Origin': viaLink && origin ? origin : origins.includes(origin) ? origin : (origins[0] ?? ''),
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    Vary: 'Origin',
  }
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } })

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  // contrôle de version depuis l'app (Réglages → Vérifier l'installation) : rien de privé, ouvert à toute origine
  if (req.method === 'GET' && !viaLink)
    return new Response(JSON.stringify({ function: 'demande', version: FUNCTION_VERSION }), {
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8' },
    })
  if (viaLink && !isLinkToken(token)) return json({ error: 'Lien invalide' }, 404)
  if (req.method !== 'POST' && !(viaLink && (req.method === 'GET' || req.method === 'DELETE'))) return json({ error: 'méthode non prise en charge' }, 405)
  // un navigateur envoie toujours son origine : une autre page web ne peut pas utiliser le formulaire du site
  if (!viaLink && origin && !origins.includes(origin)) return json({ error: 'origine non autorisée' }, 403)

  const sb = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  })
  type Link = { id: string; name: string; phone: string; email: string; expires_at: string; used_at: string | null }
  let link: Link | null = null
  if (viaLink) {
    const res = await sb.from('request_links').select('id, name, phone, email, expires_at, used_at').eq('token', token).maybeSingle()
    if (res.error) return json({ error: 'Lien indisponible pour le moment' }, 500)
    link = res.data as Link | null
    if (!link) return json({ error: 'Lien invalide' }, 404)
    if (link.used_at) return json({ error: 'Ce formulaire a déjà été envoyé. Merci !', used: true }, 410)
    if (new Date(link.expires_at).getTime() < Date.now()) return json({ error: 'Ce lien a expiré', expired: true }, 410)
    if (req.method === 'GET') {
      // de quoi pré-remplir et afficher le nom de l'entreprise, rien d'autre
      const settings = await sb.from('settings').select('data').eq('id', 1).maybeSingle()
      const data = settings.data?.data as { company?: { name?: string; phone?: string }; cartons?: unknown } | null
      const company = data?.company
      // tailles de cartons des Réglages (sans les prix) : taille, nom, dimensions, usage ; jamais réglées : null (S, M, L par défaut)
      const cartons = Array.isArray(data?.cartons)
        ? data.cartons
            .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
            .map((c) => ({ size: String(c.size ?? '').trim(), name: String(c.name ?? ''), dims: String(c.dims ?? ''), use: String(c.use ?? '') }))
            .filter((c) => c.size)
            .slice(0, 20)
        : null
      return json({
        ok: true,
        name: link.name,
        phone: link.phone,
        email: link.email,
        company: { name: company?.name ?? '', phone: company?.phone ?? '' },
        cartons,
      })
    }
  }

  // ---- photos du formulaire par lien : envoi une à une avant la demande, ou retrait
  const photoParam = new URL(req.url).searchParams.get('photo')
  if (link && photoParam !== null) {
    if (req.method === 'DELETE') {
      if (!isLinkPhotoPath(link.id, photoParam)) return json({ error: 'Photo inconnue' }, 404)
      const del = await sb.storage.from(PHOTOS).remove([photoParam])
      if (del.error) return json({ error: 'Suppression impossible pour le moment' }, 500)
      return json({ ok: true })
    }
    if (req.method !== 'POST') return json({ error: 'méthode non prise en charge' }, 405)
    if (Number(req.headers.get('Content-Length') ?? 0) > PHOTO_LIMITS.bytes) return json({ error: 'Photo trop lourde (5 Mo au plus)' }, 413)
    const bytes = new Uint8Array(await req.arrayBuffer())
    const problem = photoProblem(bytes)
    if (problem) return json({ error: problem }, bytes.length > PHOTO_LIMITS.bytes ? 413 : 400)
    const existing = await sb.storage.from(PHOTOS).list(link.id, { limit: 100 })
    if (existing.error) return json({ error: 'Envoi des photos indisponible pour le moment' }, 500)
    if ((existing.data ?? []).length >= PHOTO_LIMITS.count) return json({ error: `${PHOTO_LIMITS.count} photos au plus` }, 409)
    const path = linkPhotoPath(link.id, crypto.randomUUID())
    const up = await sb.storage.from(PHOTOS).upload(path, bytes, { contentType: 'image/jpeg', upsert: false })
    if (up.error) return json({ error: 'Envoi de la photo impossible pour le moment' }, 500)
    return json({ ok: true, path })
  }
  if (req.method === 'DELETE') return json({ error: 'méthode non prise en charge' }, 405)

  let payload: unknown
  try {
    const type = req.headers.get('Content-Type') ?? ''
    if (type.includes('application/json')) {
      const text = await req.text()
      if (text.length > 64_000) return json({ error: 'Demande trop longue' }, 413)
      payload = JSON.parse(text)
    } else {
      const form = await req.formData()
      const obj: Record<string, string[]> = {}
      for (const [k, v] of form.entries()) if (typeof v === 'string') (obj[k] ??= []).push(v)
      payload = obj
    }
  } catch {
    return json({ error: 'Formulaire illisible' }, 400)
  }

  // photos jointes (formulaire par lien seulement) : jamais dans les champs de la demande
  let photos: string[] = []
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const p = payload as Record<string, unknown>
    if (link) photos = linkPhotoPaths(link.id, p.photos)
    delete p.photos
  }

  const parsed = parseRequest(payload)
  if (!parsed.ok) return parsed.spam ? json({ ok: true }) : json({ error: parsed.error }, 400)

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || ''
  const salt = Deno.env.get('IP_SALT') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || 'ginier'
  const hash = ip ? await ipHash(ip, salt) : ''
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()

  const all = await sb.from('quote_requests').select('id', { count: 'exact', head: true }).gte('created_at', hourAgo)
  if (all.error) return json({ error: 'Enregistrement impossible pour le moment' }, 500)
  if ((all.count ?? 0) >= ALL_PER_HOUR) return json({ error: 'Trop de demandes en ce moment, réessayez plus tard' }, 429)
  if (hash) {
    const mine = await sb
      .from('quote_requests')
      .select('id', { count: 'exact', head: true })
      .eq('ip_hash', hash)
      .gte('created_at', hourAgo)
    if (mine.error) return json({ error: 'Enregistrement impossible pour le moment' }, 500)
    if ((mine.count ?? 0) >= PER_IP_PER_HOUR) return json({ error: 'Trop de demandes envoyées, réessayez plus tard' }, 429)
  }

  const r = parsed.request
  if (link) {
    // le lien est « pris » avant l'enregistrement : deux envois simultanés n'en font qu'un
    const claim = await sb.from('request_links').update({ used_at: new Date().toISOString() }).eq('id', link.id).is('used_at', null).select('id')
    if (claim.error) return json({ error: 'Enregistrement impossible pour le moment' }, 500)
    if (!claim.data?.length) return json({ error: 'Ce formulaire a déjà été envoyé. Merci !', used: true }, 410)
  }
  // seules les photos réellement envoyées pour ce lien sont gardées
  if (link && photos.length) {
    const listed = await sb.storage.from(PHOTOS).list(link.id, { limit: 100 })
    const present = new Set((listed.data ?? []).map((o: { name: string }) => `${link.id}/${o.name}`))
    photos = listed.error ? [] : photos.filter((p) => present.has(p))
  }
  const row: Record<string, unknown> = {
    name: r.name,
    phone: r.phone,
    email: r.email,
    desired_date: r.desiredDate,
    data: r.data,
    ip_hash: hash,
    source: link ? 'lien' : 'site',
  }
  let ins = await sb
    .from('quote_requests')
    .insert(photos.length ? { ...row, photos } : row)
    .select('id')
    .single()
  // colonne « photos » absente (migration pas encore lancée) : la demande passe quand même, sans photos
  if (ins.error && photos.length) ins = await sb.from('quote_requests').insert(row).select('id').single()
  if (ins.error || !ins.data) {
    if (link) await sb.from('request_links').update({ used_at: null }).eq('id', link.id)
    return json({ error: 'Enregistrement impossible pour le moment' }, 500)
  }
  const id = (ins.data as { id: string }).id
  if (link) await sb.from('request_links').update({ request_id: id }).eq('id', link.id)

  // notification : un échec ne doit pas faire échouer la demande, déjà enregistrée
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')?.trim()
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')?.trim()
  const subject = Deno.env.get('VAPID_SUBJECT')?.trim()
  let notified = 0
  if (publicKey && privateKey && subject) {
    const subs = await sb.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('requests', true)
    const message = requestMessage(id, r)
    const gone: string[] = []
    for (const sub of (subs.data ?? []) as { id: string; endpoint: string; p256dh: string; auth: string }[]) {
      try {
        const res = await sendPush(sub, message, { publicKey, privateKey, subject })
        if (res.ok) notified++
        else if (res.gone) gone.push(sub.id)
      } catch {
        // appareil injoignable : tant pis, la demande est dans l'app
      }
    }
    if (gone.length) await sb.from('push_subscriptions').delete().in('id', gone)
  }
  return json({ ok: true, id, notified })
})
