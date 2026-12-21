import { and, asc, desc, eq, inArray, isNull, ne, notInArray, or, type SQL, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { isDemoProfile } from '../account/demo-profile'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible } from '../demo/visitors'
import { parisDay } from '../documents/received'
import { invitationState } from '../invitations/state'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { CLOSED } from '../reads/dashboard'
import { vatOf } from '../remuneration/compute'
import { accountRefusal, lastAccountChange } from '../remuneration/refusals'
import { record, type Tx, type Writer } from '../write'
import { type BrandView, brandOf } from './brand'

/**
 * PAR-60 « Cabinet » (partner PRD, section 6): the firm as its members read it, the fields its
 * head edits, its team, and an adviser who leaves. Facturation and the yearly attestations are
 * lot 8's (#148).
 */

export type FirmRole = 'adviser' | 'firm_admin'
export type VatRegime = 'standard' | 'franchise'
/** « Assujetti, 20 % » or « Franchise en base » (article 293 B of the French tax code). */
export const VAT_BP: Record<VatRegime, number> = { standard: 2000, franchise: 0 }

export type TeamMember = {
  userId: string
  name: string
  email: string
  role: FirmRole
  /**
   * « Foyers suivis »: the clients in their own name whose referent the member is. A company is
   * of its owner's household (D2 « Foyer Santerre »); until households are built (#93) it is not
   * counted as one.
   */
  households: number
  me: boolean
  /**
   * A demo profile, which every visitor opens: never removed (D2 v145 « Profil de
   * démonstration »).
   */
  demoProfile: boolean
}

/** An adviser invited and not yet there (D2 v145, PAR-60 · Équipe, state 2). */
export type PendingInvitation = {
  id: string
  name: string | null
  email: string
  role: FirmRole
  sentAt: Date
}

export type FirmView = {
  id: string
  legalName: string
  registrationNumber: string | null
  /** The session's role in the firm: only a firm head edits and manages the team. */
  role: FirmRole
  /**
   * « Convention de distribution », held by 1vest: its first day and its last, if any. A first
   * agreement signed and not begun reads its first day (`startsOn`, « À venir »); a version signed
   * to follow the one in force is `next` (D2 v188 `PAR-51-a-venir`, 7 b), and the one in force
   * then ends the day before it.
   */
  agreement: {
    signedOn: string
    validUntil: string | null
    inForce: boolean
    startsOn: string | null
    next: { version: number; signedOn: string; startsOn: string } | null
  } | null
  regulatory: { status: string | null; number: string | null; association: string | null }
  contact: { address: string | null; phone: string | null; website: string | null }
  /** PAR-61 « Personnalisation »: the firm's logo and colour, as every member's space shows them. */
  brand: BrandView
  /** The firm's town, from the register: the adviser's card says it (PAR-61's preview). */
  city: string | null
  team: TeamMember[]
  /** The firm head's open invitations; none for an adviser, who manages no team. */
  invitations: PendingInvitation[]
  /**
   * « Facturation » (D2 v147 PAR-60): the account its statements are paid to, masked to its
   * country and last four characters, when 1vest checked it, and the VAT regime. The head's
   * only, as the remuneration (foundations 4.5); null for an adviser.
   */
  billing: {
    country: string | null
    ibanEnd: string | null
    verifiedOn: string | null
    changedOn: string | null
    vatRegime: VatRegime | null
    /** « Compte refusé » (D2 v152): 1vest refused the current account, with its reason;
     * null once the firm gives another. */
    refused: { at: Date; reason: string | null } | null
    /** The last change of account (D2 v152): when, whether by the session's user or by whom,
     * and the account it replaced, masked. Null before any change. */
    change: {
      at: Date
      byMe: boolean
      by: string | null
      previous: { country: string; ibanEnd: string } | null
    } | null
  } | null
  /**
   * Clients of the firm with no referent adviser (« Choisir son conseiller »), the head's only.
   * `since`: when the client lost its referent (its last `holder.referent_changed` to none). */
  unassigned: { holderId: string; name: string; since: string | null }[]
}

/** The firm the session names, or its only one; a member's own firm only. */
function firmOf(rights: Rights, firmId?: string | null) {
  if (rights.audience !== 'partner') return null
  if (firmId) return rights.firms.find((f) => f.adviserFirmId === firmId) ?? null
  return rights.firms.length === 1 ? (rights.firms[0] ?? null) : null
}

const nameSql = sql<string>`coalesce(${t.organisation.legalName}, concat_ws(' ', ${t.person.firstNames}, ${t.person.lastName}))`

const dayBefore = (d: string) =>
  new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)

const oneLine = (a: { line1?: string; postalCode?: string; city?: string } | null) =>
  a ? [a.line1, [a.postalCode, a.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') : ''

/** The firm's active members, with their accounts. */
function membersOf(db: Database | Tx, firmId: string) {
  return db
    .select({
      userId: t.firmMembership.userId,
      role: t.firmMembership.role,
      name: t.appUser.displayName,
      email: t.appUser.email,
    })
    .from(t.firmMembership)
    .innerJoin(t.appUser, eq(t.appUser.id, t.firmMembership.userId))
    .where(
      and(
        eq(t.firmMembership.adviserFirmId, firmId),
        isNull(t.firmMembership.revokedAt),
        isNull(t.appUser.disabledAt),
      ),
    )
    .orderBy(asc(t.appUser.displayName))
}

/** `GET /v1/partner/firm`: every member reads it; its head edits it (`role`). */
export async function getFirm(
  db: Database,
  rights: Rights,
  firmId?: string | null,
  now = new Date(),
): Promise<Outcome<FirmView>> {
  const membership = firmOf(rights, firmId)
  if (!membership)
    return firmId || rights.firms.length === 0 ? notFound() : invalid({ firm: 'required' })
  const id = membership.adviserFirmId
  const [firm] = await db.select().from(t.organisation).where(eq(t.organisation.id, id))
  if (!firm) return notFound()
  // The day in Paris, as PAR-51 and BO-51 read it: both say the same version on the same night.
  const day = parisDay(now)
  const rows = await db
    .select({ startsOn: t.distributionAgreement.startsOn, endsOn: t.distributionAgreement.endsOn })
    .from(t.distributionAgreement)
    .where(eq(t.distributionAgreement.adviserFirmId, id))
  const inForce = rows.filter((r) => r.startsOn <= day && (!r.endsOn || r.endsOn >= day))
  const shown = inForce.length > 0 ? inForce : rows
  // The signed versions to come, read by their first day (a draft is never the firm's to read).
  const toCome = (
    await db
      .select({
        version: t.distributionTerms.version,
        signedOn: t.distributionTerms.signedOn,
        startsOn: t.distributionTerms.startsOn,
      })
      .from(t.distributionTerms)
      .where(
        and(
          eq(t.distributionTerms.adviserFirmId, id),
          eq(t.distributionTerms.status, 'in_force'),
          sql`${t.distributionTerms.startsOn} > ${day}`,
        ),
      )
  ).sort((a, b) => a.startsOn.localeCompare(b.startsOn))
  const upcoming = inForce.length === 0 && rows.length > 0 && rows.every((r) => r.startsOn > day)
  const next = inForce.length > 0 ? (toCome[0] ?? null) : null
  const agreement = shown.length
    ? {
        signedOn:
          upcoming && toCome[0]
            ? toCome[0].signedOn
            : (shown.map((r) => r.startsOn).sort()[0] as string),
        validUntil: next
          ? dayBefore(next.startsOn)
          : shown.some((r) => !r.endsOn)
            ? null
            : (shown
                .map((r) => r.endsOn as string)
                .sort()
                .at(-1) as string),
        inForce: inForce.length > 0,
        startsOn: upcoming ? (shown.map((r) => r.startsOn).sort()[0] as string) : null,
        next,
      }
    : null
  const members = await membersOf(db, id)
  const counts = await db
    .select({ referent: t.holder.referentAdviserId, n: sql<number>`count(*)::int` })
    .from(t.holder)
    .where(and(eq(t.holder.adviserFirmId, id), eq(t.holder.type, 'person')))
    .groupBy(t.holder.referentAdviserId)
  const unassigned = await db
    .select({ holderId: t.holder.id, name: nameSql })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(
      and(
        eq(t.holder.adviserFirmId, id),
        isNull(t.holder.referentAdviserId),
        visible([t.holder.visitorId]),
      ),
    )
    .orderBy(asc(nameSql))
  const since = await referentLostAt(
    db,
    unassigned.map((u) => u.holderId),
  )
  const invitations: PendingInvitation[] = []
  if (membership.role === 'firm_admin') {
    const rows = await db
      .select()
      .from(t.invitation)
      .where(
        and(
          eq(t.invitation.kind, 'adviser_by_firm_head'),
          eq(t.invitation.adviserFirmId, id),
          isNull(t.invitation.acceptedAt),
          isNull(t.invitation.revokedAt),
        ),
      )
      .orderBy(asc(t.invitation.createdAt))
    for (const row of rows) {
      if ((await invitationState(db, row, now)) !== 'open') continue
      invitations.push({
        id: row.id,
        name: typeof row.payload.name === 'string' ? row.payload.name : null,
        email: row.email,
        role: row.firmRole as FirmRole,
        sentAt: row.createdAt,
      })
    }
  }
  return ok({
    id,
    legalName: firm.legalName,
    registrationNumber: firm.registrationNumber,
    role: membership.role,
    agreement,
    regulatory: {
      status: firm.regulatedStatus,
      number: firm.regulatoryNumber,
      association: firm.professionalAssociation,
    },
    contact: {
      // The firm's own address, or the register's until its head writes one.
      address: firm.contactAddress ?? (oneLine(firm.address ?? null) || null),
      phone: firm.phone,
      website: firm.website,
    },
    brand: brandOf(firm.branding),
    city: firm.address?.city ?? null,
    team: await Promise.all(
      members.map(async (m) => ({
        userId: m.userId,
        name: m.name,
        email: m.email,
        role: m.role,
        households: counts.find((c) => c.referent === m.userId)?.n ?? 0,
        me: m.userId === rights.userId,
        demoProfile: await isDemoProfile(db, m.userId),
      })),
    ),
    invitations,
    billing:
      membership.role === 'firm_admin'
        ? await (async () => {
            const iban = firm.billingIban?.replace(/\s+/g, '') ?? null
            const refusal =
              iban && !firm.billingIbanVerifiedOn ? await accountRefusal(db, id) : null
            return {
              country: iban ? iban.slice(0, 4) : null,
              ibanEnd: iban ? iban.slice(-4) : null,
              verifiedOn: firm.billingIbanVerifiedOn,
              changedOn: firm.billingIbanChangedOn,
              vatRegime: (firm.vatRegime as VatRegime | null) ?? null,
              refused: refusal ? { at: refusal.at, reason: refusal.reason } : null,
              change: await lastAccountChange(db, id).then((c) =>
                c
                  ? {
                      at: c.at,
                      byMe: c.actorUserId === rights.userId,
                      by: c.actorName,
                      previous: c.previous,
                    }
                  : null,
              ),
            }
          })()
        : null,
    // The head's to act on (« Choisir son conseiller »); an adviser's page draws no foot.
    unassigned:
      membership.role === 'firm_admin'
        ? unassigned.map((u) => ({ ...u, since: since.get(u.holderId) ?? null }))
        : [],
  })
}

export type FirmChange = {
  firmId?: string | null
  regulatoryStatus?: string | null
  regulatoryNumber?: string | null
  professionalAssociation?: string | null
  address?: string | null
  phone?: string | null
  website?: string | null
  /** « Régime de TVA »: never cleared once chosen. */
  vatRegime?: VatRegime
}

const FIELDS = {
  regulatoryStatus: 'regulatedStatus',
  regulatoryNumber: 'regulatoryNumber',
  professionalAssociation: 'professionalAssociation',
  address: 'contactAddress',
  phone: 'phone',
  website: 'website',
} as const

/** A phone as typed: digits, spaces, dots, dashes, brackets, an optional leading « + ». */
const PHONE = /^\+?[\d .()-]{6,30}$/

/**
 * `PATCH /v1/partner/firm`: the firm head edits the regulatory mentions and the contact details
 * (partner PRD, section 6); the legal name, the SIREN and the agreement are read only. An empty
 * text clears its field. The timeline keeps what changed.
 */
export async function updateFirm(
  db: Database,
  w: Writer,
  input: FirmChange,
): Promise<Outcome<FirmView>> {
  const membership = firmOf(w.rights, input.firmId)
  if (!membership) {
    return input.firmId || w.rights.firms.length === 0 ? notFound() : invalid({ firm: 'required' })
  }
  const id = membership.adviserFirmId
  const decision = await authorize(db, w.rights, 'firm.manage', { kind: 'adviser_firm', id })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const fields: Record<string, string> = {}
  const set: Partial<Record<(typeof FIELDS)[keyof typeof FIELDS], string | null>> = {}
  for (const [key, column] of Object.entries(FIELDS) as [keyof typeof FIELDS, string][]) {
    const value = input[key]
    if (value === undefined) continue
    if (value !== null && typeof value !== 'string') {
      fields[key] = 'invalid'
      continue
    }
    const text = value?.trim() ?? ''
    if (text.length > 200) fields[key] = 'too_long'
    else if (key === 'phone' && text && !PHONE.test(text)) fields[key] = 'invalid'
    else if (key === 'website' && text && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(text)) {
      fields[key] = 'invalid'
    } else set[column as (typeof FIELDS)[keyof typeof FIELDS]] = text || null
  }
  const vat = input.vatRegime
  if (vat !== undefined && !(typeof vat === 'string' && Object.hasOwn(VAT_BP, vat))) {
    fields.vatRegime = 'invalid'
  }
  if (Object.keys(fields).length > 0) return invalid(fields)
  if (Object.keys(set).length === 0 && vat === undefined) {
    return invalid({ body: 'nothing_to_change' })
  }
  const done = await atomically(db, async (tx) => {
    const [before] = await tx
      .select()
      .from(t.organisation)
      .where(eq(t.organisation.id, id))
      .for('update')
    if (!before) return notFound()
    const changed: Record<string, string | null> = Object.fromEntries(
      Object.entries(set).filter(
        ([column, value]) => before[column as keyof typeof before] !== value,
      ),
    )
    if (vat !== undefined && before.vatRegime !== vat) changed.vatRegime = vat
    if (Object.keys(changed).length === 0) return ok(null)
    await tx
      .update(t.organisation)
      .set({ ...changed, updatedAt: w.now })
      .where(eq(t.organisation.id, id))
    await record(tx, w, {
      subjectType: 'adviser_firm',
      subjectId: id,
      action: 'firm.updated',
      before: Object.fromEntries(
        Object.keys(changed).map((c) => [c, before[c as keyof typeof before] ?? null]),
      ),
      after: changed,
      staffOnly: true,
    })
    // The statements whose invoice 1vest still draws up, not yet validated, take the regime.
    if (changed.vatRegime) await repriceOpenInvoices(tx, w, id, changed.vatRegime as VatRegime)
    return ok(null)
  })
  if (!done.ok) return done
  return getFirm(db, w.rights, id, w.now)
}

export type Household = {
  holderId: string
  name: string
  type: 'person' | 'legal_entity'
  /** « Action en cours »: the latest order not closed, else a file not approved, else none. */
  action:
    | { kind: 'subscription'; fund: string; status: string }
    | { kind: 'file'; status: string }
    | null
  /** A client with no referent: when it lost it (« Choisir son conseiller »). */
  since?: string | null
}

/** The holders of the firm whose referent the member is, with what is under way for each. */
async function householdsOf(db: Database | Tx, firmId: string, userId: string) {
  const holders = await db
    .select({ holderId: t.holder.id, name: nameSql, type: t.holder.type })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(and(eq(t.holder.adviserFirmId, firmId), eq(t.holder.referentAdviserId, userId)))
    .orderBy(asc(nameSql))
  return holders
}

/**
 * When each client lost its referent (D2 v145 « Sans référent depuis »): the last timeline line
 * that set its referent to none, by the client. A client with no such line has no date.
 */
async function referentLostAt(db: Database, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (ids.length === 0) return out
  const rows = await db
    .select({ holderId: t.timelineEvent.subjectId, at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'holder'),
        inArray(t.timelineEvent.subjectId, ids),
        eq(t.timelineEvent.action, 'holder.referent_changed'),
        sql`${t.timelineEvent.after} -> 'referentAdviserId' = 'null'::jsonb`,
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
  for (const r of rows) if (!out.has(r.holderId)) out.set(r.holderId, new Date(r.at).toISOString())
  return out
}

async function actionsOf(db: Database, ids: string[]): Promise<Map<string, Household['action']>> {
  const out = new Map<string, Household['action']>()
  if (ids.length === 0) return out
  const orders = await db
    .select({
      holderId: t.subscription.holderId,
      status: t.subscription.status,
      fund: sql<string>`coalesce(${t.fund.shortName}, ${t.fund.name})`,
    })
    .from(t.subscription)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.subscription.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(
      and(inArray(t.subscription.holderId, ids), notInArray(t.subscription.status, [...CLOSED])),
    )
    .orderBy(desc(t.subscription.updatedAt))
  for (const o of orders) {
    if (o.holderId && !out.has(o.holderId))
      out.set(o.holderId, { kind: 'subscription', fund: o.fund, status: o.status })
  }
  const files = await db
    .select({ holderId: t.investorFile.holderId, status: t.investorFile.status })
    .from(t.investorFile)
    .where(and(inArray(t.investorFile.holderId, ids), ne(t.investorFile.status, 'approved')))
    .orderBy(desc(t.investorFile.updatedAt))
  for (const f of files) {
    if (!out.has(f.holderId)) out.set(f.holderId, { kind: 'file', status: f.status })
  }
  return out
}

/**
 * `GET /v1/partner/firm/members/{userId}/households`: what the firm head reassigns before an
 * adviser leaves (PAR-60, state 1), and to whom: the firm's other members. With no member (the
 * path's `unassigned`), the firm's clients with no referent.
 */
export async function membersHouseholds(
  db: Database,
  rights: Rights,
  input: { firmId?: string | null; userId: string | null },
): Promise<
  Outcome<{
    member: { userId: string; name: string; role: FirmRole; demoProfile: boolean } | null
    households: Household[]
    candidates: { userId: string; name: string; role: FirmRole }[]
  }>
> {
  const membership = firmOf(rights, input.firmId)
  if (!membership) return notFound()
  const id = membership.adviserFirmId
  const decision = await authorize(db, rights, 'firm.manage', { kind: 'adviser_firm', id })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const members = await membersOf(db, id)
  const member = input.userId ? members.find((m) => m.userId === input.userId) : null
  if (input.userId && !member) return notFound()
  const holders = input.userId
    ? await householdsOf(db, id, input.userId)
    : await db
        .select({ holderId: t.holder.id, name: nameSql, type: t.holder.type })
        .from(t.holder)
        .leftJoin(t.person, eq(t.person.id, t.holder.personId))
        .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
        .where(
          and(
            eq(t.holder.adviserFirmId, id),
            isNull(t.holder.referentAdviserId),
            visible([t.holder.visitorId]),
          ),
        )
        .orderBy(asc(nameSql))
  const actions = await actionsOf(
    db,
    holders.map((h) => h.holderId),
  )
  const lost = input.userId
    ? new Map<string, string>()
    : await referentLostAt(
        db,
        holders.map((h) => h.holderId),
      )
  return ok({
    member: member
      ? {
          userId: member.userId,
          name: member.name,
          role: member.role,
          demoProfile: await isDemoProfile(db, member.userId),
        }
      : null,
    households: holders.map((h) => ({
      ...h,
      action: actions.get(h.holderId) ?? null,
      ...(input.userId ? {} : { since: lost.get(h.holderId) ?? null }),
    })),
    candidates: members
      .filter((m) => m.userId !== input.userId)
      .map((m) => ({ userId: m.userId, name: m.name, role: m.role })),
  })
}

/** The new referent of each client: `{ holderId: adviserUserId }`. */
export type Referents = Record<string, string>

/**
 * Gives each named client of the firm its new referent, an active member of the firm, and the
 * orders still in progress that the former referent advised or held follow them. Refuses a
 * client outside `scope`, or a referent who is not a member (or is `leaving`).
 */
const NO_ID = '00000000-0000-0000-0000-000000000000'

/**
 * The open orders of these clients that `from` advised, held or started, given to the adviser
 * `to` names for each client, with one timeline line per order (its before and after).
 */
export async function moveOrders(
  tx: Tx,
  w: Writer,
  clients: SQL | undefined,
  from: string,
  to: (holderId: string | null) => string | null,
) {
  const rows = await tx
    .select({
      id: t.subscription.id,
      holderId: t.subscription.holderId,
      adviserUserId: t.subscription.adviserUserId,
      ownerUserId: t.subscription.ownerUserId,
      initiatorUserId: t.subscription.initiatorUserId,
    })
    .from(t.subscription)
    .where(
      and(
        clients,
        notInArray(t.subscription.status, [...CLOSED]),
        or(
          eq(t.subscription.adviserUserId, from),
          eq(t.subscription.ownerUserId, from),
          eq(t.subscription.initiatorUserId, from),
        ),
      ),
    )
    .for('update')
  for (const r of rows) {
    const next = to(r.holderId)
    if (!next || next === from) continue
    const swap = <V extends string | null>(v: V): V => (v === from ? (next as V) : v)
    const before = {
      adviserUserId: r.adviserUserId,
      ownerUserId: r.ownerUserId,
      initiatorUserId: r.initiatorUserId,
    }
    const after = {
      adviserUserId: swap(r.adviserUserId),
      ownerUserId: swap(r.ownerUserId),
      initiatorUserId: swap(r.initiatorUserId),
    }
    await tx
      .update(t.subscription)
      .set({ ...after, updatedAt: w.now })
      .where(eq(t.subscription.id, r.id))
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: r.id,
      holderId: r.holderId,
      action: 'subscription.adviser_changed',
      before,
      after,
      staffOnly: true,
    })
  }
}

async function reassign(
  tx: Tx,
  w: Writer,
  firmId: string,
  scope: { holderId: string; referent: string | null }[],
  referents: Referents,
  leaving: string | null,
): Promise<Outcome<null>> {
  // Read under a share lock: a removal under way (which locks the memberships) waits, or is seen.
  const team = await membersOf(tx, firmId).for('share')
  const heads = new Set(team.filter((m) => m.role === 'firm_admin').map((m) => m.userId))
  const members = new Set(team.map((m) => m.userId))
  if (leaving) members.delete(leaving)
  const known = new Set(scope.map((s) => s.holderId))
  for (const [holderId, adviserId] of Object.entries(referents)) {
    if (!known.has(holderId)) return invalid({ [`referents.${holderId}`]: 'not_in_scope' })
    if (typeof adviserId !== 'string' || !members.has(adviserId)) {
      return invalid({ [`referents.${holderId}`]: 'not_a_member' })
    }
  }
  for (const s of scope) {
    const to = referents[s.holderId]
    if (!to || to === s.referent) continue
    await tx
      .update(t.holder)
      .set({ referentAdviserId: to, updatedAt: w.now })
      .where(eq(t.holder.id, s.holderId))
    // Its household (foundations 4.6) follows the same adviser (PAR-62 « Conseiller référent »).
    await tx
      .update(t.household)
      .set({ referentAdviserId: to, updatedAt: w.now })
      .where(
        sql`${t.household.id} = (select ${t.holder.householdId} from ${t.holder} where ${t.holder.id} = ${s.holderId})`,
      )
    if (s.referent)
      await moveOrders(tx, w, eq(t.subscription.holderId, s.holderId), s.referent, () => to)
    else {
      // A client with no referent until now (#347): the open orders a head of the firm took when
      // its adviser left follow the adviser chosen. Another member's draft, or a step held by
      // staff, stays theirs.
      const held = await tx
        .select({
          adviser: t.subscription.adviserUserId,
          owner: t.subscription.ownerUserId,
          initiator: t.subscription.initiatorUserId,
        })
        .from(t.subscription)
        .where(
          and(
            eq(t.subscription.holderId, s.holderId),
            notInArray(t.subscription.status, [...CLOSED]),
          ),
        )
      const from = new Set(
        held.flatMap((h) => [h.adviser, h.owner, h.initiator]).filter((u): u is string => !!u),
      )
      for (const user of from)
        if (user !== to && heads.has(user))
          await moveOrders(tx, w, eq(t.subscription.holderId, s.holderId), user, () => to)
    }
    await record(tx, w, {
      subjectType: 'holder',
      subjectId: s.holderId,
      holderId: s.holderId,
      action: 'holder.referent_changed',
      before: { referentAdviserId: s.referent },
      after: { referentAdviserId: to },
      staffOnly: true,
    })
  }
  return ok(null)
}

/**
 * PAR-60 « Choisir son conseiller »: the firm head gives a referent to clients of the firm that
 * have none. `POST /v1/partner/firm/referents`.
 */
export async function assignReferents(
  db: Database,
  w: Writer,
  input: { firmId?: string | null; referents: Referents },
): Promise<Outcome<FirmView>> {
  const membership = firmOf(w.rights, input.firmId)
  if (!membership) return notFound()
  const id = membership.adviserFirmId
  const decision = await authorize(db, w.rights, 'firm.manage', { kind: 'adviser_firm', id })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (Object.keys(input.referents ?? {}).length === 0) return invalid({ referents: 'required' })
  const done = await atomically(db, async (tx) => {
    const scope = await tx
      .select({ holderId: t.holder.id, referent: t.holder.referentAdviserId })
      .from(t.holder)
      .where(
        and(
          eq(t.holder.adviserFirmId, id),
          isNull(t.holder.referentAdviserId),
          visible([t.holder.visitorId]),
        ),
      )
      .for('update')
    return reassign(tx, w, id, scope, input.referents, null)
  })
  if (!done.ok) return done
  return getFirm(db, w.rights, id, w.now)
}

/**
 * PAR-60 « Retirer du cabinet » (partner PRD, section 6): the firm head reassigns every client of
 * the departing member to another member, then the membership ends; the account is closed when
 * it belongs to no other firm, its sessions with it, and its past actions stay on the timeline
 * under its name. The last firm head is never removed (`last_firm_head`), nor a demo profile,
 * which every visitor opens (`demo_profile`, as the e-mail change refuses it).
 * `POST /v1/partner/firm/members/{userId}/actions/remove`.
 */
export async function removeMember(
  db: Database,
  w: Writer,
  input: { firmId?: string | null; userId: string; referents: Referents },
): Promise<Outcome<FirmView>> {
  const membership = firmOf(w.rights, input.firmId)
  if (!membership) return notFound()
  const id = membership.adviserFirmId
  const decision = await authorize(db, w.rights, 'firm.manage', { kind: 'adviser_firm', id })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const done = await atomically(db, async (tx) => {
    // Every membership of the firm, locked: two heads removing each other wait on one another.
    const rows = await tx
      .select({
        id: t.firmMembership.id,
        userId: t.firmMembership.userId,
        role: t.firmMembership.role,
        revokedAt: t.firmMembership.revokedAt,
      })
      .from(t.firmMembership)
      .where(eq(t.firmMembership.adviserFirmId, id))
      .for('update')
    const leaving = rows.find((r) => r.userId === input.userId && !r.revokedAt)
    const active = new Set((await membersOf(tx, id)).map((m) => m.userId))
    if (!leaving || !active.has(leaving.userId)) return notFound()
    if (
      leaving.role === 'firm_admin' &&
      !rows.some(
        (r) =>
          r.role === 'firm_admin' &&
          !r.revokedAt &&
          r.userId !== leaving.userId &&
          active.has(r.userId),
      )
    ) {
      return wrongStatus('last_firm_head')
    }
    if (await isDemoProfile(tx, leaving.userId)) return wrongStatus('demo_profile')
    const scope = await tx
      .select({ holderId: t.holder.id, referent: t.holder.referentAdviserId })
      .from(t.holder)
      .where(and(eq(t.holder.adviserFirmId, id), eq(t.holder.referentAdviserId, leaving.userId)))
      .for('update')
    const missing = scope.filter((s) => !input.referents?.[s.holderId])
    if (missing.length > 0) return invalid({ referents: 'every_household' })
    const moved = await reassign(tx, w, id, scope, input.referents ?? {}, leaving.userId)
    if (!moved.ok) return moved
    // A household still under the leaving member's name keeps none, as its clients (#347).
    await tx
      .update(t.household)
      .set({ referentAdviserId: null, updatedAt: w.now })
      .where(
        and(eq(t.household.adviserFirmId, id), eq(t.household.referentAdviserId, leaving.userId)),
      )
    // The orders still open that the leaving member advised, held or started for another client of
    // this firm with a referent go to that referent.
    const referents = new Map(
      (
        await tx
          .select({ id: t.holder.id, referent: t.holder.referentAdviserId })
          .from(t.holder)
          .where(
            and(eq(t.holder.adviserFirmId, id), sql`${t.holder.referentAdviserId} is not null`),
          )
      ).map((h) => [h.id, h.referent as string]),
    )
    await moveOrders(
      tx,
      w,
      inArray(t.subscription.holderId, referents.size ? [...referents.keys()] : [NO_ID]),
      leaving.userId,
      (holderId) => (holderId ? (referents.get(holderId) ?? null) : null),
    )
    // A client of the firm with no referent (#347): to the head who removes the member, until
    // « Choisir son conseiller » gives the client one (then they follow that adviser). A head who
    // removes herself, or is no longer one under the lock, hands them to another active head.
    const headsLeft = rows.filter(
      (r) => r.role === 'firm_admin' && !r.revokedAt && r.userId !== leaving.userId,
    )
    const head =
      headsLeft.find((r) => r.userId === w.rights.userId)?.userId ?? headsLeft[0]?.userId ?? null
    await moveOrders(
      tx,
      w,
      sql`${t.subscription.holderId} in (select ${t.holder.id} from ${t.holder} where ${t.holder.adviserFirmId} = ${id} and ${t.holder.referentAdviserId} is null)`,
      leaving.userId,
      () => head,
    )
    await tx
      .update(t.firmMembership)
      .set({ revokedAt: w.now })
      .where(eq(t.firmMembership.id, leaving.id))
    await record(tx, w, {
      subjectType: 'adviser_firm',
      subjectId: id,
      action: 'firm.member_removed',
      before: { userId: leaving.userId, role: leaving.role },
      after: { households: scope.length },
      staffOnly: true,
    })
    const [elsewhere] = await tx
      .select({ id: t.firmMembership.id })
      .from(t.firmMembership)
      .where(
        and(
          eq(t.firmMembership.userId, leaving.userId),
          isNull(t.firmMembership.revokedAt),
          ne(t.firmMembership.adviserFirmId, id),
        ),
      )
      .limit(1)
    if (!elsewhere) {
      await tx
        .update(t.appUser)
        .set({ disabledAt: w.now, updatedAt: w.now })
        .where(eq(t.appUser.id, leaving.userId))
      await tx
        .update(t.session)
        .set({ revokedAt: w.now })
        .where(and(eq(t.session.userId, leaving.userId), isNull(t.session.revokedAt)))
      await record(tx, w, {
        subjectType: 'user',
        subjectId: leaving.userId,
        action: 'auth.account_closed',
        after: { by: 'firm_head', adviserFirmId: id },
        staffOnly: true,
      })
    }
    return ok(null)
  })
  if (!done.ok) return done
  return getFirm(db, w.rights, id, w.now)
}

/**
 * A statement « Émis » whose self-billed invoice is not yet validated is billed at the firm's
 * regime: its VAT, and its total with it, follow a change of regime (D2 v147, h). An invoice
 * validated, or one the firm deposited, keeps what it says.
 */
async function repriceOpenInvoices(tx: Tx, w: Writer, firmId: string, regime: VatRegime) {
  const vatBp = VAT_BP[regime]
  const open = await tx
    .select()
    .from(t.retroStatement)
    .where(
      and(
        eq(t.retroStatement.adviserFirmId, firmId),
        eq(t.retroStatement.status, 'issued'),
        eq(t.retroStatement.invoiceIssuer, 'onevest'),
        ne(t.retroStatement.vatBp, vatBp),
      ),
    )
    .for('update')
  for (const s of open) {
    const vat = vatOf(s.amountBeforeTax, vatBp)
    await tx
      .update(t.retroStatement)
      .set({ vatBp, vat, amountWithTax: s.amountBeforeTax + vat })
      .where(eq(t.retroStatement.id, s.id))
    await record(tx, w, {
      subjectType: 'retro_statement',
      subjectId: s.id,
      action: 'retro_statement.repriced',
      before: { vatBp: s.vatBp, vat: s.vat },
      after: { vatBp, vat },
      staffOnly: true,
    })
  }
}
