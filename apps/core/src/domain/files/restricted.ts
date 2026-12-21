import { and, desc, eq, inArray } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { type Refusal, wrongStatus } from '../outcome'
import type { Tx } from '../write'

/**
 * A file restricted after escalation blocks new operations (foundations 6.3 and 8.4): no new
 * order, and no signature of an order prepared before (D1 v228 `AccueilRestreinte`, « Signature
 * suspendue, en attente de votre mise à jour »). Distributions and reporting go on. The refusal
 * of a write on an order whose holder's current file is restricted, or null.
 */
export async function restrictedRefusal(
  db: Pick<Database, 'select'> | Tx,
  holderId: string | null,
): Promise<Refusal | null> {
  if (!holderId) return null
  const [file] = await db
    .select({ status: t.investorFile.status })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  return file?.status === 'restricted' ? wrongStatus('file_restricted') : null
}

/**
 * The refusal of a signature on an order whose holder's current file blocks it, or null: a
 * restricted file suspends it until its update (`file_restricted`, 8.4), a file 1vest refused
 * takes none (`file_rejected`, D1 suite v18 `DossierRefuseAppels`, #981), by any door.
 */
export async function signingRefusal(
  db: Pick<Database, 'select'> | Tx,
  holderId: string | null,
): Promise<Refusal | null> {
  if (!holderId) return null
  const [file] = await db
    .select({ status: t.investorFile.status })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (file?.status === 'restricted') return wrongStatus('file_restricted')
  return file?.status === 'rejected' ? wrongStatus('file_rejected') : null
}

/**
 * When compliance restricted each of these restricted files (« Opérations restreintes depuis le
 * … », D2 v197 PAR-avant-clic 1 a, 1 b): the last `file.restricted` line of each, by file id.
 */
export const restrictedSince = (db: Pick<Database, 'select'> | Tx, fileIds: string[]) =>
  lastLine(db, fileIds, ['file.restricted'])

/**
 * When each of these files in 1vest's hands was sent there (« En revue chez 1vest depuis le
 * … », D2 v197 PAR-avant-clic 2 a, 2 b): its last submission line, by file id.
 */
export const submittedSince = (db: Pick<Database, 'select'> | Tx, fileIds: string[]) =>
  lastLine(db, fileIds, ['file.submitted', 'file.update_submitted'])

/**
 * When each of these files was refused by 1vest (« Non validé, décision de 1vest du … », D1
 * suite v11 `DossierEnRevue`, #938): its last `file.rejected` line, by file id.
 */
export const rejectedSince = (db: Pick<Database, 'select'> | Tx, fileIds: string[]) =>
  lastLine(db, fileIds, ['file.rejected'])

async function lastLine(
  db: Pick<Database, 'select'> | Tx,
  fileIds: string[],
  actions: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (fileIds.length === 0) return out
  const lines = await db
    .select({ fileId: t.timelineEvent.subjectId, at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        inArray(t.timelineEvent.subjectId, fileIds),
        inArray(t.timelineEvent.action, actions),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  for (const l of lines) if (l.fileId && !out.has(l.fileId)) out.set(l.fileId, l.at.toISOString())
  return out
}
