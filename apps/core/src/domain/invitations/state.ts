import { and, eq, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm'
import { authorize, loadRights } from '../access/authorize'
import { normaliseEmail } from '../auth/signIn'
import * as t from '../db/schema'
import { registerRepresentative } from '../files/early-signatory'
import type { Tx } from '../write'

type Row = typeof t.invitation.$inferSelect
/** A transaction or the database: both read the same way. */
type Reader = Pick<Tx, 'select' | 'selectDistinct'>

/**
 * `closed`: an invitation that can no longer be taken although nobody revoked it: an LP's start
 * link whose subscription no longer awaits it (foundations 6.2), an invitation on a subscription
 * cancelled or rejected, E4 once its inviter no longer manages the team or its signatory's
 * powers no longer stand, or E2 for a company once the powers of the person it names no longer do.
 */
export type InvitationState = 'open' | 'taken' | 'expired' | 'revoked' | 'closed'

const ENDED = ['cancelled', 'rejected']

/**
 * The state of an invitation now. Shared by the landing, the code request, which creates an
 * account only for an open one, and `accept`, so the three always agree.
 */
export async function invitationState(db: Reader, row: Row, now: Date): Promise<InvitationState> {
  if (row.revokedAt) return 'revoked'
  if (row.acceptedAt) return 'taken'
  if (row.expiresAt <= now) return 'expired'
  if (row.subscriptionId) {
    const [sub] = await db
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, row.subscriptionId))
    if (!sub || ENDED.includes(sub.status)) return 'closed'
    if (row.kind === 'lp_by_sales' && sub.status !== 'invited') return 'closed'
  }
  if (row.kind === 'colleague_by_team_admin' && !(await stillGiven(db, row, now))) return 'closed'
  if (row.kind === 'adviser_by_firm_head' && !(await stillHeads(db, row))) return 'closed'
  // E2 for a company (PAR-26, D2 v177 state 14): it stands while the person it names may still
  // sign for it, at that address and as no other account.
  const signer = typeof row.payload.personId === 'string' ? row.payload.personId : null
  if (row.kind === 'client_by_adviser' && signer && row.holderId) {
    if ((await signatoryRefusal(db, signer, row.holderId, row.email, now)) !== null) return 'closed'
  }
  return 'open'
}

/** PAR-60: an adviser's invitation stands while its inviter, not disabled, still heads the firm. */
async function stillHeads(db: Reader, row: Row): Promise<boolean> {
  if (!row.adviserFirmId) return false
  const [head] = await db
    .select({ id: t.firmMembership.id })
    .from(t.firmMembership)
    .innerJoin(t.appUser, eq(t.appUser.id, t.firmMembership.userId))
    .where(
      and(
        eq(t.firmMembership.userId, row.invitedBy),
        eq(t.firmMembership.adviserFirmId, row.adviserFirmId),
        eq(t.firmMembership.role, 'firm_admin'),
        isNull(t.firmMembership.revokedAt),
        isNull(t.appUser.disabledAt),
      ),
    )
  return Boolean(head)
}

/**
 * E4 still stands: its inviter, not disabled, still manages the team there; a signatory's
 * powers are still accepted and still the invited person's alone.
 */
async function stillGiven(db: Reader, row: Row, now: Date): Promise<boolean> {
  const [inviter] = await db
    .select({ audience: t.appUser.audience, disabledAt: t.appUser.disabledAt })
    .from(t.appUser)
    .where(eq(t.appUser.id, row.invitedBy))
  const place = await placeOf(db, row)
  if (!inviter || inviter.disabledAt || !place) return false
  // A signatory invited with the entity's tax form (#1152) by whoever prepares the file, not by
  // a team administrator: it stands while her powers do, its order lives, its sender may still
  // fill the file, and the send it went with still stands.
  if (row.payload.purpose === 'tax_form') {
    const personId = typeof row.payload.personId === 'string' ? row.payload.personId : null
    if (!personId || !row.holderId || row.grantRole !== 'signatory') return false
    // Its order cancelled or refused, the form has nothing left to sign. One sent outside any
    // order (`subscriptionId: null`, #1176) has none to end it.
    const subscriptionId =
      typeof row.payload.subscriptionId === 'string' ? row.payload.subscriptionId : null
    if (!subscriptionId && row.payload.subscriptionId !== null) return false
    if (subscriptionId) {
      const [sub] = await db
        .select({ status: t.subscription.status })
        .from(t.subscription)
        .where(eq(t.subscription.id, subscriptionId))
      if (!sub || ENDED.includes(sub.status)) return false
    }
    if ((await signatoryRefusal(db, personId, row.holderId, row.email, now)) !== null) return false
    // Whoever sent it may still fill the file, and the send it went with still stands.
    const { taxSendStands } = await import('../institutional/tax-pending')
    if (!(await taxSendStands(db as Tx, row.holderId, row.id, row.invitedBy, now))) return false
    const [file] = await db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, row.holderId), eq(t.investorFile.isCurrent, 'yes')))
    if (!file) return false
    const sender = await loadRights(
      db as Tx,
      { sessionId: '', userId: row.invitedBy, audience: inviter.audience },
      now,
    )
    return (await authorize(db as Tx, sender, 'file.fill', { kind: 'investor_file', id: file.id }))
      .allowed
  }
  const rights = await loadRights(
    db as Tx,
    { sessionId: '', userId: row.invitedBy, audience: inviter.audience },
    now,
  )
  const still = await authorize(
    db as Tx,
    rights,
    'team.manage',
    place.holderId
      ? { kind: 'holder', id: place.holderId }
      : { kind: 'client_group', id: place.groupId },
  )
  if (!still.allowed) return false
  if (row.grantRole !== 'signatory') return true
  const personId = typeof row.payload.personId === 'string' ? row.payload.personId : null
  if (!personId || !row.holderId) return false
  return (await signatoryRefusal(db, personId, row.holderId, row.email, now)) === null
}

/**
 * BO-34 rule 2: the signatory role goes to a person whose powers on the entity compliance
 * accepted (a signing relationship compliance validated, still current; the document it rests on
 * is BO-42's to show), invited at that person's own address, and not already another account's.
 * Null when the person may sign; otherwise the field's refusal.
 */
export async function signatoryRefusal(
  db: Reader,
  personId: string,
  holderId: string,
  email: string,
  now: Date,
): Promise<'powers_not_accepted' | 'not_this_person' | null> {
  const [h] = await db
    .select({ organisationId: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!h?.organisationId) return 'powers_not_accepted'
  const today = now.toISOString().slice(0, 10)
  const [r] = await db
    .select({ id: t.relationship.id })
    .from(t.relationship)
    .where(
      and(
        eq(t.relationship.fromPersonId, personId),
        eq(t.relationship.toOrganisationId, h.organisationId),
        inArray(t.relationship.type, ['authorised_signatory', 'legal_representative']),
        eq(t.relationship.status, 'validated'),
        isNotNull(t.relationship.validatedBy),
        or(isNull(t.relationship.endsOn), sql`${t.relationship.endsOn} >= ${today}`),
      ),
    )
    .limit(1)
  // The narrow rule (#1245): the register's legal representative of a firm's company never
  // approved, before compliance decided his powers. Every other check below stays.
  if (!r && (await registerRepresentative(db, holderId, now)) !== personId) {
    return 'powers_not_accepted'
  }
  // Powers are a person's: never lent to another address, nor to a second account.
  const [p] = await db
    .select({ email: t.person.email })
    .from(t.person)
    .where(eq(t.person.id, personId))
  if (!p?.email || normaliseEmail(p.email) !== normaliseEmail(email)) return 'not_this_person'
  const [other] = await db
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .where(
      and(
        eq(t.appUser.personId, personId),
        isNull(t.appUser.disabledAt),
        ne(sql`lower(${t.appUser.email})`, normaliseEmail(email)),
      ),
    )
    .limit(1)
  return other ? 'not_this_person' : null
}

/** The client group an invitation's scope belongs to: the LP's team is managed per group. */
export async function groupOf(
  db: Reader,
  scope: {
    clientGroupId?: string | null
    holderId?: string | null
    subscriptionId?: string | null
  },
): Promise<string | null> {
  if (scope.clientGroupId) {
    const [g] = await db
      .select({ id: t.organisation.id })
      .from(t.organisation)
      .where(
        and(eq(t.organisation.id, scope.clientGroupId), eq(t.organisation.kind, 'client_group')),
      )
    return g?.id ?? null
  }
  if (scope.holderId) {
    const [h] = await db
      .select({ group: t.holder.clientGroupId })
      .from(t.holder)
      .where(eq(t.holder.id, scope.holderId))
    return h?.group ?? null
  }
  const [s] = await db
    .select({ group: t.subscription.clientGroupId, holderId: t.subscription.holderId })
    .from(t.subscription)
    .where(eq(t.subscription.id, scope.subscriptionId as string))
  if (s?.group) return s.group
  return s?.holderId ? groupOf(db, { holderId: s.holderId }) : null
}

/**
 * Where an invitation's scope sits: its client group (the LP's team is managed per group) and,
 * for one entity or one of its subscriptions, that entity.
 */
export async function placeOf(
  db: Reader,
  scope: {
    clientGroupId?: string | null
    holderId?: string | null
    subscriptionId?: string | null
  },
): Promise<{ groupId: string; holderId: string | null } | null> {
  if (scope.subscriptionId) {
    const [s] = await db
      .select({ group: t.subscription.clientGroupId, holderId: t.subscription.holderId })
      .from(t.subscription)
      .where(eq(t.subscription.id, scope.subscriptionId))
    if (!s) return null
    const group = s.group ?? (s.holderId ? await groupOf(db, { holderId: s.holderId }) : null)
    return group ? { groupId: group, holderId: s.holderId ?? null } : null
  }
  const group = await groupOf(db, scope)
  return group ? { groupId: group, holderId: scope.holderId ?? null } : null
}
