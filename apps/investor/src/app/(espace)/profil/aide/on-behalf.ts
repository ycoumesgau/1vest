import { api } from '@/lib/core'
import { groupId, readGroup } from '@/lib/group'

/**
 * The groups and entities an LP reader writes for (« Au nom de », v239 `AideContactInstit`): the
 * group its grant names, then the group's entities; with no grant on a group, the legal entities
 * its grants name (D1 v280: one alone is no choice, the sentence names it). Empty for a retail
 * investor.
 */
export async function onBehalfOf() {
  const options: { id: string; name: string; group?: boolean }[] = []
  const id = await groupId()
  const group = id ? await readGroup(id).catch(() => null) : null
  if (group) {
    options.push({ id: group.group.id, name: group.group.name, group: true })
    for (const e of group.entities) options.push({ id: e.holderId, name: e.name })
  }
  const known = new Set(options.map((o) => o.id))
  const held = ((await api.me())?.grants ?? []).filter(
    (g) => g.scope === 'holder' && !known.has(g.targetId),
  )
  for (const g of held) {
    // `core` sends a legal entity's organisation, and none for a person (`holder.type` is
    // `legal_entity` there).
    const h = (await api.holder(g.targetId)) as {
      organisation?: { legalName?: unknown } | null
    } | null
    const name = h?.organisation?.legalName
    if (typeof name === 'string') options.push({ id: g.targetId, name })
  }
  return { options, contact: group?.contact ?? null }
}
