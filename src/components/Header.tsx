import type { ReactNode } from 'react'

export function Header({ title, left, right }: { title: string; left?: ReactNode; right?: ReactNode }) {
  return (
    <header className="pt-safe sticky top-0 z-30 bg-vert text-creme-2 shadow">
      <div className="mx-auto flex min-h-14 max-w-3xl items-center gap-2 px-3">
        {left ?? <img src="/logo-creme.svg" alt="Ginier & Co" className="h-9 w-auto shrink-0" />}
        <h1 className="min-w-0 flex-1 truncate font-titre text-lg">{title}</h1>
        {right}
      </div>
    </header>
  )
}
