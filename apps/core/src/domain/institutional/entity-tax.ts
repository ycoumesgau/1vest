import { createHash, randomUUID } from 'node:crypto'
import { t as text } from '@1vest/i18n'
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { digest, newCode, seal } from '../auth/secrets'
import { normaliseEmail, personaOf } from '../auth/signIn'
import { createContactRequest } from '../contact/service'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Storage } from '../documents/storage'
import { saveBlock, sourceOf } from '../files/blocks'
import { type InvitationConfig, inviteTaxSigner, withdrawInvitation } from '../invitations/service'
import { demoAlias } from '../outbox/mailbox'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  Refused,
  tooMany,
  wrongStatus,
} from '../outcome'
import {
  CODE_VALID_MINUTES,
  CODES_PER_ORDER_PER_HOUR,
  type Confirmation,
  checkConfirmation,
  consumeConfirmation,
  maskAddress,
  spendCodes,
} from '../signing/service'
import { notify, record, type Tx, type Writer } from '../write'
import {
  currentFile,
  type EntityFileSection,
  type FileOf,
  getEntityFile,
  orderOf,
  reach,
} from './entity-file'
import { renderTaxForm } from './entity-tax-form'
import {
  type Confirmed,
  type ControllingSource,
  confirmedOf,
  type Question,
  type Residence,
  residencesOf,
  type StatusProposal,
  type TaxAnswers,
  type TaxMissing,
  type TaxStatus,
  type YesNo,
} from './entity-tax-rules'
import { COMPANY_REVIEW_GATE, firmCompanySent } from './firm-company'
import {
  block,
  dataOf,
  nameOf,
  type SentForm,
  stateOf,
  TAX_FORM_SIGNED,
  TAX_STATUS_CONFIRMED,
  TAX_SUBJECT,
  type TaxRepresentative,
} from './tax-pending'

export {
  TAX_FORM_SIGNED,
  TAX_STATUS_CONFIRMED,
  type TaxRepresentative,
  taxPending,
} from './tax-pending'

import { TEAM_OPEN } from './entity-update'

/**
 * INV-65 « Auto-certification fiscale » (investor PRD 10, D1 v269 `Fiscalite`, (suite) v29, v31
 * and v46): a section of INV-61's file. Where the entity pays tax and its number there, whether it
 * is American, the three questions that lead to its status under CRS and FATCA, the persons who
 * control a passive entity, and the one form a legal representative signs, by code or Face ID.
 * The answers are saved as typed (`files/blocks.ts`, the `tax_residence` block's `answers`).
 */

/** The item the signed form files (`files/requirements.ts`, every entity). */
export const TAX_ITEM = 'tax_self_certification'
/** What a signature row of the form says it signed (`app.signature.subject`). */
export { TAX_SUBJECT }

/** The act a code of the form is sealed for: never an INV-48 confirmation's (`signature`). */
const TAX_ACT = 'entity_tax'
export const TAX_STATUS_REOPENED = 'entity_file.tax_status_reopened'
export const TAX_FORM_SENT = 'entity_file.tax_form_sent'
export const TAX_FORM_CANCELLED = 'entity_file.tax_form_cancelled'
export const TAX_FORM_REOPENED = 'entity_file.tax_form_reopened'
/** « Demander un rappel »'s fixed message, in either language: how its request is found again. */
const CALLBACK_MESSAGES = [
  text('inv.et.callback.message', 'fr'),
  text('inv.et.callback.message', 'en'),
]

export type TaxFormView = {
  /** `to_sign` until sent; `sent` while it waits; `signed` once signed as it stands. */
  state: 'to_sign' | 'sent' | 'signed'
  /** The legal representatives (0, 1 or several: the portal never picks one). */
  representatives: TaxRepresentative[]
  /** Who signs: the only one, or the one chosen while she keeps the role; else null. */
  signer: TaxRepresentative | null
  /** « Envoyé à Hugues Montclar le 13/12/2026 à 16:05 » by whom. */
  sent: { at: Date; by: { name: string; you: boolean } } | null
  /** « Signé par Hugues Montclar le 14/12/2026 à 09:12, par code. » */
  signed: {
    at: Date
    name: string
    method: 'email_code' | 'face_id'
    documentId: string | null
  } | null
  /** A form signed before an answer changed (« il est à signer de nouveau »). */
  resign: boolean
  /** That form's signature, no longer valid: when it was given ((suite) v50 3 b). */
  /** The signature an answer changed since voided, and when it changed ((suite) v50 3 b). */
  previous: { at: Date; changedAt: Date | null } | null
  /**
   * The demo mailbox's alias for a signer to invite with no address on file (D1 (suite) v54 1 b):
   * « Utiliser boite.demo+a.montclar@… » writes it in the field once `core` refused an address
   * outside the mailbox; null otherwise, or with no mailbox set.
   */
  demoAddress: string | null
  /**
   * The invitation sent with the form to a signer with no access (#1152, D1 (suite) v51 3): to
   * whom, when, until when its link works, when it was first opened; `expired` once past its
   * 14 days unopened (3 b, « Renvoyer l'invitation »).
   */
  invitation: {
    email: string
    at: Date
    expiresAt: Date
    openedAt: Date | null
    expired: boolean
  } | null
}

export type EntityTax = {
  subscriptionId: string | null
  fileId: string
  status: (typeof t.investorFileStatus.enumValues)[number]
  /** When the answers were last saved (« Enregistré à 15:44 »). */
  savedAt: Date | null
  answeredBy: { name: string; you: boolean } | null
  answers: TaxAnswers
  /** The register's country (row one, read only) and its SIREN, the number France gives. */
  register: { country: string | null; tin: string | null }
  /** The rows as they stand: the register's first, its number typed or the register's. */
  residences: (Residence & { tinFrom: 'register' | 'typed' | null })[]
  questions: Record<Question, YesNo | null>
  proposal: StatusProposal
  /** The status the questions lead to, proposed until confirmed. */
  taxStatus: TaxStatus | null
  confirmed: { at: Date; by: { name: string; you: boolean } } | null
  controlling: ControllingSource
  missing: TaxMissing[]
  /** « Demande de rappel envoyée le 13/12/2026 », for an American entity. */
  callback: { at: Date } | null
  form: TaxFormView
  section: EntityFileSection
  can: {
    /** Change the answers: a member who may fill, the file open to the team. */
    fill: boolean
    /**
     * And the section not accepted by 1vest: « Modifier » offered, also while in its review
     * ((suite) v50 3 a); an answer changed then suspends that review.
     */
    edit: boolean
    confirm: boolean
    send: boolean
    cancel: boolean
    /** « Renvoyer l'invitation »: sent with an invitation past its 14 days, never opened. */
    resend: boolean
    /** The signer herself, the form sent to her as it stands. */
    sign: boolean
    callback: boolean
  }
}

async function userName(db: Database | Tx, id: string | null | undefined) {
  if (!id) return null
  const [u] = await db
    .select({ name: t.appUser.displayName })
    .from(t.appUser)
    .where(eq(t.appUser.id, id))
  return u?.name ?? null
}

/** `GET /v1/investor/subscriptions/{id}/entity-file/tax`: INV-65 as its reader may act. */
export async function getEntityTax(
  db: Database,
  rights: Rights,
  of: FileOf,
  now = new Date(),
  mailbox = '',
): Promise<Outcome<EntityTax>> {
  const read = await getEntityFile(db, rights, of, now)
  if (!read.ok) return read
  const fileRead = read.value
  const section = fileRead.sections.find((s) => s.key === 'tax')
  if (!fileRead.fileId || !fileRead.status || !section) return notFound()
  const file = { id: fileRead.fileId, holderId: fileRead.holderId }
  const s = await stateOf(db, file, rights.userId, now)
  const typed = s.tax && s.tax.source !== 'registry' && 'answers' in s.data && s.tax.enteredBy
  const author = typed ? await userName(db, s.tax?.enteredBy) : null
  const confirmedBy = s.confirmedRaw ? await userName(db, s.confirmedRaw.by) : null
  const sentBy = s.sentNow && s.sent ? await userName(db, s.sent.by) : null
  const signedName =
    s.signature?.personId && s.signature
      ? (s.representatives.find((r) => r.personId === s.signature?.personId)?.name ??
        (await personName(db, s.signature.personId)))
      : null
  const [item] = await db
    .select({ documentId: t.requirement.documentId })
    .from(t.requirement)
    .where(and(eq(t.requirement.investorFileId, file.id), eq(t.requirement.kind, TAX_ITEM)))
    .orderBy(desc(t.requirement.createdAt))
    .limit(1)
  const [callback] = await db
    .select({ at: t.contactRequest.createdAt })
    .from(t.contactRequest)
    .where(
      and(
        eq(t.contactRequest.holderId, file.holderId),
        eq(t.contactRequest.subject, 'entity_file'),
        inArray(t.contactRequest.message, CALLBACK_MESSAGES),
      ),
    )
    .orderBy(desc(t.contactRequest.createdAt))
    .limit(1)
  const open = TEAM_OPEN.includes(fileRead.status)
  const fill = fileRead.canFill && open
  // Accepted by 1vest, the section's answers are read, not changed (`saveEntityTax`); in its
  // review, « Modifier » is offered ((suite) v50 3 a).
  const edit = fill && s.itemStatus !== 'accepted'
  const invitation = s.sentNow ? await invitationOf(db, s.sent?.invitationId) : null
  const voided = !s.signedNow && s.signature ? s.signature : null
  const [reopened] = voided
    ? await db
        .select({ at: t.timelineEvent.occurredAt })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectType, 'investor_file'),
            eq(t.timelineEvent.subjectId, file.id),
            eq(t.timelineEvent.action, TAX_FORM_REOPENED),
          ),
        )
        .orderBy(desc(t.timelineEvent.occurredAt))
        .limit(1)
    : []
  const formState: TaxFormView['state'] = s.signedNow ? 'signed' : s.sentNow ? 'sent' : 'to_sign'
  const us = s.answers.us === 'yes'
  return ok({
    subscriptionId: orderOf(of),
    fileId: file.id,
    status: fileRead.status,
    savedAt: typed ? (s.tax?.createdAt ?? null) : null,
    answeredBy: typed && author ? { name: author, you: s.tax?.enteredBy === rights.userId } : null,
    answers: s.answers,
    register: { country: s.country, tin: s.siren },
    residences: residencesOf(s.answers, s.country).map((r, i) =>
      i === 0 && !r.tin && !r.noTin && s.siren
        ? { ...r, tin: s.siren, tinFrom: 'register' as const }
        : { ...r, tinFrom: r.tin ? ('typed' as const) : null },
    ),
    questions: s.questions,
    proposal: s.proposal,
    taxStatus: s.taxStatus,
    confirmed:
      s.confirmedRaw && confirmedBy
        ? {
            at: new Date(s.confirmedRaw.at),
            by: { name: confirmedBy, you: s.confirmedRaw.by === rights.userId },
          }
        : null,
    controlling: s.controlling,
    missing: s.missing,
    callback: callback ? { at: callback.at } : null,
    form: {
      state: formState,
      representatives: s.representatives,
      signer: s.signer,
      sent:
        s.sentNow && s.sent && sentBy
          ? { at: new Date(s.sent.at), by: { name: sentBy, you: s.sent.by === rights.userId } }
          : null,
      signed:
        s.signedNow && s.signature && signedName
          ? {
              at: s.signature.at,
              name: signedName,
              method: s.signature.method === 'face_id' ? 'face_id' : 'email_code',
              documentId: item?.documentId ?? null,
            }
          : null,
      resign: !s.signedNow && s.signature !== null,
      demoAddress:
        s.signer && !s.signer.reachable && !s.signer.email
          ? demoAlias(s.signer.name, mailbox)
          : null,
      previous: voided
        ? { at: voided.at, changedAt: reopened && reopened.at >= voided.at ? reopened.at : null }
        : null,
      invitation:
        invitation && !invitation.revokedAt
          ? {
              email: invitation.email,
              at: invitation.createdAt,
              expiresAt: invitation.expiresAt,
              openedAt: invitation.acceptedAt,
              expired: !invitation.acceptedAt && invitation.expiresAt <= now,
            }
          : null,
    },
    section,
    can: {
      fill,
      edit,
      confirm:
        edit &&
        !us &&
        s.taxStatus !== null &&
        !s.confirmedRaw &&
        !s.missing.some((m) => m.key === 'giin' || m.key === 'giin_invalid'),
      // To a signer with access, or with none once 1vest validated her powers (v51 2).
      send:
        edit &&
        s.itemStatus !== 'in_review' &&
        !us &&
        s.missing.length === 0 &&
        s.signer !== null &&
        (s.signer.reachable || s.signer.powers === 'validated') &&
        formState === 'to_sign',
      cancel: edit && s.itemStatus !== 'in_review' && formState === 'sent',
      resend:
        edit &&
        s.itemStatus !== 'in_review' &&
        formState === 'sent' &&
        invitation !== null &&
        !invitation.revokedAt &&
        !invitation.acceptedAt &&
        invitation.expiresAt <= now,
      sign: open && formState === 'sent' && s.signer?.you === true,
      callback: fill && us && !callback,
    },
  })
}

async function personName(db: Database | Tx, personId: string) {
  const [p] = await db
    .select({ firstNames: t.person.firstNames, lastName: t.person.lastName })
    .from(t.person)
    .where(eq(t.person.id, personId))
  return p ? nameOf(p) : null
}

/** The caller's file of the order, with `file.fill` asked: the section's gestures start here. */
async function filling(db: Database, w: Writer, of: FileOf) {
  const reached = await reach(db, w.rights, of)
  if (!reached.ok) return reached
  const known = await currentFile(db, reached.value.holderId)
  if (!known) return notFound()
  const fill = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: known.id })
  if (!fill.allowed) return forbidden()
  return ok({ file: known, holderId: reached.value.holderId })
}

/** The file locked, still current and open to the team, or the refusal. */
async function locked(tx: Tx, fileId: string) {
  const [file] = await tx
    .select()
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
    .for('update')
  if (file?.isCurrent !== 'yes') throw new Refused(notFound())
  if (!TEAM_OPEN.includes(file.status)) throw new Refused(wrongStatus(file.status))
  return file
}

/** A new version of the tax block carrying `change`, as `saveBlock` writes one (pending review). */
async function writeTax(
  tx: Tx,
  w: Writer,
  file: { id: string; holderId: string },
  change: (data: Record<string, unknown>) => Record<string, unknown>,
) {
  const current = await block(tx, file.id, 'tax_residence')
  if (current) {
    await tx.update(t.fileBlock).set({ supersededAt: w.now }).where(eq(t.fileBlock.id, current.id))
  }
  const [row] = await tx
    .insert(t.fileBlock)
    .values({
      investorFileId: file.id,
      kind: 'tax_residence',
      version: (current?.version ?? 0) + 1,
      data: change(dataOf(current)),
      validUntil: current?.validUntil ?? null,
      status: 'pending_validation',
      // An adviser's answers are entered on the client's behalf (#1245), the team's its own.
      source: current?.source === 'registry' || !current ? sourceOf(w) : current.source,
      // The answers keep their author; who confirmed or sent is on the line.
      enteredBy: current?.enteredBy ?? w.rights.userId,
      confirmedByHolderAt: current?.confirmedByHolderAt ?? null,
      createdAt: w.now,
    })
    .returning({ version: t.fileBlock.version })
  return row?.version ?? 0
}

/**
 * `POST …/entity-file/tax/status`: « Confirmer ce statut ». The status the three answers lead to
 * (a financial institution's with a valid GIIN), confirmed by a member who may fill; the keys
 * INV-68's summary reads follow it. `DELETE`: « Modifier les réponses », proposed again.
 */
export async function confirmTaxStatus(
  db: Database,
  w: Writer,
  of: FileOf,
  confirm: boolean,
): Promise<Outcome<EntityTax>> {
  const found = await filling(db, w, of)
  if (!found.ok) return found
  const { file: known } = found.value
  const done = await atomically(db, async (tx) => {
    const file = await locked(tx, known.id)
    const s = await stateOf(tx, file, w.rights.userId, w.now)
    if (s.itemStatus === 'accepted') return wrongStatus(s.itemStatus)
    if (s.answers.us === 'yes') return invalid({ us: 'us_entity' })
    if (!confirm) {
      if (!confirmedOf(s.data)) return ok(null)
      // The status the confirmation wrote goes with it (INV-68's summary reads `crs`).
      const version = await writeTax(
        tx,
        w,
        file,
        ({ confirmed: _, crs: _c, fatca: _f, ...rest }) => rest,
      )
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: file.id,
        holderId: file.holderId,
        action: TAX_STATUS_REOPENED,
        after: { kind: 'tax_residence', version },
      })
      await settleForm(tx, w, file)
      return ok(null)
    }
    if (!s.taxStatus) return invalid({ status: 'questions_missing' })
    if (s.missing.some((m) => m.key === 'giin' || m.key === 'giin_invalid'))
      return invalid({ giin: 'invalid' })
    if (s.confirmedRaw) return ok(null)
    const confirmed: Confirmed = {
      status: s.taxStatus,
      questions: s.questions,
      giin: s.questions.financialInstitution === 'yes' ? (s.answers.giin ?? null) : null,
      at: w.now.toISOString(),
      by: w.rights.userId,
    }
    const version = await writeTax(tx, w, file, (data) => ({
      ...data,
      confirmed,
      country: s.country,
      crs: s.taxStatus,
      fatca: 'non_us_entity',
    }))
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: TAX_STATUS_CONFIRMED,
      after: { kind: 'tax_residence', version, status: s.taxStatus },
    })
    await settleForm(tx, w, file)
    return ok(null)
  })
  if (!done.ok) return done
  return getEntityTax(db, w.rights, of, w.now)
}

/**
 * `POST …/entity-file/tax/form`: « Envoyer à Hugues Montclar pour signature ». Every answer given
 * and the status confirmed, to the legal representative who signs, who must have an account that
 * reads the entity; she is told (N14), with no answer in the message (foundations 12). `DELETE`:
 * « Annuler l'envoi ».
 */
export async function sendTaxForm(
  db: Database,
  w: Writer,
  of: FileOf,
  send: boolean,
  /**
   * #1152: for a signer with no access, the address her invitation goes to (« Adresse e-mail
   * d'Aurélie Montclar »), and what the invitation needs.
   */
  invite?: { email?: unknown; config: InvitationConfig },
): Promise<Outcome<EntityTax>> {
  const found = await filling(db, w, of)
  if (!found.ok) return found
  const { file: known } = found.value
  const done = await atomically(db, async (tx) => {
    const file = await locked(tx, known.id)
    const s = await stateOf(tx, file, w.rights.userId, w.now)
    // Sent for review, the section is 1vest's: its form is neither sent nor withdrawn.
    if (s.itemStatus === 'in_review' || s.itemStatus === 'accepted')
      return wrongStatus(s.itemStatus)
    if (!send) {
      if (!s.sentNow) {
        // A send made stale from outside the section (another block's change): its link goes too.
        if (s.sent?.invitationId) await withdrawInvitation(tx, w, s.sent.invitationId, 'stale')
        return ok(null)
      }
      const version = await writeTax(tx, w, file, ({ form: _, ...rest }) => rest)
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: file.id,
        holderId: file.holderId,
        action: TAX_FORM_CANCELLED,
        after: { kind: 'tax_residence', version },
      })
      // « Annuler l'envoi » withdraws the invitation sent with it (v51 3 a).
      if (s.sent?.invitationId)
        await withdrawInvitation(tx, w, s.sent.invitationId, 'send_cancelled')
      return ok(null)
    }
    if (s.answers.us === 'yes') return invalid({ us: 'us_entity' })
    if (s.missing.length > 0) return invalid({ answers: 'missing' })
    if (!s.signer) return invalid({ signer: s.representatives.length ? 'choose' : 'none' })
    if (s.signedNow || s.sentNow) return ok(null)
    const signer = s.signer
    // The send it replaces, made stale from outside the section, takes its link with it.
    if (s.sent?.invitationId) await withdrawInvitation(tx, w, s.sent.invitationId, 'stale')
    // No access yet: invited with the form, once 1vest validated her powers (v51 1 and 2).
    let invitationId: string | undefined
    if (!signer.reachable) {
      if (signer.powers !== 'validated') return gateClosed('powers_not_validated')
      if (!invite) return invalid({ signer: 'no_account' })
      const email = typeof invite.email === 'string' ? normaliseEmail(invite.email) : ''
      if (!email) return invalid({ email: 'required' })
      const invited = await inviteSigner(tx, w, invite.config, file, of, signer, email)
      if (!invited.ok) return invited
      invitationId = invited.value
    }
    const form: SentForm = {
      signerId: signer.personId,
      at: w.now.toISOString(),
      by: w.rights.userId,
      fingerprint: s.fingerprint,
      ...(invitationId ? { invitationId } : {}),
    }
    const version = await writeTax(tx, w, file, (data) => ({ ...data, form }))
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: TAX_FORM_SENT,
      after: { kind: 'tax_residence', version, signerPersonId: signer.personId },
    })
    const users = await tx
      .select({ id: t.appUser.id })
      .from(t.appUser)
      .where(eq(t.appUser.personId, signer.personId))
    await notify(
      tx,
      w,
      users.map((u) => u.id).filter((id) => id !== w.rights.userId),
      {
        code: 'N14',
        subjectType: 'investor_file',
        subjectId: file.id,
        target:
          typeof of === 'string'
            ? `/engagement/${of}/dossier/fiscalite`
            : `/entites/${of.holder}/dossier/fiscalite`,
      },
    )
    return ok(null)
  })
  if (!done.ok) return done
  return getEntityTax(db, w.rights, of, w.now)
}

/**
 * The invitation of a signer with no access (#1152): the address typed is hers from now on, while
 * no account of hers exists (the powers 1vest validated are the person's, at her own address,
 * `signatoryRefusal`); then E4's signatory variant, with the entity's name.
 */
async function inviteSigner(
  tx: Tx,
  w: Writer,
  config: InvitationConfig,
  file: { id: string; holderId: string },
  of: FileOf,
  signer: TaxRepresentative,
  email: string,
): Promise<Outcome<string>> {
  const [person] = await tx
    .select({ email: t.person.email })
    .from(t.person)
    .where(eq(t.person.id, signer.personId))
  if (!person) return notFound()
  // One address, one person (as `files/contact.ts`, under its lock): never an account's, nor
  // another person's, so whoever sends cannot receive her link at an address of their own.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(3, 0)`)
  const same = sql`lower(${t.person.email}) = ${email.toLowerCase()}`
  const [other] = await tx
    .select({ id: t.person.id })
    .from(t.person)
    .where(and(same, ne(t.person.id, signer.personId)))
    .limit(1)
  const [holder] = await tx
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .where(sql`lower(${t.appUser.email}) = ${email.toLowerCase()}`)
    .limit(1)
  // Nothing says whose it is (D1 (suite) v54 1 a).
  if (other || holder)
    return { ok: false, status: 409, error: 'taken', fields: { email: 'address_in_use' } }
  // BO-34 rule 2: invited at her own address. One on file is the only one (`inviteTaxSigner`'s
  // `signatoryRefusal` refuses another); none, the address typed becomes hers, so whoever sends
  // never redirects her link to an address of their own.
  if (!person.email) {
    const [account] = await tx
      .select({ id: t.appUser.id })
      .from(t.appUser)
      .where(eq(t.appUser.personId, signer.personId))
      .limit(1)
    if (account) return invalid({ email: 'not_this_person' })
    // The address is checked as any invitation's by `inviteTaxSigner` below (rule 9), in this
    // transaction: refused, it never becomes hers.
    await tx
      .update(t.person)
      .set({ email, updatedAt: w.now })
      .where(eq(t.person.id, signer.personId))
    // The line names the change, never the address.
    await record(tx, w, {
      subjectType: 'person',
      subjectId: signer.personId,
      holderId: file.holderId,
      action: 'person.email_for_invitation',
      after: { purpose: 'tax_form' },
    })
  }
  const [org] = await tx
    .select({ name: t.organisation.legalName })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, file.holderId))
  const [me] = await tx
    .select({ locale: t.appUser.locale })
    .from(t.appUser)
    .where(eq(t.appUser.id, w.rights.userId))
  const invited = await inviteTaxSigner(tx, w, config, {
    holderId: file.holderId,
    subscriptionId: orderOf(of),
    personId: signer.personId,
    name: signer.name,
    email,
    entity: org?.name ?? '',
    locale: me?.locale === 'en' ? 'en' : 'fr',
  })
  return invited.ok ? ok(invited.value.id) : invited
}

/** The invitation a send names, whatever its state; null for none. */
async function invitationOf(db: Database | Tx, id: string | undefined) {
  if (!id) return null
  const [row] = await db
    .select({
      email: t.invitation.email,
      createdAt: t.invitation.createdAt,
      expiresAt: t.invitation.expiresAt,
      acceptedAt: t.invitation.acceptedAt,
      revokedAt: t.invitation.revokedAt,
    })
    .from(t.invitation)
    .where(eq(t.invitation.id, id))
  return row ?? null
}

/**
 * `POST …/entity-file/tax/form/invitation`: « Renvoyer l'invitation » (D1 (suite) v51 3 b). The
 * form sent as it stands, its invitation past its 14 days and never opened: a new link of 14 days
 * to the same address, the old one withdrawn.
 */
export async function resendTaxInvitation(
  db: Database,
  w: Writer,
  of: FileOf,
  config: InvitationConfig,
): Promise<Outcome<EntityTax>> {
  const found = await filling(db, w, of)
  if (!found.ok) return found
  const { file: known } = found.value
  const done = await atomically(db, async (tx) => {
    const file = await locked(tx, known.id)
    const s = await stateOf(tx, file, w.rights.userId, w.now)
    if (s.itemStatus === 'in_review' || s.itemStatus === 'accepted')
      return wrongStatus(s.itemStatus)
    const old = s.sentNow ? await invitationOf(tx, s.sent?.invitationId) : null
    if (!old || !s.sent?.invitationId || !s.signer) return wrongStatus('not_sent')
    if (old.revokedAt || old.acceptedAt || old.expiresAt > w.now) return wrongStatus('not_expired')
    // To her address as it stands: one corrected meanwhile is never written back to the old one.
    const [person] = await tx
      .select({ email: t.person.email })
      .from(t.person)
      .where(eq(t.person.id, s.signer.personId))
    const invited = await inviteSigner(
      tx,
      w,
      config,
      file,
      of,
      s.signer,
      normaliseEmail(person?.email ?? old.email),
    )
    if (!invited.ok) return invited
    await withdrawInvitation(tx, w, s.sent.invitationId, 'resent')
    const sent = s.sent
    await writeTax(tx, w, file, (data) => ({
      ...data,
      form: { ...sent, invitationId: invited.value },
    }))
    return ok(null)
  })
  if (!done.ok) return done
  return getEntityTax(db, w.rights, of, w.now)
}

/** The signer herself, the form sent to her as it stands, the file open: or the refusal. */
async function signerOnly(db: Database | Tx, w: Writer, of: FileOf) {
  if (w.onBehalfOfHolderId) return forbidden()
  const reached = await reach(db, w.rights, of)
  if (!reached.ok) return reached
  const known = await currentFile(db, reached.value.holderId)
  if (!known) return notFound()
  if (!TEAM_OPEN.includes(known.status)) return wrongStatus(known.status)
  // A firm's company: its form is signed with the beneficial owners' declaration (#1247).
  if (await firmCompanySent(db, reached.value.holderId)) return gateClosed(COMPANY_REVIEW_GATE)
  const s = await stateOf(db, known, w.rights.userId, w.now)
  if (!s.sentNow || !s.signer?.you) return forbidden()
  return ok({ file: known, state: s })
}

/** `GET …/entity-file/tax/form.pdf`: the form as it stands (« Voir le formulaire »), or signed. */
export async function taxFormPdf(
  db: Database,
  rights: Rights,
  of: FileOf,
  now = new Date(),
  storage?: Storage,
): Promise<Outcome<{ bytes: Uint8Array; title: string }>> {
  const read = await getEntityTax(db, rights, of, now)
  if (!read.ok) return read
  const v = read.value
  // Signed, the piece itself: the form as it was signed, never a new rendering of it.
  if (v.form.signed?.documentId && storage) {
    const [doc] = await db
      .select({ storageKey: t.document.storageKey, title: t.document.title })
      .from(t.document)
      .where(eq(t.document.id, v.form.signed.documentId))
    const bytes = doc?.storageKey ? await storage.read(doc.storageKey) : null
    if (doc && bytes) return ok({ bytes: new Uint8Array(bytes), title: doc.title })
  }
  const [org] = await db
    .select({ name: t.organisation.legalName })
    .from(t.investorFile)
    .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.investorFile.id, v.fileId))
  const [user] = await db
    .select({ locale: t.appUser.locale })
    .from(t.appUser)
    .where(eq(t.appUser.id, rights.userId))
  const form = await renderTaxForm({
    entity: org?.name ?? '',
    view: v,
    locale: user?.locale === 'en' ? 'en' : 'fr',
    at: now,
    signed: v.form.signed ? { name: v.form.signed.name, at: v.form.signed.at } : null,
  })
  return ok({ bytes: form.bytes, title: form.title })
}

/**
 * `POST …/entity-file/tax/form/code`: the signer's code, by e-mail (`signature-code`, mode
 * `tax_form`), sealed for the form's act: a code of an INV-48 confirmation never signs it.
 */
export async function requestTaxCode(
  db: Database,
  w: Writer,
  of: FileOf,
  secret: string,
): Promise<Outcome<{ to: string; expiresAt: Date; code: string }>> {
  const allowed = await signerOnly(db, w, of)
  if (!allowed.ok) return allowed
  const { file } = allowed.value
  return atomically(db, async (tx) => {
    const [asked] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.signatureCode)
      .where(
        and(
          eq(t.signatureCode.investorFileId, file.id),
          eq(t.signatureCode.userId, w.rights.userId),
          sql`${t.signatureCode.createdAt} > ${new Date(w.now.getTime() - 3_600_000)}`,
        ),
      )
    if ((asked?.n ?? 0) >= CODES_PER_ORDER_PER_HOUR) return tooMany()
    const [user] = await tx
      .select({ email: t.appUser.email, locale: t.appUser.locale })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    if (!user) return notFound()
    const id = randomUUID()
    const code = newCode()
    const expiresAt = new Date(w.now.getTime() + CODE_VALID_MINUTES * 60_000)
    await spendCodes(tx, w.now, { investorFileId: file.id }, 'file', w.rights.userId)
    await tx.insert(t.signatureCode).values({
      id,
      investorFileId: file.id,
      userId: w.rights.userId,
      purpose: 'file',
      codeHash: digest(secret, 'code', `${TAX_ACT}:${id}:${code}`),
      expiresAt,
      createdAt: w.now,
    })
    await tx.insert(t.outboxMessage).values({
      channel: 'email',
      recipientUserId: w.rights.userId,
      recipientAddress: user.email,
      template: 'signature-code',
      persona: personaOf(user.email),
      sendingApp: 'investor',
      params: {
        locale: user.locale,
        requestedAt: w.now.toISOString(),
        validMinutes: String(CODE_VALID_MINUTES),
        mode: 'tax_form',
        sealed: seal(secret, { code }),
      },
      createdAt: w.now,
    })
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: 'entity_file.tax_code_sent',
      after: { expiresAt: expiresAt.toISOString() },
      staffOnly: true,
    })
    return ok({ to: maskAddress(user.email), expiresAt, code })
  })
}

/**
 * `POST …/entity-file/tax/form/sign`: the signer signs by her code or Face ID. The form signed as
 * it stands is filed on the item « Auto-certification fiscale » (received, for 1vest's review)
 * and in the entity's documents; the signature gives her no right to edit the section.
 */
export async function signTaxForm(
  db: Database,
  w: Writer,
  storage: Storage | null,
  of: FileOf,
  how: Confirmation,
  secret: string,
): Promise<Outcome<EntityTax>> {
  if (!storage) return invalid({ storage: 'unavailable' })
  const allowed = await signerOnly(db, w, of)
  if (!allowed.ok) return allowed
  const { file: known } = allowed.value
  // Face ID's challenge is the file's (`face-id.ts`, purpose `file`): an entity's file has no
  // INV-48 confirmation, so its only act is this form. A code is sealed for the form's own act.
  const checked = await checkConfirmation(
    db,
    w,
    { investorFileId: known.id },
    'file',
    how,
    secret,
    how.method === 'face_id' ? 'signature' : TAX_ACT,
  )
  if (!checked.ok) return checked
  // The form is drawn from the read before the lock; under the lock, the state must still say
  // the same (its fingerprint covers the answers, the status and the persons it prints).
  const pre = await stateOf(db, known, w.rights.userId, w.now)
  const before = await getEntityTax(db, w.rights, of, w.now)
  if (!before.ok) return before
  const done = await atomically(db, async (tx) => {
    const file = await locked(tx, known.id)
    const s = await stateOf(tx, file, w.rights.userId, w.now)
    if (!s.sentNow || !s.signer?.you) return forbidden()
    if (s.fingerprint !== pre.fingerprint) return wrongStatus('changed')
    await consumeConfirmation(tx, checked.value, w.now)
    const [org] = await tx
      .select({ name: t.organisation.legalName })
      .from(t.holder)
      .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
      .where(eq(t.holder.id, file.holderId))
    const [user] = await tx
      .select({ locale: t.appUser.locale })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    const locale = user?.locale === 'en' ? 'en' : 'fr'
    const form = await renderTaxForm({
      entity: org?.name ?? '',
      view: before.value,
      locale,
      at: w.now,
      signed: { name: s.signer.name, at: w.now },
    })
    const documentId = randomUUID()
    const storageKey = `holders/${file.holderId}/${documentId}`
    await storage.write(storageKey, Buffer.from(form.bytes), 'application/pdf')
    await tx.insert(t.document).values({
      id: documentId,
      class: 'personal',
      category: TAX_ITEM,
      title: form.title,
      holderId: file.holderId,
      language: locale,
      visibility: 'holder',
      storageKey,
      mimeType: 'application/pdf',
      sizeBytes: form.bytes.length,
      sha256: createHash('sha256').update(form.bytes).digest('hex'),
      pageCount: form.pages,
      source: 'generated',
      publishedAt: w.now,
      createdAt: w.now,
    })
    await tx.insert(t.signature).values({
      investorFileId: file.id,
      subject: TAX_SUBJECT,
      signatoryUserId: w.rights.userId,
      signatoryPersonId: s.signer.personId,
      method: how.method === 'face_id' ? 'face_id' : 'email_code',
      deviceId: how.method === 'face_id' ? (how.deviceId ?? null) : null,
      documentFingerprint: s.fingerprint,
      signedAt: w.now,
    })
    // The item takes the signed form, for 1vest's review: requested, refused or an older form
    // received are replaced; an accepted one is reopened by a new form, as a piece replaced.
    await tx
      .update(t.requirement)
      .set({ status: 'received', documentId, updatedAt: w.now })
      .where(
        and(
          eq(t.requirement.investorFileId, file.id),
          eq(t.requirement.kind, TAX_ITEM),
          ne(t.requirement.status, 'expired'),
          ne(t.requirement.status, 'waived'),
        ),
      )
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: TAX_FORM_SIGNED,
      after: {
        kind: 'tax_residence',
        documentId,
        method: how.method === 'face_id' ? 'face_id' : 'email_code',
      },
    })
    await record(tx, w, {
      subjectType: 'document',
      subjectId: documentId,
      holderId: file.holderId,
      action: 'document.added',
      after: { category: TAX_ITEM, investorFileId: file.id },
    })
    return ok(null)
  })
  if (!done.ok) return done
  return getEntityTax(db, w.rights, of, w.now)
}

/**
 * `POST …/entity-file/tax/callback`: « Demander un rappel » for an American entity, which does
 * not subscribe online. A request to the team's 1vest contact (INV-105's, subject « Dossier de
 * l'entité », its cap and rule 9 kept), with a fixed message; dated on the section.
 */
export async function requestTaxCallback(
  db: Database,
  w: Writer,
  of: FileOf,
): Promise<Outcome<EntityTax>> {
  const found = await filling(db, w, of)
  if (!found.ok) return found
  const { file: known, holderId } = found.value
  if (!TEAM_OPEN.includes(known.status)) return wrongStatus(known.status)
  const s = await stateOf(db, known, w.rights.userId, w.now)
  if (s.answers.us !== 'yes') return invalid({ us: 'not_us_entity' })
  // One callback asked is enough (v29 18 b, « Demande de rappel envoyée »).
  const [asked] = await db
    .select({ id: t.contactRequest.id })
    .from(t.contactRequest)
    .where(
      and(
        eq(t.contactRequest.holderId, holderId),
        eq(t.contactRequest.subject, 'entity_file'),
        inArray(t.contactRequest.message, CALLBACK_MESSAGES),
      ),
    )
    .limit(1)
  if (asked) return getEntityTax(db, w.rights, of, w.now)
  const [user] = await db
    .select({ locale: t.appUser.locale })
    .from(t.appUser)
    .where(eq(t.appUser.id, w.rights.userId))
  const made = await createContactRequest(db, w, null, {
    subject: 'entity_file',
    onBehalfOf: holderId,
    message: text('inv.et.callback.message', user?.locale === 'en' ? 'en' : 'fr'),
  })
  if (!made.ok) return made
  return getEntityTax(db, w.rights, of, w.now)
}

/**
 * `PUT /v1/investor/subscriptions/{id}/entity-file/tax`: the answers saved as typed, through the
 * block's one write path (`saveBlock`, which keeps the register's country and checks them). A form
 * signed that no longer says what the answers say goes back to the team: its item is asked again
 * (« Une réponse changée après la signature rouvre le formulaire »).
 */
export async function saveEntityTax(
  db: Database,
  w: Writer,
  of: FileOf,
  answers: unknown,
): Promise<Outcome<EntityTax>> {
  const found = await filling(db, w, of)
  if (!found.ok) return found
  const { file: known } = found.value
  if (answers === undefined) return invalid({ answers: 'required' })
  const saved = await saveBlock(
    db,
    w,
    known.id,
    { kind: 'tax_residence', data: { answers: answers as Record<string, unknown> } },
    undefined,
    {
      // Under the file's lock, in the save's transaction: accepted by 1vest, the section takes
      // no change. In its review it does ((suite) v50 3), and `settleForm` suspends the review.
      before: async (tx) => {
        const file = await locked(tx, known.id)
        const s = await stateOf(tx, file, w.rights.userId, w.now)
        return s.itemStatus === 'accepted' ? wrongStatus(s.itemStatus) : null
      },
      after: (tx) => settleForm(tx, w, known),
    },
  )
  if (!saved.ok) return saved
  return getEntityTax(db, w.rights, of, w.now)
}

/**
 * After the answers moved, in their save's transaction: a send the changed answers no longer
 * match is cancelled, not only hidden (changing the answer back never revives it, v31 21 b), and
 * a form signed for other answers no longer files the item.
 */
async function settleForm(tx: Tx, w: Writer, file: { id: string; holderId: string }) {
  const s = await stateOf(tx, file, w.rights.userId, w.now)
  const answered =
    s.sent && s.signature && s.signature.at.getTime() >= new Date(s.sent.at).getTime()
  if (s.sent && !s.sentNow && !answered) {
    const version = await writeTax(tx, w, file, ({ form: _, ...rest }) => rest)
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: TAX_FORM_CANCELLED,
      after: { kind: 'tax_residence', version, reason: 'answers_changed' },
    })
    // Its invitation goes with it (v51 3 a): the form leaves again with a new one.
    if (s.sent.invitationId) await withdrawInvitation(tx, w, s.sent.invitationId, 'answers_changed')
  }
  if (!s.signature || s.signedNow) return
  const items = await tx
    .update(t.requirement)
    .set({ status: 'requested', documentId: null, updatedAt: w.now })
    .where(
      and(
        eq(t.requirement.investorFileId, file.id),
        eq(t.requirement.kind, TAX_ITEM),
        // In 1vest's review too: an answer changed suspends it ((suite) v50 3 b).
        inArray(t.requirement.status, ['received', 'in_review']),
      ),
    )
    .returning({ id: t.requirement.id })
  if (items.length > 0)
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: TAX_FORM_REOPENED,
      after: { kind: 'tax_residence', requirementIds: items.map((i) => i.id) },
    })
}
