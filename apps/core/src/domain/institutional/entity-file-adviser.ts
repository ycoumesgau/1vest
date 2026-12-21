import { and, eq, gte, inArray, isNull, or } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { openInvitation } from '../files/remind'
import { ensureFileRequirements } from '../files/requirements'
import { NOTE_MAX } from '../files/sending'
import { signatoryOf } from '../files/signatory'
import { type InvitationConfig, inviteHolderIfNone } from '../invitations/service'
import { signatoryRefusal } from '../invitations/state'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { notify, record, type Tx, type Writer } from '../write'
import { currentFile, reach } from './entity-file'

/**
 * A firm's company file, from the adviser's side (#1245 points 2 to 4, granted 15 December
 * 2026): the adviser fills it on the client's behalf through INV-61's routes by the holder, sends
 * no section to 1vest, and sends the whole file once to the company's legal representative,
 * who confirms and signs it (D2 v198 `PAR-22-societe-etats` step 6).
 */

/** The file states in which the adviser still prepares the company's file. */
const OPEN: readonly string[] = ['draft', 'info_requested']

/** The adviser's reach of a firm's company: partner audience, and the firm that follows it. */
async function adviserReach(db: Database | Tx, w: Writer, holderId: string) {
  if (w.rights.audience !== 'partner') return notFound()
  const reached = await reach(db as Database, w.rights, { holder: holderId })
  if (!reached.ok) return reached
  const file = await currentFile(db, holderId)
  if (!file) return notFound()
  const fill = await authorize(db as Database, w.rights, 'file.fill', {
    kind: 'investor_file',
    id: file.id,
  })
  if (!fill.allowed) return forbidden()
  return ok(file)
}

/**
 * `POST /v1/partner/holders/{id}/entity-file/open` (#1245 point 4): INV-61's items of the
 * company's file, made when the adviser opens it and only then (a read writes nothing, rule 7).
 * Idempotent; only a file the adviser still prepares (`draft`, `info_requested`); an approved
 * file is read only until the update opens it (#1216).
 */
export async function openEntityFile(
  db: Database,
  w: Writer,
  holderId: string,
): Promise<Outcome<{ fileId: string; items: number }>> {
  const known = await adviserReach(db, w, holderId)
  if (!known.ok) return known
  return atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, known.value.id))
      .for('update')
    if (!file || file.isCurrent !== 'yes') return notFound()
    if (!OPEN.includes(file.status)) return wrongStatus(file.status)
    const items = await ensureFileRequirements(tx, w, file.id)
    return ok({ fileId: file.id, items: items.length })
  })
}

async function sent(tx: Tx, w: Writer, fileId: string, holderId: string) {
  await tx
    .update(t.investorFile)
    .set({ sentToHolderAt: w.now, sentBy: w.rights.userId })
    .where(eq(t.investorFile.id, fileId))
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: fileId,
    holderId,
    action: 'file.sent_to_holder',
    after: { metInPersonOn: null },
  })
}

/**
 * `POST /v1/partner/holders/{id}/entity-file/send` (#1245 points 2 and 3): « Envoyer à … », PAR-22
 * step 6. The whole file goes to the company's legal representative, as PAR-24 sends a person's:
 * the file stays `draft`, `file.sent_to_holder` on its timeline, the same `message` (E2's note)
 * and `locale`. The representative is the signatory whose powers were accepted, or the register's
 * legal representative while the file was never approved (the core's narrow rule, #1245, comment
 * 7734792243). His account, at his own address and his only one (`signatoryRefusal`), is given a
 * holder-scope `signatory` grant on this company alone, in the same transaction and not before,
 * and told (`COMPANY_FILE_TO_CONFIRM`, #1247); with no account yet, he gets E2 (`inviteHolderIfNone`), the grant when he takes
 * it. None: 409 `no_representative`; an account that is not his address's, `not_this_person`.
 */
export async function sendEntityFileToHolder(
  db: Database,
  w: Writer,
  config: InvitationConfig,
  holderId: string,
  input: { message?: unknown; locale?: unknown } = {},
): Promise<Outcome<{ fileId: string; sentToHolderAt: Date }>> {
  if (
    input.message != null &&
    (typeof input.message !== 'string' || input.message.length > NOTE_MAX)
  ) {
    return invalid({ message: 'invalid' })
  }
  const locale = input.locale == null ? 'fr' : input.locale
  if (locale !== 'fr' && locale !== 'en') return invalid({ locale: 'fr|en' })
  const message =
    typeof input.message === 'string' && input.message.trim() ? input.message.trim() : null
  const known = await adviserReach(db, w, holderId)
  if (!known.ok) return known
  return atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, known.value.id))
      .for('update')
    if (!file || file.isCurrent !== 'yes') return notFound()
    if (!OPEN.includes(file.status)) return wrongStatus(file.status)
    // An LP entity's team is BO-34's: the adviser grants nothing on a group's entity.
    const [entity] = await tx
      .select({ group: t.holder.clientGroupId })
      .from(t.holder)
      .where(eq(t.holder.id, holderId))
    if (entity?.group) return forbidden()
    // Sent first, in this transaction (rolled back on any refusal below): the narrow rule opens
    // only on a file the adviser sent (#1245).
    await sent(tx, w, file.id, holderId)
    // Who signs for the company: powers accepted, or the register's legal representative while
    // the file was never approved (the core's narrow rule, #1245).
    const signer = await signatoryOf(tx, holderId, w.now)
    if (!signer || signer.role === 'self') return wrongStatus('no_representative')
    const personId = signer.personId
    const [account] = await tx
      .select({ id: t.appUser.id, email: t.appUser.email })
      .from(t.appUser)
      .where(
        and(
          eq(t.appUser.personId, personId),
          eq(t.appUser.audience, 'investor'),
          isNull(t.appUser.disabledAt),
        ),
      )
      .limit(1)
    if (!account) {
      // No account yet: E2 to his own address, as PAR-24 sends it (rule 9: a created account's
      // address or the demo mailbox only), and the grant when he takes it.
      const invitationId = await inviteHolderIfNone(tx, w, config, holderId, { message, locale })
      if (!invitationId && !(await openInvitation(tx, holderId, w.now))) {
        return wrongStatus('representative_not_invitable')
      }
      return ok({ fileId: file.id, sentToHolderAt: w.now })
    }
    // His own address, and no second account (BO-34 rule 2, kept by the narrow rule).
    const refused = await signatoryRefusal(tx, personId, holderId, account.email, w.now)
    if (refused) return wrongStatus(refused)
    const [held] = await tx
      .select({ id: t.accessGrant.id })
      .from(t.accessGrant)
      .where(
        and(
          eq(t.accessGrant.userId, account.id),
          eq(t.accessGrant.scope, 'holder'),
          eq(t.accessGrant.holderId, holderId),
          eq(t.accessGrant.role, 'signatory'),
          isNull(t.accessGrant.revokedAt),
        ),
      )
      .limit(1)
    if (!held) {
      const [grant] = await tx
        .insert(t.accessGrant)
        .values({
          userId: account.id,
          scope: 'holder',
          holderId,
          role: 'signatory',
          startsAt: w.now,
          grantedBy: w.rights.userId,
          createdAt: w.now,
        })
        .returning({ id: t.accessGrant.id })
      await record(tx, w, {
        subjectType: 'access_grant',
        subjectId: grant?.id as string,
        holderId,
        action: 'team.right_changed',
        after: { userId: account.id, scope: 'holder', role: 'signatory' },
      })
    }
    // « Le dossier de … est à confirmer » (D1 (suite) v64 1 c): it opens the company's file.
    const [named] = await tx
      .select({
        company: t.organisation.legalName,
        first: t.person.firstNames,
        last: t.person.lastName,
      })
      .from(t.holder)
      .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
      .leftJoin(t.appUser, eq(t.appUser.id, w.rights.userId))
      .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
      .where(eq(t.holder.id, holderId))
    await notify(tx, w, [account.id], {
      code: 'COMPANY_FILE_TO_CONFIRM',
      subjectType: 'investor_file',
      subjectId: file.id,
      target: `/profil/societes/${holderId}`,
      params: {
        company: named?.company ?? '',
        adviser: [named?.first, named?.last].filter(Boolean).join(' '),
      },
    })
    return ok({ fileId: file.id, sentToHolderAt: w.now })
  })
}
