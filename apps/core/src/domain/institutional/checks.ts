import { and, desc, eq, isNull } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { type Category, categoryOf } from '../files/category'
import { isEntityFundOrigin } from '../files/fields'
import { accountOf } from '../payments/mandate'
import type { Subscription } from '../subscriptions/service'
import type { Tx } from '../write'

/**
 * BO-22's own lines (#721 point 29, D3 v174 `BO-22-institutionnel`): the control of an LP team's
 * order keeps BO-21's lines 1 to 3 and 8, and adds these three, numbered past BO-21's fourteen so
 * a line's number keeps one meaning; the screen numbers them in the order it shows them.
 */
export const INSTITUTIONAL_LINES = [1, 2, 3, 8, 15, 16, 17] as const

export type Line = {
  n: number
  code: string
  result: 'ok' | 'look' | 'block'
  params: Record<string, string>
}

const line = (
  n: number,
  result: Line['result'],
  code: string,
  params: Record<string, string | number | null | undefined> = {},
): Line => ({
  n,
  code,
  result,
  params: Object.fromEntries(
    Object.entries(params)
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)]),
  ),
})

/** Several names in one param, in the order given (the screen joins them as its language does). */
const joined = (names: string[]) => names.filter(Boolean).join('|')

async function currentFile(tx: Tx | Database, holderId: string) {
  const [file] = await tx
    .select({
      id: t.investorFile.id,
      holderId: t.investorFile.holderId,
      status: t.investorFile.status,
    })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  return file ?? null
}

/**
 * 15. The entity's category recorded, with its evidence (BO-42 bloc 5): compliance retained a
 * class; a professional one rests on a piece compliance accepted. A retail class needs no piece:
 * the entity took the appropriateness test (owner, 2 December 2026).
 */
async function categoryLine(tx: Tx | Database, sub: Subscription): Promise<Line> {
  if (!sub.holderId) return line(15, 'block', 'no_entity')
  const file = await currentFile(tx, sub.holderId)
  const category = file ? await categoryOf(tx, file) : null
  if (!category) return line(15, 'block', 'not_retained')
  const [by] = category.retained?.by
    ? await tx
        .select({ name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, category.retained.by))
    : []
  return categoryVerdict(category, by?.name ?? null)
}

/** Line 15's verdict on a recorded category, apart from its reads, so each case is tested. */
export function categoryVerdict(category: Category, decidedBy: string | null): Line {
  // A regulated entity (an insurer, a bank) is professional per se (MiFID II annex II, I.1): its
  // confirmed status is the evidence, whether or not block 5 retained the class yet.
  const perSe =
    category.requested === 'per_se_professional' &&
    category.regulatedStatus?.decision === 'confirmed'
  if (!category.retained) {
    return perSe
      ? line(15, 'ok', 'per_se', {
          category: 'per_se_professional',
          status: category.regulatedStatus?.value,
        })
      : line(15, 'block', 'not_retained')
  }
  const params = {
    category: category.retained.value,
    decidedAt: category.retained.at,
    decidedBy,
  }
  if (category.retained.value === 'retail') return line(15, 'ok', 'retail', params)
  const accepted = category.documents.filter((d) => d.status === 'accepted')
  return accepted.length > 0
    ? line(15, 'ok', 'retained', { ...params, pieces: accepted.map((d) => d.kind).join(',') })
    : line(15, 'block', 'no_evidence', params)
}

/**
 * 16. The entity's signature rule met: as the gate counts it (`signaturesOf`), who signed and
 * who remains. The order reaches `signed` only once it is met, so at the decision it is met.
 */
async function signatureLine(tx: Tx | Database, sub: Subscription, now: Date): Promise<Line> {
  const [holder] = sub.holderId
    ? await tx
        .select({ rule: t.holder.signatureRule })
        .from(t.holder)
        .where(eq(t.holder.id, sub.holderId))
    : []
  // Imported when used: `group.ts` reads the subscriptions' service, which reads these lines.
  const { signaturesOf } = await import('./group')
  const count = await signaturesOf(tx as Database, sub, '', now)
  const rows = await tx
    .select({
      name: t.appUser.displayName,
      at: t.signature.signedAt,
      user: t.signature.signatoryUserId,
    })
    .from(t.signature)
    .leftJoin(t.appUser, eq(t.appUser.id, t.signature.signatoryUserId))
    .where(
      and(eq(t.signature.subscriptionId, sub.id), eq(t.signature.subject, 'subscription_form')),
    )
    .orderBy(t.signature.signedAt)
  const paper = rows.some((r) => r.user === null)
  const signed = [...new Set(rows.flatMap((r) => (r.name ? [r.name] : [])))]
  const met = count.done >= count.needed
  return line(16, met ? 'ok' : 'block', met ? (paper ? 'paper' : 'met') : 'remaining', {
    rule: holder?.rule,
    needed: count.needed,
    done: count.done,
    signed: joined(signed),
    left: joined(count.left),
  })
}

/**
 * 17. The source of funds the entity declared (INV-66) and who pays: always looked at, as
 * BO-21's line 9 is. The payer is the holder of the entity's account; none declared, it blocks.
 */
async function fundsLine(tx: Tx | Database, sub: Subscription): Promise<Line> {
  if (!sub.holderId) return line(17, 'block', 'no_entity')
  const [block] = await tx
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, sub.holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, 'wealth_and_source_of_funds'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const raw = (block?.data as Record<string, unknown> | undefined)?.sourceOfFunds
  const origins = Array.isArray(raw) ? raw.filter(isEntityFundOrigin) : []
  const account = await accountOf(tx as Tx, sub.holderId)
  const [holder] = await tx
    .select({ name: t.organisation.legalName })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, sub.holderId))
  const params = {
    origins: origins.join(','),
    payer: account?.holder ?? null,
    entity: holder?.name ?? null,
  }
  if (!account) return line(17, 'block', 'no_payer', params)
  return line(17, 'look', origins.length > 0 ? 'declared' : 'no_origin', params)
}

/** Lines 15 to 17 of an institutional order, as they stand now. */
export async function institutionalLines(
  tx: Tx | Database,
  sub: Subscription,
  now: Date,
): Promise<Line[]> {
  return [await categoryLine(tx, sub), await signatureLine(tx, sub, now), await fundsLine(tx, sub)]
}

/**
 * The params lines 15 to 17 read from the entity's file, for a session that reads it only: the
 * category compliance retained and who decided it, the signature rule with its count and
 * names (under a delegation they name the delegate), the origins and the payer
 * (`docs/adr/2026-12-15-entity-record-reads.md`, #1287). Sales and administrators read the result.
 */
export const INSTITUTIONAL_FILE_PARAMS: Record<number, readonly string[]> = {
  15: ['pieces', 'category', 'status', 'decidedAt', 'decidedBy'],
  16: ['rule', 'needed', 'done', 'signed', 'left'],
  17: ['origins', 'payer'],
}

/** Line 15's code tells the category (`retail`, `per_se`…): a session not reading the file reads its result. */
export const INSTITUTIONAL_FILE_CODES: Record<number, (result: string) => string> = {
  15: (result) => (result === 'ok' ? 'recorded' : 'pending'),
}
