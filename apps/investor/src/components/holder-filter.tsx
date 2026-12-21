'use client'

import { SegmentedControl } from '@1vest/ui'
import { usePathname, useRouter } from 'next/navigation'

/**
 * « Titulaire » (D1 (suite) v64 4 b, 4 c): Tout, En votre nom, then each company he signs for,
 * once a line is in a company's name. The choice is the page's address (`?titulaire=`), so the
 * server lists only its lines and a reload keeps it.
 */
export function HolderFilter({
  label,
  options,
  value,
}: {
  label: string
  options: { value: string; label: string }[]
  value: string
}) {
  const router = useRouter()
  const path = usePathname()
  return (
    <SegmentedControl
      label={label}
      options={options}
      value={value}
      className="inv-holder-filter"
      onChange={(v) =>
        router.replace(v === 'all' ? path : `${path}?titulaire=${encodeURIComponent(v)}`, {
          scroll: false,
        })
      }
    />
  )
}
