import { Fragment, type ReactNode } from 'react'

/** A subscription's reference, « SOUS-2026-00033 », which never breaks at its hyphens. */
const REFERENCE = /([A-Z]{3,5}-\d{4}-\d{3,6})/

/** The text with each reference on one line (D3 v202 #865: `iv-nowrap` in the cell and dialog). */
export function keepRefs(text: string): ReactNode {
  const parts = text.split(REFERENCE)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed string
      <span key={i} className="iv-nowrap">
        {part}
      </span>
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed string
      <Fragment key={i}>{part}</Fragment>
    ),
  )
}
