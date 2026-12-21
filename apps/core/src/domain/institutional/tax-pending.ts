import { and, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { loadGraph } from '../ownership/graph'
import { SHARE_TYPES } from '../ownership/rules'
import type { Tx } from '../write'
import { accountsOf } from './entity-identity-rules'
import { entityPersons, personsOnFile } from './entity-persons'
import {
  type ControllingSource,
  confirmationHolds,
  confirmedOf,
  proposeStatus,
  questionsOf,
  registerCountryOf,
  residencesOf,
  statusOf,
  type TaxAnswers,
  taxAnswersOf,
  taxFingerprint,
  taxMissingOf,
} from './entity-tax-rules'
import { TEAM_OPEN } from './entity-update'
import { SECTION_SENT } from './identity-pending'

/**
 * INV-65's state, read by its section (`entity-tax.ts`) and by INV-61's file (`entity-file.ts`)
 * without importing either: the answers, the proposal, the status, the persons who control the
 * entity, the legal representatives, and the form as it stands.
 */

/** What a signature row of the form says it signed (`app.signature.subject`), and its item. */
export const TAX_SUBJECT = 'tax_self_certification'
/** The lines that change what the form says, beside `file.block_saved`. */
export const TAX_STATUS_CONFIRMED = 'entity_file.tax_status_confirmed'
export const TAX_FORM_SIGNED = 'entity_file.tax_form_signed'

/** A legal representative of the entity, who may sign the form (v46 3 a-c). */
export type TaxRepresentative = {
  personId: string
  name: string
  /** The office its identity block gives (`president`, `chief_executive`). */
  office: string | null
  /** The reader herself. */
  you: boolean
  /** Whether she has an account that reads the entity's file, to receive the form. */
  reachable: boolean
  /**
   * Her powers on the entity as 1vest holds them (#1152, D1 (suite) v51 1): `validated` (a
   * signing link validated, still current), `to_correct` (refused, none other pending), else
   * `in_review`. Only the invitation of a representative with no access waits on it (1 a).
   */
  powers: 'in_review' | 'validated' | 'to_correct'
  /**
   * The address on file for one with no access (BO-34 rule 2: invited at her own address), which
   * the invitation's field shows; null when she has access, or none is known.
   */
  email: string | null
}

export type Block = typeof t.fileBlock.$inferSelect

export async function block(db: Database | Tx, fileId: string, kind: 'identity' | 'tax_residence') {
  const [row] = await db
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, kind),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  return row ?? null
}

export const dataOf = (b: Block | null) => (b?.data as Record<string, unknown> | undefined) ?? {}
export const nameOf = (p: { firstNames: string; lastName: string }) =>
  `${p.firstNames} ${p.lastName}`.trim()

/**
 * The form as sent: to whom, when, by whom, and what it said; for a signer with no access, the
 * invitation sent with it (#1152).
 */
export type SentForm = {
  signerId: string
  at: string
  by: string
  fingerprint: string
  invitationId?: string
}
export const sentOf = (data: Record<string, unknown>): SentForm | null => {
  const f = data.form as SentForm | undefined
  return f && typeof f.signerId === 'string' && typeof f.fingerprint === 'string' ? f : null
}

/**
 * The persons who control the entity, from « Détention et contrôle »: a link still proposed (or no
 * link validated) leaves the graph not validated; an entity of the chain whose holders are not
 * declared leaves the calculation incomplete; else the beneficial owners the validated graph gives,
 * or its legal representatives when nobody holds more than 25 % (v46 1 c).
 */
export async function controllingOf(
  db: Database | Tx,
  holderId: string,
  fileId: string,
  now: Date,
): Promise<ControllingSource> {
  const { organisationId, persons } = await entityPersons(db, holderId, now)
  if (!organisationId) return { state: 'graph_pending' }
  const graph = await loadGraph(db, organisationId, now)
  const shares = graph.links.filter((l) => (SHARE_TYPES as readonly string[]).includes(l.type))
  if (shares.some((l) => l.status === 'proposed') || !shares.some((l) => l.status === 'validated'))
    return { state: 'graph_pending' }
  // Each entity reached up the chain must have holders of its own.
  const into = new Set(
    shares.filter((l) => l.status === 'validated').map((l) => l.toOrganisationId),
  )
  const reached = shares.filter((l) => l.status === 'validated' && l.fromOrganisationId)
  if (reached.some((l) => !into.has(l.fromOrganisationId as string)))
    return { state: 'calculation_incomplete' }
  const owners = persons.filter((p) => p.owner && !p.owner.proposed)
  if (owners.length === 0) return { state: 'calculation_incomplete' }
  const cards = await personsOnFile(
    db,
    fileId,
    owners.map((p) => p.personId),
  )
  return {
    state: 'list',
    persons: owners.flatMap((p) => {
      const card = cards.get(p.personId)
      if (!card || !p.owner) return []
      return [
        {
          personId: p.personId,
          name: nameOf(card),
          shareBp: p.owner.shareBp,
          basis: p.owner.basis,
          country: card.address?.country ?? null,
        },
      ]
    }),
  }
}

/** The legal representatives, with whether each has an account to receive the form. */
async function representativesOf(
  db: Database | Tx,
  holderId: string,
  fileId: string,
  userId: string,
  now: Date,
): Promise<TaxRepresentative[]> {
  const { persons } = await entityPersons(db, holderId, now)
  const reps = persons.filter((p) => p.representative)
  if (reps.length === 0) return []
  const ids = reps.map((p) => p.personId)
  const cards = await personsOnFile(db, fileId, ids)
  const users = await db
    .select({ id: t.appUser.id, personId: t.appUser.personId })
    .from(t.appUser)
    .where(inArray(t.appUser.personId, ids))
  const [me] = await db
    .select({ personId: t.appUser.personId })
    .from(t.appUser)
    .where(eq(t.appUser.id, userId))
  const links = await db
    .select({
      personId: t.relationship.fromPersonId,
      status: t.relationship.status,
      validatedBy: t.relationship.validatedBy,
    })
    .from(t.relationship)
    .innerJoin(t.holder, eq(t.holder.organisationId, t.relationship.toOrganisationId))
    .where(
      and(
        eq(t.holder.id, holderId),
        inArray(t.relationship.fromPersonId, ids),
        inArray(t.relationship.type, ['authorised_signatory', 'legal_representative']),
        isNull(t.relationship.removedAt),
        or(
          isNull(t.relationship.endsOn),
          sql`${t.relationship.endsOn} >= ${now.toISOString().slice(0, 10)}`,
        ),
      ),
    )
  // As `signatoryRefusal` reads them: validated by someone; refused only when nothing is pending.
  const powersOf = (personId: string): TaxRepresentative['powers'] => {
    const own = links.filter((l) => l.personId === personId)
    if (own.some((l) => l.status === 'validated' && l.validatedBy)) return 'validated'
    // A refusal of compliance's (`rejected`, or `to_correct` on a link the team declared, INV-63)
    // stands while nothing else is pending.
    if (
      own.some((l) => l.status === 'rejected' || l.status === 'to_correct') &&
      !own.some((l) => l.status === 'proposed' || l.status === 'declared')
    )
      return 'to_correct'
    return 'in_review'
  }
  const addresses = new Map(
    (
      await db
        .select({ id: t.person.id, email: t.person.email })
        .from(t.person)
        .where(inArray(t.person.id, ids))
    ).map((p) => [p.id, p.email]),
  )
  const reachable = new Set<string>()
  for (const u of users) {
    if (!u.personId) continue
    // Her account reads the entity's file (a member of its group or of the entity).
    const reads = await authorizeUser(db, u.id, fileId, now)
    if (reads) reachable.add(u.personId)
  }
  return reps
    .flatMap((p) => {
      const card = cards.get(p.personId)
      return card
        ? [
            {
              personId: p.personId,
              name: nameOf(card),
              office: p.office,
              you: me?.personId === p.personId,
              reachable: reachable.has(p.personId),
              powers: powersOf(p.personId),
              email: reachable.has(p.personId) ? null : (addresses.get(p.personId) ?? null),
            },
          ]
        : []
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
}

/** Whether an account (not the caller's) holds a live grant on the file's entity or its group. */
async function authorizeUser(db: Database | Tx, userId: string, fileId: string, now: Date) {
  const [row] = await db
    .select({ id: t.accessGrant.id })
    .from(t.accessGrant)
    .innerJoin(t.investorFile, eq(t.investorFile.id, fileId))
    .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
    .where(
      and(
        eq(t.accessGrant.userId, userId),
        isNull(t.accessGrant.revokedAt),
        or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
        sql`(${t.accessGrant.holderId} = ${t.holder.id} OR ${t.accessGrant.clientGroupId} = ${t.holder.clientGroupId})`,
      ),
    )
    .limit(1)
  return Boolean(row)
}

/** The signer: the only legal representative, or the one chosen while she keeps the role. */
const signerOf = (reps: TaxRepresentative[], answers: TaxAnswers) =>
  reps.length === 1
    ? (reps[0] ?? null)
    : (reps.find((r) => r.personId === answers.signerId) ?? null)

/**
 * Whether the tax form's send standing on the entity's current file is the one that issued this
 * invitation (#1152): a send cancelled, replaced or made stale from outside the section takes its
 * link with it, whichever writer did it.
 */
export async function taxSendStands(
  db: Database | Tx,
  holderId: string,
  invitationId: string,
  inviterId: string,
  now: Date,
) {
  const [file] = await db
    .select({ id: t.investorFile.id, holderId: t.investorFile.holderId })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) return false
  const s = await stateOf(db, file, inviterId, now)
  return s.sentNow && s.sent?.invitationId === invitationId
}

/** Everything the section's read and its gestures compute from the blocks, in one place. */
export async function stateOf(
  db: Database | Tx,
  file: { id: string; holderId: string },
  userId: string,
  now: Date,
) {
  const tax = await block(db, file.id, 'tax_residence')
  const identity = await block(db, file.id, 'identity')
  const data = dataOf(tax)
  const id = dataOf(identity)
  const answers = taxAnswersOf(data)
  const country = registerCountryOf(id, data)
  const siren =
    country === 'FR' && typeof id.registrationNumber === 'string'
      ? id.registrationNumber.replace(/\s/g, '')
      : null
  const [accountsItem] = await db
    .select({ id: t.requirement.id })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, file.id),
        eq(t.requirement.kind, 'annual_accounts'),
        isNotNull(t.requirement.documentId),
        inArray(t.requirement.status, ['received', 'in_review', 'accepted']),
      ),
    )
    .limit(1)
  const activity = typeof id.activityCode === 'string' ? id.activityCode : null
  // The register's accounts (the seed's) are filed with the register's facts.
  const accounts = accountsOf(id)
  const proposal = proposeStatus({
    activityCode: activity,
    accountsFiled: Boolean(accountsItem) || accounts !== null,
    accountsYear: accounts?.year ?? null,
    investmentIncome: accounts?.investmentIncome ?? null,
    investmentAssets: accounts?.investmentAssets ?? null,
  })
  const questions = questionsOf(answers, proposal)
  const taxStatus = statusOf(questions)
  const confirmedRaw = confirmedOf(data)
  const holds = confirmationHolds(confirmedRaw, questions, answers.giin)
  const controlling = await controllingOf(db, file.holderId, file.id, now)
  // The register's SIREN stands for the first row's number until one is typed.
  const withRegister: TaxAnswers = {
    ...answers,
    residences: residencesOf(answers, country).map((r, i) =>
      i === 0 && !r.tin && !r.noTin && siren ? { ...r, tin: siren } : r,
    ),
  }
  const missing = taxMissingOf({
    answers: withRegister,
    registerCountry: country,
    proposal,
    confirmed: confirmedRaw,
    controlling,
  })
  const representatives = await representativesOf(db, file.holderId, file.id, userId, now)
  const signer = signerOf(representatives, answers)
  const fingerprint = taxFingerprint(withRegister, holds ? taxStatus : null, controlling)
  const [signature] = await db
    .select({
      at: t.signature.signedAt,
      fingerprint: t.signature.documentFingerprint,
      method: t.signature.method,
      personId: t.signature.signatoryPersonId,
    })
    .from(t.signature)
    .where(and(eq(t.signature.investorFileId, file.id), eq(t.signature.subject, TAX_SUBJECT)))
    .orderBy(desc(t.signature.signedAt))
    .limit(1)
  const sent = sentOf(data)
  // The signed form is the item's piece while it holds: an item asked again (an answer changed
  // after the signature) wants a new signature, even if the answers come back as they were.
  const [item] = await db
    .select({ status: t.requirement.status })
    .from(t.requirement)
    .where(and(eq(t.requirement.investorFileId, file.id), eq(t.requirement.kind, TAX_SUBJECT)))
    .orderBy(desc(t.requirement.createdAt))
    .limit(1)
  const filed = item !== undefined && ['received', 'in_review', 'accepted'].includes(item.status)
  return {
    tax,
    data,
    answers,
    country,
    siren,
    proposal,
    questions,
    taxStatus,
    confirmedRaw: holds ? confirmedRaw : null,
    controlling,
    missing,
    representatives,
    signer,
    fingerprint,
    signature: signature ?? null,
    signedNow: filed && signature?.fingerprint === fingerprint && missing.length === 0,
    /** The item's status: 1vest's waiver (« Non applicable ») settles the section. */
    itemStatus: item?.status ?? null,
    sentNow:
      sent !== null &&
      sent.fingerprint === fingerprint &&
      signer !== null &&
      sent.signerId === signer.personId &&
      missing.length === 0 &&
      // A send is used up by the signature that answers it.
      !(signature && signature.at.getTime() >= new Date(sent.at).getTime()),
    sent,
  }
}

/**
 * Where INV-65 stands for the file, as `identityPending` for INV-62: an answer owed, or the form
 * not signed as the answers stand, holds the section open and the file a draft; answers saved since
 * the section was last sent are carried by the next send. Only while the team may still answer.
 */
export async function taxPending(
  db: Database | Tx,
  file: { id: string; holderId: string; status: string },
  now: Date,
): Promise<{ owed: boolean; unsent: boolean }> {
  const none = { owed: false, unsent: false }
  if (!TEAM_OPEN.includes(file.status)) return none
  const [order] = await db
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(
      and(eq(t.subscription.holderId, file.holderId), eq(t.subscription.channel, 'institutional')),
    )
    .limit(1)
  if (!order) return none
  const tax = await block(db, file.id, 'tax_residence')
  // A form provided otherwise (the seed's, on paper), nothing typed since: its item says it.
  if (!tax || !('answers' in dataOf(tax))) {
    const [item] = await db
      .select({ status: t.requirement.status })
      .from(t.requirement)
      .where(and(eq(t.requirement.investorFileId, file.id), eq(t.requirement.kind, TAX_SUBJECT)))
      .orderBy(desc(t.requirement.createdAt))
      .limit(1)
    if (!item || !['requested', 'rejected'].includes(item.status)) return none
  }
  const s = await stateOf(db, file, '00000000-0000-0000-0000-000000000000', now)
  // An item 1vest waived owes nothing: a new signature could not settle it (it skips a waived
  // item), so the gate would hold the file for good. Nor one in 1vest's review or accepted: its
  // signed form is 1vest's to judge, and the section takes no change meanwhile, so a change
  // from elsewhere (a link validated, a person's card) must not hold the file it cannot reopen.
  if (s.itemStatus === 'waived' || s.itemStatus === 'in_review' || s.itemStatus === 'accepted')
    return none
  const owed = s.missing.length > 0 || !s.signedNow
  const [sent] = await db
    .select({ seq: t.timelineEvent.seq })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.holderId, file.holderId),
        eq(t.timelineEvent.action, SECTION_SENT),
        sql`${t.timelineEvent.after}->>'section' = 'tax'`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  if (!sent) return { owed, unsent: true }
  const [saved] = await db
    .select({ seq: t.timelineEvent.seq })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectId, file.id),
        sql`${t.timelineEvent.action} IN ('file.block_saved', ${TAX_STATUS_CONFIRMED}, ${TAX_FORM_SIGNED})`,
        sql`coalesce(${t.timelineEvent.after}->>'kind', 'tax_residence') = 'tax_residence'`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  return { owed, unsent: Boolean(saved && saved.seq > sent.seq) }
}
