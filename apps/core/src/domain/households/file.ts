import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import type { Storage } from '../documents/storage'
import { invalid, notFound, type Outcome, ok } from '../outcome'
import { MAX_PAGE } from '../reads'
import { type ClientLine, listClients } from '../reads/clients'
import { prepareFirmUpload } from '../remuneration/billing'
import { memberOf } from '../remuneration/service'
import type { Writer } from '../write'
import { recordReviews } from './attestation'

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Rights = Writer['rights']

export type HouseholdFile = {
  id: string
  name: string | null
  referent: { id: string; name: string } | null
  /** The household's persons (« Personnes du foyer »), the main contact first. */
  members: {
    personId: string
    name: string
    firstNames: string | null
    lastName: string | null
    civility: string | null
    mainContact: boolean
    /** Their tie to the main contact, « Épouse »; none when the firm has not said. */
    tie: 'spouse' | 'partner' | 'child' | 'parent' | null
    /** The holder in the person's own name, if any (« souscrit en nom propre »). */
    holderId: string | null
    /** The household's companies the person signs for, or owns. */
    signs: {
      holderId: string
      name: string
      type: 'legal_representative' | 'authorised_signatory'
    }[]
    owns: { holderId: string; name: string; percentBp: number | null }[]
  }[]
  /** « Souscripteurs du foyer », each with its line of PAR-20. */
  subscribers: {
    holderId: string
    type: 'person' | 'legal_entity'
    name: string
    legalForm: string | null
    /** « Holding patrimoniale », « Holding ». */
    companyKind:
      | 'operating_company'
      | 'family_holding'
      | 'listed'
      | 'regulated'
      | 'investment_fund'
      | 'association'
      | 'other'
      | null
    registrationNumber: string | null
    /** Who signs for it: the person itself, or a company's representative. */
    signatory: {
      personId: string
      name: string
      civility: string | null
      type: 'self' | 'legal_representative' | 'authorised_signatory'
    } | null
    owners: { name: string; percentBp: number | null }[]
    line: ClientLine | null
  }[]
  /** « Revue annuelle {year} »: one row per member reviewed this year. */
  review: {
    year: number
    rows: {
      personId: string
      outcome: 'done' | 'offered_declined' | 'offered_no_answer'
      reviewedOn: string
      channel: 'meeting' | 'video' | 'phone' | 'mail'
      /** A report was kept; `reportId` opens it, when a file is behind it. */
      report: boolean
      reportId: string | null
      recordedBy: string | null
    }[]
  }
}

/** The household, if it is one of a firm the session advises in; its firm's id. */
export async function firmOfHousehold(
  db: Database,
  rights: Rights,
  id: string,
): Promise<
  Outcome<{ firmId: string; name: string | null; referentId: string | null; main: string | null }>
> {
  if (rights.audience !== 'partner' || !ID.test(id)) return notFound()
  const [h] = await db
    .select({
      firmId: t.household.adviserFirmId,
      name: t.household.name,
      referentId: t.household.referentAdviserId,
      main: t.household.mainContactPersonId,
    })
    .from(t.household)
    .where(eq(t.household.id, id.toLowerCase()))
  if (!h) return notFound()
  const member = memberOf(rights, h.firmId)
  if (!member.ok) return notFound()
  return ok(h)
}

const fullName = (p: { firstNames: string | null; lastName: string | null }) =>
  [p.firstNames, p.lastName].filter(Boolean).join(' ')

/**
 * `GET /v1/partner/households/{id}` (D2 v148 `PAR-21-foyer`): a household of the firm, read by
 * any adviser of it, its head included (remuneration ADR, households); another firm's is not
 * found. Its subscribers carry their line of PAR-20 (file, value, funds), read with the
 * session's own rights.
 */
export async function getHouseholdFile(
  db: Database,
  rights: Rights,
  id: string,
  now: Date = new Date(),
): Promise<Outcome<HouseholdFile>> {
  const found = await firmOfHousehold(db, rights, id)
  if (!found.ok) return found
  const { firmId } = found.value
  const householdId = id.toLowerCase()
  const year = Number(parisDay(now).slice(0, 4))
  const members = await db
    .select({
      personId: t.householdMember.personId,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      civility: t.person.civility,
      tie: t.householdMember.tie,
    })
    .from(t.householdMember)
    .innerJoin(t.person, eq(t.person.id, t.householdMember.personId))
    .where(and(eq(t.householdMember.householdId, householdId), isNull(t.householdMember.endedOn)))
  const holders = await db
    .select({
      id: t.holder.id,
      type: t.holder.type,
      personId: t.holder.personId,
      organisationId: t.holder.organisationId,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      civility: t.person.civility,
      legalName: t.organisation.legalName,
      legalForm: t.organisation.legalForm,
      companyKind: t.organisation.companyKind,
      registrationNumber: t.organisation.registrationNumber,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(and(eq(t.holder.householdId, householdId), eq(t.holder.adviserFirmId, firmId)))
  const organisations = holders.flatMap((h) => (h.organisationId ? [h.organisationId] : []))
  const links =
    organisations.length === 0
      ? []
      : await db
          .select({
            personId: t.relationship.fromPersonId,
            organisationId: t.relationship.toOrganisationId,
            type: t.relationship.type,
            percentBp: t.relationship.percentageBp,
            firstNames: t.person.firstNames,
            lastName: t.person.lastName,
            civility: t.person.civility,
          })
          .from(t.relationship)
          .innerJoin(t.person, eq(t.person.id, t.relationship.fromPersonId))
          .where(
            and(
              inArray(t.relationship.toOrganisationId, organisations),
              eq(t.relationship.status, 'validated'),
              inArray(t.relationship.type, [
                'legal_representative',
                'authorised_signatory',
                'beneficial_owner',
              ]),
              // An ended link is no longer one, as « Sortir du foyer » counts it in core.
              or(isNull(t.relationship.endsOn), sql`${t.relationship.endsOn} >= ${parisDay(now)}`),
            ),
          )
  // The subscribers' lines of PAR-20, as the session reads them.
  const wanted = new Set(holders.map((h) => h.id))
  const lines = new Map<string, ClientLine>()
  let cursor: string | null = null
  do {
    const page = await listClients(db, rights, { scope: 'firm', limit: MAX_PAGE, cursor, now })
    if (!page.ok) break
    for (const l of page.value.items) if (wanted.has(l.id)) lines.set(l.id, l)
    cursor = page.value.next
  } while (cursor && lines.size < wanted.size)
  const holderName = (h: (typeof holders)[number]) =>
    h.type === 'person' ? fullName(h) : (h.legalName ?? '')
  const reviews = await db
    .select({
      personId: t.clientReview.personId,
      outcome: t.clientReview.outcome,
      reviewedOn: t.clientReview.reviewedOn,
      channel: t.clientReview.channel,
      reportId: t.clientReview.reportDocumentId,
      reportBytes: t.document.sizeBytes,
      recordedBy: t.appUser.displayName,
    })
    .from(t.clientReview)
    .leftJoin(t.appUser, eq(t.appUser.id, t.clientReview.recordedBy))
    .leftJoin(t.document, eq(t.document.id, t.clientReview.reportDocumentId))
    .where(
      and(
        eq(t.clientReview.adviserFirmId, firmId),
        eq(t.clientReview.householdId, householdId),
        eq(t.clientReview.year, year),
      ),
    )
  const [referent] = found.value.referentId
    ? await db
        .select({ id: t.appUser.id, name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, found.value.referentId))
    : []
  const main = found.value.main
  const sortedMembers = [...members].sort(
    (a, b) => Number(b.personId === main) - Number(a.personId === main),
  )
  return ok({
    id: householdId,
    name: found.value.name,
    referent: referent ? { id: referent.id, name: referent.name ?? '' } : null,
    members: sortedMembers.map((m) => ({
      personId: m.personId,
      name: fullName(m),
      firstNames: m.firstNames,
      lastName: m.lastName,
      civility: m.civility,
      mainContact: m.personId === main,
      tie: m.personId === main ? null : m.tie,
      holderId: holders.find((h) => h.personId === m.personId)?.id ?? null,
      signs: links.flatMap((l) => {
        const h = holders.find((x) => x.organisationId === l.organisationId)
        return l.personId === m.personId &&
          h &&
          (l.type === 'legal_representative' || l.type === 'authorised_signatory')
          ? [{ holderId: h.id, name: holderName(h), type: l.type }]
          : []
      }),
      owns: links.flatMap((l) => {
        const h = holders.find((x) => x.organisationId === l.organisationId)
        return l.personId === m.personId && h && l.type === 'beneficial_owner'
          ? [{ holderId: h.id, name: holderName(h), percentBp: l.percentBp }]
          : []
      }),
    })),
    subscribers: holders.map((h) => {
      const signer =
        h.type === 'person'
          ? h.personId
            ? {
                personId: h.personId,
                name: fullName(h),
                civility: h.civility,
                type: 'self' as const,
              }
            : null
          : (() => {
              const l =
                links.find(
                  (x) => x.organisationId === h.organisationId && x.type === 'legal_representative',
                ) ??
                links.find(
                  (x) => x.organisationId === h.organisationId && x.type === 'authorised_signatory',
                )
              return l?.personId
                ? {
                    personId: l.personId,
                    name: fullName(l),
                    civility: l.civility,
                    type: l.type as 'legal_representative' | 'authorised_signatory',
                  }
                : null
            })()
      return {
        holderId: h.id,
        type: h.type as 'person' | 'legal_entity',
        name: holderName(h),
        legalForm: h.legalForm,
        companyKind: h.companyKind,
        registrationNumber: h.registrationNumber,
        signatory: signer,
        owners: links
          .filter((l) => l.organisationId === h.organisationId && l.type === 'beneficial_owner')
          .map((l) => ({ name: fullName(l), percentBp: l.percentBp })),
        line: lines.get(h.id) ?? null,
      }
    }),
    // A report kept with no file behind it (the seed's) is said kept, never offered to open.
    review: {
      year,
      rows: reviews.map(({ reportBytes, ...r }) => ({
        ...r,
        report: r.reportId !== null,
        reportId: reportBytes ? r.reportId : null,
      })),
    },
  })
}

/**
 * `PUT /v1/partner/households/{id}/reviews` (D2 v148 `PAR-62-etats` state 3, « Enregistrer une
 * revue annuelle » from the household's file): any adviser of the firm records the same review
 * for the clients present, `{ personIds, reviewedOn, outcome, channel, report?, meetingPackId? }`, in the year
 * of its date. PAR-62's rules apply (`recordReviews`): one row per client and year, a client
 * absent keeps theirs.
 */
export async function recordHouseholdReviews(
  db: Database,
  w: Writer,
  storage: Storage,
  id: string,
  input: {
    personIds?: unknown
    reviewedOn?: unknown
    outcome?: unknown
    channel?: unknown
    report?: unknown
    /** The « Point annuel » it is recorded from (PAR-71 rule 6), whose date it then follows. */
    meetingPackId?: unknown
  },
): Promise<Outcome<{ recorded: number }>> {
  const found = await firmOfHousehold(db, w.rights, id)
  if (!found.ok) return found
  const on = typeof input.reviewedOn === 'string' ? input.reviewedOn : ''
  const year = Number(on.slice(0, 4))
  if (!Array.isArray(input.personIds)) return invalid({ personIds: 'required' })
  return recordReviews(
    db,
    w,
    storage,
    {
      year: Number.isInteger(year) ? year : undefined,
      households: [{ id: id.toLowerCase(), personIds: input.personIds }],
      reviewedOn: input.reviewedOn,
      outcome: input.outcome,
      channel: input.channel,
      report: input.report,
      meetingPackId: input.meetingPackId,
    },
    (rights) => memberOf(rights, found.value.firmId),
  )
}

/**
 * `POST /v1/partner/households/{id}/uploads` `{ mimeType, sizeBytes }`: a signed URL under the
 * firm's key for a review's report, for any adviser of the household's firm.
 */
export async function prepareReviewUpload(
  db: Database,
  w: Writer,
  storage: Storage,
  id: string,
  input: { mimeType: string; sizeBytes: number },
): Promise<Outcome<{ key: string; url: string; token: string }>> {
  const found = await firmOfHousehold(db, w.rights, id)
  if (!found.ok) return found
  return prepareFirmUpload(db, w, storage, input, (rights) => memberOf(rights, found.value.firmId))
}
