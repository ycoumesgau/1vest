import { database } from '../../../../../../../api/context'
import { answer, obj, route, str } from '../../../../../../../api/domain'
import { forHolderOf } from '../../../../../../../api/subjects'
import { type BlockKind, saveBlock } from '../../../../../../../domain/files/blocks'
import { shownSavedBlock } from '../../../../../../../domain/reads'

export const dynamic = 'force-dynamic'

/**
 * Writes a new version of one block of the file. The back office says how it came (`source`:
 * `email`, `post` or `phone`), the day it was received (`receivedAt`, a Paris day) and why (`reason`); by phone, whom it
 * called (`callee`) and when (`calledAt`), both optional; by e-mail or post, the piece received
 * the entry rests on (`documentId`), held until the save publishes it.
 */
export const PUT = route(
  async ({ body, params, rights, writer }) => {
    const id = params.id as string
    const saved = await saveBlock(database(), writer(await forHolderOf('investor_file', id)), id, {
      kind: params.kind as BlockKind,
      data: obj(body, 'data') ?? {},
      validUntil: str(body, 'validUntil') ?? null,
      receivedAt: str(body, 'receivedAt') ?? null,
      reason: str(body, 'reason') ?? null,
      callee: str(body, 'callee') ?? null,
      calledAt: str(body, 'calledAt') ?? null,
      documentId: str(body, 'documentId') ?? null,
      readingOf: str(body, 'readingOf') ?? null,
      readFields: Array.isArray(body?.readFields)
        ? (body.readFields as unknown[]).filter((f): f is string => typeof f === 'string')
        : null,
    })
    // Answered as the read shows it: a staff session never reads a contact in clear here.
    return answer(
      saved.ok
        ? {
            ...saved,
            value: await shownSavedBlock(database(), rights, saved.value, process.env.DEMO_MAILBOX),
          }
        : saved,
    )
  },
  { body: true },
)
