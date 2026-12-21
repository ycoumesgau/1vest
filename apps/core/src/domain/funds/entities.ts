import { and, eq, inArray } from 'drizzle-orm'
import type { Executor } from '../auth/signIn'
import * as t from '../db/schema'
import type { Entity } from './eligibility'

/**
 * The entities of client groups, as the class's rules read a holder (#615): a legal entity, what
 * its organisation is regulated as, and its MiFID category. An LP team subscribes through them
 * (`selectVehicle`), so its offer is the classes one of them may take.
 */
export async function entitiesOf(
  db: Executor,
  clientGroupIds: readonly string[],
): Promise<Entity[]> {
  if (clientGroupIds.length === 0) return []
  return db
    .select({
      type: t.holder.type,
      mifidCategory: t.holder.mifidCategory,
      regulatedStatus: t.organisation.regulatedStatus,
    })
    .from(t.holder)
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(
      and(inArray(t.holder.clientGroupId, [...clientGroupIds]), eq(t.holder.type, 'legal_entity')),
    )
}
