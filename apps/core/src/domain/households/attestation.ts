import { randomUUID } from 'node:crypto'
import type { Locale } from '@1vest/i18n'
import { and, asc, eq, gte, inArray, isNull, lte, ne, notInArray, or, sql } from 'drizzle-orm'
import { listProfiles } from '../auth/demo'
import type { Database } from '../db/client'
import type { AttestationContent, AttestationServices } from '../db/schema'
import * as t from '../db/schema'
import { renderPdf } from '../documents/pdf'
import { parisDay } from '../documents/received'
import type { Storage } from '../documents/storage'
import {
  atomically,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  wrongStatus,
} from '../outcome'
import {
  type Dropped,
  FIRM_CODE_ACTS,
  FIRM_REVIEW_REPORT_CATEGORY,
  fileAndCount,
  firmDocument,
} from '../remuneration/billing'
import { firmPartyOf } from '../remuneration/pdf'
import { headOf } from '../remuneration/service'
import { checkConfirmation, consumeCode, maskAddress } from '../signing/service'
import { record, type Tx, type Writer } from '../write'
import { householdOfOne } from './one'
import { type AttestationFacts, attestationDocument, attestationFileName } from './pdf'

/**
 * The yearly attestation of an adviser firm (foundations 4.5, `quality_attestation`; partner PRD,
 * PAR-62; D2 v147 PAR-62 and its states): the households whose positions earned a retrocession in
 * the year, the review of each, the services the firm renders, then the head's signature by a
 * code. Its counts are computed from the reviews, never typed. Sent, it lifts
 * `attestation_missing` from the year's statements. The firm head only, as the remuneration
 * (foundations 4.5, « Who reads what »); households are read through the firm (4.6).
 */

export type Outcome4 = 'done' | 'offered_declined' | 'offered_no_answer'
export type Channel = 'meeting' | 'video' | 'phone' | 'mail'
const OUTCOMES: readonly Outcome4[] = ['done', 'offered_declined', 'offered_no_answer']
const CHANNELS: readonly Channel[] = ['meeting', 'video', 'phone', 'mail']
/** A household's review, in this order of precedence when its clients' differ. */
const RANK: Record<Outcome4, number> = { done: 0, offered_declined: 1, offered_no_answer: 2 }
const OTHER_MAX = 200
/** « Raison de la correction » (D2 v148 `PAR-62-suite`, state 4): 300 characters at most. */
const REASON_MAX = 300
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY = /^\d{4}-\d{2}-\d{2}$/

export type ReviewView = {
  outcome: Outcome4
  reviewedOn: string
  channel: Channel
  report: boolean
}

export type HouseholdRow = {
  /** The household's id; `holder:{id}` for a subscriber not yet grouped (a household of one). */
  id: string
  /** « Foyer Santerre », or its client's name for a household of one. */
  name: string
  grouped: boolean
  /** The client file (PAR-21) the household opens on: its first subscriber in its own name. */
  holderId: string
  clients: { personId: string; firstNames: string; lastName: string; review: ReviewView | null }[]
  /** `kinds`: each company's kind (`company_kind`), in the order of `companies`. */
  subscribers: { own: number; companies: string[]; kinds: (string | null)[] }
  /** Its subscribers, for the joined list (D2 v148 `PAR-62-liste`): one line each. */
  holders: {
    id: string
    name: string
    company: boolean
    personId: string | null
    /** A company's representatives in the household: the members with a validated relationship to it (4.5). */
    representatives: string[]
  }[]
  referent: { id: string; name: string } | null
  /** The household's review: its clients' best outcome; who had it, when more than one. */
  review: (ReviewView & { clients: string[] }) | null
  /**
   * A client who left for another firm during the year (D2 v149 `PAR-62-suite` state 14): the
   * last day of his attribution to the firm. His line is closed and never blocks the step.
   */
  left: string | null
}

export type AttestationVersion = {
  id: string
  version: number
  status: 'sent' | 'read' | 'replaced'
  signedOn: string
  signedBy: string
  readOn: string | null
  correctionReason: string | null
  households: number
  subscribers: number
}

export type AttestationView = {
  firm: { id: string; name: string }
  year: number
  signatory: { name: string; email: string }
  draft: {
    id: string
    startedOn: string
    savedAt: string
    step: number
    services: AttestationServices
    /** 1, or the version a correction prepares (D2 v148 `PAR-62-suite`, states 7 and 8). */
    version: number
    correctionReason: string | null
    /** The version a correction replaces once sent: « La version 1, signée le … ». */
    replaces: { version: number; signedOn: string } | null
  } | null
  versions: AttestationVersion[]
  households: HouseholdRow[]
  counts: Counts
  /** Clients of the firm left out: their first subscription is not centralised yet. */
  pending: string[]
  computedOn: string
  advisers: { id: string; name: string }[]
}

type Counts = {
  households: number
  clients: number
  subscribers: number
  done: number
  declined: number
  noAnswer: number
  none: number
  /** « dont 1 parti en cours d'année » (D2 v149 state 14). */
  left: number
}

const yearOk = (year: number) => Number.isInteger(year) && year >= 2020 && year <= 2100

/** The households of the firm whose positions earned a retrocession during the year. */
async function householdsOf(db: Database | Tx, firmId: string, year: number) {
  const first = `${year}-01-01`
  const last = `${year}-12-31`
  const entitled = await db
    .select({
      holderId: t.distributionAttribution.holderId,
      endsOn: t.distributionAttribution.endsOn,
    })
    .from(t.distributionAttribution)
    .where(
      and(
        eq(t.distributionAttribution.adviserFirmId, firmId),
        lte(t.distributionAttribution.startsOn, last),
        or(isNull(t.distributionAttribution.endsOn), gte(t.distributionAttribution.endsOn, first)),
      ),
    )
  const holders = await db
    .select({
      id: t.holder.id,
      type: t.holder.type,
      personId: t.holder.personId,
      householdId: t.holder.householdId,
      referentAdviserId: t.holder.referentAdviserId,
      organisationId: t.holder.organisationId,
      company: t.organisation.legalName,
      companyForm: t.organisation.legalForm,
      companyKind: t.organisation.companyKind,
    })
    .from(t.holder)
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.adviserFirmId, firmId))
  // Who represents each company holder: a relationship the back office validated (4.5).
  const companies = holders.flatMap((h) => (h.organisationId ? [h.organisationId] : []))
  const representing =
    companies.length === 0
      ? []
      : await db
          .select({
            personId: t.relationship.fromPersonId,
            organisationId: t.relationship.toOrganisationId,
          })
          .from(t.relationship)
          .where(
            and(
              inArray(t.relationship.toOrganisationId, companies),
              eq(t.relationship.status, 'validated'),
            ),
          )
  const households = await db
    .select()
    .from(t.household)
    .where(eq(t.household.adviserFirmId, firmId))
  const members = await db
    .select({
      householdId: t.householdMember.householdId,
      personId: t.householdMember.personId,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      startedOn: t.householdMember.startedOn,
    })
    .from(t.householdMember)
    .innerJoin(t.person, eq(t.person.id, t.householdMember.personId))
    .where(and(eq(t.householdMember.adviserFirmId, firmId), isNull(t.householdMember.endedOn)))
    .orderBy(asc(t.householdMember.startedOn), asc(t.householdMember.createdAt))
  // The names of every subscriber in its own name: a household of one's client, and a line of
  // the joined list.
  const loose = holders.flatMap((h) => (h.personId ? [h.personId] : []))
  const loosePeople = loose.length
    ? await db
        .select({ id: t.person.id, firstNames: t.person.firstNames, lastName: t.person.lastName })
        .from(t.person)
        .where(inArray(t.person.id, loose))
    : []
  const reviews = await db
    .select({
      personId: t.clientReview.personId,
      outcome: t.clientReview.outcome,
      reviewedOn: t.clientReview.reviewedOn,
      channel: t.clientReview.channel,
      report: t.clientReview.reportDocumentId,
    })
    .from(t.clientReview)
    .where(and(eq(t.clientReview.adviserFirmId, firmId), eq(t.clientReview.year, year)))
  const advisers = await db
    .select({ id: t.appUser.id, name: t.appUser.displayName })
    .from(t.firmMembership)
    .innerJoin(t.appUser, eq(t.appUser.id, t.firmMembership.userId))
    .where(and(eq(t.firmMembership.adviserFirmId, firmId), isNull(t.firmMembership.revokedAt)))
    // The firm head first, then by name (D2 v147 PAR-62: « Tout le cabinet », « Nadia Ferrand »…).
    .orderBy(sql`${t.firmMembership.role} = 'firm_admin' desc`, asc(t.appUser.displayName))
  const names = new Map(advisers.map((a) => [a.id, a.name ?? '']))
  if (households.some((h) => h.referentAdviserId && !names.has(h.referentAdviserId))) {
    const gone = await db
      .select({ id: t.appUser.id, name: t.appUser.displayName })
      .from(t.appUser)
      .where(
        inArray(
          t.appUser.id,
          households.flatMap((h) => (h.referentAdviserId ? [h.referentAdviserId] : [])),
        ),
      )
    for (const g of gone) if (!names.has(g.id)) names.set(g.id, g.name ?? '')
  }
  const reviewOf = new Map(
    reviews.map((r) => [
      r.personId,
      {
        outcome: r.outcome,
        reviewedOn: r.reviewedOn,
        channel: r.channel,
        report: r.report !== null,
      } satisfies ReviewView,
    ]),
  )
  const isEntitled = new Set(entitled.map((e) => e.holderId))

  const rows: HouseholdRow[] = []
  const keys = new Map<string, (typeof holders)[number][]>()
  for (const h of holders) {
    const key = h.householdId ?? `holder:${h.id}`
    keys.set(key, [...(keys.get(key) ?? []), h])
  }
  for (const [key, own] of keys) {
    if (!own.some((h) => isEntitled.has(h.id))) continue
    const real = households.find((x) => x.id === key)
    const clients = real
      ? members.filter((m) => m.householdId === key)
      : loosePeople
          .filter((p) => own.some((h) => h.personId === p.id))
          .map((p) => ({ personId: p.id, firstNames: p.firstNames, lastName: p.lastName }))
    const withReview = clients.map((c) => ({
      personId: c.personId,
      firstNames: c.firstNames,
      lastName: c.lastName,
      review: reviewOf.get(c.personId) ?? null,
    }))
    const reviewed = withReview.filter((c) => c.review)
    const best = reviewed
      .map((c) => c.review as ReviewView)
      .sort(
        (a, b) => RANK[a.outcome] - RANK[b.outcome] || b.reviewedOn.localeCompare(a.reviewedOn),
      )[0]
    const referentId =
      real?.referentAdviserId ?? own.find((h) => h.referentAdviserId)?.referentAdviserId
    const firstClient = withReview[0]
    const firstCompany = own.find((h) => h.company)
    rows.push({
      id: key,
      name:
        real?.name ??
        (firstClient
          ? `${firstClient.firstNames} ${firstClient.lastName}`
          : `${firstCompany?.company ?? ''} ${firstCompany?.companyForm ?? ''}`.trim()),
      grouped: Boolean(real?.name),
      holderId: (own.find((h) => h.type === 'person') ?? own[0])?.id ?? key,
      clients: withReview,
      subscribers: {
        own: own.filter((h) => h.type === 'person').length,
        companies: own
          .filter((h) => h.type === 'legal_entity')
          .map((h) => `${h.company ?? ''} ${h.companyForm ?? ''}`.trim()),
        kinds: own.filter((h) => h.type === 'legal_entity').map((h) => h.companyKind ?? null),
      },
      // Its subscribers in their own name first, then its companies (D2 v148 `PAR-62-liste`).
      holders: own
        .filter((h) => isEntitled.has(h.id))
        .map((h) => {
          const who = loosePeople.find((p) => p.id === h.personId)
          return {
            id: h.id,
            name:
              h.type === 'legal_entity'
                ? `${h.company ?? ''} ${h.companyForm ?? ''}`.trim()
                : who
                  ? `${who.firstNames} ${who.lastName}`
                  : '',
            company: h.type === 'legal_entity',
            personId: h.type === 'person' ? (h.personId ?? null) : null,
            representatives:
              h.type === 'legal_entity'
                ? representing.flatMap((r) =>
                    r.organisationId === h.organisationId &&
                    r.personId &&
                    clients.some((c) => c.personId === r.personId)
                      ? [r.personId]
                      : [],
                  )
                : [],
          }
        })
        .sort(
          (a, b) =>
            Number(a.company) - Number(b.company) ||
            (a.company ? 0 : a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })),
        ),
      referent: referentId ? { id: referentId, name: names.get(referentId) ?? '' } : null,
      // Reviewed only once each subscriber's line has its review (PRD PAR-62: « client by
      // client », the list « cannot end while a line has no review »).
      review: best
        ? {
            ...best,
            clients: reviewed
              .filter((c) => c.review?.outcome === best.outcome)
              .map((c) => c.firstNames),
          }
        : null,
      left: null,
    })
    const row = rows[rows.length - 1] as HouseholdRow
    if (row.review && row.holders.some((h) => !lineReview(row, h))) row.review = null
  }
  // A client who left for another firm during the year (D2 v149 `PAR-62-suite` state 14): he
  // stays, under his name alone, for the part of the year paid to the firm; his line is closed.
  // Departed: every position it held with the firm was closed within the year. A position still
  // open, with the client recorded at another firm, is not a departure.
  const gone = [...isEntitled].filter(
    (id) =>
      !holders.some((h) => h.id === id) &&
      entitled.every((e) => e.holderId !== id || (e.endsOn !== null && e.endsOn <= last)),
  )
  if (gone.length > 0) {
    const departed = await db
      .select({
        id: t.holder.id,
        type: t.holder.type,
        personId: t.holder.personId,
        firstNames: t.person.firstNames,
        lastName: t.person.lastName,
        company: t.organisation.legalName,
        companyForm: t.organisation.legalForm,
      })
      .from(t.holder)
      .leftJoin(t.person, eq(t.person.id, t.holder.personId))
      .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
      .where(inArray(t.holder.id, gone))
    const departedReviews = await db
      .select({
        personId: t.clientReview.personId,
        outcome: t.clientReview.outcome,
        reviewedOn: t.clientReview.reviewedOn,
        channel: t.clientReview.channel,
        report: t.clientReview.reportDocumentId,
      })
      .from(t.clientReview)
      .where(
        and(
          eq(t.clientReview.adviserFirmId, firmId),
          eq(t.clientReview.year, year),
          inArray(
            t.clientReview.personId,
            departed.flatMap((d) => (d.personId ? [d.personId] : [])),
          ),
        ),
      )
    for (const d of departed) {
      const ends = entitled.filter((e) => e.holderId === d.id).map((e) => e.endsOn ?? last)
      const on = ends.sort().at(-1) ?? last
      const r = departedReviews.find((x) => x.personId === d.personId)
      const review: ReviewView | null = r
        ? {
            outcome: r.outcome,
            reviewedOn: r.reviewedOn,
            channel: r.channel,
            report: r.report !== null,
          }
        : null
      const name =
        d.type === 'legal_entity'
          ? `${d.company ?? ''} ${d.companyForm ?? ''}`.trim()
          : `${d.firstNames ?? ''} ${d.lastName ?? ''}`.trim()
      rows.push({
        id: `left:${d.id}`,
        name,
        grouped: false,
        holderId: d.id,
        clients:
          d.personId && d.firstNames !== null && d.lastName !== null
            ? [{ personId: d.personId, firstNames: d.firstNames, lastName: d.lastName, review }]
            : [],
        subscribers: {
          own: d.type === 'person' ? 1 : 0,
          companies: d.type === 'legal_entity' ? [name] : [],
          kinds: d.type === 'legal_entity' ? [null] : [],
        },
        holders: [
          {
            id: d.id,
            name,
            company: d.type === 'legal_entity',
            personId: d.type === 'person' ? d.personId : null,
            representatives: [],
          },
        ],
        referent: null,
        review: review ? { ...review, clients: [] } : null,
        left: on,
      })
    }
  }
  // D2 v149's order: those with no review first, then every household by last name, then first
  // name, accents ignored.
  const sortKey = (r: HouseholdRow) => {
    const c = r.clients[0]
    return c ? `${c.lastName} ${c.firstNames}` : r.name
  }
  rows.sort(
    (a, b) =>
      Number(Boolean(a.review || a.left)) - Number(Boolean(b.review || b.left)) ||
      sortKey(a).localeCompare(sortKey(b), 'fr', { sensitivity: 'base' }),
  )

  // Left out: a client of the firm with an order not yet centralised and no position entitled.
  const left = holders.filter((h) => !isEntitled.has(h.id))
  const pendingOrders = left.length
    ? await db
        .selectDistinct({ holderId: t.subscription.holderId })
        .from(t.subscription)
        .where(
          and(
            inArray(
              t.subscription.holderId,
              left.map((h) => h.id),
            ),
            notInArray(t.subscription.status, ['units_issued', 'rejected', 'cancelled', 'draft']),
            // A direct order is the firm's to read only while she shows it (#253).
            or(
              ne(t.subscription.channel, 'direct'),
              sql`EXISTS (SELECT 1 FROM app.holder h WHERE h.id = ${t.subscription.holderId}
                AND h.direct_orders_shown)`,
            ),
          ),
        )
    : []
  const pendingPeople = left
    .filter((h) => pendingOrders.some((o) => o.holderId === h.id) && h.personId)
    .map((h) => h.personId as string)
  const pending = pendingPeople.length
    ? (
        await db
          .select({ firstNames: t.person.firstNames, lastName: t.person.lastName })
          .from(t.person)
          .where(inArray(t.person.id, pendingPeople))
      ).map((p) => `${p.firstNames} ${p.lastName}`)
    : []
  return {
    rows,
    pending,
    advisers: advisers.map((a) => ({ id: a.id, name: a.name ?? '' })),
  }
}

/**
 * A subscriber's line in the list: a person's own review; a company's, the best of its
 * representatives' (4.5: « its outcome is theirs »), or, with no validated representative, the
 * best of its household's clients'.
 */
function lineReview(r: HouseholdRow, h: HouseholdRow['holders'][number]): ReviewView | null {
  if (h.personId) return r.clients.find((c) => c.personId === h.personId)?.review ?? null
  const by = h.representatives.length
    ? r.clients.filter((c) => h.representatives.includes(c.personId))
    : r.clients
  return (
    by
      .flatMap((c) => (c.review ? [c.review] : []))
      .sort(
        (a, b) => RANK[a.outcome] - RANK[b.outcome] || b.reviewedOn.localeCompare(a.reviewedOn),
      )[0] ?? null
  )
}

const countsOf = (rows: HouseholdRow[]): Counts => ({
  households: rows.length,
  clients: rows.reduce((n, r) => n + r.clients.length, 0),
  subscribers: rows.reduce((n, r) => n + r.subscribers.own + r.subscribers.companies.length, 0),
  done: rows.filter((r) => r.review?.outcome === 'done').length,
  declined: rows.filter((r) => r.review?.outcome === 'offered_declined').length,
  noAnswer: rows.filter((r) => r.review?.outcome === 'offered_no_answer').length,
  none: rows.filter((r) => !r.review && !r.left).length,
  left: rows.filter((r) => r.left).length,
})

const versionRow = (a: typeof t.qualityAttestation.$inferSelect): AttestationVersion => ({
  id: a.id,
  version: a.version,
  status: a.status as AttestationVersion['status'],
  signedOn: a.signedAt ? parisDay(a.signedAt) : '',
  signedBy: a.signedBy ?? '',
  readOn: a.reviewedAt ? parisDay(a.reviewedAt) : null,
  correctionReason: a.correctionReason,
  households: a.content?.households ?? 0,
  subscribers: a.content?.subscribers ?? 0,
})

/** `GET /v1/partner/firm/attestations/{year}`: PAR-62 as its head reads it. */
export async function getAttestation(
  db: Database,
  w: Writer,
  year: number,
): Promise<Outcome<AttestationView>> {
  const head = headOf(w.rights)
  if (!head.ok) return head
  if (!yearOk(year)) return notFound()
  const firmId = head.value
  const [firm] = await db
    .select({ id: t.organisation.id, name: t.organisation.legalName })
    .from(t.organisation)
    .where(eq(t.organisation.id, firmId))
  const [me] = await db
    .select({ name: t.appUser.displayName, email: t.appUser.email })
    .from(t.appUser)
    .where(eq(t.appUser.id, w.rights.userId))
  if (!firm || !me) return notFound()
  const rows = await db
    .select()
    .from(t.qualityAttestation)
    .where(and(eq(t.qualityAttestation.adviserFirmId, firmId), eq(t.qualityAttestation.year, year)))
    .orderBy(sql`${t.qualityAttestation.version} DESC`)
  const draft = rows.find((r) => r.status === 'draft')
  const { rows: households, pending, advisers } = await householdsOf(db, firmId, year)
  const signers = await signerNames(
    db,
    rows.flatMap((r) => (r.signedBy ? [r.signedBy] : [])),
  )
  return ok({
    firm: { id: firm.id, name: firm.name },
    year,
    signatory: { name: me.name ?? '', email: me.email },
    draft: draft
      ? {
          id: draft.id,
          startedOn: parisDay(draft.createdAt),
          savedAt: draft.updatedAt.toISOString(),
          step: draft.step,
          services: draft.services,
          version: draft.version,
          correctionReason: draft.correctionReason,
          replaces: (() => {
            const current = rows.find((r) => r.status === 'sent' || r.status === 'read')
            return current
              ? {
                  version: current.version,
                  signedOn: current.signedAt ? parisDay(current.signedAt) : '',
                }
              : null
          })(),
        }
      : null,
    versions: rows
      .filter((r) => r.status !== 'draft')
      .map((r) => ({ ...versionRow(r), signedBy: signers.get(r.signedBy ?? '') ?? '' })),
    households,
    counts: countsOf(households),
    pending,
    computedOn: parisDay(w.now),
    advisers,
  })
}

async function signerNames(db: Database | Tx, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>()
  const rows = await db
    .select({ id: t.appUser.id, name: t.appUser.displayName })
    .from(t.appUser)
    .where(inArray(t.appUser.id, ids))
  return new Map(rows.map((r) => [r.id, r.name ?? '']))
}

export type AttestationSummary = {
  year: number
  /**
   * The head's draft: « Commencée le … · 12 foyers concernés, 2 sans revue enregistrée », or a
   * correction's: « Correction commencée le … · raison » (D2 v148 `PAR-62-suite`, state 6).
   */
  draft: {
    startedOn: string
    households: number
    none: number
    version: number
    correctionReason: string | null
  } | null
  /** Not begun yet (state 1): « À commencer · 12 foyers concernés à ce jour, … ». */
  toStart: { households: number; reviewed: number } | null
  versions: AttestationVersion[]
}

/**
 * `GET /v1/partner/firm/attestations`: PAR-60's « Attestations annuelles », the head's only. The
 * year to send is the year of a statement held for its attestation, else the current year once
 * begun; every sent version stays, with its list.
 */
export async function listAttestations(
  db: Database,
  w: Writer,
): Promise<Outcome<{ toSend: number | null; years: AttestationSummary[] }>> {
  const head = headOf(w.rights)
  if (!head.ok) return head
  const firmId = head.value
  const rows = await db
    .select()
    .from(t.qualityAttestation)
    .where(eq(t.qualityAttestation.adviserFirmId, firmId))
    .orderBy(sql`${t.qualityAttestation.year} DESC`, sql`${t.qualityAttestation.version} DESC`)
  const held = await db
    .select({ start: t.retroStatement.periodStart })
    .from(t.retroStatement)
    .where(
      and(
        eq(t.retroStatement.adviserFirmId, firmId),
        sql`'attestation_missing' = ANY(${t.retroStatement.holdReasons})`,
      ),
    )
  const heldYears = [...new Set(held.map((h) => Number(h.start.slice(0, 4))))]
  // The current year, once it has households, can be begun before any statement waits for it.
  const thisYear = Number(parisDay(w.now).slice(0, 4))
  const years = [...new Set([thisYear, ...heldYears, ...rows.map((r) => r.year)])].sort(
    (a, b) => b - a,
  )
  const signers = await signerNames(
    db,
    rows.flatMap((r) => (r.signedBy ? [r.signedBy] : [])),
  )
  const out: AttestationSummary[] = []
  for (const year of years) {
    const draft = rows.find((r) => r.year === year && r.status === 'draft')
    const sent = rows.some((r) => r.year === year && r.status !== 'draft')
    const counts = draft || !sent ? countsOf((await householdsOf(db, firmId, year)).rows) : null
    if (!draft && !sent && (!counts || counts.households === 0)) continue
    out.push({
      year,
      draft:
        draft && counts
          ? {
              startedOn: parisDay(draft.createdAt),
              households: counts.households,
              none: counts.none,
              version: draft.version,
              correctionReason: draft.correctionReason,
            }
          : null,
      toStart:
        !draft && !sent && counts
          ? { households: counts.households, reviewed: counts.households - counts.none }
          : null,
      versions: rows
        .filter((r) => r.year === year && r.status !== 'draft')
        .map((r) => ({ ...versionRow(r), signedBy: signers.get(r.signedBy ?? '') ?? '' })),
    })
  }
  const toSend =
    out.find(
      (y) =>
        !y.versions.some((v) => v.status !== 'replaced') && (y.draft || heldYears.includes(y.year)),
    )?.year ?? null
  return ok({ toSend, years: out })
}

/** The head's draft of the year, begun if there is none and nothing was sent. */
async function draftOf(tx: Tx, w: Writer, firmId: string, year: number) {
  const rows = await tx
    .select()
    .from(t.qualityAttestation)
    .where(and(eq(t.qualityAttestation.adviserFirmId, firmId), eq(t.qualityAttestation.year, year)))
    .for('update')
  const draft = rows.find((r) => r.status === 'draft')
  if (draft) return ok(draft)
  if (rows.some((r) => r.status === 'sent' || r.status === 'read')) return wrongStatus('sent')
  // Only a year begun or ended, with households: a later year could never be reviewed nor signed.
  if (year > Number(parisDay(w.now).slice(0, 4))) return wrongStatus('future_year')
  if ((await householdsOf(tx, firmId, year)).rows.length === 0) return wrongStatus('no_households')
  const [made] = await tx
    .insert(t.qualityAttestation)
    .values({
      id: randomUUID(),
      adviserFirmId: firmId,
      year,
      version: 1,
      status: 'draft',
      startedBy: w.rights.userId,
      createdAt: w.now,
      updatedAt: w.now,
    })
    .returning()
  await record(tx, w, {
    subjectType: 'organisation',
    subjectId: firmId,
    action: 'quality_attestation.started',
    after: { year, attestationId: made?.id },
  })
  return ok(made as typeof t.qualityAttestation.$inferSelect)
}

/** Whether the head may leave step 1: every household of the year has a review. */
async function allReviewed(db: Database | Tx, firmId: string, year: number) {
  const { rows } = await householdsOf(db, firmId, year)
  // A client who left during the year never blocks it (D2 v149 state 14).
  return { rows, ok: rows.every((r) => r.review || r.left) }
}

/**
 * `PATCH /v1/partner/firm/attestations/{year}` `{ step?, services? }`: « Continuer », « Retour »
 * and step 2's ticks, kept as the head goes (« Enregistré à … »). Past step 1 only once every
 * household has its review.
 */
export async function saveAttestation(
  db: Database,
  w: Writer,
  year: number,
  input: { step?: unknown; services?: unknown; reason?: unknown },
): Promise<Outcome<{ step: number; services: AttestationServices; savedAt: string }>> {
  const head = headOf(w.rights)
  if (!head.ok) return head
  if (!yearOk(year)) return notFound()
  const firmId = head.value
  let services: AttestationServices | undefined
  if (input.services !== undefined) {
    const s = input.services as Record<string, unknown> | null
    if (!s || typeof s !== 'object') return invalid({ services: 'invalid' })
    const other = typeof s.other === 'string' ? s.other.trim() : null
    if (other !== null && other.length > OTHER_MAX) return invalid({ other: 'too_long' })
    services = { statement: s.statement === true, range: s.range === true, other: other || null }
  }
  const step = input.step
  if (step !== undefined && (typeof step !== 'number' || ![1, 2, 3].includes(step))) {
    return invalid({ step: 'invalid' })
  }
  const reason = input.reason === undefined ? undefined : reasonOf(input.reason)
  if (reason && !reason.ok) return reason
  return atomically(db, async (tx) => {
    const draft = await draftOf(tx, w, firmId, year)
    if (!draft.ok) return draft
    // « Modifier la raison » (D2 v148 `PAR-62-suite`, state 7): a correction's only.
    if (reason && draft.value.version === 1) return wrongStatus('not_a_correction')
    if (typeof step === 'number' && step > 1 && !(await allReviewed(tx, firmId, year)).ok) {
      return invalid({ households: 'without_review' })
    }
    const [saved] = await tx
      .update(t.qualityAttestation)
      .set({
        ...(typeof step === 'number' ? { step } : {}),
        ...(services ? { services } : {}),
        ...(reason ? { correctionReason: reason.value } : {}),
        updatedAt: w.now,
      })
      .where(eq(t.qualityAttestation.id, draft.value.id))
      .returning()
    if (!saved) return notFound()
    // Every save is on the timeline (rule 7); a reason changed, with what it was.
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firmId,
      action: 'quality_attestation.saved',
      before: reason ? { correctionReason: draft.value.correctionReason } : undefined,
      after: {
        year,
        version: saved.version,
        ...(typeof step === 'number' ? { step } : {}),
        ...(services ? { services } : {}),
        ...(reason ? { correctionReason: reason.value } : {}),
      },
    })
    return ok({
      step: saved.step,
      services: saved.services,
      savedAt: saved.updatedAt.toISOString(),
    })
  })
}

/**
 * `PUT /v1/partner/firm/reviews` `{ year, households: [{ id, personIds? }], reviewedOn, outcome,
 * channel, report? }` (PAR-62 · États 1 to 3): the same review recorded for each household
 * chosen, one line per client present (all its clients by default). A household of one not yet
 * grouped is born here. A report, dropped under the firm's key, is filed once and joined to each
 * line. The draft of the year begins with the first review recorded from it.
 */
export async function recordReviews(
  db: Database,
  w: Writer,
  storage: Storage,
  input: {
    year?: unknown
    households?: unknown
    reviewedOn?: unknown
    outcome?: unknown
    channel?: unknown
    report?: unknown
    /**
     * « Enregistrer comme revue annuelle » from a « Point annuel » (PAR-71 rule 6): the pack, read
     * and of the firm, for the household it was prepared for, `reviewedOn` its « Date du
     * rendez-vous ». The review then follows that date (D2 v182 14 e) until edited without it.
     */
    meetingPackId?: unknown
  },
  /**
   * Whose firm records: its head from PAR-62 (by default); from a household's file (PAR-21,
   * D2 v148 `PAR-62-etats` state 3), any adviser of the household's firm.
   */
  firmOf: (rights: Writer['rights']) => Outcome<string> = (rights) => headOf(rights),
): Promise<Outcome<{ recorded: number }>> {
  const head = firmOf(w.rights)
  if (!head.ok) return head
  const firmId = head.value
  const year = typeof input.year === 'number' ? input.year : Number.NaN
  if (!yearOk(year)) return invalid({ year: 'invalid' })
  const on = typeof input.reviewedOn === 'string' ? input.reviewedOn : ''
  if (!DAY.test(on) || Number.isNaN(Date.parse(`${on}T00:00:00Z`))) {
    return invalid({ reviewedOn: 'required' })
  }
  if (Number(on.slice(0, 4)) !== year) return invalid({ reviewedOn: 'other_year' })
  if (on > parisDay(w.now)) return invalid({ reviewedOn: 'future' })
  if (!OUTCOMES.includes(input.outcome as Outcome4)) return invalid({ outcome: 'required' })
  if (!CHANNELS.includes(input.channel as Channel)) return invalid({ channel: 'required' })
  const outcome = input.outcome as Outcome4
  const channel = input.channel as Channel
  const packId = input.meetingPackId ?? null
  if (packId !== null && (typeof packId !== 'string' || !ID.test(packId))) {
    return invalid({ meetingPackId: 'invalid' })
  }
  const asked = Array.isArray(input.households) ? input.households : []
  if (asked.length === 0 || asked.length > 200) return invalid({ households: 'required' })
  const chosen: { id: string; personIds: string[] | null }[] = []
  for (const a of asked as { id?: unknown; personIds?: unknown }[]) {
    const id = typeof a?.id === 'string' ? a.id : ''
    const bare = id.startsWith('holder:') ? id.slice(7) : id
    if (!ID.test(bare)) return invalid({ households: 'invalid' })
    if (
      Array.isArray(a.personIds) &&
      a.personIds.some((p) => typeof p !== 'string' || !ID.test(p))
    ) {
      return invalid({ personIds: 'invalid' })
    }
    const personIds = Array.isArray(a.personIds)
      ? [...new Set((a.personIds as string[]).map((p) => p.toLowerCase()))]
      : null
    if (personIds && personIds.length === 0) return invalid({ personIds: 'required' })
    chosen.push({ id: id.toLowerCase(), personIds })
  }
  if (packId !== null && chosen.length !== 1) return invalid({ meetingPackId: 'one_household' })
  // Every check before a report is filed: a refused review leaves no file.
  for (const c of chosen) {
    const members = await knownHousehold(db, firmId, c.id)
    if (!members) return notFound()
    if (members.length === 0 || c.personIds?.some((p) => !members.includes(p))) {
      return invalid({ personIds: 'not_a_client' })
    }
  }
  let reportId: string | null = null
  if (input.report !== undefined && input.report !== null) {
    const filed = await fileAndCount(
      db,
      w,
      storage,
      firmId,
      FIRM_REVIEW_REPORT_CATEGORY,
      input.report as Dropped,
    )
    if (!filed.ok) return filed
    reportId = filed.value
  }
  return atomically(db, async (tx) => {
    if (reportId && !(await firmDocument(tx, firmId, FIRM_REVIEW_REPORT_CATEGORY, reportId))) {
      return invalid({ report: 'unknown_document' })
    }
    // The year's attestation is its head's (PAR-62): an adviser's review, from a household's
    // file, neither begins nor touches its draft.
    const draft = headOf(w.rights, firmId).ok ? await draftOf(tx, w, firmId, year) : null
    // A review is the firm's record of the year, whether or not its attestation was sent.
    const draftId = draft?.ok ? draft.value.id : null
    let recorded = 0
    for (const c of chosen) {
      const householdId = await householdFor(tx, w, firmId, c.id)
      if (!householdId) return notFound()
      const fromPack =
        packId === null ? ok(null) : await reviewPack(tx, firmId, packId, householdId, on)
      if (!fromPack.ok) return fromPack
      const current = await tx
        .select({ personId: t.householdMember.personId })
        .from(t.householdMember)
        .where(
          and(eq(t.householdMember.householdId, householdId), isNull(t.householdMember.endedOn)),
        )
      const present = c.personIds ?? current.map((m) => m.personId)
      if (present.length === 0 || present.some((p) => !current.some((m) => m.personId === p))) {
        return invalid({ personIds: 'not_a_client' })
      }
      for (const personId of present) {
        const [before] = await tx
          .select()
          .from(t.clientReview)
          .where(
            and(
              eq(t.clientReview.adviserFirmId, firmId),
              eq(t.clientReview.personId, personId),
              eq(t.clientReview.year, year),
            ),
          )
          .for('update')
        const values = {
          householdId,
          reviewedOn: on,
          outcome,
          channel,
          reportDocumentId: reportId,
          recordedBy: w.rights.userId,
          recordedAt: w.now,
          updatedAt: w.now,
          // From the pack, it follows its date; recorded again without it at another date, it
          // has its own and keeps the pack it came from, for the pack to say so (D2 v182 14 e).
          ...(fromPack.value
            ? { meetingPackId: fromPack.value, followsMeeting: true }
            : { followsMeeting: Boolean(before?.followsMeeting && before.reviewedOn === on) }),
        }
        if (before) {
          await tx.update(t.clientReview).set(values).where(eq(t.clientReview.id, before.id))
        } else {
          await tx.insert(t.clientReview).values({
            id: randomUUID(),
            adviserFirmId: firmId,
            personId,
            year,
            createdAt: w.now,
            ...values,
          })
        }
        recorded += 1
      }
      // The household's activity: dated and signed by who recorded it (PAR-62 · États 1).
      await record(tx, w, {
        subjectType: 'household',
        subjectId: householdId,
        action: 'household.review_recorded',
        after: {
          year,
          reviewedOn: on,
          outcome,
          channel,
          personIds: present,
          report: reportId,
          ...(fromPack.value ? { meetingPackId: fromPack.value } : {}),
        },
      })
    }
    if (draftId) {
      await tx
        .update(t.qualityAttestation)
        .set({ updatedAt: w.now })
        .where(eq(t.qualityAttestation.id, draftId))
    }
    return ok({ recorded })
  })
}

/**
 * The « Point annuel » a review is recorded from (PAR-71 rule 6): a pack of the firm, read, for
 * this household (or a client of it), whose « Date du rendez-vous » is the review's date.
 */
async function reviewPack(
  tx: Tx,
  firmId: string,
  id: string,
  householdId: string,
  on: string,
): Promise<Outcome<string>> {
  const [pack] = await tx
    .select({
      id: t.meetingPack.id,
      purpose: t.meetingPack.purpose,
      validatedAt: t.meetingPack.validatedAt,
      meetingOn: t.meetingPack.meetingOn,
      householdId: t.meetingPack.householdId,
      holderHousehold: t.holder.householdId,
    })
    .from(t.meetingPack)
    .leftJoin(t.holder, eq(t.holder.id, t.meetingPack.holderId))
    .where(and(eq(t.meetingPack.id, id.toLowerCase()), eq(t.meetingPack.adviserFirmId, firmId)))
  if (!pack) return invalid({ meetingPackId: 'unknown' })
  if (pack.purpose !== 'annual_review' || !pack.validatedAt) {
    return invalid({ meetingPackId: 'not_a_review' })
  }
  if ((pack.householdId ?? pack.holderHousehold) !== householdId) {
    return invalid({ meetingPackId: 'not_this_household' })
  }
  if (pack.meetingOn !== on) return invalid({ reviewedOn: 'not_the_meeting' })
  return ok(pack.id)
}

/** Whether an id of PAR-62 names one of the firm's households, or a holder of the firm. */
async function knownHousehold(db: Database | Tx, firmId: string, id: string) {
  if (id.startsWith('holder:')) {
    // A subscriber of the firm in its own name: a company has no household of its own.
    const [h] = await db
      .select({ personId: t.holder.personId })
      .from(t.holder)
      .where(
        and(
          eq(t.holder.id, id.slice(7)),
          eq(t.holder.adviserFirmId, firmId),
          isNull(t.holder.householdId),
        ),
      )
    return h?.personId ? [h.personId] : null
  }
  const [found] = await db
    .select({ id: t.household.id })
    .from(t.household)
    .where(and(eq(t.household.id, id), eq(t.household.adviserFirmId, firmId)))
  if (!found) return null
  const members = await db
    .select({ personId: t.householdMember.personId })
    .from(t.householdMember)
    .where(and(eq(t.householdMember.householdId, found.id), isNull(t.householdMember.endedOn)))
  return members.map((m) => m.personId)
}

/**
 * The household behind an id of PAR-62: one of the firm's, or, for `holder:{id}`, a subscriber
 * of the firm in its own name not yet grouped, whose household of one is created now.
 */
async function householdFor(tx: Tx, w: Writer, firmId: string, id: string) {
  if (!id.startsWith('holder:')) {
    const [h] = await tx
      .select({ id: t.household.id })
      .from(t.household)
      .where(and(eq(t.household.id, id), eq(t.household.adviserFirmId, firmId)))
    return h?.id ?? null
  }
  return householdOfOne(tx, w, firmId, id.slice(7))
}

/**
 * `POST /v1/partner/firm/attestations/{year}/actions/sign` `{ code }` (PAR-62, step 3): the head
 * signs by the code sent by e-mail. Its counts and list are computed now and kept with the
 * version; the year's statements no longer wait for it. 422 while a household has no review.
 */
/** « Raison de la correction »: required, 300 characters at most. */
function reasonOf(raw: unknown): Outcome<string> {
  const reason = typeof raw === 'string' ? raw.trim() : ''
  if (!reason) return invalid({ reason: 'required' })
  if (reason.length > REASON_MAX) return invalid({ reason: 'too_long' })
  return ok(reason)
}

/**
 * What a version keeps (D2 v148 `PAR-62-attestation`, `PAR-62-liste`): the counts and, household
 * by household, each subscriber's line, as the reviews read on the day it is computed.
 */
function contentOf(rows: HouseholdRow[], computedOn: string): AttestationContent {
  const counts = countsOf(rows)
  return {
    households: counts.households,
    clients: counts.clients,
    subscribers: counts.subscribers,
    done: counts.done,
    declined: counts.declined,
    noAnswer: counts.noAnswer,
    computedOn,
    list: rows.map((r) => ({
      householdId: r.id,
      name: r.name,
      sortName: r.clients[0]?.lastName ?? r.holders[0]?.name ?? r.name,
      grouped: r.holders.length > 1,
      // Sent to 1vest: a member who subscribes nothing is never named (PRD PAR-62).
      clients: r.clients
        .filter((c) => r.holders.some((h) => h.personId === c.personId))
        .map((c) => ({
          personId: c.personId,
          name: `${c.firstNames} ${c.lastName}`,
          outcome: c.review?.outcome ?? '',
          reviewedOn: c.review?.reviewedOn ?? '',
          channel: c.review?.channel ?? '',
        })),
      subscribers: r.subscribers.own + r.subscribers.companies.length,
      referent: r.referent?.name ?? null,
      ...(r.left ? { left: r.left } : {}),
      lines: r.holders.map((h) => {
        // A person's line, her own review; a company's, the best of its representatives' (4.5:
        // « its outcome is theirs »), as the household's is the best of its clients'.
        const review = lineReview(r, h)
        return {
          name: h.name,
          company: h.company,
          outcome: review?.outcome ?? '',
          reviewedOn: review?.reviewedOn ?? '',
          channel: review?.channel ?? '',
          report: review?.report ?? false,
        }
      }),
    })),
  }
}

/**
 * `POST /v1/partner/firm/attestations/{year}/actions/correct` `{ reason }` (D2 v148
 * `PAR-62-suite`, states 4 and 5, « Préparer la version 2 »): a new version is prepared from the
 * one in force, its services carried over; the reviews are the year's, as they stand. The version
 * sent stays in force until the new one is.
 */
export async function correctAttestation(
  db: Database,
  w: Writer,
  year: number,
  input: { reason?: unknown },
): Promise<Outcome<{ version: number }>> {
  const head = headOf(w.rights)
  if (!head.ok) return head
  if (!yearOk(year)) return notFound()
  const reason = reasonOf(input.reason)
  if (!reason.ok) return reason
  const firmId = head.value
  return atomically(db, async (tx) => {
    const rows = await tx
      .select()
      .from(t.qualityAttestation)
      .where(
        and(eq(t.qualityAttestation.adviserFirmId, firmId), eq(t.qualityAttestation.year, year)),
      )
      .for('update')
    if (rows.some((r) => r.status === 'draft')) return wrongStatus('draft')
    const current = rows.find((r) => r.status === 'sent' || r.status === 'read')
    if (!current) return wrongStatus('not_sent')
    const version = Math.max(...rows.map((r) => r.version)) + 1
    const id = randomUUID()
    await tx.insert(t.qualityAttestation).values({
      id,
      adviserFirmId: firmId,
      year,
      version,
      status: 'draft',
      step: 1,
      services: current.services,
      correctionReason: reason.value,
      startedBy: w.rights.userId,
      createdAt: w.now,
      updatedAt: w.now,
    })
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firmId,
      action: 'quality_attestation.correction_started',
      after: { year, version, attestationId: id, replaces: current.id, reason: reason.value },
    })
    return ok({ version })
  })
}

/**
 * `POST /v1/partner/firm/attestations/{year}/actions/abandon` (D2 v148 `PAR-62-suite`, state 6,
 * « Abandonner »): the correction in preparation is deleted; the version sent stays the only one.
 */
export async function abandonCorrection(
  db: Database,
  w: Writer,
  year: number,
): Promise<Outcome<{ version: number }>> {
  const head = headOf(w.rights)
  if (!head.ok) return head
  if (!yearOk(year)) return notFound()
  const firmId = head.value
  return atomically(db, async (tx) => {
    const [draft] = await tx
      .select()
      .from(t.qualityAttestation)
      .where(
        and(
          eq(t.qualityAttestation.adviserFirmId, firmId),
          eq(t.qualityAttestation.year, year),
          eq(t.qualityAttestation.status, 'draft'),
        ),
      )
      .for('update')
    if (!draft || draft.version === 1) return wrongStatus('not_a_correction')
    await tx.delete(t.qualityAttestation).where(eq(t.qualityAttestation.id, draft.id))
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firmId,
      action: 'quality_attestation.correction_abandoned',
      after: { year, version: draft.version, attestationId: draft.id },
    })
    return ok({ version: draft.version })
  })
}

export async function signAttestation(
  db: Database,
  w: Writer,
  year: number,
  code: unknown,
  secret: string,
): Promise<Outcome<AttestationVersion>> {
  const head = headOf(w.rights)
  if (!head.ok) return head
  if (!yearOk(year)) return notFound()
  const firmId = head.value
  const checked = await checkConfirmation(
    db,
    w,
    { adviserFirmId: firmId },
    'attestation',
    { method: 'email_code', code },
    secret,
    FIRM_CODE_ACTS.attestation,
  )
  if (!checked.ok) return checked
  return atomically(db, async (tx) => {
    const [draft] = await tx
      .select()
      .from(t.qualityAttestation)
      .where(
        and(
          eq(t.qualityAttestation.adviserFirmId, firmId),
          eq(t.qualityAttestation.year, year),
          eq(t.qualityAttestation.status, 'draft'),
        ),
      )
      .for('update')
    if (!draft) return gateClosed('no_draft')
    const { rows, ok: complete } = await allReviewed(tx, firmId, year)
    if (!complete || rows.length === 0) return invalid({ households: 'without_review' })
    await consumeCode(tx, checked.value.codeId, w.now)
    const counts = countsOf(rows)
    const content = contentOf(rows, parisDay(w.now))
    // A correction replaces the version in force as it is sent (D2 v148 `PAR-62-suite`, state 9).
    const replaced = await tx
      .update(t.qualityAttestation)
      .set({ status: 'replaced', updatedAt: w.now })
      .where(
        and(
          eq(t.qualityAttestation.adviserFirmId, firmId),
          eq(t.qualityAttestation.year, year),
          inArray(t.qualityAttestation.status, ['sent', 'read']),
        ),
      )
      .returning({ id: t.qualityAttestation.id, version: t.qualityAttestation.version })
    const [sent] = await tx
      .update(t.qualityAttestation)
      .set({
        status: 'sent',
        step: 3,
        content,
        signedBy: w.rights.userId,
        signedAt: w.now,
        updatedAt: w.now,
      })
      .where(eq(t.qualityAttestation.id, draft.id))
      .returning()
    // The year's statements no longer wait for it (D2 PAR-62, state 8).
    const lifted = await tx
      .update(t.retroStatement)
      .set({
        holdReasons: sql`array_remove(${t.retroStatement.holdReasons}, 'attestation_missing'::app.retro_hold_reason)`,
        updatedAt: w.now,
      })
      .where(
        and(
          eq(t.retroStatement.adviserFirmId, firmId),
          gte(t.retroStatement.periodStart, `${year}-01-01`),
          lte(t.retroStatement.periodStart, `${year}-12-31`),
          sql`'attestation_missing' = ANY(${t.retroStatement.holdReasons})`,
        ),
      )
      .returning({ id: t.retroStatement.id })
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firmId,
      action: 'quality_attestation.sent',
      after: {
        year,
        version: draft.version,
        attestationId: draft.id,
        replaces: replaced[0]?.id ?? null,
        method: 'email_code',
        households: counts.households,
        done: counts.done,
        lifted: lifted.map((l) => l.id),
      },
    })
    const [me] = await tx
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    return ok({ ...versionRow(sent as typeof draft), signedBy: me?.name ?? '' })
  })
}

/**
 * What a version's PDF draws (D2 v148 `PAR-62-attestation`, `PAR-62-liste`): the version in force,
 * else the draft read now, unsigned (« Voir l'attestation » at step 3).
 */
export async function attestationContent(
  db: Database,
  w: Writer,
  year: number,
  version?: number,
): Promise<Outcome<Omit<AttestationFacts, 'locale' | 'part'>>> {
  const view = await getAttestation(db, w, year)
  if (!view.ok) return view
  const v = view.value
  const [org] = await db.select().from(t.organisation).where(eq(t.organisation.id, v.firm.id))
  if (!org) return notFound()
  const current =
    version === undefined
      ? v.versions.find((x) => x.status !== 'replaced')
      : v.versions.find((x) => x.version === version)
  if (version !== undefined && !current) return notFound()
  const row = current
    ? (
        await db.select().from(t.qualityAttestation).where(eq(t.qualityAttestation.id, current.id))
      )[0]
    : undefined
  if (current && !row?.content) return notFound()
  const signer = row?.signedBy ?? w.rights.userId
  const [user] = await db
    .select({ name: t.appUser.displayName, email: t.appUser.email })
    .from(t.appUser)
    .where(eq(t.appUser.id, signer))
  const profile = (await listProfiles(db, 'partner')).find((p) => p.userId === signer)
  const previous = row
    ? v.versions.find((x) => x.version === row.version - 1)
    : v.draft?.replaces
      ? v.versions.find((x) => x.version === v.draft?.replaces?.version)
      : undefined
  return ok({
    firm: firmPartyOf(org),
    number: attestationNumber(org.legalName, year),
    year,
    version: row?.version ?? v.draft?.version ?? 1,
    signed: row?.signedAt
      ? { at: row.signedAt.toISOString(), to: maskAddress(user?.email ?? '', 5) }
      : null,
    signedBy: user?.name ?? v.signatory.name,
    gender: profile?.civility === 'Mme' ? 'f' : 'm',
    services: row?.services ?? v.draft?.services ?? { statement: false, range: false, other: null },
    correction:
      (row?.correctionReason ?? v.draft?.correctionReason) && previous
        ? {
            reason: (row?.correctionReason ?? v.draft?.correctionReason) as string,
            replaces: previous.version,
            replacesOn: previous.signedOn,
          }
        : null,
    content: row?.content ?? contentOf(v.households, parisDay(w.now)),
  })
}

/** « ATT-2026-HEL »: the year and the first three letters of the firm's name. */
export const attestationNumber = (firm: string, year: number) =>
  `ATT-${year}-${firm
    .normalize('NFD')
    .replace(/[^A-Za-z]/g, '')
    .slice(0, 3)
    .toUpperCase()}`

/** « Voir l'attestation », « Voir » the list: its PDF, the head's only. */
export async function attestationPdf(
  db: Database,
  w: Writer,
  year: number,
  part: 'all' | 'list',
  locale: Locale,
  version?: number,
): Promise<Outcome<{ fileName: string; bytes: Uint8Array }>> {
  const facts = await attestationContent(db, w, year, version)
  if (!facts.ok) return facts
  // « 1 page »: the joined list is counted from its own rendering (D2 v148 `.sig`).
  const listPages = (await renderPdf(attestationDocument({ ...facts.value, locale, part: 'list' })))
    .pages
  const { bytes } =
    part === 'list'
      ? await renderPdf(attestationDocument({ ...facts.value, locale, part }))
      : await renderPdf(attestationDocument({ ...facts.value, locale, part, listPages }))
  return ok({ fileName: attestationFileName(year, part, locale), bytes })
}
