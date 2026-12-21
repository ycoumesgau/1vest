import { and, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import { isEmail } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import {
  addressRefusal,
  INTERNATIONAL_PHONE,
  type InvitationConfig,
  signatoryGranted,
} from '../invitations/service'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  type Refusal,
  wrongStatus,
} from '../outcome'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { tellStaff } from '../work/staff-notices'
import { record, type Tx, type Writer } from '../write'
import { signatoryOf } from './signatory'

export type ContactInput = { email?: unknown; phone?: unknown }
export type Contact = { email: string | null; phone: string | null }

/**
 * `PUT /v1/partner/holders/{id}/contact` (D2 v177 `PAR-26-suite` state 13): the adviser adds or
 * corrects the e-mail, and the mobile phone, of a client entered by them who has no account yet,
 * to invite them (« Ajouter son e-mail », « Ajouter ses coordonnées »). The right to fill their
 * file (`file.fill`), the adviser's audience only. Once the client has an account, only the
 * client changes their address (INV-100): `has_account`.
 */
export async function updateClientContact(
  db: Database,
  w: Writer,
  holderId: string,
  input: ContactInput,
  config: InvitationConfig,
): Promise<Outcome<Contact>> {
  if (w.rights.audience !== 'partner') return notFound()
  const [current] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!current) return notFound()
  const decision = await authorize(db, w.rights, 'file.fill', {
    kind: 'investor_file',
    id: current.id,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return atomically<Contact>(db, async (tx) => {
    // The file's row, as « Relancer » and « Inviter » lock it: one of them at a time.
    await tx
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, current.id))
      .for('update')
    return setClientContact(tx, w, holderId, input, config)
  })
}

/**
 * The write itself, in the caller's transaction (« Inviter », whose dialog corrects the address
 * too: D2 v177 state 10). An e-mail is refused when malformed (`format`), when another client of
 * the firm holds it (`taken`, with that client's name: each client opens their own space), and,
 * naming no one, when anyone else on the platform holds it or no invitation may go to it
 * (`unusable`). A changed address takes back an invitation still open: it went to the old one,
 * and the line offers « Inviter … » again. A company's are those of the person who signs for it
 * (D2 v177 state 14); `no_signatory` when it has none. Whoever signs in, the client or that person
 * in their own right, changes their address in their space (INV-100): `has_account` while the
 * holder has an account, `own_account` when that person has one of their own. A company's
 * signatory who is, or signs for, another firm's client is not this firm's to write:
 * `held_elsewhere`.
 */
export async function setClientContact(
  tx: Tx,
  w: Writer,
  holderId: string,
  input: ContactInput,
  config: InvitationConfig,
): Promise<Outcome<Contact>> {
  const email = typeof input.email === 'string' ? input.email.trim() : null
  const phone = typeof input.phone === 'string' ? input.phone.replace(/[\s.-]/g, '') : null
  if ((input.email != null && email === null) || (input.phone != null && phone === null)) {
    return invalid({ body: 'invalid' })
  }
  if (!email && !phone) return invalid({ email: 'required' })
  if (email && !isEmail(email)) return invalid({ email: 'format' })
  if (phone && !INTERNATIONAL_PHONE.test(phone)) return invalid({ phone: 'international_format' })
  const [holder] = await tx
    .select({ firm: t.holder.adviserFirmId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!holder) return notFound()
  // The client in person, or for a company the person who signs for it (D2 v177 state 14:
  // « Sans e-mail du représentant : « Appeler … » et « Ajouter son e-mail », comme une personne »).
  const signer = await signatoryOf(tx, holderId, w.now)
  if (!signer) return wrongStatus('no_signatory')
  const personId = signer.personId
  // The client's open invitations, locked before the account is read: an acceptance at the same
  // moment either lands first, and the client then has an account, or finds them revoked.
  await tx
    .select({ id: t.invitation.id })
    .from(t.invitation)
    .where(
      and(
        eq(t.invitation.holderId, holderId),
        eq(t.invitation.kind, 'client_by_adviser'),
        isNull(t.invitation.acceptedAt),
        isNull(t.invitation.revokedAt),
      ),
    )
    .for('update')
  const locked = await contactLock(tx, holderId, signer, holder.firm, w.now)
  if (locked) return wrongStatus(locked)
  const [person] = await tx
    .select({ email: t.person.email, phone: t.person.phone })
    .from(t.person)
    .where(eq(t.person.id, personId))
  if (!person) return notFound()
  if (email && email.toLowerCase() !== (person.email ?? '').toLowerCase()) {
    // One address, one person (principle 5), under a race: the lock every creation of a client
    // and every sign-up takes before it reads who holds an address.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(3, 0)`)
    const refused = await addressTaken(tx, personId, holder.firm, email, config)
    if (refused) return refused
  }
  // An address differing in letter case only is the same one (the dialog's banner reads it so):
  // kept as stored, nothing changed, no invitation taken back.
  const same = !!email && email.toLowerCase() === (person.email ?? '').toLowerCase()
  // A number differing in its spaces only (« +33 6 00 00 00 58 » as the seed stores it, sent back
  // by the dialog without them) is the same one too: kept as stored.
  const samePhone = !!phone && phone === (person.phone ?? '').replace(/[\s.-]/g, '')
  const next: Contact = {
    email: email && !same ? email : person.email,
    phone: phone && !samePhone ? phone : person.phone,
  }
  const changed = [
    next.email !== person.email ? 'email' : null,
    next.phone !== person.phone ? 'phone' : null,
  ].filter((f): f is string => !!f)
  if (changed.length === 0) return ok(next)
  await tx
    .update(t.person)
    .set({ email: next.email, phone: next.phone, updatedAt: w.now })
    .where(eq(t.person.id, personId))
  if (changed.includes('email')) {
    // Every adviser's invitation still open that went to the old address: this holder's, and
    // another of the same firm the same person was sent (a representative who is a client too).
    const old = person.email?.toLowerCase() ?? null
    const ofFirm = holder.firm
      ? tx.select({ id: t.holder.id }).from(t.holder).where(eq(t.holder.adviserFirmId, holder.firm))
      : null
    await tx
      .update(t.invitation)
      .set({ revokedAt: w.now })
      .where(
        and(
          old && ofFirm
            ? or(
                eq(t.invitation.holderId, holderId),
                and(
                  sql`lower(${t.invitation.email}) = ${old}`,
                  inArray(t.invitation.holderId, ofFirm),
                ),
              )
            : eq(t.invitation.holderId, holderId),
          eq(t.invitation.kind, 'client_by_adviser'),
          isNull(t.invitation.acceptedAt),
          isNull(t.invitation.revokedAt),
        ),
      )
  }
  // Which fields, never their values: the timeline is read by more people than the file.
  await record(tx, w, {
    subjectType: 'holder',
    subjectId: holderId,
    holderId,
    action: 'holder.contact_changed',
    after: { fields: changed, by: 'adviser_on_behalf' },
  })
  // D3 v238 « Réponses des clients et des cabinets »: « Hélianthe Patrimoine a modifié les
  // coordonnées de … », to compliance, which holds the file's data.
  const [firm] = holder.firm
    ? await tx
        .select({ name: t.organisation.legalName })
        .from(t.organisation)
        .where(eq(t.organisation.id, holder.firm))
    : []
  await tellStaff(tx, w, ['compliance'], {
    code: 'STAFF_CONTACT_CHANGED',
    subjectType: 'holder',
    subjectId: holderId,
    target: `/investisseurs/${holderId}`,
    params: firm ? { firm: firm.name } : {},
  })
  return ok(next)
}

/** Whether an address is free for this person: of nobody else, and one an invitation may reach. */
async function addressTaken(
  tx: Tx,
  personId: string,
  firmId: string | null,
  email: string,
  config: InvitationConfig,
): Promise<Refusal | null> {
  const same = sql`lower(${t.person.email}) = ${email.toLowerCase()}`
  const [ofFirm] = firmId
    ? await tx
        .select({ firstNames: t.person.firstNames, lastName: t.person.lastName })
        .from(t.person)
        .innerJoin(t.holder, eq(t.holder.personId, t.person.id))
        .where(and(same, ne(t.person.id, personId), eq(t.holder.adviserFirmId, firmId)))
        .limit(1)
    : []
  if (ofFirm) {
    return {
      ok: false,
      status: 409,
      error: 'taken',
      fields: { email: `${ofFirm.firstNames} ${ofFirm.lastName}` },
    }
  }
  const [other] = await tx
    .select({ id: t.person.id })
    .from(t.person)
    .where(and(same, ne(t.person.id, personId)))
    .limit(1)
  const [account] = await tx
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .where(sql`lower(${t.appUser.email}) = ${email.toLowerCase()}`)
    .limit(1)
  if (other || account || addressRefusal(config, email)) return invalid({ email: 'unusable' })
  return null
}

/**
 * Why the adviser may not write a client's details, or null when they may (the write's rules, read
 * by PAR-21's « Contact » block too): `has_account` while the holder has an account, `own_account`
 * when the person reached has one of their own, `held_elsewhere` for a company's signatory who is,
 * or signs for, another firm's client.
 */
export async function contactLock(
  db: Tx,
  holderId: string,
  signer: { personId: string; role: string },
  firm: string | null,
  now: Date,
): Promise<'has_account' | 'own_account' | 'held_elsewhere' | null> {
  // An account, as the line and « Inviter » read it: who prepares or signs, or a signatory grant.
  const users = await clientUsers(
    db,
    await holderPlace(db, holderId),
    ['preparer', 'signatory'],
    now,
  )
  if (users.length > 0 || (await signatoryGranted(db, holderId))) {
    return 'has_account'
  }
  // A company's signatory who signs in for themselves already: their address is theirs to change
  // in their space (INV-100), even before the company is added to their account.
  const [own] = await db
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .where(and(eq(t.appUser.personId, signer.personId), isNull(t.appUser.disabledAt)))
    .limit(1)
  if (own) return 'own_account'
  // A company's signatory is the firm's to correct only while every holder their person is, or
  // signs for, is the firm's client: another firm's client's address is never this firm's to write.
  if (signer.role !== 'self') {
    const [outside] = await db
      .select({ id: t.holder.id })
      .from(t.holder)
      .leftJoin(t.relationship, eq(t.relationship.toOrganisationId, t.holder.organisationId))
      .where(
        and(
          or(
            eq(t.holder.personId, signer.personId),
            eq(t.relationship.fromPersonId, signer.personId),
          ),
          sql`${t.holder.adviserFirmId} is distinct from ${firm}`,
        ),
      )
      .limit(1)
    if (outside) return 'held_elsewhere'
  }
  return null
}
