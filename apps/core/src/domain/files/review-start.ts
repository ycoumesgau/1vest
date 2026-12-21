import { eq } from 'drizzle-orm'
import * as t from '../db/schema'
import { record, type Tx, type Writer } from '../write'

type InvestorFile = typeof t.investorFile.$inferSelect

/**
 * A submitted file enters review (foundations 6.3, `submitted` → `in_review`): by the action
 * `start_review`, or when a compliance user takes its « Revoir le dossier » task (BO-10's
 * « Prendre », or « Ouvrir » on a task nobody holds), as D3 draws BO-41: « Dossier en revue »,
 * « Conformité, Isabelle K. (vous), depuis le … ». Its pieces are decided only in review. The
 * file is locked; any other status is left as it is, and null says so.
 */
export async function beginReview(tx: Tx, w: Writer, fileId: string): Promise<InvestorFile | null> {
  const [file] = await tx
    .select()
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
    .for('update')
  if (file?.status !== 'submitted') return null
  const [after] = await tx
    .update(t.investorFile)
    .set({ status: 'in_review' })
    .where(eq(t.investorFile.id, file.id))
    .returning()
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId: file.holderId,
    action: 'file.review_started',
    before: { status: file.status },
    after: { status: 'in_review' },
    reason: null,
    staffOnly: false,
  })
  return after as InvestorFile
}
