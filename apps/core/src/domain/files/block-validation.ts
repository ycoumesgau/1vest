import { and, eq, isNull } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { fileBlockKind } from '../db/schema/enums'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { record, type Writer } from '../write'
import { lock } from './service'
import { sentUpdate } from './update'

type Block = typeof t.fileBlock.$inferSelect

const versionOf = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : null)

/**
 * « Valider le bloc » (D3 v172 `BO-41-mise-a-jour`): on an update the holder sent, compliance
 * validates each changed block on its own, before deciding on the update. `{ kind, version }`
 * names the current version it read: a block changed since is not validated blind. The block
 * is up to date from then on; the decision (`approve`) validates whatever is still waiting.
 * Only on a file in review after an update: a first file's blocks are validated by its approval.
 */
export async function validateBlock(
  db: Database,
  w: Writer,
  fileId: string,
  input: { kind?: unknown; version?: unknown },
): Promise<Outcome<Block>> {
  const decision = await authorize(db, w.rights, 'file.decide', {
    kind: 'investor_file',
    id: fileId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const kind = (fileBlockKind.enumValues as readonly unknown[]).includes(input.kind)
    ? (input.kind as Block['kind'])
    : null
  const version = versionOf(input.version)
  if (!kind || version === null) {
    return invalid({
      ...(kind ? {} : { kind: 'required' }),
      ...(version ? {} : { version: 'required' }),
    })
  }
  return atomically(db, async (tx) => {
    const file = await lock(tx, fileId)
    // A current file only: an earlier version's blocks are history, never validated now.
    if (file.isCurrent !== 'yes') return wrongStatus('superseded')
    if (file.status !== 'in_review') return wrongStatus(file.status)
    if (!(await sentUpdate(tx, file))) return wrongStatus(file.status)
    const [block] = await tx
      .select()
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, kind),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    if (!block) return notFound()
    if (block.version !== version) return invalid({ version: 'changed' })
    if (block.status !== 'pending_validation') return wrongStatus(block.status)
    const [after] = await tx
      .update(t.fileBlock)
      .set({ status: 'up_to_date', validatedBy: w.rights.userId, validatedAt: w.now })
      .where(eq(t.fileBlock.id, block.id))
      .returning()
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: fileId,
      holderId: file.holderId,
      action: 'file.block_validated',
      after: { kind, version },
      staffOnly: true,
    })
    return ok(after as Block)
  })
}
