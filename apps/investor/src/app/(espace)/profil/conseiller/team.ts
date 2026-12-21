import { api } from '@/lib/core'
import { onBehalfOf } from '../aide/on-behalf'

/**
 * D1 v66 3 c: the entities an LP reader writes for to an adviser, those of « Au nom de » that the
 * same adviser follows as the one it starts on (`?entite=` when offered, else the first that can
 * write), each able to reach the adviser (`writesToAdviser`). Null for a retail investor or a team
 * with no such entity.
 */
export async function teamOf(asked: string | null) {
  const { options } = await onBehalfOf()
  const read = await Promise.all(
    options.filter((o) => !o.group).map(async (o) => ({ o, h: await api.holder(o.id) })),
  )
  const able = read.filter(({ h }) => h?.referent && h.adviserFirm && h.writesToAdviser)
  // The entity it came from, never another in its place; else the first that can write.
  const start = asked ? able.find(({ o }) => o.id === asked) : able[0]
  if (!start) return null
  // The same adviser in the same firm: the card names one firm.
  const same = able.filter(
    ({ h }) =>
      h?.referent?.id === start.h?.referent?.id && h?.adviserFirm?.id === start.h?.adviserFirm?.id,
  )
  return { origin: start.o.id, entities: same.map(({ o }) => ({ id: o.id, name: o.name })) }
}
