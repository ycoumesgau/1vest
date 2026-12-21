import { and, eq } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../files/fields'
import { rejectedSince, restrictedSince } from '../files/restricted'
import { forbidden, notFound, type Outcome, ok } from '../outcome'
import { type HolderCase, holderCases } from './holder-case'
import { type StartRefusal, startCheck } from './service'

/**
 * What the session may start for this holder, class by class (#897): each published class of a
 * fund open to subscription, with the reason `createDraft` would refuse it, or null; and whether
 * the holder's file restricts new operations, or was refused by 1vest (#1009). A screen greys what is refused, with its reason,
 * before the click; `createDraft` checks again on write.
 */
export async function startOptions(
  db: Database,
  rights: Rights,
  holderId: string,
  now = new Date(),
): Promise<
  Outcome<{
    fileRestricted: boolean
    /** When compliance restricted the file (D2 v197 PAR-avant-clic 1 a), while it stands. */
    restrictedAt: string | null
    /** 1vest refused the file (#1009): no new order, `createDraft` answers 409 `file_rejected`. */
    fileRejected: boolean
    /**
     * The day, in Paris, of 1vest's decision on a refused file (D2 v202 PAR-dossier-refuse,
     * #1057), to a reader who holds `file.status` on it; null otherwise. Never the reason nor
     * who decided (#981).
     */
    fileRejectedOn: string | null
    /**
     * The cases the holder's order is not taken online in (`holderCases`): a United States
     * person, an American entity or one with an American signatory or beneficial owner (D2 v215
     * `PAR-22-societe-cas` 14, « traitée avec l'équipe de 1vest »), an account outside the EEA.
     */
    holderCases: HolderCase[]
    classes: { shareClassId: string; refused: StartRefusal | null }[]
  }>
> {
  const decision = await authorize(db, rights, 'subscription.create', {
    kind: 'holder',
    id: holderId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const [holder] = await db.select().from(t.holder).where(eq(t.holder.id, holderId))
  if (!holder) return notFound()
  const [file] = await db
    .select({ id: t.investorFile.id, status: t.investorFile.status })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  const fileRestricted = file?.status === 'restricted'
  const restrictedAt =
    file && fileRestricted ? ((await restrictedSince(db, [file.id])).get(file.id) ?? null) : null
  const fileRejected = file?.status === 'rejected'
  const fileRejectedOn =
    file && fileRejected && (await readsStatus(db, rights, file.id))
      ? rejectedDay((await rejectedSince(db, [file.id])).get(file.id))
      : null
  const classes = await db
    .select({ cls: t.shareClass })
    .from(t.shareClass)
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(and(eq(t.shareClass.status, 'published'), eq(t.fund.openForSubscription, true)))
  const out: { shareClassId: string; refused: StartRefusal | null }[] = []
  for (const { cls } of classes) {
    const check = await startCheck(db, rights, now, holder, cls)
    out.push({ shareClassId: cls.id, refused: check.ok ? null : check.refused })
  }
  return ok({
    fileRestricted,
    restrictedAt,
    fileRejected,
    fileRejectedOn,
    holderCases: await holderCases(db, holderId, now),
    classes: out,
  })
}

const readsStatus = async (db: Database, rights: Rights, fileId: string) =>
  (await authorize(db, rights, 'file.status', { kind: 'investor_file', id: fileId })).allowed

const rejectedDay = (at: string | undefined) => (at ? parisDay(new Date(at)) : null)
