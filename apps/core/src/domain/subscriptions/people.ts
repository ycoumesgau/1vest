import { and, eq, gt, inArray, isNotNull, isNull, lte, or, type SQL } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { signatoryOf } from '../files/signatory'
import type { Tx } from '../write'
import type { OwnerRole } from './machine'

type GrantRole = (typeof t.grantRole.enumValues)[number]
type StaffRole = (typeof t.staffRoleName.enumValues)[number]

export type Place = {
  id: string
  holderId: string | null
  clientGroupId: string | null
  adviserFirmId: string | null
  adviserUserId: string | null
  initiatorUserId: string | null
  ownerUserId: string | null
  /** A subscription's channel: a direct order is told to no firm (#253). */
  channel?: string
}

/**
 * The investor-side users a subscription reaches: grants on its holder, on the holder's group
 * (or, before the vehicle, the subscription's group), and on the subscription itself.
 */
export async function clientUsers(
  tx: Database | Tx,
  sub: Place,
  roles: readonly GrantRole[] = ['viewer', 'preparer', 'signatory', 'team_admin'],
  now = new Date(),
): Promise<string[]> {
  const [holder] = sub.holderId
    ? await tx
        .select({ clientGroupId: t.holder.clientGroupId })
        .from(t.holder)
        .where(eq(t.holder.id, sub.holderId))
    : [undefined]
  const groupId = sub.holderId ? (holder?.clientGroupId ?? null) : sub.clientGroupId
  const scopes: SQL[] = [eq(t.accessGrant.subscriptionId, sub.id)]
  if (sub.holderId) scopes.push(eq(t.accessGrant.holderId, sub.holderId))
  if (groupId) scopes.push(eq(t.accessGrant.clientGroupId, groupId))
  const rows = await tx
    .selectDistinct({ userId: t.accessGrant.userId })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .where(
      and(
        or(...scopes),
        inArray(t.accessGrant.role, [...roles]),
        isNull(t.accessGrant.revokedAt),
        lte(t.accessGrant.startsAt, now),
        or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
        isNull(t.appUser.disabledAt),
      ),
    )
  return rows.map((r) => r.userId)
}

/** A uuid no row holds: an empty `IN` list matches nothing. */
const NONE = '00000000-0000-0000-0000-000000000000'

/**
 * The entity's signature rule as phase 4 counts it (INV-64, INV-68), one reading for the gate
 * (`gatePassed`), the commitment's count (`signaturesOf`) and who is still to sign: how many
 * signatures it needs, and whose accounts count. One alone or two jointly among the people the
 * rule names, where the team chose them ((suite) v31 point 14: « Les signataires choisis signent
 * l'engagement »), else among the entity's signatories; a delegation, its delegate alone up to its
 * limit, and above it two of the entity's signatories (14 b: « Ajoutez un deuxième signataire »).
 */
export async function signingRule(
  tx: Database | Tx,
  sub: Place & { amount: number | null },
  now = new Date(),
): Promise<{ needed: number; counting: string[] }> {
  const signatories = await clientUsers(tx, sub, ['signatory'], now)
  const [holder] = sub.holderId
    ? await tx
        .select({
          rule: t.holder.signatureRule,
          limit: t.holder.signatureLimit,
          people: t.holder.signatureRulePeople,
        })
        .from(t.holder)
        .where(eq(t.holder.id, sub.holderId))
    : []
  const above = holder?.rule === 'delegation' && (sub.amount ?? 0) > (holder.limit ?? 0)
  const needed = holder?.rule === 'two_of_n' || above ? 2 : 1
  // Read without a person the team took off the file: the rule is then to review (13 c).
  // (`ruleRemoved` reads the same rows; not imported, which would close an import cycle).
  const gone = new Set(
    holder?.people?.length && sub.holderId
      ? (
          await tx
            .select({ personId: t.filePerson.personId })
            .from(t.filePerson)
            .innerJoin(t.investorFile, eq(t.investorFile.id, t.filePerson.investorFileId))
            .where(
              and(
                eq(t.investorFile.holderId, sub.holderId),
                eq(t.investorFile.isCurrent, 'yes'),
                inArray(t.filePerson.personId, holder.people),
                isNotNull(t.filePerson.removedAt),
              ),
            )
        ).map((r) => r.personId)
      : [],
  )
  const named = above ? null : (holder?.people?.filter((id) => !gone.has(id)) ?? null)
  if (!named) return { needed, counting: signatories }
  const rows = await tx
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .where(
      and(
        inArray(t.appUser.id, signatories.length > 0 ? signatories : [NONE]),
        inArray(t.appUser.personId, named.length > 0 ? named : [NONE]),
      ),
    )
  const ids = new Set(rows.map((r) => r.id))
  return { needed, counting: signatories.filter((u) => ids.has(u)) }
}

/**
 * The firm that advises the place: the holder's, whatever the subscription names (auth ADR: "An
 * adviser's client is the holder's firm"). A subscription keeps the firm it was opened under;
 * a holder that left that firm is told about, and read, by its firm of today only.
 */
export async function adviserFirmOf(tx: Tx, sub: Place): Promise<string | null> {
  // A direct order is in no firm, as `authorize` reads it: one she made before a firm advised
  // her is neither read by the firm nor told to it (#253).
  if (sub.channel === 'direct') return null
  if (!sub.holderId) return sub.adviserFirmId
  const [holder] = await tx
    .select({ adviserFirmId: t.holder.adviserFirmId })
    .from(t.holder)
    .where(eq(t.holder.id, sub.holderId))
  return holder?.adviserFirmId ?? null
}

/**
 * The adviser of the subscription while still a member of the holder's firm, or the firm's
 * members when none is named or the named one has left: someone who left a firm reads none of
 * its clients.
 */
export async function adviserUsers(tx: Tx, sub: Place): Promise<string[]> {
  const firmId = await adviserFirmOf(tx, sub)
  if (!firmId) return []
  const rows = await tx
    .select({ userId: t.firmMembership.userId })
    .from(t.firmMembership)
    .innerJoin(t.appUser, eq(t.appUser.id, t.firmMembership.userId))
    .where(
      and(
        eq(t.firmMembership.adviserFirmId, firmId),
        isNull(t.firmMembership.revokedAt),
        isNull(t.appUser.disabledAt),
      ),
    )
  const members = rows.map((r) => r.userId)
  if (sub.adviserUserId && members.includes(sub.adviserUserId)) return [sub.adviserUserId]
  return members
}

/**
 * The adviser who follows the signatory of a company's order (D2 v215 `PAR-22-societe-cas` 16: « l'envoi va à Étienne Rouvière, et Julien Abadie en est
 * prévenu »): the referent of the signatory's own record in the order's firm, still a member and
 * active; null for a person's order. `notify` never tells the one who sends it.
 */
export async function signatoryAdviser(tx: Tx, sub: Place, now: Date): Promise<string | null> {
  const firmId = await adviserFirmOf(tx, sub)
  if (!firmId || !sub.holderId) return null
  const signer = await signatoryOf(tx, sub.holderId, now)
  if (!signer || signer.role === 'self') return null
  const [row] = await tx
    .select({ userId: t.holder.referentAdviserId })
    .from(t.holder)
    .innerJoin(
      t.firmMembership,
      and(
        eq(t.firmMembership.userId, t.holder.referentAdviserId),
        eq(t.firmMembership.adviserFirmId, firmId),
        isNull(t.firmMembership.revokedAt),
      ),
    )
    .innerJoin(t.appUser, eq(t.appUser.id, t.holder.referentAdviserId))
    .where(
      and(
        eq(t.holder.personId, signer.personId),
        eq(t.holder.adviserFirmId, firmId),
        isNull(t.appUser.disabledAt),
      ),
    )
  return row?.userId ?? null
}

export async function staffUsers(tx: Tx, role: StaffRole): Promise<string[]> {
  const rows = await tx
    .select({ userId: t.staffRole.userId })
    .from(t.staffRole)
    .innerJoin(t.appUser, eq(t.appUser.id, t.staffRole.userId))
    .where(
      and(eq(t.staffRole.role, role), isNull(t.staffRole.revokedAt), isNull(t.appUser.disabledAt)),
    )
  return rows.map((r) => r.userId)
}

/**
 * The place of a holder, outside any subscription: its group and its firm, for the file, the
 * holder's documents and their notices. With a subscription id, its grants count too.
 */
export async function holderPlace(
  tx: Database | Tx,
  holderId: string,
  subscriptionId?: string | null,
): Promise<Place> {
  const [holder] = await tx.select().from(t.holder).where(eq(t.holder.id, holderId))
  return {
    id: subscriptionId ?? holderId,
    holderId,
    clientGroupId: holder?.clientGroupId ?? null,
    adviserFirmId: holder?.adviserFirmId ?? null,
    adviserUserId: holder?.referentAdviserId ?? null,
    initiatorUserId: null,
    ownerUserId: null,
  }
}

export const STAFF_OWNERS: Partial<Record<OwnerRole, StaffRole>> = {
  middle_office: 'middle_office',
  compliance: 'compliance',
  sales: 'sales',
}

/** The users who own a status (7.1, 7.2): who is told, in-app and by e-mail, that it is theirs. */
export async function ownerUsers(tx: Tx, sub: Place, owner: OwnerRole): Promise<string[]> {
  switch (owner) {
    case 'initiator':
      return sub.initiatorUserId ? [sub.initiatorUserId] : []
    case 'investor':
    case 'lp_preparer':
      return clientUsers(tx, sub, ['preparer', 'signatory'])
    case 'lp_signatory':
      return clientUsers(tx, sub, ['signatory'])
    case 'lp_contact':
      return clientUsers(tx, sub, ['team_admin', 'signatory'])
    case 'adviser':
      return adviserUsers(tx, sub)
    case 'request_addressee':
      return sub.ownerUserId ? [sub.ownerUserId] : []
    case 'middle_office':
    case 'compliance':
    case 'sales':
      return staffUsers(tx, STAFF_OWNERS[owner] as StaffRole)
    case 'none':
      return []
  }
}
