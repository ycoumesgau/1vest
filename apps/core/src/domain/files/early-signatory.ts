import { and, eq, gte, inArray, isNotNull, isNull, or } from 'drizzle-orm'
import * as t from '../db/schema'
import { record, type Tx, type Writer } from '../write'

/** A transaction or the database: both read the same way. */
type Reader = Pick<Tx, 'select'>

/** A file never approved yet: the company is still being presented to 1vest. */
const NEVER_APPROVED = ['draft', 'info_requested', 'submitted', 'in_review'] as const

/**
 * The legal representative the register names for a firm's company whose file was never approved
 * (#1245, the core's narrow rule of 15 December 2026): before compliance decided his powers, he
 * may be invited, confirm and sign the company's file, and nothing that binds the company. Only
 * a company an adviser's firm follows outside any client group (an LP entity's team is BO-34's),
 * a link `proposed` by the register (`proposedBy` null) to the person the add recorded as its
 * legal representative (`holder_party`), not removed, not ended, once the adviser sent the file,
 * and no file of the company ever approved. Anything else: the ordinary rule (`signatoryRefusal`, rule 2).
 */
export async function registerRepresentative(
  db: Reader,
  holderId: string,
  now: Date,
): Promise<string | null> {
  const [h] = await db
    .select({
      type: t.holder.type,
      organisationId: t.holder.organisationId,
      firm: t.holder.adviserFirmId,
      group: t.holder.clientGroupId,
    })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (h?.type !== 'legal_entity' || !h.organisationId || !h.firm || h.group) return null
  const files = await db
    .select({
      status: t.investorFile.status,
      current: t.investorFile.isCurrent,
      sentToHolderAt: t.investorFile.sentToHolderAt,
    })
    .from(t.investorFile)
    .where(eq(t.investorFile.holderId, holderId))
  const approvedOnce = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), isNotNull(t.investorFile.approvedAt)))
    .limit(1)
  const current = files.find((f) => f.current === 'yes')
  if (
    !current ||
    // Only once the adviser sent him the file (« Envoyer à … »): no E2 nor grant before it.
    !current.sentToHolderAt ||
    approvedOnce.length > 0 ||
    !(NEVER_APPROVED as readonly string[]).includes(current.status)
  ) {
    return null
  }
  const today = now.toISOString().slice(0, 10)
  const [link] = await db
    .select({ personId: t.relationship.fromPersonId })
    .from(t.relationship)
    // The register's: the person the add named the company's legal representative from the
    // register (`holder_party`), not one the team or the adviser declared since (`syncPowers`).
    .innerJoin(
      t.holderParty,
      and(
        eq(t.holderParty.personId, t.relationship.fromPersonId),
        eq(t.holderParty.holderId, holderId),
        eq(t.holderParty.role, 'legal_representative'),
      ),
    )
    .where(
      and(
        eq(t.relationship.toOrganisationId, h.organisationId),
        eq(t.relationship.type, 'legal_representative'),
        eq(t.relationship.status, 'proposed'),
        isNull(t.relationship.proposedBy),
        isNull(t.relationship.removedAt),
        or(isNull(t.relationship.endsOn), gte(t.relationship.endsOn, today)),
      ),
    )
    .orderBy(t.relationship.createdAt)
    .limit(1)
  return link?.personId ?? null
}

/**
 * After compliance decided a link of a firm's company: a holder-scope grant whose person's powers
 * no longer stand, by the ordinary rule or the narrow one, is revoked in the decision's
 * transaction (the core, #1245: « a grant written before validation is revoked if the link is
 * rejected »). An LP entity's grants are BO-34's and untouched.
 */
export async function revokeUnfoundedSignatories(
  tx: Tx,
  holderId: string,
  now: Date,
  record: (grant: { id: string; userId: string }) => Promise<void>,
) {
  const [h] = await tx
    .select({ type: t.holder.type, firm: t.holder.adviserFirmId, group: t.holder.clientGroupId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (h?.type !== 'legal_entity' || !h.firm || h.group) return
  const grants = await tx
    .select({
      id: t.accessGrant.id,
      userId: t.accessGrant.userId,
      personId: t.appUser.personId,
      email: t.appUser.email,
    })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .where(
      and(
        eq(t.accessGrant.scope, 'holder'),
        eq(t.accessGrant.holderId, holderId),
        inArray(t.accessGrant.role, ['signatory']),
        isNull(t.accessGrant.revokedAt),
      ),
    )
  if (grants.length === 0) return
  const { signatoryRefusal } = await import('../invitations/state')
  for (const g of grants) {
    // Only lost powers revoke: an address that is not the person's is the invitation's matter.
    if (
      !g.personId ||
      (await signatoryRefusal(tx, g.personId, holderId, g.email, now)) !== 'powers_not_accepted'
    ) {
      continue
    }
    await tx.update(t.accessGrant).set({ revokedAt: now }).where(eq(t.accessGrant.id, g.id))
    await record({ id: g.id, userId: g.userId })
  }
}

/**
 * In the transaction of a change to a firm's company's powers (compliance's decision on a power,
 * a representative's role dropped by `syncPowers`): the grants it no longer founds end.
 */
export async function revokeUnfounded(tx: Tx, w: Writer, holderId: string) {
  await revokeUnfoundedSignatories(tx, holderId, w.now, async (g) => {
    await record(tx, w, {
      subjectType: 'access_grant',
      subjectId: g.id,
      holderId,
      action: 'team.right_ended',
      after: { userId: g.userId, revokedAt: w.now.toISOString() },
    })
  })
}
