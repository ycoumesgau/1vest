import { ButtonLink, ListItem } from '@1vest/ui'
import NextLink from 'next/link'
import type { InvestorFile } from '@/lib/core'
import { askLine, fileAsks } from '@/lib/file-asks'
import type { Texts } from '@/lib/text'

/**
 * The first ask she said she sent by e-mail (D1 suite v18 `DossierEnvoyeEmail`, #985): the home's
 * card « Document envoyé par e-mail » in « Votre dossier », in place of its line.
 */
export function homeEmailed(
  file: Pick<InvestorFile, 'id' | 'status' | 'requests' | 'requirements' | 'blocks'> | null,
  x: Texts,
  me: string | null,
) {
  const ask = (file ? fileAsks(file, x, me) : []).find((a) => a.emailedOn)
  return ask?.emailedOn
    ? {
        title: x.say('inv.home.emailed.title'),
        body: x.say('inv.home.emailed.body', { title: ask.title, date: x.day(ask.emailedOn) }),
        href: ask.href,
        go: x.say('inv.asks.emailed.see'),
      }
    : null
}

/**
 * What 1vest asks on her file, as lines of the home's « Ce qui est attendu de vous » (D1 suite
 * v11 `DossierDemande`, #934): one line each, the oldest first; each opens its answer page.
 */
export function homeAsks(
  file: Pick<InvestorFile, 'id' | 'status' | 'requests' | 'requirements' | 'blocks'> | null,
  x: Texts,
  /** The user signed in: a request addressed to another member is not hers. */
  me: string | null,
) {
  // Said sent by e-mail, nothing is owed: the line leaves the list (D1 suite v18).
  return (file ? fileAsks(file, x, me) : [])
    .filter((ask) => !ask.emailedOn)
    .map((ask) => {
      const line = askLine(ask, x)
      return (
        <ListItem
          key={`ask-${ask.id}`}
          icon={line.icon}
          title={line.title}
          meta={line.meta}
          trail={
            <ButtonLink variant="primary" size="sm" href={line.go.href} as={NextLink}>
              {line.go.label}
            </ButtonLink>
          }
        />
      )
    })
}
