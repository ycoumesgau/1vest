import { and, eq } from 'drizzle-orm'
import * as t from '../db/schema'
import { adviserUsers, clientUsers, holderPlace } from '../subscriptions/people'
import { resumeAfterRequests } from '../subscriptions/service'
import { closeTasks, record, type Tx, type Writer } from '../write'
import { resumeFileAfterRequests } from './service'

/**
 * The reasons a piece is refused for (D3 v123, the kit's `RefusalReasons`), in the panel's order.
 * The screens say each in both languages and prefill the message to whoever provided the piece;
 * `other` has no prefill, its message is the reason.
 */
export const REFUSAL_REASONS = [
  'illegible',
  'incomplete',
  'expired',
  'too_old',
  'wrong_person',
  'declaration_mismatch',
  'wrong_type',
  'other',
] as const
export type RefusalReason = (typeof REFUSAL_REASONS)[number]

export const isRefusalReason = (v: unknown): v is RefusalReason =>
  typeof v === 'string' && (REFUSAL_REASONS as readonly string[]).includes(v)

/** The request a refusal opens carries this key: the screens title it by the piece's kind. */
export const REFUSAL_REQUEST = 'requirement.rejected'

/**
 * Who provided a piece, to whom its refusal goes (D3 v123): the investor or the adviser who
 * uploaded it, while still one of the holder's team or of its firm. A piece the back office filed
 * (received by post or e-mail) goes back to the one the item asked, else to the holder's team.
 */
export async function providerOf(
  tx: Tx,
  item: typeof t.requirement.$inferSelect,
  holderId: string,
): Promise<{ userId: string; role: string } | null> {
  const place = await holderPlace(tx, holderId, item.subscriptionId)
  // Who may read and answer a request of the file: its preparers and signatories (as
  // `requestFileInfo` asks), in a stable order.
  const team = (await clientUsers(tx, place, ['preparer', 'signatory'])).sort()
  if (item.documentId) {
    const [doc] = await tx
      .select({ by: t.document.uploadedBy, audience: t.appUser.audience })
      .from(t.document)
      .innerJoin(t.appUser, eq(t.appUser.id, t.document.uploadedBy))
      .where(eq(t.document.id, item.documentId))
    if (doc?.by && doc.audience === 'investor' && team.includes(doc.by)) {
      return { userId: doc.by, role: clientRole(item) }
    }
    if (doc?.by && doc.audience === 'partner' && (await adviserUsers(tx, place)).includes(doc.by)) {
      return { userId: doc.by, role: 'adviser' }
    }
  }
  if (item.addresseeUserId && team.includes(item.addresseeUserId)) {
    return { userId: item.addresseeUserId, role: clientRole(item) }
  }
  const first = team[0]
  return first ? { userId: first, role: clientRole(item) } : null
}

const clientRole = (item: typeof t.requirement.$inferSelect) =>
  item.addresseeRole === 'lp_preparer' ? 'lp_preparer' : 'investor'

/**
 * The request a refusal opened ends with its piece: answered by the new piece dropped on the
 * item, closed when the item is accepted or waived without one. So does a request of BO-24 that
 * asked the item (#969): any open request tied to the item. The order or the file then goes on
 * as when any request is answered; the middle office's task to attach a piece the holder said
 * she sent by e-mail (#968) ends with it.
 */
export async function closeRefusalRequests(
  tx: Tx,
  w: Writer,
  item: Pick<typeof t.requirement.$inferSelect, 'id' | 'investorFileId' | 'subscriptionId'>,
  end: { how: 'accepted' | 'waived' } | { documentId: string },
): Promise<void> {
  const open = await tx
    .select({ id: t.request.id })
    .from(t.request)
    .where(and(eq(t.request.requirementId, item.id), eq(t.request.status, 'open')))
    .for('update')
  if (open.length === 0) return
  await closeTasks(tx, w, { requestIds: open.map((r) => r.id) })
  const answered = 'documentId' in end
  for (const r of open) {
    await tx
      .update(t.request)
      .set(answered ? { status: 'answered', answeredAt: w.now } : { status: 'closed' })
      .where(eq(t.request.id, r.id))
    await record(tx, w, {
      subjectType: 'request',
      subjectId: r.id,
      action: answered ? 'request.answered' : 'request.closed',
      after: answered
        ? { requirementId: item.id, documentId: end.documentId }
        : { requirementId: item.id, how: end.how },
    })
  }
  if (item.subscriptionId) await resumeAfterRequests(tx, w, item.subscriptionId)
  if (item.investorFileId) await resumeFileAfterRequests(tx, w, item.investorFileId)
}
