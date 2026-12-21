import { and, asc, count, desc, eq, inArray, isNull, ne, notInArray } from 'drizzle-orm'
import { holderScope, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible, visibleHolder } from '../demo/visitors'
import { shownAddress } from '../outbox/mailbox'
import { notFound, type Outcome, ok } from '../outcome'
import { CLOSED, currentFiles, heldPositions, rolledValue } from './dashboard'
import { HEAD_CIVILITY, reads } from './firms'

/**
 * BO-51's tabs « Conseillers », « Clients » and « Souscriptions » (D3 v176 `BO-51-conseillers`,
 * `BO-51-clients`, `BO-51-souscriptions`): a firm's members, its holders and the units issued
 * to them, under BO-51's rights (`reads`: sales, the middle office, the administrator; any other
 * caller reads 404). Amounts are minor units; a value is at the latest published NAV of each
 * class rolled forward (foundations 4.4, `rolledValue`), in euros, and never counts the direct
 * units a client shows the firm, which are given
 * apart (« Et … souscrits en direct, montrés au cabinet »).
 */

type Value = { amount: number; currency: 'EUR'; navTo: string }

/** The firm, when the caller reads BO-51 and the id is an adviser firm's. */
async function firmOf(db: Database, rights: Rights, id: string) {
  if (!reads(rights)) return null
  const [firm] = await db
    .select({ id: t.organisation.id })
    .from(t.organisation)
    .where(and(eq(t.organisation.id, id), eq(t.organisation.kind, 'adviser_firm')))
  return firm ?? null
}

/** Each holder's units the firm reads, valued, its own and the direct ones it is shown. */
async function valuesOf(db: Database, holderIds: string[]) {
  const values = new Map<string, { held: boolean; assets: Value | null; direct: Value | null }>()
  const add = (to: Value | null, amount: number, navTo: string): Value =>
    to
      ? { amount: to.amount + amount, currency: 'EUR', navTo: navTo > to.navTo ? navTo : to.navTo }
      : { amount, currency: 'EUR', navTo }
  for (const r of await heldPositions(db, holderIds, true, true)) {
    const v = values.get(r.holderId) ?? { held: false, assets: null, direct: null }
    const own = r.unitsScaled - r.directScaled
    if (own > 0) v.held = true
    if (r.currency === 'EUR' && r.nav && r.navDate) {
      if (own > 0) v.assets = add(v.assets, rolledValue({ ...r, nav: r.nav }, own), r.navDate)
      if (r.directScaled > 0)
        v.direct = add(v.direct, rolledValue({ ...r, nav: r.nav }, r.directScaled), r.navDate)
    }
    values.set(r.holderId, v)
  }
  return values
}

const sum = (values: (Value | null)[]): Value | null =>
  values.reduce<Value | null>(
    (to, v) =>
      !v
        ? to
        : to
          ? {
              amount: to.amount + v.amount,
              currency: 'EUR',
              navTo: v.navTo > to.navTo ? v.navTo : to.navTo,
            }
          : v,
    null,
  )

/** The firm's holders, with their household and referent. */
async function holdersOf(db: Database, firmId: string) {
  return (
    db
      .select({
        id: t.holder.id,
        type: t.holder.type,
        firstNames: t.person.firstNames,
        lastName: t.person.lastName,
        legalName: t.organisation.legalName,
        referentId: t.holder.referentAdviserId,
        referentName: t.appUser.displayName,
        householdId: t.holder.householdId,
        householdName: t.household.name,
      })
      .from(t.holder)
      .leftJoin(t.person, eq(t.person.id, t.holder.personId))
      .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
      .leftJoin(t.appUser, eq(t.appUser.id, t.holder.referentAdviserId))
      .leftJoin(
        t.household,
        and(eq(t.household.id, t.holder.householdId), eq(t.household.adviserFirmId, firmId)),
      )
      // The display filter of the guided journeys (PRD 50, 6.2).
      .where(and(eq(t.holder.adviserFirmId, firmId), visible([t.holder.visitorId])))
  )
}

/** The firm's orders neither closed nor a draft, by holder or by adviser. */
async function inProgressBy(db: Database, firmId: string, by: 'holder' | 'adviser') {
  const column = by === 'holder' ? t.subscription.holderId : t.subscription.adviserUserId
  const rows = await db
    .select({ key: column, n: count() })
    .from(t.subscription)
    // The holders the firm holds for today, as BO-50 counts them: a holder moved to another
    // firm (BO-85) takes its orders out of this one's.
    .innerJoin(
      t.holder,
      and(eq(t.holder.id, t.subscription.holderId), eq(t.holder.adviserFirmId, firmId)),
    )
    .where(
      and(
        eq(t.subscription.adviserFirmId, firmId),
        // A client's own order is never the firm's, whatever the row carries.
        ne(t.subscription.channel, 'direct'),
        notInArray(t.subscription.status, [...CLOSED, 'draft']),
        visible([t.subscription.visitorId]),
        visibleHolder(t.subscription.holderId),
      ),
    )
    .groupBy(column)
  return new Map(rows.flatMap((r) => (r.key ? [[r.key, r.n] as const] : [])))
}

export type FirmAdviser = {
  id: string
  name: string
  /** As the back office shows an address: the demo mailbox's in clear, any other masked. */
  email: string | null
  civility: 'Mme' | 'M.' | null
  role: 'firm_admin' | 'adviser'
  /** The firm head (« Dirigeante »): its one administrator, as BO-51's head block reads it. */
  head: boolean
  /**
   * The persons it is the referent of, and their households (a person alone counts one). A
   * company is not a client (`FirmLine.clients`), but its units count in `assets`.
   */
  clients: number
  households: number
  /** The units the firm reads of the holders it is the referent of; null without a NAV. */
  assets: Value | null
  /** Whether its clients hold any unit the firm reads (« Aucune position » otherwise). */
  held: boolean
  /** The firm's orders it is the adviser of, neither closed nor a draft. */
  inProgress: number
  lastSignInAt: string | null
  /** When its account was created: « Compte créé le … » under « Jamais » (D3 v179, 15). */
  accountCreatedAt: string
}

/**
 * `GET /v1/backoffice/firms/{id}/advisers` (BO-51 « Conseillers », D3 v176): the firm's active
 * members, by name. A member whose access the firm revoked, or whose account is disabled, is
 * not listed.
 */
export async function listFirmAdvisers(
  db: Database,
  rights: Rights,
  id: string,
  mailbox?: string,
): Promise<Outcome<FirmAdviser[]>> {
  const firm = await firmOf(db, rights, id)
  if (!firm) return notFound()
  const members = await db
    .select({
      id: t.appUser.id,
      name: t.appUser.displayName,
      email: t.appUser.email,
      lastSignInAt: t.appUser.lastSignInAt,
      createdAt: t.appUser.createdAt,
      role: t.firmMembership.role,
      civility: t.person.civility,
    })
    .from(t.firmMembership)
    .innerJoin(t.appUser, eq(t.appUser.id, t.firmMembership.userId))
    .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
    .where(
      and(
        eq(t.firmMembership.adviserFirmId, id),
        isNull(t.firmMembership.revokedAt),
        isNull(t.appUser.disabledAt),
      ),
    )
    .orderBy(asc(t.appUser.displayName), asc(t.appUser.id))
  const admins = members.filter((m) => m.role === 'firm_admin')
  const holders = await holdersOf(db, id)
  const values = await valuesOf(
    db,
    holders.map((h) => h.id),
  )
  const orders = await inProgressBy(db, id, 'adviser')
  return ok(
    members.map((m): FirmAdviser => {
      const own = holders.filter((h) => h.referentId === m.id)
      const persons = own.filter((h) => h.type === 'person')
      const said = m.civility ?? HEAD_CIVILITY.get(m.id)
      return {
        id: m.id,
        name: m.name,
        email: m.email ? shownAddress(m.email, mailbox) : null,
        civility: said === 'Mme' || said === 'M.' ? said : null,
        role: m.role,
        head: m.role === 'firm_admin' && admins.length === 1,
        clients: persons.length,
        households: new Set(persons.map((h) => h.householdId ?? h.id)).size,
        assets: sum(own.map((h) => values.get(h.id)?.assets ?? null)),
        held: own.some((h) => values.get(h.id)?.held),
        inProgress: orders.get(m.id) ?? 0,
        lastSignInAt: m.lastSignInAt ? new Date(m.lastSignInAt).toISOString() : null,
        accountCreatedAt: new Date(m.createdAt).toISOString(),
      }
    }),
  )
}

export type FirmClient = {
  id: string
  type: 'person' | 'legal_entity'
  name: string
  /** Its household in the firm, with how many of the firm's holders it has; null: alone. */
  household: { id: string; name: string | null; holders: number } | null
  referent: { id: string; name: string } | null
  /** The current file's status; null without a file. Absent when the caller reads no file. */
  fileStatus?: string | null
  /** Whether it holds any unit the firm reads, apart from the direct units it shows it. */
  held: boolean
  assets: Value | null
  /** « Et … souscrits en direct, montrés au cabinet »: outside the firm's assets. */
  direct: Value | null
  inProgress: number
}

const collator = new Intl.Collator('fr', { sensitivity: 'base' })

/**
 * `GET /v1/backoffice/firms/{id}/clients` (BO-51 « Clients », D3 v176): the firm's holders, by
 * name. The file's status is given to a caller who reads files (`file.read`, as BO-30's list),
 * and to no other (`readsFiles` false): the list traces no read of a file.
 */
export async function listFirmClients(
  db: Database,
  rights: Rights,
  id: string,
): Promise<Outcome<{ readsFiles: boolean; clients: FirmClient[] }>> {
  const firm = await firmOf(db, rights, id)
  if (!firm) return notFound()
  const holders = await holdersOf(db, id)
  const ids = holders.map((h) => h.id)
  const readsFiles =
    ids.length > 0 &&
    (
      await db
        .select({ id: t.holder.id })
        .from(t.holder)
        .where(and(eq(t.holder.adviserFirmId, id), holderScope(rights, 'file.read')))
        .limit(1)
    ).length > 0
  const files = new Map(
    readsFiles ? (await currentFiles(db, ids)).map((f) => [f.holderId, f.status]) : [],
  )
  const values = await valuesOf(db, ids)
  const orders = await inProgressBy(db, id, 'holder')
  const together = new Map<string, number>()
  for (const h of holders)
    if (h.householdId) together.set(h.householdId, (together.get(h.householdId) ?? 0) + 1)
  const lines = holders.map((h) => {
    const v = values.get(h.id)
    const client: FirmClient = {
      id: h.id,
      type: h.type,
      name: h.legalName ?? [h.firstNames, h.lastName].filter(Boolean).join(' '),
      household: h.householdId
        ? {
            id: h.householdId,
            name: h.householdName,
            holders: together.get(h.householdId) ?? 1,
          }
        : null,
      referent: h.referentId ? { id: h.referentId, name: h.referentName ?? '' } : null,
      ...(readsFiles ? { fileStatus: files.get(h.id) ?? null } : {}),
      held: v?.held ?? false,
      assets: v?.assets ?? null,
      direct: v?.direct ?? null,
      inProgress: orders.get(h.id) ?? 0,
    }
    return { key: h.legalName ?? [h.lastName, h.firstNames].filter(Boolean).join(' '), client }
  })
  lines.sort((a, b) => collator.compare(a.key, b.key) || a.client.id.localeCompare(b.client.id))
  return ok({ readsFiles, clients: lines.map((l) => l.client) })
}

export type FirmIssued = {
  subscriptionId: string
  reference: string
  holder: { id: string; name: string }
  adviser: string | null
  fund: { id: string; name: string; shortName: string | null }
  classCode: string
  /** Invested net of the entry fee, as the ledger records it. */
  amount: number
  currency: string
  unitsScaled: number
  unitDecimals: number
  nav: string | null
  /** The day the units were issued (the operation's value date). */
  issuedOn: string
}

/**
 * `GET /v1/backoffice/firms/{id}/issued` (BO-51 « Souscriptions », « Parts émises », D3 v176
 * `BO-51-onglets-etats`): the firm's orders whose units are issued, the latest first, with the
 * units and the NAV of their issue. A client's direct order is never one of them.
 */
export async function listFirmIssued(
  db: Database,
  rights: Rights,
  id: string,
): Promise<Outcome<FirmIssued[]>> {
  const firm = await firmOf(db, rights, id)
  if (!firm) return notFound()
  const rows = await db
    .select({
      subscriptionId: t.subscription.id,
      reference: t.subscription.reference,
      holderId: t.holder.id,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      legalName: t.organisation.legalName,
      adviser: t.appUser.displayName,
      fundId: t.fund.id,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
      classCode: t.shareClass.code,
      amount: t.operation.amount,
      currency: t.operation.currency,
      unitsScaled: t.operation.unitsScaled,
      unitDecimals: t.shareClass.unitDecimals,
      nav: t.operation.navValue,
      issuedOn: t.operation.valueDate,
    })
    .from(t.subscription)
    .innerJoin(
      t.operation,
      and(eq(t.operation.subscriptionId, t.subscription.id), eq(t.operation.type, 'subscription')),
    )
    .innerJoin(t.holder, eq(t.holder.id, t.operation.holderId))
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .leftJoin(t.appUser, eq(t.appUser.id, t.subscription.adviserUserId))
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.operation.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(
      and(
        eq(t.subscription.adviserFirmId, id),
        ne(t.subscription.channel, 'direct'),
        inArray(t.subscription.status, ['units_issued']),
        visible([t.subscription.visitorId, t.holder.visitorId]),
      ),
    )
    .orderBy(desc(t.operation.valueDate), desc(t.subscription.reference))
  return ok(
    rows.map((r) => ({
      subscriptionId: r.subscriptionId,
      reference: r.reference,
      holder: {
        id: r.holderId,
        name: r.legalName ?? [r.firstNames, r.lastName].filter(Boolean).join(' '),
      },
      adviser: r.adviser,
      fund: { id: r.fundId, name: r.fundName, shortName: r.fundShortName },
      classCode: r.classCode,
      amount: r.amount,
      currency: r.currency,
      unitsScaled: r.unitsScaled,
      unitDecimals: r.unitDecimals,
      nav: r.nav,
      issuedOn: r.issuedOn,
    })),
  )
}
