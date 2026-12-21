'use client'

import type { Locale } from '@1vest/i18n'
import { Select } from '@1vest/ui'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { type ReactNode, useTransition } from 'react'

/**
 * A list of PAR-50 (« Fonds », « Client »): the choice goes in the address (`?fonds=`,
 * `?client=`), so the page reads it on the server and a reload or a shared link keeps it. While
 * `core` is read again, the documents under it are marked busy and dimmed.
 */
export function DocumentsPick({
  name,
  label,
  value,
  options,
  locale,
  children,
}: {
  name: 'fonds' | 'client'
  label: string
  value: string
  options: { value: string; label: string }[]
  locale: Locale
  /** The documents the choice shows. */
  children: ReactNode
}) {
  const router = useRouter()
  const path = usePathname()
  const query = useSearchParams()
  const [pending, start] = useTransition()
  return (
    <>
      <Select
        label={label}
        className="par-docs__pick"
        value={value}
        options={options}
        onChange={(event) => {
          const next = new URLSearchParams(query.toString())
          next.set(name, event.target.value)
          start(() => router.replace(`${path}?${next.toString()}`, { scroll: false }))
        }}
        locale={locale}
      />
      <div className="par-docs__body" aria-busy={pending || undefined}>
        {children}
      </div>
    </>
  )
}
