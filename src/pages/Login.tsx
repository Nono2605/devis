import { useState, type FormEvent } from 'react'
import { signIn, signOut } from '../data/auth'
import { Button } from '../components/ui'

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="pt-safe pb-safe flex min-h-dvh flex-col items-center justify-center bg-vert px-6 text-creme-2">
      <img src="/mascotte-creme.svg" alt="" className="mb-3 w-full max-w-72" />
      <h1 className="mb-1">
        <img src="/logo-creme.svg" alt="Ginier & Co" className="h-16 w-auto" />
      </h1>
      <p className="mb-6 text-center text-creme/70">Devis et suivi clients</p>
      <div className="w-full max-w-sm rounded-3xl bg-creme-2 p-5 text-encre shadow-xl">{children}</div>
    </div>
  )
}

export function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const err = await signIn(email, password)
    setBusy(false)
    if (err) setError(err)
  }

  const input =
    'w-full min-h-12 rounded-xl border border-vert/20 bg-white px-3 text-[16px] outline-none focus:border-vert focus:ring-2 focus:ring-vert/20'

  return (
    <Shell>
      <form onSubmit={onSubmit} className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-encre/70">E-mail</span>
          <input
            type="email"
            autoComplete="username"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={input}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-encre/70">Mot de passe</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={input}
          />
        </label>
        {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? 'Connexion…' : 'Se connecter'}
        </Button>
      </form>
      <p className="mt-4 text-center text-xs text-encre/50">Accès réservé à l’équipe Ginier & Co.</p>
    </Shell>
  )
}

export function MessagePage({ title, message }: { title: string; message: string }) {
  return (
    <Shell>
      <h2 className="mb-2 font-titre text-lg text-vert">{title}</h2>
      <p className="mb-4 text-sm">{message}</p>
      <Button variant="secondary" className="w-full" onClick={() => signOut()}>
        Se déconnecter
      </Button>
    </Shell>
  )
}

export function LoadingPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-vert">
      <img src="/mascotte-creme.svg" alt="Chargement" className="w-48 animate-pulse" />
    </div>
  )
}
