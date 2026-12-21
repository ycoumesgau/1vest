'use client'

import { ChartTimeline } from '@1vest/ui'
import type { ComponentProps } from 'react'

/** « -30 », « +8 »: a bar's figure in thousands of euros, with its sign (D1 v236 `Engagements`). */
const signed = (value: number) => {
  const rounded = Math.round(value)
  return rounded > 0 ? `+${rounded}` : String(rounded)
}

/**
 * INV-24's calls and distributions by quarter: the kit's chart, a client component, given from
 * the server everything but how a figure is written, which a server component cannot pass. The
 * page spreads it across its width (`spread`, D1 v236 `Engagements`, #648).
 */
export function GroupFlows(props: Omit<ComponentProps<typeof ChartTimeline>, 'format'>) {
  return <ChartTimeline {...props} format={signed} />
}
