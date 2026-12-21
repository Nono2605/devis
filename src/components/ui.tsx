import { Icon } from './Icons'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react'
import { STATUS_LABELS, type QuoteStatus } from '../types'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'warning'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-vert text-creme-2 hover:bg-vert-2 active:bg-vert-2',
  secondary: 'bg-white text-vert border border-vert/25 hover:bg-creme',
  ghost: 'text-vert hover:bg-creme',
  danger: 'bg-white text-red-700 border border-red-200 hover:bg-red-50',
  warning: 'bg-amber-500 text-white hover:bg-amber-600 active:bg-amber-600',
}

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 font-semibold transition disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  )
}

export function Card({ title, children, actions }: { title?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10">
      {(title || actions) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="font-titre text-base text-vert">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}

export const inputClass =
  'w-full min-h-11 rounded-xl border border-vert/20 bg-creme-2 px-3 py-2 text-[16px] outline-none focus:border-vert focus:ring-2 focus:ring-vert/20'

export function Field({
  label,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-medium text-encre/70">{label}</span>
      <input className={inputClass} {...props} />
    </label>
  )
}

export function TextArea({
  label,
  className = '',
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-1 block text-sm font-medium text-encre/70">{label}</span>}
      <textarea className={`${inputClass} min-h-24`} {...props} />
    </label>
  )
}

export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
      <span className="text-sm font-medium">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? 'bg-vert' : 'bg-encre/20'}`}
      >
        <span
          className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${checked ? 'left-5.5' : 'left-0.5'}`}
        />
      </button>
    </label>
  )
}

const STATUS_STYLES: Record<QuoteStatus, string> = {
  brouillon: 'bg-encre/10 text-encre/70',
  envoye: 'bg-sky-100 text-sky-800',
  relance: 'bg-amber-100 text-amber-800',
  accepte: 'bg-emerald-100 text-emerald-800',
  refuse: 'bg-red-100 text-red-800',
  annule: 'bg-encre/10 text-encre/50 line-through',
}

export function StatusBadge({ status }: { status: QuoteStatus }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  )
}

export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-encre/40 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="pb-safe max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-creme-2 p-4 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-titre text-lg text-vert">{title}</h2>
          <Button variant="ghost" onClick={onClose} aria-label="Fermer">
            ✕
          </Button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Champ de recherche des listes (loupe à gauche). */
export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative block">
      <Icon name="search" size={20} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-encre/40" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="min-h-12 w-full rounded-2xl border border-vert/15 bg-white pr-3 pl-10 text-[16px] outline-none focus:border-vert focus:ring-2 focus:ring-vert/20"
      />
    </label>
  )
}
