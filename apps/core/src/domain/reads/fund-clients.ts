import { and, asc, eq, gte, inArray, isNull, ne, sql } from 'drizzle-orm'
import { holderScope, type Rights } from '../access/authorize'
import { firmUnits } from '../access/firm-units'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible } from '../demo/visitors'
import { holderNames } from '.'
import { mineOf } from './dashboard'
import { valueAt } from './returns'

/**
 * PAR-41 on a fund closed to subscription (D2 v138, « Ce fonds pour votre cabinet » and
 * « Positions de vos clients »): the adviser's own clients in the fund, as « Mes clients » counts
 * them (`mineOf`, holders the session reads), each line by class with the units the firm reads
 * (`firmUnits`: none her hidden direct orders bought, #253) and their value at the class's latest
 * published NAV; and the names of the firm's other advisers whose clients hold units of the fund,
 * which the table leaves out.
 * Null for any session but an adviser's.
 */
export async function fundClients(db: Database, rights: Rights, fundId: string) {
  if (rights.audience !== 'partner' || rights.firms.length === 0) return null
  const rows = await db
    .select({
      holderId: t.position.holderId,
      shareClassId: t.shareClass.id,
      code: t.shareClass.code,
      unitDecimals: t.shareClass.unitDecimals,
      currency: t.shareClass.currency,
      unitsScaled: firmUnits,
      nav: sql<string | null>`(SELECT n.value::text FROM app.nav n
          WHERE n.share_class_id = ${t.shareClass.id} ORDER BY n.date DESC LIMIT 1)`,
      navDate: sql<string | null>`(SELECT n.date::text FROM app.nav n
          WHERE n.share_class_id = ${t.shareClass.id} ORDER BY n.date DESC LIMIT 1)`,
    })
    .from(t.position)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.position.shareClassId))
    .innerJoin(t.holder, eq(t.holder.id, t.position.holderId))
    .where(
      and(
        eq(t.shareClass.fundId, fundId),
        holderScope(rights, 'holder.read'),
        mineOf(rights),
        gte(firmUnits, 1),
        visible([t.holder.visitorId]),
      ),
    )
  const names = await holderNames(
    db,
    rows.map((r) => r.holderId),
  )
  const lines = rows
    .map((r) => ({
      holderId: r.holderId,
      name: names.get(r.holderId) ?? null,
      shareClassId: r.shareClassId,
      code: r.code,
      unitsScaled: r.unitsScaled,
      unitDecimals: r.unitDecimals,
      currency: r.currency,
      nav: r.nav && r.navDate ? { value: r.nav, date: r.navDate } : null,
      value: r.nav ? valueAt(r.unitsScaled, r.unitDecimals, r.nav) : null,
    }))
    // The largest position first, then by name: a stable order for the table.
    .sort(
      (a, b) => (b.value ?? 0) - (a.value ?? 0) || (a.name ?? '').localeCompare(b.name ?? '', 'fr'),
    )
  // The firm's other advisers who are referents of clients with units in the fund: the ones
  // whose clients the table leaves out (D2 « les clients de Nadia Ferrand … n'y figurent pas »).
  const others = await db
    .selectDistinct({ name: t.appUser.displayName })
    .from(t.position)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.position.shareClassId))
    .innerJoin(t.holder, eq(t.holder.id, t.position.holderId))
    .innerJoin(t.appUser, eq(t.appUser.id, t.holder.referentAdviserId))
    .innerJoin(t.firmMembership, eq(t.firmMembership.userId, t.appUser.id))
    .where(
      and(
        eq(t.shareClass.fundId, fundId),
        holderScope(rights, 'holder.read'),
        gte(firmUnits, 1),
        ne(t.appUser.id, rights.userId),
        isNull(t.appUser.disabledAt),
        inArray(
          t.firmMembership.adviserFirmId,
          rights.firms.map((f) => f.adviserFirmId),
        ),
        isNull(t.firmMembership.revokedAt),
      ),
    )
    .orderBy(asc(t.appUser.displayName))
  return { lines, otherAdvisers: others.map((o) => o.name) }
}
