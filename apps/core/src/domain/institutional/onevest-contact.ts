import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { withoutAddresses } from '../assisted/addresses'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { record, type Writer } from '../write'

/**
 * A client group's « Contact 1vest » (D3 v174 `BO-32-groupe`, v226 `BO-32-groupe-etats` 3 and
 * 5; INV-70 « Votre contact 1vest »): the sales user who owns the group, as Salesforce gives it
 * (`ownerUserId`), unless staff corrected it on the group's record (`onevestContact`). The
 * client's card and the record read the same contact; « Reprendre les valeurs de Salesforce »
 * drops the correction. Sales, the middle office and the administrator correct it
 * (`client_group.contact`), never compliance.
 */

export type ContactValues = {
  name: string
  /** « Fonction », as typed; null: the card says « Relations investisseurs ». */
  position: string | null
  email: string
  phone: string | null
}

export type GroupContact = ContactValues & {
  /**
   * Where the values come from: the Salesforce account's owner, the sales user of a group made
   * in 1vest (no account), or a correction on the record.
   */
  source: 'salesforce' | 'house' | 'corrected'
  /** « Repris de Salesforce le … », « corrigé le … »: the day of its source. */
  at: Date | null
  by: string | null
  /**
   * The day the account's values were last taken, beside a correction too (D3 v240
   * `BO-32-contact-etats` 1: « Repris de Salesforce le …, corrigé le … par … »); null without an
   * account.
   */
  syncedAt: Date | null
}

/** What is read of one: the contact, and the account owner's values the correction hides. */
export type ContactRead = { contact: GroupContact | null; salesforce: ContactValues | null }

/** A rows' last change from Salesforce, or back to it. */
const TAKEN = ['salesforce.account_owner_set', 'client_group.contact_reset'] as const

/** The owner's values: the sales user of the group, still in the back office. */
async function ownerValues(db: Database, ownerId: string | null): Promise<ContactValues | null> {
  if (!ownerId) return null
  const [owner] = await db
    .select({
      name: t.appUser.displayName,
      email: t.appUser.email,
      contactEmail: t.appUser.contactEmail,
      phone: t.appUser.contactPhone,
    })
    .from(t.appUser)
    .where(
      and(
        eq(t.appUser.id, ownerId),
        eq(t.appUser.audience, 'backoffice'),
        isNull(t.appUser.disabledAt),
      ),
    )
  if (!owner) return null
  return {
    name: owner.name,
    position: null,
    email: owner.contactEmail ?? owner.email,
    phone: owner.phone,
  }
}

/** The group's contact as its record and the client's card read it. Null for no group. */
export async function readContact(db: Database, groupId: string): Promise<ContactRead | null> {
  const [group] = await db
    .select({
      owner: t.organisation.ownerUserId,
      corrected: t.organisation.onevestContact,
      salesforceId: t.organisation.salesforceId,
    })
    .from(t.organisation)
    .where(and(eq(t.organisation.id, groupId), eq(t.organisation.kind, 'client_group')))
  if (!group) return null
  const owner = await ownerValues(db, group.owner)
  const fromAccount = group.salesforceId ? owner : null
  const [taken] = await db
    .select({ at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'organisation'),
        eq(t.timelineEvent.subjectId, groupId),
        inArray(t.timelineEvent.action, [...TAKEN]),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  const syncedAt = group.salesforceId ? (taken?.at ?? null) : null
  if (group.corrected) {
    const { by, at, ...values } = group.corrected
    const [author] = await db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, by))
    return {
      contact: {
        ...values,
        source: 'corrected',
        at: new Date(at),
        by: author?.name ?? null,
        syncedAt,
      },
      salesforce: fromAccount,
    }
  }
  if (!owner) return { contact: null, salesforce: null }
  return {
    contact: {
      ...owner,
      source: group.salesforceId ? 'salesforce' : 'house',
      at: taken?.at ?? null,
      by: null,
      syncedAt,
    },
    // Nothing corrected, nothing to take back: no « Reprendre les valeurs de Salesforce ».
    salesforce: null,
  }
}

/** « Votre contact 1vest » as an investor's card reads it (INV-70, INV-25, INV-27). */
export type OnevestContact = {
  name: string
  /** The frames' « Relations investisseurs »: a code the portal labels, when no function. */
  role: 'investor_relations'
  position: string | null
  email: string
  phone: string | null
}

export async function cardContact(
  db: Database,
  groupId: string | null,
): Promise<OnevestContact | null> {
  if (!groupId) return null
  const read = await readContact(db, groupId)
  if (!read?.contact) return null
  const { name, position, email, phone } = read.contact
  return { name, role: 'investor_relations', position, email, phone }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
/**
 * A French number as one types it (« 01 00 00 00 17 », « 0100000017 », « 01.00.00.00.17 »):
 * the client's card dials it as +33 and its nine digits, so nothing else is taken.
 */
const PHONE = /^0[1-9](?:[ .]?[0-9]{2}){4}$/

/**
 * What the timeline keeps of a contact: its name and position, never its address
 * (`2026-11-29-demo-guards.md`: the timeline and the register hold no address, and they are
 * append-only), an address typed into a name masked too.
 */
const onTimeline = (values: ContactValues) => ({
  name: withoutAddresses(values.name),
  position: values.position === null ? null : withoutAddresses(values.position),
})

const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim().length > 0 ? value.trim().slice(0, max) : null

async function mayCorrect(db: Database, rights: Rights, groupId: string) {
  const decision = await authorize(db, rights, 'client_group.contact', {
    kind: 'client_group',
    id: groupId,
  })
  if (decision.allowed) return null
  return decision.status === 404 ? notFound() : forbidden()
}

/**
 * `PUT client-groups/{id}/contact` (« Corriger », then « Enregistrer »): the contact the client's
 * card names, `{ name, position?, email, phone? }`; each refusal under its field (v226 3).
 */
export async function correctContact(
  db: Database,
  w: Writer,
  groupId: string,
  input: Record<string, unknown>,
): Promise<Outcome<{ contact: GroupContact | null }>> {
  const refused = await mayCorrect(db, w.rights, groupId)
  if (refused) return refused
  const name = text(input.name, 120)
  const position = text(input.position, 120)
  const email = text(input.email, 254)
  const phone = text(input.phone, 30)
  const fields: Record<string, string> = {}
  if (!name) fields.name = 'required'
  if (!email) fields.email = 'required'
  else if (!EMAIL.test(email)) fields.email = 'invalid'
  if (phone && !PHONE.test(phone)) fields.phone = 'invalid'
  if (Object.keys(fields).length > 0) return invalid(fields)
  const values = { name: name as string, position, email: email as string, phone }
  return atomically(db, async (tx) => {
    const [group] = await tx
      .select({ corrected: t.organisation.onevestContact })
      .from(t.organisation)
      .where(and(eq(t.organisation.id, groupId), eq(t.organisation.kind, 'client_group')))
      .for('update')
    if (!group) return notFound()
    const before = (await readContact(tx as unknown as Database, groupId))?.contact ?? null
    await tx
      .update(t.organisation)
      .set({
        onevestContact: { ...values, by: w.rights.userId, at: w.now.toISOString() },
        updatedAt: w.now,
      })
      .where(eq(t.organisation.id, groupId))
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: groupId,
      action: 'client_group.contact_corrected',
      before: before ? onTimeline(valuesOf(before)) : null,
      after: onTimeline(values),
      staffOnly: true,
    })
    return ok({ contact: (await readContact(tx as unknown as Database, groupId))?.contact ?? null })
  })
}

/**
 * `DELETE client-groups/{id}/contact` (« Reprendre les valeurs de Salesforce », confirmed): the
 * correction dropped, the account owner's values back; only for a group with an account.
 */
export async function resetContact(
  db: Database,
  w: Writer,
  groupId: string,
): Promise<Outcome<{ contact: GroupContact | null }>> {
  const refused = await mayCorrect(db, w.rights, groupId)
  if (refused) return refused
  return atomically(db, async (tx) => {
    const [group] = await tx
      .select({
        corrected: t.organisation.onevestContact,
        salesforceId: t.organisation.salesforceId,
      })
      .from(t.organisation)
      .where(and(eq(t.organisation.id, groupId), eq(t.organisation.kind, 'client_group')))
      .for('update')
    if (!group) return notFound()
    if (!group.salesforceId) return invalid({ contact: 'no_salesforce_account' })
    if (!group.corrected) return invalid({ contact: 'not_corrected' })
    const { by: _by, at: _at, ...before } = group.corrected
    await tx
      .update(t.organisation)
      .set({ onevestContact: null, updatedAt: w.now })
      .where(eq(t.organisation.id, groupId))
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: groupId,
      action: 'client_group.contact_reset',
      before: onTimeline(before),
      staffOnly: true,
    })
    return ok({ contact: (await readContact(tx as unknown as Database, groupId))?.contact ?? null })
  })
}

const valuesOf = ({ name, position, email, phone }: ContactValues): ContactValues => ({
  name,
  position,
  email,
  phone,
})
