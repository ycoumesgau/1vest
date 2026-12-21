import { eq } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { record, type Writer } from '../write'
import { FUND_DOCUMENTS, type FundDocument, openingsOf } from './commitment'

type Subscription = typeof t.subscription.$inferSelect

/** The statuses phase 3 is open in (investor PRD 10.1: once the vehicle is chosen). */
export const COMMITMENT_OPEN = [
  'vehicle_selected',
  'kyb_in_progress',
  'compliance_approved',
] as const

/**
 * INV-67 « Documents du fonds »: one document of the fund opened for the commitment, with its
 * version and time, by a person of the team who prepares or signs. Never on behalf. Opening it
 * again records the newer opening.
 */
export async function openFundDocument(
  db: Database,
  w: Writer,
  id: string,
  input: { category?: unknown; version?: unknown },
): Promise<Outcome<Subscription>> {
  const target = { kind: 'subscription' as const, id }
  const read = await authorize(db, w.rights, 'subscription.read', target)
  if (!read.allowed) return notFound()
  const fill = await authorize(db, w.rights, 'subscription.fill', target)
  const sign = fill.allowed ? fill : await authorize(db, w.rights, 'subscription.sign', target)
  if (!sign.allowed || w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  const category = FUND_DOCUMENTS.find((c) => c === input.category) as FundDocument | undefined
  if (!category) return invalid({ category: FUND_DOCUMENTS.join('|') })
  const version = typeof input.version === 'string' ? input.version.trim() : ''
  if (version.length === 0 || version.length > 100) return invalid({ version: 'required' })
  return atomically(db, async (tx) => {
    const [sub] = await tx
      .select()
      .from(t.subscription)
      .where(eq(t.subscription.id, id))
      .for('update')
    if (sub?.channel !== 'institutional') return notFound()
    if (!(COMMITMENT_OPEN as readonly string[]).includes(sub.status)) return wrongStatus(sub.status)
    const opening = { version, at: w.now.toISOString(), userId: w.rights.userId }
    const [after] = await tx
      .update(t.subscription)
      .set({
        answers: {
          ...sub.answers,
          fundDocumentsOpened: { ...openingsOf(sub), [category]: opening },
        },
      })
      .where(eq(t.subscription.id, id))
      .returning()
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: id,
      holderId: sub.holderId,
      action: 'subscription.fund_document_opened',
      after: { category, version },
    })
    return ok(after as Subscription)
  })
}
