import type { Words } from '../../../lib/say'
import { RecordTabs } from '../_parts/client'

/**
 * BO-82's list is the middle office's (`fund_event.manage`), which `core` refuses the other roles:
 * BO-12 gives them its events to come, without the link.
 */
export const readsEvents = (w: Words) => w.me?.staffRoles.includes('middle_office') ?? false

/**
 * The tabs of « Opérations » (D3 v92: « Paiements », « Centralisation », « Échéances »,
 * « Rachats »). Lot 1 builds the first two (issue #138), lot 7 « Échéances » and « Rachats »
 * (#439).
 */
export function OpsTabs({
  current,
  toCheck,
  w,
}: {
  current: 'pai' | 'cen' | 'ech' | 'rach'
  toCheck: number
  w: Words
}) {
  const { say, locale } = w
  return (
    <RecordTabs
      label={say('bo.ops.tabs')}
      locale={locale}
      tabs={[
        {
          href: '/operations',
          label: say('bo.ops.tab.payments'),
          current: current === 'pai',
          ...(toCheck > 0 ? { count: toCheck, todo: true } : {}),
        },
        {
          href: '/operations/centralisation',
          label: say('bo.ops.tab.centralisation'),
          current: current === 'cen',
        },
        ...(readsEvents(w)
          ? [
              {
                href: '/operations/echeances',
                label: say('bo.ops.tab.events'),
                current: current === 'ech',
              },
            ]
          : []),
        {
          href: '/operations/rachats',
          label: say('bo.ops.tab.redemptions'),
          current: current === 'rach',
        },
      ]}
    />
  )
}
