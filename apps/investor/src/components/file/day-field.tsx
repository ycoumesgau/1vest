'use client'

import type { Locale } from '@1vest/i18n'
import { TextField } from '@1vest/ui'
import { useEffect, useRef, useState } from 'react'
import { dayOf, textOfDay } from '../../lib/country-in'

/**
 * A date typed « JJ/MM/AAAA », kept as `core`'s day once it is one; a text that is no day is
 * said when the field is left, and not saved.
 */
export function DayField({
  id,
  label,
  value,
  onDay,
  disabled,
  help,
  error,
  missing,
  placeholder,
  locale,
  checked,
  autoComplete,
}: {
  id: string
  label: string
  value: string | undefined
  onDay: (day: string | undefined) => void
  disabled?: boolean
  help?: string
  error: string
  /** What the screen says of an empty field once saved (« Indiquez la date de naissance… »). */
  missing?: string
  /** « JJ/MM/AAAA » where the design shows it. */
  placeholder?: string
  locale: Locale
  /** The form's count of saves: each save says again what is wrong with the text. */
  checked?: number
  /** The browser's filling (RGAA 11.13: `bday` for a date of birth). */
  autoComplete?: string
}) {
  const [text, setText] = useState(() => textOfDay(value))
  const [wrong, setWrong] = useState(false)
  // A save that found the field empty while its text is no day: that text is what is wrong. Said
  // when the save says it, never while typing after it (v38 « Messages never appear while typing »).
  const [stale, setStale] = useState(false)
  const typedText = useRef(text)
  typedText.current = text
  // biome-ignore lint/correctness/useExhaustiveDependencies: a save (`checked`) re-reads the text.
  useEffect(() => {
    const now = typedText.current.trim()
    setStale(!!missing && now !== '' && !dayOf(now))
  }, [missing, checked])
  return (
    <TextField
      id={id}
      label={label}
      inputMode="numeric"
      autoComplete={autoComplete}
      maxLength={10}
      placeholder={placeholder}
      help={help}
      error={wrong || stale ? error : missing}
      disabled={disabled}
      value={disabled ? '' : text}
      onChange={(event) => {
        const typed = event.currentTarget.value
        setText(typed)
        setWrong(false)
        setStale(false)
        onDay(dayOf(typed) ?? undefined)
      }}
      onBlur={() => setWrong(text.trim() !== '' && !dayOf(text))}
      locale={locale}
    />
  )
}
