import { and, eq, gt, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import { digest, newCode, seal } from '../auth/secrets'
import { personaOf } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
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
import { record, type Writer } from '../write'
import { askedOutside, DEMO_PROVIDER, type ScreeningProvider } from './screening'
import { type InvestorFile, incomplete, lock, SUBMITTABLE, submitLocked } from './service'

/**
 * INV-48: the holder confirms their file with a six-digit code sent to their address, valid ten
 * minutes, three attempts, or Face ID on a device of theirs (MOB-04), and the confirmation
 * submits it (foundations 6.3). Their own act: never on behalf, and distinct from an order's
 * signature (its codes have their own purpose, `file`). No code is sent while the file cannot
 * go: the refusal names what is missing, as the submission's does.
 */
export async function holderOnly(db: Database, w: Writer, fileId: string) {
  const decision = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: fileId })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  // The holder in person: a preparer, or another account with a grant, never confirms for them.
  const [own] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
    .innerJoin(t.appUser, eq(t.appUser.personId, t.holder.personId))
    .where(and(eq(t.investorFile.id, fileId), eq(t.appUser.id, w.rights.userId)))
  return own ? null : forbidden()
}

/**
 * POST …/files/{id}/confirmation-code: the code, by e-mail. Answers the masked address
 * and the end of validity; the code leaves only sealed in the outbox, and to the domain's own
 * caller (`code`), which the route never answers.
 */
export async function requestFileCode(
  db: Database,
  w: Writer,
  fileId: string,
  secret: string,
): Promise<Outcome<{ to: string; expiresAt: Date; code: string }>> {
  const refusal = await holderOnly(db, w, fileId)
  if (refusal) return refusal
  return atomically(db, async (tx) => {
    const file = await lock(tx, fileId)
    if (!SUBMITTABLE.includes(file.status)) return wrongStatus(file.status)
    const refused = await incomplete(tx, file, w.now)
    if (refused) return invalid(refused)
    // Each code brings three attempts and an e-mail: the asks are bounded, as an order's.
    const [asked] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.signatureCode)
      .where(
        and(
          eq(t.signatureCode.investorFileId, file.id),
          eq(t.signatureCode.userId, w.rights.userId),
          gt(t.signatureCode.createdAt, new Date(w.now.getTime() - 3_600_000)),
        ),
      )
    if ((asked?.n ?? 0) >= CODES_PER_ORDER_PER_HOUR) return tooMany()
    const [user] = await tx
      .select({ email: t.appUser.email, locale: t.appUser.locale })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    if (!user) return notFound()
    const id = crypto.randomUUID()
    const code = newCode()
    const expiresAt = new Date(w.now.getTime() + CODE_VALID_MINUTES * 60_000)
    // A new code replaces the earlier ones: they end now and are spent (`consumeCode`).
    await spendCodes(tx, w.now, { investorFileId: file.id }, 'file', w.rights.userId)
    await tx.insert(t.signatureCode).values({
      id,
      investorFileId: file.id,
      userId: w.rights.userId,
      purpose: 'file',
      codeHash: digest(secret, 'code', `signature:${id}:${code}`),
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
        mode: 'file',
        // The code submits the file: never in clear outside the sender.
        sealed: seal(secret, { code }),
      },
      createdAt: w.now,
    })
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: 'file.confirmation_code_sent',
      after: { expiresAt: expiresAt.toISOString() },
      staffOnly: true,
    })
    return ok({ to: maskAddress(user.email), expiresAt, code })
  })
}

/**
 * POST …/files/{id}/actions/confirm: checks the code (a wrong one counts an attempt, kept), then
 * uses it and submits the file in one transaction: a refused submission leaves the code unused.
 */
export async function confirmFile(
  db: Database,
  w: Writer,
  fileId: string,
  how: Confirmation,
  secret: string,
  provider?: ScreeningProvider,
): Promise<Outcome<InvestorFile>> {
  const refusal = await holderOnly(db, w, fileId)
  if (refusal) return refusal
  const checked = await checkConfirmation(db, w, { investorFileId: fileId }, 'file', how, secret)
  if (!checked.ok) return checked
  // The provider is asked outside the transaction (#807): the code is used by the run that writes.
  return askedOutside(provider ?? DEMO_PROVIDER, (asked) =>
    atomically(db, async (tx) => {
      const file = await lock(tx, fileId)
      await consumeConfirmation(tx, checked.value, w.now)
      const submitted = await submitLocked(tx, w, file, asked)
      if (!submitted.ok) return submitted
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: file.id,
        holderId: file.holderId,
        action: 'file.confirmed_by_holder',
        after: { method: how.method === 'face_id' ? 'face_id' : 'email_code' },
      })
      return submitted
    }),
  )
}
