import { and, asc, eq, isNull, notExists, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { extractOf } from '../institutional/company-extract'
import { atomically, ok } from '../outcome'
import { lookupCompany } from '../registry/companies'
import { notify, record, type Writer } from '../write'
import { checkRegistry, fileFacts } from './registry-check'

/**
 * D2 v216 `PAR-26-kbis` 3: an extract saved while the national register did not answer « sera
 * comparé au registre dès qu'il répondra, et un écart vous serait signalé ici et par
 * notification ». The files' nightly run asks the register again for each current identity block
 * whose extract was saved `unavailable` and not compared since (no `file.registry_compared` line
 * of that piece after it): the answer is journaled for compliance, and a gap is told to the
 * adviser who saved the extract (`compared.by`, else who entered the block; `REGISTRY_GAP`, an e-mail that names no company, foundations 12).
 * Each file in its own transaction, the register asked outside any. Answers how many were
 * compared.
 */
export async function recheckRegistry(
  db: Database,
  w: Writer,
  lookup: typeof lookupCompany = lookupCompany,
): Promise<number> {
  const pending = await db
    .select({
      fileId: t.fileBlock.investorFileId,
      holderId: t.investorFile.holderId,
      data: t.fileBlock.data,
      enteredBy: t.fileBlock.enteredBy,
      // Who saved the extract: a later save of the block by the entity's team keeps it.
      savedBy: sql<string | null>`${t.fileBlock.data} -> 'registryExtract' -> 'compared' ->> 'by'`,
    })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
        eq(t.investorFile.isCurrent, 'yes'),
        sql`${t.fileBlock.data} -> 'registryExtract' -> 'compared' ->> 'state' = 'unavailable'`,
        // Compared once already: never again, so the 50 of a night are always new ones.
        notExists(
          db
            .select({ one: sql`1` })
            .from(t.timelineEvent)
            .where(
              and(
                eq(t.timelineEvent.subjectId, t.fileBlock.investorFileId),
                eq(t.timelineEvent.action, 'file.registry_compared'),
                sql`${t.timelineEvent.after} ->> 'documentId' = ${t.fileBlock.data} -> 'registryExtract' ->> 'documentId'`,
                sql`${t.timelineEvent.after} ->> 'later' = 'true'`,
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(t.fileBlock.createdAt))
    .limit(50)
  let compared = 0
  for (const p of pending) {
    const extract = extractOf(p.data)
    if (!extract) continue
    const facts = await fileFacts(db, p.fileId, w.now)
    if (!facts) continue
    const note = await checkRegistry(db, facts, extract, w.now, lookup)
    // Still no answer: asked again the next night.
    if (note.lines.some((l) => l.kind === 'register_unavailable')) continue
    const gap = note.lines.some((l) => l.kind !== 'file_differs')
    await atomically(db, async (tx) => {
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: p.fileId,
        holderId: p.holderId,
        action: 'file.registry_compared',
        after: {
          documentId: extract.documentId,
          later: true,
          lines: note.lines,
          compared: note.compared,
        },
        staffOnly: true,
      })
      const adviser = p.savedBy ?? p.enteredBy
      if (gap && adviser) {
        await notify(tx, w, [adviser], {
          code: 'REGISTRY_GAP',
          subjectType: 'investor_file',
          subjectId: p.fileId,
          target: '/clients/mises-a-jour',
        })
      }
      return ok(null)
    })
    compared++
  }
  return compared
}
