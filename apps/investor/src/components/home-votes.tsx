import type { MessageKey } from '@1vest/i18n'
import { ButtonLink, DemoTag, ListItem, parisDay } from '@1vest/ui'
import NextLink from 'next/link'
import type { ReactElement } from 'react'
import { type Assemblies, parisClock } from '@/lib/assemblies'
import { ASSEMBLIES, type CalendarItem, hrefOf, lateBy } from '@/lib/calendar'
import { clockOf } from '@/lib/dealing'
import type { Texts } from '@/lib/text'

/**
 * INV-10's « Voter la consultation des investisseurs » on an LP team's home (D1 (suite) v57
 * `AccueilInstitVote` 12 a, 12 b): one line per open consultation in which an entity the session
 * signs for has not voted, naming those entities, the nearest close first. None for whom signs
 * for none (7 a), none once every such entity voted or at the close.
 */
function homeVotes(data: Assemblies | null, x: Texts): Dated[] {
  return (data?.consultations ?? [])
    .filter((c) => c.state === 'open')
    .map((c) => ({ c, missing: c.holders.filter((h) => h.canVote && !h.voted) }))
    .filter(({ missing }) => missing.length > 0)
    .sort((a, b) => (a.c.closesAt ?? '').localeCompare(b.c.closesAt ?? ''))
    .map(({ c, missing }) => {
      const clock = c.closesAt ? parisClock(c.closesAt) : null
      const when = {
        fund: c.fund.name,
        date: clock ? x.day(clock.day) : '',
        time: clock ? clockOf(clock.time, x) : '',
      }
      const names = missing.map((h) => h.name)
      const meta =
        names.length === 1
          ? x.say('inv.home.vote.meta', {
              ...when,
              entity: names[0] ?? '',
              resolutions: x.say(
                `inv.vote.resolutions.${c.resolutions === 1 ? 'one' : 'many'}` as MessageKey,
                { count: c.resolutions },
              ),
            })
          : x.say('inv.home.vote.meta.many', {
              ...when,
              entities: x.say('inv.vote.entities', {
                count: names.length,
                names: `${names.slice(0, -1).join(', ')}${x.say('inv.cons.and')}${names.at(-1)}`,
              }),
            })
      return {
        at: c.closesAt ?? '',
        node: (
          <ListItem
            key={`vote-${c.id}`}
            icon="vote"
            title={x.say('inv.home.vote')}
            meta={
              <>
                {meta}
                {c.example && (
                  <>
                    {' '}
                    <DemoTag locale={x.l} />
                  </>
                )}
              </>
            }
            trail={
              <ButtonLink variant="primary" size="sm" href={`${ASSEMBLIES}/${c.id}`} as={NextLink}>
                {x.say('inv.home.vote.go')}
                <span className="iv-sr">{x.say('inv.home.vote.go.sr')}</span>
              </ButtonLink>
            }
          />
        ),
      }
    })
}

type Dated = { at: string; node: ReactElement }

/**
 * « Payer l'appel de fonds, tranche 4 » (D1 (suite) v57 `AccueilInstitVote` 12 a): each call an
 * entity of the team still has to pay, its amount and its day, « Voir » opening its detail.
 * A call past its day says so (« En retard », as the calendar's line, D1 v239).
 */
function homeCalls(items: CalendarItem[], x: Texts, several: boolean, base: string, today: string) {
  return items
    .filter((i) => i.kind === 'capital_call' && i.status === 'to_pay')
    .map((i) => {
      const late = lateBy(i.status, i.date, today) > 0
      const values = {
        entity: i.holder.name,
        fund: i.fund?.name ?? '',
        amount: i.amount === null ? '' : x.money(i.amount, i.currency),
        date: x.day(parisDay(i.date)),
      }
      return {
        at: i.date,
        node: (
          <ListItem
            key={`call-${i.key}`}
            icon="bank"
            title={
              i.tranche ? x.say('inv.home.call.tranche', { n: i.tranche }) : x.say('inv.home.call')
            }
            meta={
              <>
                {x.say(late ? 'inv.home.call.meta.late' : 'inv.home.call.meta', values)}
                {i.example && (
                  <>
                    {' '}
                    <DemoTag locale={x.l} />
                  </>
                )}
              </>
            }
            trail={
              <ButtonLink
                variant="secondary"
                size="sm"
                href={hrefOf(i, several, base)}
                as={NextLink}
              >
                {x.say('inv.home.call.go')}
                <span className="iv-sr">{x.say('inv.home.call.go.sr')}</span>
              </ButtonLink>
            }
          />
        ),
      }
    })
}

/**
 * What an LP team's home expects first (D1 (suite) v57 `AccueilInstitVote` 12 a): the votes to
 * give and the calls to pay, the nearest day first.
 */
export function homeTeamActions(input: {
  assemblies: Assemblies | null
  items: CalendarItem[]
  several: boolean
  base: string
  today: string
  x: Texts
  /** Whether the session acts for its group: a viewer pays nothing, as the menu counts (`core`). */
  acts: boolean
}) {
  const { assemblies, items, several, base, today, x, acts } = input
  const calls = acts ? homeCalls(items, x, several, base, today) : []
  return [...homeVotes(assemblies, x), ...calls]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((d) => d.node)
}
