import type { ReactNode } from 'react'

/**
 * The design system's scrolling region (`iv-datatable-wrap`, `iv-review__page`): a div named by
 * its caption or a label, which takes the focus so the keyboard can scroll it (WCAG 2.1.1).
 */
export function Region({
  cls,
  by,
  name,
  children,
}: {
  cls: string
  /** The id of the caption that names it. */
  by?: string
  /** Its name, when no caption does. */
  name?: string
  children: ReactNode
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls takes the focus
    <div className={cls} tabIndex={0} role="region" aria-labelledby={by} aria-label={name}>
      {children}
    </div>
  )
}
