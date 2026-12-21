'use client'

import { SegmentedControl } from '@1vest/ui'
import { usePathname, useRouter } from 'next/navigation'
import { SCOPE_PARAM, type Scope, scopeWord } from '../lib/dashboard'

/**
 * « Mes clients » or « Tout le cabinet » (PAR-10, PAR-30): a setting of the view, kept in the
 * address so a reload or a shared link shows the same scope.
 */
export function ScopeSwitch({
  value,
  label,
  mine,
  firm,
  clear = [],
}: {
  value: Scope
  label: string
  mine: string
  firm: string
  /** The address's settings the scope overrides, dropped on a switch (PAR-27's « Conseiller »). */
  clear?: string[]
}) {
  const router = useRouter()
  const path = usePathname()
  return (
    <SegmentedControl<Scope>
      label={label}
      value={value}
      options={[
        { value: 'mine', label: mine },
        { value: 'firm', label: firm },
      ]}
      onChange={(next) => {
        const params = new URLSearchParams(window.location.search)
        for (const name of clear) params.delete(name)
        params.set(SCOPE_PARAM, scopeWord[next])
        router.push(`${path}?${params.toString()}`, { scroll: false })
      }}
    />
  )
}
