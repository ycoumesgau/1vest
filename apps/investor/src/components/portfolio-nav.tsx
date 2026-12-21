import { portfolioWords } from '@1vest/portal/server'
import { PortfolioTabs } from '@/components/operations'
import { api } from '@/lib/core'
import { TO_SIGN } from '@/lib/operations'
import { sayer } from '@/lib/text'

/**
 * Portefeuille's tabs (D1 v218 `Portefeuille`, `Operations`): « Vue d'ensemble » and
 * « Opérations », its count the orders she has to sign and the redemption requests she has to
 * confirm (orange: hers to do; D1 v276, #774), and « Calendrier »
 * (INV-27), whose page is « Bientôt » until lot 7 (#147).
 */
const CONFIRM = 'redemption.awaiting_confirmation'
const TO_SIGN_KIND = `subscription.${TO_SIGN}`

export async function PortfolioNav({
  current,
}: {
  current: 'overview' | 'operations' | 'calendar'
}) {
  const x = await sayer()
  const [subscriptions, counts] = await Promise.all([api.subscriptions(), api.counts()])
  const toSign = subscriptions.filter((s) => s.status === TO_SIGN).length
  const toConfirm = counts?.sections?.portfolio?.kinds?.[CONFIRM] ?? 0
  const count = toSign + toConfirm
  return (
    <PortfolioTabs
      label={x.say('portal.nav.investor.portfolio')}
      tabs={[
        {
          href: '/portefeuille',
          label: x.say('inv.ops.tab.overview'),
          current: current === 'overview',
        },
        {
          href: '/portefeuille/operations',
          label: x.say('inv.ops.tab.operations'),
          current: current === 'operations',
          ...(count > 0
            ? {
                count,
                todo: true,
                // The menu's words once a request waits (D1 v276 `NavigationRachatEtats`).
                said:
                  toConfirm > 0
                    ? portfolioWords(
                        { kinds: { [TO_SIGN_KIND]: toSign, [CONFIRM]: toConfirm } },
                        x.l,
                      )
                    : x.say(toSign === 1 ? 'inv.ops.tab.todo.one' : 'inv.ops.tab.todo.many', {
                        count: String(toSign),
                      }),
              }
            : {}),
        },
        {
          href: '/portefeuille/calendrier',
          label: x.say('inv.ops.tab.calendar'),
          current: current === 'calendar',
        },
      ]}
      locale={x.l}
    />
  )
}
