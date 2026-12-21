// Génère la paire de clés VAPID des notifications push (à faire une seule fois).
// Usage : npm run push:keys  → copier les deux lignes dans les secrets Supabase (voir README).
import { createECDH } from 'node:crypto'

const ecdh = createECDH('prime256v1')
ecdh.generateKeys()
console.log('Secrets à enregistrer dans Supabase (Edge Functions → Secrets) :\n')
console.log(`VAPID_PUBLIC_KEY=${ecdh.getPublicKey('base64url')}`)
console.log(`VAPID_PRIVATE_KEY=${ecdh.getPrivateKey('base64url')}`)
console.log('\nLa clé privée ne doit aller nulle part ailleurs (ni Vercel, ni GitHub).')
