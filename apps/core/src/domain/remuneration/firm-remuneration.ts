import type { Locale } from '@1vest/i18n'
import { and, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import { authorize } from '../access/authorize'
import { listProfiles } from '../auth/demo'
import type { Database } from '../db/client'
import type { AttestationContent, AttestationServices } from '../db/schema'
import * as t from '../db/schema'
import { renderPdf } from '../documents/pdf'
import { parisDay } from '../documents/received'
import { attestationNumber } from '../households/attestation'
import { attestationDocument, attestationFileName } from '../households/pdf'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { ADVISER_CIVILITY } from '../seed/introductions'
import { maskAddress } from '../signing/service'
import { record, type Writer } from '../write'
import { type BillingView, billingOf, type StaffStatementRow, staffStatementOf } from './backoffice'
import { type Hold, heldSince, statementHolds } from './holds'
import { firmPartyOf } from './pdf'
import { type FirmSpotChecks, firmSpotChecks } from './spot-checks'

/**
 * BO-51 « Rémunération » (back-office PRD, BO-51; D3 v145 `BO-51-remuneration`, `BO-51-compte`):
 * the firm's statements as BO-84 reads them, what was paid in the year, its yearly attestation
 * with its counts and joined list, the year before, and its billing account. The retrocession
 * staff only, as BO-84: anyone else reads « introuvable ». « Marquer comme lue » records that the
 * middle office read the attestation; its receipt, not its reading, lifted the statements' hold
 * (back-office PRD 0.9; the owner, 6 December 2026).
 */

type Signer = { name: string | null; civility: 'Mme' | 'M.' | null }
type Reading = { at: Date; name: string | null }

/** A household of the joined list, with what the back office links: its file and its report. */
export type AttestationHousehold = AttestationContent['list'][number] & {
  /** The client file it opens on (BO-31): its first client's own holder; null when gone. */
  holderId: string | null
  /** Its clients' names apart, for « Antoine et Corentin Mercadier ». */
  people: { personId: string; firstNames: string; lastName: string }[]
  /** « Ouvrir » the review's report, a file of the firm; null with none attached. */
  reportId: string | null
}

export type FirmAttestation = {
  id: string
  year: number
  version: number
  status: 'sent' | 'read'
  signedAt: Date
  signer: Signer
  read: Reading | null
  services: AttestationServices
  correctionReason: string | null
  /**
   * The version a correction replaced (D3 v180, state 3: « Version remplacée : Version 1, reçue
   * le 28/11/2026, lue le 30/11/2026 par Sarah B. »); null for a first version.
   */
  replaced: { version: number; signedAt: Date; read: Reading | null } | null
  counts: Omit<AttestationContent, 'list' | 'computedOn'>
  list: AttestationHousehold[]
  /** « Contrôler par sondage »: the year's checks and each household's latest request. */
  spotChecks: FirmSpotChecks
}

export type FirmRemuneration = {
  firm: { id: string; name: string; vatRegime: 'standard' | 'franchise' | null }
  /**
   * The firm's statements, the most recent first, as BO-84 reads each one, without its lines;
   * an unpaid one with every reason it waits, derived live (`statementHolds`), none once paid.
   */
  statements: (StaffStatementRow & {
    holds: Hold[]
    /**
     * An unpaid statement issued before its year's attestation was received: the day it was
     * (« Retenu du 15/10 au 28/11/2026, jusqu'à l'attestation », D3 v180); null otherwise.
     */
    released: string | null
  })[]
  /**
   * The banner of D3 v182 `BO-51-remuneration-retenues`: how many statements are held, and the
   * day the oldest one is held from; null when none is.
   */
  held: { count: number; since: string } | null
  /** « Payé en 2026 »: minor units before tax, paid in the current year (Paris). */
  paid: { year: number; amount: number }
  /**
   * The year the tab's attestation is about: the later of the most recent year with a version
   * sent and the year of the latest statement's period (« Attestation annuelle 2026 · Non reçue »,
   * D3 v180, state 1); null with neither.
   */
  year: number | null
  /** That year's version in force; null while none is signed and sent. */
  attestation: FirmAttestation | null
  /** The year before it, its version in force: « Reçue le …, lue par … ». */
  previous: { year: number; version: number; signedAt: Date; read: Reading | null } | null
  billing: BillingView
  /** Whether the caller acts here (« Marquer comme lue », « Vérifier le compte »): not sales. */
  acts: boolean
}

async function mayRun(db: Database, rights: Rights) {
  const decision = await authorize(db, rights, 'retrocession.run', { kind: 'house' })
  return decision.allowed ? null : decision.status === 404 ? notFound() : forbidden()
}

/** The tab is read by sales too, with no button (D3 v180, state 8): `retrocession.read`. */
async function mayRead(db: Database, rights: Rights) {
  const decision = await authorize(db, rights, 'retrocession.read', { kind: 'house' })
  return decision.allowed ? null : decision.status === 404 ? notFound() : forbidden()
}

async function firmOf(db: Database, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const [firm] = await db
    .select({
      id: t.organisation.id,
      name: t.organisation.legalName,
      vatRegime: t.organisation.vatRegime,
    })
    .from(t.organisation)
    .where(and(eq(t.organisation.id, id), eq(t.organisation.kind, 'adviser_firm')))
  return firm ?? null
}

async function nameOf(db: Database, id: string | null) {
  if (!id) return null
  const [row] = await db
    .select({ name: t.appUser.displayName })
    .from(t.appUser)
    .where(eq(t.appUser.id, id))
  return row?.name ?? null
}

/** The signer's name and civility: a partner account has no person, the demo's heads carry it. */
async function signerOf(db: Database, id: string | null): Promise<Signer> {
  if (!id) return { name: null, civility: null }
  const [row] = await db
    .select({ name: t.appUser.displayName, civility: t.person.civility })
    .from(t.appUser)
    .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
    .where(eq(t.appUser.id, id))
  const said = row?.civility ?? ADVISER_CIVILITY.get(id)
  return { name: row?.name ?? null, civility: said === 'Mme' || said === 'M.' ? said : null }
}

const readingOf = async (
  db: Database,
  a: typeof t.qualityAttestation.$inferSelect,
): Promise<Reading | null> =>
  // A version replaced keeps its reading: « lue le 30/11/2026 par Sarah B. » (D3 v180, state 3).
  (a.status === 'read' || a.status === 'replaced') && a.reviewedAt
    ? { at: a.reviewedAt, name: await nameOf(db, a.reviewedBy) }
    : null

/** The joined list as sent, with each household's client file and the report of its review. */
async function householdsOf(
  db: Database,
  firmId: string,
  year: number,
  content: AttestationContent,
): Promise<AttestationHousehold[]> {
  const personIds = [...new Set(content.list.flatMap((h) => h.clients.map((c) => c.personId)))]
  const people = personIds.length
    ? await db
        .select({ id: t.person.id, firstNames: t.person.firstNames, lastName: t.person.lastName })
        .from(t.person)
        .where(inArray(t.person.id, personIds))
    : []
  const holders = personIds.length
    ? await db
        .select({ id: t.holder.id, personId: t.holder.personId })
        .from(t.holder)
        .where(and(inArray(t.holder.personId, personIds), eq(t.holder.type, 'person')))
    : []
  // A report attached to a client's review of the year, the firm's own file.
  const reports = personIds.length
    ? await db
        .select({
          personId: t.clientReview.personId,
          documentId: t.clientReview.reportDocumentId,
          reviewedOn: t.clientReview.reviewedOn,
        })
        .from(t.clientReview)
        .innerJoin(t.document, eq(t.document.id, t.clientReview.reportDocumentId))
        .where(
          and(
            eq(t.clientReview.adviserFirmId, firmId),
            eq(t.clientReview.year, year),
            inArray(t.clientReview.personId, personIds),
            isNotNull(t.clientReview.reportDocumentId),
            isNull(t.document.deletedAt),
          ),
        )
        .orderBy(desc(t.clientReview.reviewedOn))
    : []
  return content.list.map((h) => {
    const ids = h.clients.map((c) => c.personId)
    // The list says whether a report was joined when it was sent; the file is the review's own.
    const joined = h.lines.some((l) => l.report)
    return {
      ...h,
      holderId: holders.find((x) => x.personId === ids[0])?.id ?? null,
      people: ids.flatMap((personId) => {
        const p = people.find((x) => x.id === personId)
        return p ? [{ personId, firstNames: p.firstNames, lastName: p.lastName }] : []
      }),
      reportId: joined ? (reports.find((r) => ids.includes(r.personId))?.documentId ?? null) : null,
    }
  })
}

/** `GET /v1/backoffice/firms/{id}/remuneration`. */
export async function getFirmRemuneration(
  db: Database,
  rights: Rights,
  id: string,
  now: Date,
): Promise<Outcome<FirmRemuneration>> {
  const refused = await mayRead(db, rights)
  if (refused) return refused
  const firm = await firmOf(db, id)
  if (!firm) return notFound()
  const rows = await db
    .select({ id: t.retroStatement.id })
    .from(t.retroStatement)
    .where(eq(t.retroStatement.adviserFirmId, firm.id))
    .orderBy(desc(t.retroStatement.periodStart))
  const statements: StaffStatementRow[] = []
  for (const row of rows) {
    const view = await staffStatementOf(db, rights, row.id)
    if (!view.ok) return view
    const { groups: _lines, ...rest } = view.value
    // An account shows by its ends here: the whole one stays in « Vérifier le compte ».
    statements.push({ ...rest, billing: { ...rest.billing, iban: null } })
  }
  const today = parisDay(now)
  const holds = await statementHolds(
    db,
    firm.id,
    statements.map((s) => ({
      id: s.id,
      periodEnd: s.period.end,
      issuedOn: s.issuedOn,
      paid: s.status === 'paid',
    })),
    today,
  )
  // The first version received of each year: its receipt lifted the hold (the owner, 6 December).
  const received = new Map<number, string>()
  for (const v of await db
    .select({ year: t.qualityAttestation.year, at: t.qualityAttestation.signedAt })
    .from(t.qualityAttestation)
    .where(
      and(
        eq(t.qualityAttestation.adviserFirmId, firm.id),
        inArray(t.qualityAttestation.status, ['sent', 'read', 'replaced']),
      ),
    )
    .orderBy(t.qualityAttestation.version)) {
    if (v.at && !received.has(v.year)) received.set(v.year, parisDay(v.at))
  }
  const withHolds = statements.map((s) => {
    const own = holds.get(s.id) ?? []
    const on = received.get(Number(s.period.end.slice(0, 4)))
    const released =
      s.status !== 'paid' &&
      on &&
      on > s.issuedOn &&
      own.every((h) => h.code !== 'attestation_missing')
        ? on
        : null
    return { ...s, holds: own, released }
  })
  const days = withHolds.flatMap((s) => {
    const day = heldSince(s.issuedOn, s.holds)
    return day ? [day] : []
  })
  const year = Number(today.slice(0, 4))
  const paid = statements
    .filter((s) => s.status === 'paid' && s.paidOn?.startsWith(`${year}-`))
    .reduce((n, s) => n + s.amountBeforeTax, 0)
  const versions = await db
    .select()
    .from(t.qualityAttestation)
    .where(
      and(
        eq(t.qualityAttestation.adviserFirmId, firm.id),
        inArray(t.qualityAttestation.status, ['sent', 'read', 'replaced']),
      ),
    )
    .orderBy(desc(t.qualityAttestation.year), desc(t.qualityAttestation.version))
  const inForce = versions.filter((v) => v.status === 'sent' || v.status === 'read')
  // The attestation the latest statement waits for, even before it is sent (D3 v180, state 1).
  const shown = Math.max(
    inForce[0]?.year ?? 0,
    ...statements.slice(0, 1).map((s) => Number(s.period.end.slice(0, 4))),
  )
  const attYear = shown > 0 ? shown : null
  const last = inForce.find((v) => v.year === attYear)
  const before = inForce.find((v) => attYear !== null && v.year === attYear - 1)
  const replaced = last
    ? versions.find(
        (v) => v.year === last.year && v.status === 'replaced' && v.version === last.version - 1,
      )
    : undefined
  const billing = await billingOf(db, firm.id)
  if (!billing) return notFound()
  const acts = (await mayRun(db, rights)) === null
  return ok({
    firm: {
      id: firm.id,
      name: firm.name,
      vatRegime:
        firm.vatRegime === 'standard' || firm.vatRegime === 'franchise' ? firm.vatRegime : null,
    },
    statements: withHolds,
    held: days.length > 0 ? { count: days.length, since: days.sort()[0] as string } : null,
    paid: { year, amount: paid },
    year: attYear,
    attestation:
      last?.signedAt && last.content
        ? {
            id: last.id,
            year: last.year,
            version: last.version,
            status: last.status as 'sent' | 'read',
            signedAt: last.signedAt,
            signer: await signerOf(db, last.signedBy),
            read: await readingOf(db, last),
            services: last.services,
            correctionReason: last.correctionReason,
            replaced: replaced?.signedAt
              ? {
                  version: replaced.version,
                  signedAt: replaced.signedAt,
                  read: await readingOf(db, replaced),
                }
              : null,
            counts: {
              households: last.content.households,
              clients: last.content.clients,
              subscribers: last.content.subscribers,
              done: last.content.done,
              declined: last.content.declined,
              noAnswer: last.content.noAnswer,
            },
            list: await householdsOf(db, firm.id, last.year, last.content),
            spotChecks: await firmSpotChecks(db, firm.id, last.year, now),
          }
        : null,
    // One version stands per year: the year before, its version in force.
    previous: before?.signedAt
      ? {
          year: before.year,
          version: before.version,
          signedAt: before.signedAt,
          read: await readingOf(db, before),
        }
      : null,
    // The whole account only while it waits to be checked, for « Vérifier le compte »'s panel,
    // to who checks it.
    billing: acts && billing.state === 'to_check' ? billing : { ...billing, iban: null },
    acts,
  })
}

/**
 * `POST /v1/backoffice/firms/{id}/attestations/{year}/actions/read` `{ version }` (D3 v145
 * `BO-51-remuneration`, « Marquer comme lue »): the middle office read the version in force. It
 * records who and when, and changes nothing of the statements: the attestation's receipt lifted
 * their hold. 409 `wrong_status` `corrected` when the version read is no longer the one in force
 * (the firm sent a correction since), `read` once it is; 404 with no version sent.
 */
export async function markAttestationRead(
  db: Database,
  w: Writer,
  firmId: string,
  year: number,
  input: { version?: unknown },
): Promise<Outcome<{ readAt: Date }>> {
  const refused = await mayRun(db, w.rights)
  if (refused) return refused
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return notFound()
  const seen = input.version
  if (typeof seen !== 'number' || !Number.isInteger(seen) || seen < 1)
    return invalid({ version: 'required' })
  const firm = await firmOf(db, firmId)
  if (!firm) return notFound()
  return atomically(db, async (tx) => {
    const [current] = await tx
      .select()
      .from(t.qualityAttestation)
      .where(
        and(
          eq(t.qualityAttestation.adviserFirmId, firm.id),
          eq(t.qualityAttestation.year, year),
          inArray(t.qualityAttestation.status, ['sent', 'read']),
        ),
      )
      .for('update')
    // The register lock (`atomically`) orders this after any correction, which holds it too:
    // the row read is the version in force when this runs.
    if (!current) return notFound()
    if (current.version !== seen) return wrongStatus('corrected')
    if (current.status === 'read') return wrongStatus('read')
    await tx
      .update(t.qualityAttestation)
      .set({ status: 'read', reviewedBy: w.rights.userId, reviewedAt: w.now, updatedAt: w.now })
      .where(eq(t.qualityAttestation.id, current.id))
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firm.id,
      action: 'quality_attestation.read',
      before: { status: 'sent' },
      after: { status: 'read', year, version: current.version, attestationId: current.id },
      // The line is staff only, like BO-84's account lines; the firm head sees the day of the
      // reading on PAR-60 (« Lue par 1vest le … », D2), from `reviewedAt`.
      staffOnly: true,
    })
    return ok({ readAt: w.now })
  })
}

/**
 * `GET /v1/backoffice/firms/{id}/attestations/{year}/pdf` (« Ouvrir l'attestation 2025 »): the
 * version in force of a year, as the firm signed and downloads it (PAR-62). The retrocession staff.
 */
export async function staffAttestationPdf(
  db: Database,
  rights: Rights,
  firmId: string,
  year: number,
  locale: Locale,
  /** « Ouvrir la version 1 » (D3 v180, state 3): a version replaced since; the one in force else. */
  version?: number,
): Promise<Outcome<{ fileName: string; version: number; bytes: Uint8Array }>> {
  const refused = await mayRead(db, rights)
  if (refused) return refused
  if (!Number.isInteger(year)) return notFound()
  if (version !== undefined && (!Number.isInteger(version) || version < 1)) return notFound()
  const firm = await firmOf(db, firmId)
  if (!firm) return notFound()
  const versions = await db
    .select()
    .from(t.qualityAttestation)
    .where(
      and(eq(t.qualityAttestation.adviserFirmId, firm.id), eq(t.qualityAttestation.year, year)),
    )
  const row = versions.find((v) =>
    version === undefined
      ? v.status === 'sent' || v.status === 'read'
      : v.version === version && ['sent', 'read', 'replaced'].includes(v.status),
  )
  if (!row?.signedAt || !row.content) return notFound()
  const [org] = await db.select().from(t.organisation).where(eq(t.organisation.id, firm.id))
  if (!org) return notFound()
  const [user] = await db
    .select({ name: t.appUser.displayName, email: t.appUser.email })
    .from(t.appUser)
    .where(eq(t.appUser.id, row.signedBy ?? ''))
  const profile = (await listProfiles(db, 'partner')).find((p) => p.userId === row.signedBy)
  const replaced = versions.find((v) => v.version === row.version - 1)
  const facts = {
    firm: firmPartyOf(org),
    number: attestationNumber(org.legalName, year),
    year,
    version: row.version,
    signed: { at: row.signedAt.toISOString(), to: maskAddress(user?.email ?? '', 5) },
    signedBy: user?.name ?? '',
    gender: profile?.civility === 'Mme' ? ('f' as const) : ('m' as const),
    services: row.services,
    correction:
      row.correctionReason && replaced?.signedAt
        ? {
            reason: row.correctionReason,
            replaces: replaced.version,
            replacesOn: parisDay(replaced.signedAt),
          }
        : null,
    content: row.content,
    locale,
  }
  // « 1 page »: the joined list is counted from its own rendering, as the firm's copy.
  const listPages = (await renderPdf(attestationDocument({ ...facts, part: 'list' }))).pages
  const { bytes } = await renderPdf(attestationDocument({ ...facts, part: 'all', listPages }))
  return ok({ fileName: attestationFileName(year, 'all', locale), version: row.version, bytes })
}
