import { and, desc, eq, gte, isNull, lt } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  wrongStatus,
} from '../outcome'
import { accountIn, compactIban } from '../payments/mandate'
import { openTask, record, type Tx, type Writer } from '../write'
import { confirmedChange } from './account-review'
import type { FileBlock } from './blocks'
import { parisDay } from './fields'
import type { InvestorFile } from './service'
import {
  ACCOUNT_TASK,
  holderInPerson,
  type OpenUpdate,
  openUpdate,
  UPDATE_CANCELLED,
} from './update'

/**
 * The blocks one opening edits (#954): « Résidence fiscale et statut » saves the tax block and the
 * PEP status apart, one part for her; « Annuler mes changements » puts both back.
 */
export const EDITED_WITH: Record<string, readonly string[]> = {
  wealth_and_source_of_funds: ['wealth_and_source_of_funds'],
  tax_residence: ['tax_residence', 'pep_status'],
}

/**
 * The way out of an update the holder opened herself from INV-101 (« Modifier », `open_update`;
 * #974, D1 suite v16 `MiseAJourOuverte`; ADR file-update):
 *
 * - « Annuler la modification » (`cancel_update`): while the update is open, nothing sent and its
 *   review date not reached, every block changed since it opened goes back to the version it
 *   had, the file is approved again as it was, one line is written, nothing is sent to anyone.
 * - « Annuler mes changements » (`discard_block`): once the review date has come during it, the
 *   block she opened it for goes back to its former version, to confirm as the rest.
 *
 * A change of residence declared in it (8.4, rule 3) and a change of account (its mandates ended
 * at the save, `accountChanged`) are facts no cancel undoes: the update then goes on.
 */

/** The current blocks saved since the update opened, with the version each replaced. */
async function changedSince(tx: Tx | Pick<Database, 'select'>, fileId: string, since: Date) {
  const current = await tx
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        isNull(t.fileBlock.supersededAt),
        gte(t.fileBlock.createdAt, since),
      ),
    )
  return Promise.all(
    current.map(async (now) => {
      // The version current when the update opened: made before it, superseded since.
      const [was] = await tx
        .select()
        .from(t.fileBlock)
        .where(
          and(
            eq(t.fileBlock.investorFileId, fileId),
            eq(t.fileBlock.kind, now.kind),
            lt(t.fileBlock.createdAt, since),
            gte(t.fileBlock.supersededAt, since),
          ),
        )
        .orderBy(desc(t.fileBlock.version))
        .limit(1)
      return { now, was: was ?? null }
    }),
  )
}

type Changed = Awaited<ReturnType<typeof changedSince>>[number]

/** The top-level fields whose value differs between two versions of a block's data. */
const fieldsChanged = (before: unknown, after: unknown) => {
  const a = (before ?? {}) as Record<string, unknown>
  const b = (after ?? {}) as Record<string, unknown>
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]))
    .sort()
}

/**
 * INV-106 and the home's « Modifiée » (#974, D1 suite v16 `MiseAJourOuverte`), read by the holder
 * in person on her open update: each part saved since it opened, when, which of its fields differ
 * from the version it replaced, and that version's date and author (« Votre déclaration
 * précédente date du … », « Revenir à votre déclaration du … »). Oldest save first.
 */
export async function changesOf(db: Pick<Database, 'select'>, fileId: string, since: Date) {
  const changed = await changedSince(db, fileId, since)
  return changed
    .sort((x, y) => x.now.createdAt.getTime() - y.now.createdAt.getTime())
    .map(({ now, was }) => ({
      kind: now.kind,
      savedAt: now.createdAt.toISOString(),
      // Who saved it: hers (`holder`) are « Vos changements »; another's is not named as hers.
      source: now.source,
      fields: fieldsChanged(was?.data, now.data),
      was: was ? { createdAt: was.createdAt.toISOString(), source: was.source } : null,
    }))
}

/** The account a bank details block names, compacted, or null. */
const ibanOf = (data: unknown) => {
  const account = data ? accountIn(data as Record<string, unknown>) : null
  return account ? compactIban(account.iban) : null
}

/**
 * Whether an account other than the one the update opened with was saved in it, even if the
 * former one was saved again since: the save ended the mandates on it (`accountChanged`).
 */
async function accountSavedSince(
  db: Tx | Pick<Database, 'select'>,
  fileId: string,
  since: Date,
  changed: Changed[],
) {
  const bank = changed.find((c) => c.now.kind === 'bank_details')
  if (!bank) return false
  const before = ibanOf(bank.was?.data)
  const saved = await db
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, 'bank_details'),
        gte(t.fileBlock.createdAt, since),
      ),
    )
  return saved.some((s) => ibanOf(s.data) !== before)
}

/** The review date has come (Paris): the update is the file's review, owed by its date. */
const reviewReached = (file: Pick<InvestorFile, 'nextReviewAt'>, now: Date) =>
  file.nextReviewAt !== null && file.nextReviewAt <= parisDay(now)

/**
 * Why « Annuler la modification » is not offered on this update, or null when it is: an update
 * the holder opened from INV-101 (`edit`), still open, no change declared in it, no account
 * changed, its review date not reached. INV-106 offers the gesture only when this is null; the
 * file's being current is checked by the write.
 */
export async function cancelRefused(
  db: Tx | Pick<Database, 'select'>,
  file: Pick<InvestorFile, 'id' | 'status' | 'nextReviewAt'>,
  update: OpenUpdate | null,
  now: Date,
): Promise<string | null> {
  if (file.status !== 'update_due') return 'not_open'
  if (!update?.edit) return 'not_opened_to_edit'
  if (update.change) return 'change_declared'
  if (reviewReached(file, now)) return 'review_due'
  const changed = await changedSince(db, file.id, update.since)
  if (await accountSavedSince(db, file.id, update.since, changed)) return 'account_changed'
  return null
}

/**
 * What INV-106 says in place of « Rien à changer finalement ? » on an update she opened herself
 * that no cancel undoes any more (#1003 point 2, D1 suite v19 `MiseAJourOuverte`), or null: a
 * residence declared in it (`residence`), or another account saved in it, with
 * (`account_mandates`) or without (`account`) direct-debit mandates the save ended.
 */
export async function keptOf(
  db: Tx | Pick<Database, 'select'>,
  file: Pick<InvestorFile, 'id' | 'status' | 'nextReviewAt'>,
  update: OpenUpdate | null,
  now: Date,
): Promise<'residence' | 'account' | 'account_mandates' | null> {
  const why = await cancelRefused(db, file, update, now)
  if (why === 'change_declared') return 'residence'
  if (why !== 'account_changed' || !update) return null
  const ended = await db
    .select({ id: t.mandate.id })
    .from(t.mandate)
    .innerJoin(t.investorFile, eq(t.investorFile.holderId, t.mandate.holderId))
    .where(
      and(
        eq(t.investorFile.id, file.id),
        eq(t.mandate.endedAs, 'account_changed'),
        gte(t.mandate.endedAt, update.since),
      ),
    )
    .limit(1)
  return ended.length > 0 ? 'account_mandates' : 'account'
}

/** A block back to the version it had: a new version with its content, dates and status. */
async function restore(tx: Tx, w: Writer, { now, was }: Changed) {
  await tx.update(t.fileBlock).set({ supersededAt: w.now }).where(eq(t.fileBlock.id, now.id))
  // A block first given during the update had no former version: it goes, as it came.
  if (!was) return null
  const [back] = await tx
    .insert(t.fileBlock)
    .values({
      investorFileId: was.investorFileId,
      kind: was.kind,
      version: now.version + 1,
      data: was.data,
      validUntil: was.validUntil,
      status: was.status,
      source: was.source,
      enteredBy: was.enteredBy,
      confirmedByHolderAt: was.confirmedByHolderAt,
      validatedBy: was.validatedBy,
      validatedAt: was.validatedAt,
      // Its own date: INV-101 says « votre déclaration du … » of what she gave, not of today.
      createdAt: was.createdAt,
    })
    .returning()
  return back ?? null
}

/** The holder in person, in the investor portal, on her own file; never on behalf. */
async function holderAlone(db: Database, w: Writer, fileId: string) {
  const decision = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: fileId })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  if (!(await holderInPerson(db, fileId, w.rights.userId))) return forbidden()
  return null
}

/**
 * « Annuler la modification » (D1 suite v16 `MiseAJourOuverte`, the dialog): what changed in every
 * block since the update opened is discarded, the file is approved again with its review date and
 * its approval, the middle office's review of an account awaiting it is asked again, one line is
 * written. No notice, no e-mail, nothing to the adviser. Refused once sent (the file is no longer
 * `update_due`) and for the reasons `cancelRefused` names.
 */
export async function cancelUpdate(
  db: Database,
  w: Writer,
  fileId: string,
): Promise<Outcome<InvestorFile>> {
  const refused = await holderAlone(db, w, fileId)
  if (refused) return refused
  return atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
      .for('update')
    if (!file) return notFound()
    if (file.status !== 'update_due' || file.isCurrent !== 'yes') return wrongStatus(file.status)
    const update = await openUpdate(tx, file)
    const why = await cancelRefused(tx, file, update, w.now)
    if (why || !update) return gateClosed(why ?? 'not_open')
    const changed = await changedSince(tx, file.id, update.since)
    for (const block of changed) await restore(tx, w, block)
    const [after] = await tx
      .update(t.investorFile)
      .set({ status: 'approved', escalationState: 'none' })
      .where(eq(t.investorFile.id, file.id))
      .returning()
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: UPDATE_CANCELLED,
      before: { status: file.status, escalation: file.escalationState },
      after: {
        status: 'approved',
        edit: update.edit,
        restored: changed.map((c) => c.now.kind).sort(),
      },
    })
    // The opening closed the middle office's review of an account changed before it (« reviewed
    // with the update »): with no update left, that review is asked again.
    const [account] = await tx
      .select({
        status: t.fileBlock.status,
        source: t.fileBlock.source,
        confirmedByHolderAt: t.fileBlock.confirmedByHolderAt,
      })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, file.id),
          eq(t.fileBlock.kind, 'bank_details'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    // An account the back office entered and she has not confirmed by code is not reviewed yet.
    if (account?.status === 'pending_validation' && confirmedChange(account)) {
      await openTask(tx, w, { kind: ACCOUNT_TASK, role: 'middle_office', investorFileId: file.id })
    }
    return ok(after as InvestorFile)
  })
}

/**
 * « Annuler mes changements » (D1 suite v16, the review date come during the update): the block
 * she opened the update for goes back to its former version, which she then confirms as the rest
 * (« Confirmer », `confirmBlock`). The update stays open; one line names the block.
 */
export async function discardBlock(
  db: Database,
  w: Writer,
  fileId: string,
  input: { kind?: unknown },
): Promise<Outcome<FileBlock>> {
  const refused = await holderAlone(db, w, fileId)
  if (refused) return refused
  return atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
      .for('update')
    if (!file) return notFound()
    if (file.isCurrent !== 'yes') return wrongStatus(file.status)
    const update = await openUpdate(tx, file)
    if (!update) return wrongStatus(file.status)
    if (!update.edit || input.kind !== update.edit) return invalid({ kind: 'not_opened_for' })
    // Before its review date, « Annuler la modification » is the way out (D1 draws no other).
    if (!reviewReached(file, w.now)) return gateClosed('review_not_due')
    // The tax block goes back with the PEP status saved beside it (#954).
    const kinds = EDITED_WITH[update.edit] ?? [update.edit]
    const blocks = (await changedSince(tx, file.id, update.since)).filter(
      (c) => kinds.includes(c.now.kind) && c.was,
    )
    const block = blocks.find((c) => c.now.kind === update.edit) ?? blocks[0]
    if (!block) return gateClosed('unchanged')
    let back: FileBlock | undefined
    for (const each of blocks) {
      const restored = await restore(tx, w, each)
      if (each === block) back = restored as FileBlock
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: file.id,
        holderId: file.holderId,
        action: 'file.block_discarded',
        after: { kind: each.now.kind, version: restored?.version },
      })
    }
    return ok(back as FileBlock)
  })
}

/** Whether nothing was saved since the update opened, the review date come (`confirmUnchanged`). */
export async function unchangedAtReview(
  tx: Tx,
  file: InvestorFile,
  update: OpenUpdate,
  now: Date,
): Promise<boolean> {
  return reviewReached(file, now) && (await changedSince(tx, file.id, update.since)).length === 0
}
