import { StatusBanner } from '@1vest/ui'
import type { EndingAccess } from '@/lib/group'
import { oneLine } from '@/lib/invitation'
import type { Texts } from '@/lib/text'

/**
 * « Votre accès prend fin le 31/12/2026 » (D1 suite v52 `EquipeEtats` 9 b, v55 #1174): at the
 * top of the home of a person whose access to one subscription ends within 30 days, what they
 * will no longer see and whom to ask to extend it, in the words of 9 b; never an e-mail.
 */
export function AccessEnding({ ending, x }: { ending: EndingAccess; x: Texts }) {
  const admins = ending.admins.map(oneLine)
  const list = (names: string[]) =>
    `${names.slice(0, -1).join(x.say('inv.ended.and'))}${x.say('inv.ended.or')}${names.at(-1)}`
  const ask =
    admins.length === 0
      ? x.say('inv.ending.ask.team')
      : admins.length === 1
        ? x.say('inv.ending.ask.admin', { name: admins[0] as string })
        : admins.length === 2
          ? x.say('inv.ending.ask.admins', {
              first: admins[0] as string,
              second: admins[1] as string,
            })
          : x.say('inv.ending.ask.many', { names: list(admins) })
  const lost = ending.entity
    ? x.say('inv.ending.lost', { fund: ending.fund, entity: ending.entity })
    : x.say('inv.ending.lost.order', { fund: ending.fund })
  return (
    <StatusBanner
      tone="warning"
      icon="clock"
      className="inv-wide"
      wide
      title={x.say('inv.ending.title', { date: x.day(ending.endsAt) })}
      locale={x.l}
    >
      {`${lost} ${ask}`}
    </StatusBanner>
  )
}
