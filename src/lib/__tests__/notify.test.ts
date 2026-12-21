import { createECDH, createPublicKey, randomBytes, verify } from 'node:crypto'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import {
  invoiceDue,
  invoicesMessage,
  quoteDue,
  quotesMessage,
  recentlyNotified,
  type NotifyInvoice,
  type NotifyQuote,
} from '../../../supabase/functions/_shared/notifyRules.ts'
import {
  b64urlDecode,
  b64urlEncode,
  encryptPayload,
  sendPush,
  vapidAuthorization,
} from '../../../supabase/functions/_shared/webpush.ts'

// implémentation indépendante (celle de la bibliothèque web-push) pour vérifier le chiffrement
const ece = createRequire(import.meta.url)('http_ece') as {
  decrypt: (b: Buffer, p: { version: string; privateKey: unknown; authSecret: string }) => Buffer
}

function device() {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  const authSecret = randomBytes(16)
  return {
    ecdh,
    target: {
      endpoint: 'https://web.push.apple.com/QGabc123',
      p256dh: b64urlEncode(new Uint8Array(ecdh.getPublicKey())),
      auth: b64urlEncode(new Uint8Array(authSecret)),
    },
  }
}

function vapidKeys() {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  return {
    publicKey: b64urlEncode(new Uint8Array(ecdh.getPublicKey())),
    privateKey: b64urlEncode(new Uint8Array(ecdh.getPrivateKey())),
    subject: 'mailto:test@example.ch',
  }
}

describe('Web Push (RFC 8291 / 8292)', () => {
  it('chiffre un message que le navigateur sait déchiffrer', async () => {
    const { ecdh, target } = device()
    const text = 'Devis à relancer · D-2027-0012 (Mme Dupont) — CHF 1’234.50'
    const body = await encryptPayload(target, new TextEncoder().encode(text))
    const clear = ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: ecdh, authSecret: target.auth })
    expect(clear.toString('utf8')).toBe(text)
  })

  it('refuse une clé d’appareil invalide', async () => {
    await expect(encryptPayload({ p256dh: 'abc', auth: 'abc' }, new Uint8Array([1]))).rejects.toThrow(/p256dh/)
  })

  it('signe un jeton VAPID valide pour l’origine du service push', async () => {
    const keys = vapidKeys()
    const header = await vapidAuthorization('https://web.push.apple.com/QGabc123', keys, Date.UTC(2027, 0, 1))
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header)
    expect(m).not.toBeNull()
    const [, h, c, s, k] = m as unknown as string[]
    expect(k).toBe(keys.publicKey)
    const claims = JSON.parse(Buffer.from(c as string, 'base64url').toString()) as Record<string, unknown>
    expect(claims).toMatchObject({ aud: 'https://web.push.apple.com', sub: 'mailto:test@example.ch' })
    expect(claims.exp).toBe(Date.UTC(2027, 0, 1) / 1000 + 12 * 3600)
    const pub = b64urlDecode(keys.publicKey)
    const key = createPublicKey({
      key: { kty: 'EC', crv: 'P-256', x: b64urlEncode(pub.slice(1, 33)), y: b64urlEncode(pub.slice(33)) },
      format: 'jwk',
    })
    const ok = verify('sha256', Buffer.from(`${h}.${c}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(s as string, 'base64url'))
    expect(ok).toBe(true)
  })

  it('envoie avec les bons en-têtes et signale un abonnement expiré', async () => {
    const { ecdh, target } = device()
    const calls: { url: string; init: RequestInit }[] = []
    const fake = (status: number) =>
      (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(url), init: init ?? {} })
        return new Response(status === 201 ? '' : 'gone', { status })
      }) as typeof fetch
    const keys = vapidKeys()
    const ok = await sendPush(target, { title: 'T', body: 'B' }, keys, { fetchImpl: fake(201) })
    expect(ok).toMatchObject({ ok: true, gone: false })
    const headers = calls[0]?.init.headers as Record<string, string>
    expect(headers['Content-Encoding']).toBe('aes128gcm')
    expect(headers.TTL).toBe('86400')
    expect(headers.Authorization).toMatch(/^vapid t=/)
    const clear = ece.decrypt(Buffer.from(calls[0]?.init.body as ArrayBuffer), {
      version: 'aes128gcm',
      privateKey: ecdh,
      authSecret: target.auth,
    })
    expect(JSON.parse(clear.toString())).toEqual({ title: 'T', body: 'B' })
    expect(await sendPush(target, {}, keys, { fetchImpl: fake(410) })).toMatchObject({ ok: false, gone: true })
  })
})

const now = new Date('2027-03-20T06:45:00Z')
const quote = (p: Partial<NotifyQuote> = {}): NotifyQuote => ({
  id: 'q1',
  number: 'D-2027-0012',
  status: 'envoye',
  noReminder: false,
  sentAt: '2027-03-10T09:00:00Z',
  clientName: 'Mme Dupont',
  total: 1234.5,
  events: [{ type: 'sent', at: '2027-03-10T09:00:00Z' }],
  ...p,
})
const invoice = (p: Partial<NotifyInvoice> = {}): NotifyInvoice => ({
  id: 'f1',
  number: 'F-2027-0003',
  kind: 'invoice',
  status: 'issued',
  dueDate: '2027-03-15',
  clientName: 'M. Martin',
  total: 980,
  events: [],
  ...p,
})

describe('règles des notifications du matin', () => {
  it('devis : comme la liste « À relancer »', () => {
    expect(quoteDue(quote(), 5, now)).toBe(true)
    expect(quoteDue(quote({ events: [{ type: 'reminder', at: '2027-03-18T09:00:00Z' }] }), 5, now)).toBe(false)
    expect(quoteDue(quote({ noReminder: true }), 5, now)).toBe(false)
    expect(quoteDue(quote({ status: 'accepte' }), 5, now)).toBe(false)
    expect(quoteDue(quote({ status: 'brouillon' }), 5, now)).toBe(false)
  })

  it('facture : en retard et sans rappel récent', () => {
    expect(invoiceDue(invoice(), 5, now)).toBe(true)
    expect(invoiceDue(invoice({ dueDate: '2027-03-20' }), 5, now)).toBe(false)
    expect(invoiceDue(invoice({ status: 'paid' }), 5, now)).toBe(false)
    expect(invoiceDue(invoice({ kind: 'credit_note' }), 5, now)).toBe(false)
    expect(invoiceDue(invoice({ events: [{ type: 'payment_reminder', at: '2027-03-17T10:00:00Z' }] }), 5, now)).toBe(false)
    expect(invoiceDue(invoice({ events: [{ type: 'payment_reminder', at: '2027-03-14T10:00:00Z' }] }), 5, now)).toBe(true)
  })

  it('ne répète pas avant N jours (avec une heure de marge pour la tâche planifiée)', () => {
    expect(recentlyNotified(undefined, 5, now)).toBe(false)
    expect(recentlyNotified('2027-03-17T06:45:00Z', 5, now)).toBe(true)
    expect(recentlyNotified('2027-03-15T07:10:00Z', 5, now)).toBe(false)
  })

  it('textes : un seul élément ouvre sa fiche, plusieurs ouvrent la liste', () => {
    expect(quotesMessage([])).toBeNull()
    expect(quotesMessage([quote()])).toEqual({
      title: 'Devis à relancer',
      body: "D-2027-0012 (Mme Dupont) · CHF 1'234.50. Pas de réponse depuis l'envoi.",
      url: '#/devis/q1',
      tag: 'devis',
    })
    const many = quotesMessage([1, 2, 3, 4, 5].map((n) => quote({ id: `q${n}`, number: `D-${n}`, clientName: '' })))
    expect(many).toMatchObject({ title: '5 devis à relancer', body: 'D-1, D-2, D-3 et 2 autres', url: '#/' })
    expect(invoicesMessage([invoice()], now)).toMatchObject({
      title: 'Facture en retard',
      body: 'F-2027-0003 (M. Martin) · CHF 980.00, échue depuis 5 jours.',
      url: '#/factures/f1',
    })
    expect(invoicesMessage([invoice(), invoice({ id: 'f2', number: 'F-2027-0004', total: 20.05 })], now)).toMatchObject({
      title: '2 factures en retard',
      body: "F-2027-0003 (M. Martin), F-2027-0004 (M. Martin) · CHF 1'000.05 au total.",
      url: '#/factures',
    })
  })
})
