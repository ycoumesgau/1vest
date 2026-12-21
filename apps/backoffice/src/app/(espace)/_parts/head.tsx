'use client'

import type { Locale } from '@1vest/i18n'
import { type PageAction, PageActions, type PageMenuEntry } from '@1vest/ui'
import Link from 'next/link'

/**
 * A page's actions in its head, beside the back link (D3 v109 `BO-21-papier-390`, v111
 * `-actions`): a row of buttons then, with `more`, « Autres actions »; all folded into one
 * « Actions » menu under 600 px; the router's own links.
 */
export function HeadActions({
  actions,
  more,
  locale,
}: {
  actions: PageAction[]
  more?: PageMenuEntry[]
  locale: Locale
}) {
  return <PageActions actions={actions} more={more} linkAs={Link} locale={locale} />
}
