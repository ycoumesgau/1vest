import { partner } from '../../../lib/core'
import { feminine, holderName } from '../../../lib/format'
import { firstClass, subscribable } from '../../../lib/fund'
import type { FundOption, Target } from './pack-screen'

/**
 * PAR-71's reads besides the pack: whom it is for, as « Le rendez-vous » names them, and the funds
 * it may present (D2 v164 item 5): the open funds of the firm's agreement, by the class it opens.
 * `core` checks the same when the pack is written.
 */

export async function presentableFunds(): Promise<FundOption[]> {
  const funds = await partner.catalogue()
  return funds.filter(subscribable).flatMap((fund) => {
    const shareClass = firstClass(fund)
    return shareClass
      ? [{ shareClassId: shareClass.id, name: fund.name, shortName: fund.shortName }]
      : []
  })
}

export async function clientTarget(id: string): Promise<Target | null> {
  const holder = await partner.holder(id)
  if (!holder) return null
  return {
    kind: 'client',
    id: holder.id,
    name: holderName(holder),
    href: `/clients/${holder.id}`,
    female: feminine(holder),
  }
}

export async function householdTarget(id: string): Promise<Target | null> {
  const file = await partner.household(id)
  if (!file) return null
  const main = file.members.find((m) => m.mainContact) ?? file.members[0]
  return {
    kind: 'household',
    id: file.id,
    name: file.name ?? main?.name ?? '',
    href: `/clients/foyers/${file.id}`,
    female: false,
  }
}
