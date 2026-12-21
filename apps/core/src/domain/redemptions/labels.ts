import { inArray } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { holderNames } from '../reads/index'
import type { RedemptionRequest } from './service'

/** Who prepared a request: her adviser and the firm, as every party of it knows them. */
export type Preparer = { userId: string; name: string; firmId: string; firmName: string }

/** The names a list of requests is read by: the holder, and who prepared it when a firm did. */
export async function requestLabels(db: Database, requests: RedemptionRequest[]) {
  const unique = (ids: (string | null)[]) => [...new Set(ids.filter((x): x is string => !!x))]
  const holders = await holderNames(db, unique(requests.map((r) => r.holderId)))
  const prepared = requests.filter((r) => r.adviserFirmId)
  const userIds = unique(prepared.map((r) => r.requestedBy))
  const firmIds = unique(prepared.map((r) => r.adviserFirmId))
  const users = new Map(
    (userIds.length === 0
      ? []
      : await db
          .select({ id: t.appUser.id, name: t.appUser.displayName })
          .from(t.appUser)
          .where(inArray(t.appUser.id, userIds))
    ).map((u) => [u.id, u.name]),
  )
  const firms = new Map(
    (firmIds.length === 0
      ? []
      : await db
          .select({ id: t.organisation.id, name: t.organisation.legalName })
          .from(t.organisation)
          .where(inArray(t.organisation.id, firmIds))
    ).map((o) => [o.id, o.name]),
  )
  return (r: RedemptionRequest) => ({
    holderName: holders.get(r.holderId) ?? '',
    preparedBy: r.adviserFirmId
      ? {
          userId: r.requestedBy,
          name: users.get(r.requestedBy) ?? '',
          firmId: r.adviserFirmId,
          firmName: firms.get(r.adviserFirmId) ?? '',
        }
      : null,
  })
}
