import { and, eq, inArray, isNull } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { minimumFor } from '../subscriptions/held'
import type { Tx, Writer } from '../write'
import { COMMITMENT_OPEN } from './documents'
import { currentFile, type FileOf, reach } from './entity-file'
import { type EntityIdentity, getEntityIdentity } from './entity-identity'
import { TEAM_OPEN } from './entity-update'
import { fundDecided } from './fund-decision'
import { declareKind, FUND_TYPES, type FundType } from './vehicle'

/** An order in progress whose class waived its minimum for the AIF the entity no longer is. */
export type NoLongerWaived = { subscriptionId: string; fund: string; classCode: string }

/**
 * `PUT …/entity-file/identity/fund-type` (#1298, D1 (suite) v68 `IdentiteTypeFonds` 1 a and 1 b):
 * the team changes the fund type it declared at INV-60, in INV-62's block « Nature de l'entité »,
 * saved as chosen. A member who may fill (403 otherwise), the file open to the team, an entity of
 * nature « Fonds d'investissement » (the nature never changes here), and compliance not yet
 * decided on its AIF status (409 `fund_type_decided`): BO-21 waives a minimum on a confirmed AIF
 * only (#790), so a decided type is not the team's to change. The type and its declaration are
 * written with their timeline row in one transaction (`declareKind`, which declares the status).
 *
 * The answer names the orders in progress (commitment still open) whose class waived its minimum
 * for an AIF and whose amount is now below it, as 1 b says at once under the cards; BO-21 checks
 * the order again when it is sent.
 */
export async function changeFundType(
  db: Database,
  w: Writer,
  of: FileOf,
  input: { fundType?: unknown },
): Promise<Outcome<{ identity: EntityIdentity; noLongerWaived: NoLongerWaived[] }>> {
  const reached = await reach(db, w.rights, of)
  if (!reached.ok) return reached
  const { holderId } = reached.value
  const known = await currentFile(db, holderId)
  if (!known) return notFound()
  const fill = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: known.id })
  if (!fill.allowed) return forbidden()
  const fundType = input.fundType
  if (fundType == null || fundType === '') return invalid({ fundType: 'required' })
  if (!(FUND_TYPES as readonly unknown[]).includes(fundType))
    return invalid({ fundType: 'invalid' })
  const changed = await atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, known.id))
      .for('update')
    if (file?.isCurrent !== 'yes') return notFound()
    if (!TEAM_OPEN.includes(file.status)) return wrongStatus(file.status)
    const [block] = await tx
      .select({ data: t.fileBlock.data })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, file.id),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    const data = (block?.data as Record<string, unknown> | undefined) ?? {}
    if (data.entityKind !== 'investment_fund') return invalid({ fundType: 'not_a_fund' })
    if (await fundDecided(tx, holderId)) return wrongStatus('fund_type_decided')
    const was = data.fundType ?? null
    await declareKind(tx, w, holderId, 'investment_fund', fundType as FundType)
    return ok(was === 'aif' && fundType !== 'aif' ? await noLongerWaived(tx, holderId, w.now) : [])
  })
  if (!changed.ok) return changed
  const identity = await getEntityIdentity(db, w.rights, of, w.now)
  if (!identity.ok) return identity
  return ok({ identity: identity.value, noLongerWaived: changed.value })
}

/** The holder's orders whose commitment is open, on a class waived for an AIF, under its minimum. */
async function noLongerWaived(tx: Tx, holderId: string, now: Date): Promise<NoLongerWaived[]> {
  const rows = await tx
    .select({
      id: t.subscription.id,
      amount: t.subscription.amount,
      fund: t.fund.name,
      cls: t.shareClass,
    })
    .from(t.subscription)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.subscription.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .where(
      and(
        eq(t.subscription.holderId, holderId),
        inArray(t.subscription.status, [...COMMITMENT_OPEN]),
      ),
    )
  const out: NoLongerWaived[] = []
  for (const r of rows) {
    if (!r.cls.conditionsWaivedFor.includes('aif') || r.amount == null) continue
    const minimum = await minimumFor(tx, r.cls, now)
    if (minimum !== null && r.amount < minimum)
      out.push({ subscriptionId: r.id, fund: r.fund, classCode: r.cls.code })
  }
  return out
}
