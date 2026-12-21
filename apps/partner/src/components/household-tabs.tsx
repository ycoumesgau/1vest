import type { Locale } from '@1vest/i18n'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { type HouseholdFile, partner } from '../lib/core'
import { say } from '../lib/format'

/**
 * A tab of a household's file (D2 v148 `PAR-21-foyer`: « Portefeuille », « Souscriptions »,
 * « Dossiers », « Documents », « Activité »): the same tab of each subscriber's file, one after
 * the other in the order of « Souscripteurs du foyer », each under its name.
 */
export async function HouseholdTab({
  id,
  locale,
  tab,
  render,
  after,
}: {
  id: string
  locale: Locale
  /** The client's tab the name links to: `portefeuille`, `dossier`… */
  tab: string
  render: (s: HouseholdFile['subscribers'][number], scope: string) => ReactNode
  /** After the subscribers' tabs: what the page lays over them (an ended request's panel). */
  after?: (holderIds: string[]) => ReactNode
}) {
  const file = await partner.household(id)
  if (!file) notFound()
  return (
    <>
      {file.subscribers.map((s, i) => (
        <section
          key={s.holderId}
          className="iv-vstack par-household__tab"
          aria-labelledby={`s${i}`}
        >
          <div className="par-household__tabhead">
            <h2 id={`s${i}`} className="iv-t-title-3">
              {s.name}
            </h2>
            <NextLink className="iv-link iv-link--alone" href={`/clients/${s.holderId}/${tab}`}>
              {say('partner.household.tab.see', locale)}
            </NextLink>
          </div>
          {render(s, `s${i}-`)}
        </section>
      ))}
      {after?.(file.subscribers.map((s) => s.holderId))}
    </>
  )
}
