import { useEffect, useState, type InputHTMLAttributes } from 'react'
import { formatNumber, parseAmount, round05 } from '../lib/format'

/** Champ numérique tolérant la virgule et l'apostrophe ; garde la saisie brute tant qu'il a le focus. */
export function NumberInput({
  value,
  onChange,
  money = false,
  className = '',
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: number
  onChange: (n: number) => void
  money?: boolean
}) {
  const display = (n: number) => (n === 0 ? '' : money ? formatNumber(n) : String(n))
  const [text, setText] = useState(display(value))
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!focused) setText(display(value))
  }, [value, focused])

  return (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      onFocus={(e) => {
        setFocused(true)
        setText(value === 0 ? '' : String(value))
        e.target.select()
      }}
      onBlur={() => {
        setFocused(false)
        // montants en CHF : toujours au 0.05 (pas de 1 ou 2 centimes)
        if (money) {
          const rounded = round05(value)
          if (rounded !== value) onChange(rounded)
        }
      }}
      onChange={(e) => {
        setText(e.target.value)
        onChange(parseAmount(e.target.value))
      }}
      className={`min-h-11 w-full rounded-xl border border-vert/20 bg-creme-2 px-3 py-2 text-right text-[16px] outline-none focus:border-vert focus:ring-2 focus:ring-vert/20 ${className}`}
      {...props}
    />
  )
}
