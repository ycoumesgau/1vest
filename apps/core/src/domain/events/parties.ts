import { eq, inArray } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { Database } from '../db/client'
import * as t from '../db/schema'

/**
 * Who stands beside a holder on BO-82's tables (D3 v145 `BO-82-distribution`, `-confirmation`,
 * `-appel`, `-assemblee`): its referent adviser and the firm (« Julien Abadie, Hélianthe
 * Patrimoine », « Sans conseiller »), and an institutional holder's group (« Groupe Arvène »,
 * « Sans groupe »). Staff's reads only: the back office reads every holder.
 */
export type Parties = {
  adviser: { id: string; name: string } | null
  firm: { id: string; name: string } | null
  group: { id: string; name: string } | null
}

export async function partiesOf(db: Database, holderIds: readonly string[]) {
  const out = new Map<string, Parties>()
  const ids = [...new Set(holderIds)]
  if (ids.length === 0) return out
  const firm = alias(t.organisation, 'firm')
  const group = alias(t.organisation, 'client_group')
  const rows = await db
    .select({
      id: t.holder.id,
      adviserId: t.holder.referentAdviserId,
      adviserName: t.appUser.displayName,
      firmId: t.holder.adviserFirmId,
      firmName: firm.legalName,
      groupId: t.holder.clientGroupId,
      groupName: group.legalName,
    })
    .from(t.holder)
    .leftJoin(t.appUser, eq(t.appUser.id, t.holder.referentAdviserId))
    .leftJoin(firm, eq(firm.id, t.holder.adviserFirmId))
    .leftJoin(group, eq(group.id, t.holder.clientGroupId))
    .where(inArray(t.holder.id, ids))
  for (const r of rows) {
    out.set(r.id, {
      adviser:
        r.adviserId && r.adviserName !== null ? { id: r.adviserId, name: r.adviserName } : null,
      firm: r.firmId && r.firmName !== null ? { id: r.firmId, name: r.firmName } : null,
      group: r.groupId && r.groupName !== null ? { id: r.groupId, name: r.groupName } : null,
    })
  }
  return out
}

export const NO_PARTIES: Parties = { adviser: null, firm: null, group: null }
