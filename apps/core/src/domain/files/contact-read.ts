import { and, desc, eq, inArray, isNull, max } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { signatoryGranted } from '../invitations/service'
import { notFound, type Outcome, ok } from '../outcome'
import { clientUsers, holderPlace } from '../subscriptions/people'
import type { Tx } from '../write'
import { contactLock } from './contact'
import { openInvitation } from './open-invitation'
import { invitationCase, resendAt } from './remind'
import { signatoryOf } from './signatory'

/**
 * PAR-21's « Contact » block (D2 v177 state 14, v178 state 15): whose details, how reached, their
 * client space, and what the adviser may do there.
 */
export type ClientContact = {
  /** The person reached: the client in person, or who signs for the company. */
  person: {
    name: string
    /** « Bonjour Madame Ravier », in the invitation's proposed message. */
    lastName: string | null
    civility: string | null
    email: string | null
    phone: string | null
    /** Their own file at the firm, for a company's representative (« Nom », a link). */
    holderId: string | null
  } | null
  /** For a company: its name and legal form, and the right in which that person signs for it. */
  for: {
    company: string | null
    legalForm: string | null
    role: 'legal_representative' | 'authorised_signatory'
  } | null
  /** The client's firm, which signs the invitation's proposed message. */
  firm: string | null
  /** A company's representative designated in its file and not yet validated by 1vest. */
  pending: { name: string; civility: string | null; designatedOn: string } | null
  /** « Espace client »: never invited, invited and not yet in, or signed in. */
  space: 'not_invited' | 'invited' | 'active'
  invitedAt: string | null
  /** « Renvoyer l'invitation » waits until then (PAR-26's 48 hours); null when it may go now. */
  resendAt: string | null
  /** « Actif, dernière connexion le … ». */
  lastSignInAt: string | null
  /** Whether the person reached signs in: the client's space, or an account of their own. */
  account: boolean
  /** Whether the adviser adds or corrects it (« Modifier », « Ajouter »): while nobody signs in. */
  editable: boolean
  /**
   * « Inviter … » and its proposed text (D2 v181 17): the file to fill, to confirm, to update, or
   * nothing due; null with no current file to fill, or one compliance rejected. The block offers
   * it while editable, with an e-mail and no invitation open, whatever is due.
   */
  invite: 'fill' | 'confirm' | 'update' | 'open' | null
}

/**
 * `GET /v1/partner/holders/{id}/contact`: the block's facts, by the contact write's rules. Read by
 * whoever reads the holder, in the adviser's audience; editable by whoever may fill its file.
 */
export async function getClientContact(
  db: Database,
  rights: Rights,
  holderId: string,
  now = new Date(),
): Promise<Outcome<ClientContact>> {
  if (rights.audience !== 'partner') return notFound()
  const read = await authorize(db, rights, 'holder.read', { kind: 'holder', id: holderId })
  if (!read.allowed) return notFound()
  const [holder] = await db
    .select({
      firm: t.holder.adviserFirmId,
      organisationId: t.holder.organisationId,
      company: t.organisation.legalName,
      legalForm: t.organisation.legalForm,
    })
    .from(t.holder)
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, holderId))
  if (!holder) return notFound()
  const signer = await signatoryOf(db, holderId, now)
  const [person] = signer
    ? await db
        .select({
          civility: t.person.civility,
          lastName: t.person.lastName,
          email: t.person.email,
          phone: t.person.phone,
        })
        .from(t.person)
        .where(eq(t.person.id, signer.personId))
    : []
  const company = !!signer && signer.role !== 'self'
  // A company's representative's own file at the firm, if they are its client too.
  const [own] =
    company && holder.firm
      ? await db
          .select({ id: t.holder.id })
          .from(t.holder)
          .where(
            and(eq(t.holder.personId, signer.personId), eq(t.holder.adviserFirmId, holder.firm)),
          )
          .limit(1)
      : []
  // With nobody validated: who the company's file designates and 1vest has yet to check.
  const [pending] =
    !signer && holder.organisationId
      ? await db
          .select({
            firstNames: t.person.firstNames,
            lastName: t.person.lastName,
            civility: t.person.civility,
            createdAt: t.relationship.createdAt,
          })
          .from(t.relationship)
          .innerJoin(t.person, eq(t.person.id, t.relationship.fromPersonId))
          .where(
            and(
              eq(t.relationship.toOrganisationId, holder.organisationId),
              // Proposed, or declared by the entity's team (INV-63), not set aside by it.
              inArray(t.relationship.status, ['proposed', 'declared']),
              isNull(t.relationship.removedAt),
              eq(t.relationship.type, 'legal_representative'),
            ),
          )
          .orderBy(desc(t.relationship.createdAt))
          .limit(1)
      : []
  const users = await clientUsers(
    db as unknown as Tx,
    await holderPlace(db as unknown as Tx, holderId),
    ['preparer', 'signatory'],
    now,
  )
  const active = users.length > 0 || (await signatoryGranted(db, holderId))
  // The write's own rules: who signs in, the person's own account, another firm's client.
  const lock = signer
    ? await contactLock(db as unknown as Tx, holderId, signer, holder.firm, now)
    : null
  const [seen] =
    users.length > 0
      ? await db
          .select({ at: max(t.session.createdAt) })
          .from(t.session)
          .where(inArray(t.session.userId, users))
      : []
  const invitation = active ? null : await openInvitation(db, holderId, now)
  const [file] = await db
    .select({
      id: t.investorFile.id,
      status: t.investorFile.status,
      sentToHolderAt: t.investorFile.sentToHolderAt,
    })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  const fills =
    !!file &&
    (await authorize(db, rights, 'file.fill', { kind: 'investor_file', id: file.id })).allowed
  const next = invitation ? await resendAt(db, holderId, invitation, now) : null
  const invite = file && fills ? await invitationCase(db as unknown as Tx, file, now) : null
  const [firm] = holder.firm
    ? await db
        .select({ name: t.organisation.legalName })
        .from(t.organisation)
        .where(eq(t.organisation.id, holder.firm))
    : []
  return ok({
    person: signer
      ? {
          name: signer.name,
          lastName: person?.lastName ?? null,
          civility: person?.civility ?? null,
          email: person?.email ?? null,
          phone: person?.phone ?? null,
          holderId: own?.id ?? null,
        }
      : null,
    for:
      signer && signer.role !== 'self'
        ? { company: holder.company, legalForm: holder.legalForm, role: signer.role }
        : null,
    firm: firm?.name ?? null,
    pending: pending
      ? {
          name: `${pending.firstNames} ${pending.lastName}`,
          civility: pending.civility,
          designatedOn: pending.createdAt.toISOString(),
        }
      : null,
    space: active ? 'active' : invitation ? 'invited' : 'not_invited',
    invitedAt: invitation ? invitation.createdAt.toISOString() : null,
    resendAt: next ? next.toISOString() : null,
    lastSignInAt: seen?.at ? new Date(seen.at).toISOString() : null,
    account: lock === 'has_account' || lock === 'own_account',
    editable: !!signer && fills && !lock,
    invite,
  })
}
