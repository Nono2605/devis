/**
 * Envoi Web Push sans dépendance (WebCrypto seulement) : marche sous Deno (Edge Function)
 * et sous Node (tests Vitest).
 * - Chiffrement du message : RFC 8291 (aes128gcm, RFC 8188).
 * - Identification du serveur : VAPID, RFC 8292 (jeton JWT ES256).
 */

export interface PushTarget {
  endpoint: string
  /** Clé publique de l'appareil (base64url, 65 octets) */
  p256dh: string
  /** Secret d'authentification de l'appareil (base64url, 16 octets) */
  auth: string
}

export interface VapidKeys {
  /** Clé publique brute (base64url, 65 octets, commence par 0x04) */
  publicKey: string
  /** Clé privée « d » (base64url, 32 octets) */
  privateKey: string
  /** Contact exigé par les services push : « mailto:… » ou « https://… » */
  subject: string
}

const enc = new TextEncoder()

export function b64urlEncode(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function b64urlDecode(text: string): Uint8Array {
  const b64 = text.trim().replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

// WebCrypto veut des ArrayBuffer « propres » (pas de SharedArrayBuffer)
const buf = (u: Uint8Array): ArrayBuffer => u.slice().buffer as ArrayBuffer

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', buf(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, buf(data)))
}

/** Chiffre `payload` pour un appareil (corps de la requête push, format aes128gcm). */
export async function encryptPayload(
  target: Pick<PushTarget, 'p256dh' | 'auth'>,
  payload: Uint8Array,
  opts: { salt?: Uint8Array; serverKeys?: CryptoKeyPair } = {},
): Promise<Uint8Array> {
  const uaPublic = b64urlDecode(target.p256dh)
  const authSecret = b64urlDecode(target.auth)
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('Clé p256dh invalide')
  if (authSecret.length < 16) throw new Error('Secret auth invalide')

  const server =
    opts.serverKeys ??
    ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair)
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', server.publicKey))
  const uaKey = await crypto.subtle.importKey('raw', buf(uaPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as EcdhKeyDeriveParams, server.privateKey, 256),
  )

  // RFC 8291 §3.4
  const prkKey = await hmac(authSecret, ecdhSecret)
  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1]))
  const ikm = await hmac(prkKey, keyInfo)
  const salt = opts.salt ?? crypto.getRandomValues(new Uint8Array(16))
  const prk = await hmac(salt, ikm)
  const cek = (await hmac(prk, enc.encode('Content-Encoding: aes128gcm\0\x01'))).slice(0, 16)
  const nonce = (await hmac(prk, enc.encode('Content-Encoding: nonce\0\x01'))).slice(0, 12)

  // un seul enregistrement : message + délimiteur 0x02, sans remplissage
  const aes = await crypto.subtle.importKey('raw', buf(cek), 'AES-GCM', false, ['encrypt'])
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buf(nonce) }, aes, buf(concat(payload, new Uint8Array([2])))),
  )
  const rs = 4096
  if (cipher.length + 86 > rs) throw new Error('Message trop long pour une notification')
  const header = concat(salt, new Uint8Array([0, 0, (rs >> 8) & 0xff, rs & 0xff]), new Uint8Array([asPublic.length]), asPublic)
  return concat(header, cipher)
}

async function vapidKey(keys: VapidKeys): Promise<CryptoKey> {
  const pub = b64urlDecode(keys.publicKey)
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID_PUBLIC_KEY invalide')
  return crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      d: keys.privateKey.trim(),
      x: b64urlEncode(pub.slice(1, 33)),
      y: b64urlEncode(pub.slice(33, 65)),
      ext: false,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
}

/** En-tête Authorization VAPID pour un service push (audience = origine de l'endpoint). */
export async function vapidAuthorization(endpoint: string, keys: VapidKeys, now = Date.now()): Promise<string> {
  const header = b64urlEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64urlEncode(
    enc.encode(
      JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: keys.subject }),
    ),
  )
  const unsigned = `${header}.${claims}`
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await vapidKey(keys), buf(enc.encode(unsigned))),
  )
  return `vapid t=${unsigned}.${b64urlEncode(sig)}, k=${keys.publicKey.trim()}`
}

export interface PushResult {
  ok: boolean
  status: number
  /** Abonnement expiré ou révoqué : à supprimer */
  gone: boolean
  error?: string
}

/** Envoie une notification (JSON) à un appareil. */
export async function sendPush(
  target: PushTarget,
  message: unknown,
  keys: VapidKeys,
  opts: { ttl?: number; fetchImpl?: typeof fetch } = {},
): Promise<PushResult> {
  const body = await encryptPayload(target, enc.encode(JSON.stringify(message)))
  const res = await (opts.fetchImpl ?? fetch)(target.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuthorization(target.endpoint, keys),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(opts.ttl ?? 24 * 3600),
      Urgency: 'normal',
    },
    body: buf(body),
  })
  const gone = res.status === 404 || res.status === 410
  const ok = res.status >= 200 && res.status < 300
  const error = ok ? undefined : (await res.text().catch(() => '')).slice(0, 200) || `HTTP ${res.status}`
  return { ok, status: res.status, gone, error }
}
