'use client'

import type { Locale } from '@1vest/i18n'
import { DocumentLine, DocumentShelf } from '@1vest/portal/documents'
import { List } from '@1vest/ui'

/**
 * A document of PAR-41 as D2 draws it: its title opens it in the viewer (D2 v213
 * PAR-visionneuse), the button at the row's end saves it (`/telecharger/{id}`, which `core`
 * logs) and the page stays.
 */
export function FundDocRow({
  id,
  title,
  type,
  meta,
  fresh,
  locale,
}: {
  id: string
  title: string
  type: string
  meta: string
  /** « Nouveau » (PAR-50). */
  fresh?: boolean
  locale: Locale
}) {
  return (
    <DocumentLine
      href={`/telecharger/${id}`}
      title={title}
      type={type}
      meta={meta}
      fresh={fresh}
      locale={locale}
    />
  )
}

/** A section's documents (PAR-41, the firm's « Documents »): the viewer's arrows go through them. */
export function FundDocList({
  docs,
  context,
  className,
  locale,
}: {
  docs: readonly { id: string; title: string; type: string; meta: string; fresh?: boolean }[]
  /** What the documents belong to, said under the name in the viewer (the fund, the client). */
  context?: string
  className?: string
  locale: Locale
}) {
  return (
    <DocumentShelf
      documents={docs.map((d) => ({
        href: `/telecharger/${d.id}`,
        title: d.title,
        meta: [context, d.meta].filter(Boolean).join(' · '),
      }))}
      locale={locale}
    >
      <List className={className}>
        {docs.map((d) => (
          <FundDocRow
            key={d.id}
            id={d.id}
            title={d.title}
            type={d.type}
            meta={d.meta}
            fresh={d.fresh}
            locale={locale}
          />
        ))}
      </List>
    </DocumentShelf>
  )
}
