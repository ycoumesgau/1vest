'use client'

import type { Locale } from '@1vest/i18n'
import { type IlluState, IllustrationSlot, SaveState } from '@1vest/ui'
import type { ReactNode } from 'react'
import type { SaveView } from './use-block'

/** « 10:54 », in Paris, as the server's pages write a time (`lib/text.ts`). */
export const hourOf = (at: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(at))

/** What the step's save is doing: « Enregistré à 10:54 », « Enregistrement… », or the failure. */
export function SaveLine({
  view,
  onRetry,
  locale,
}: {
  view: SaveView
  onRetry: () => void
  locale: Locale
}) {
  if (!view.at && view.state === 'saved') return null
  return (
    <SaveState
      state={view.state}
      time={view.at ? hourOf(view.at, locale) : undefined}
      onRetry={onRetry}
      locale={locale}
    />
  )
}

/**
 * The head of a step of the file (D1 INV-41 to INV-45): the illustration, the title and its
 * lead, and beside them « Enregistré à 10:54 », or what the save is doing. On a phone the line
 * moves to the step bar (D1 `MSituation`), which the journey gives it.
 */
export function StepHead({
  title,
  lead,
  received = false,
  view,
  onRetry,
  locale,
}: {
  title: ReactNode
  lead: ReactNode
  /** Its piece received: the illustration's check (D1 v201 `…NonLue`), the document before. */
  received?: boolean
  view: SaveView
  onRetry: () => void
  locale: Locale
}) {
  return (
    <div className="inv-file-head">
      <div className="iv-illuhead inv-file-head__title">
        <IllustrationSlot size="md" state={(received ? 'resolved' : 'idle') satisfies IlluState} />
        <h1 className="iv-t-title-2">{title}</h1>
        <p>{lead}</p>
      </div>
      <div className="inv-file-head__save">
        <SaveLine view={view} onRetry={onRetry} locale={locale} />
      </div>
    </div>
  )
}
