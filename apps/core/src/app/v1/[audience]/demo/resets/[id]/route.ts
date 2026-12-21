import { database } from '../../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../../api/domain'
import { json } from '../../../../../../api/handler'
import { currentVisitor } from '../../../../../../domain/db/context'
import { cancelReset, runReset } from '../../../../../../domain/demo/countdown'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'

export const dynamic = 'force-dynamic'
// The reset writes the whole seed again, or its end is awaited when the server runs it.
export const maxDuration = 120

/**
 * BO-94: `{ action: 'cancel' | 'run', token }` on a reset announced. « Annuler » before it runs;
 * `run` once its countdown ended, by whoever announced it.
 */
export const POST = route(
  async ({ params, body, writer, ip }) => {
    const who = { w: writer(), visitor: currentVisitor()?.visitor ?? null, ip, now: new Date() }
    const input = { id: params.id, token: body.token }
    if (body.action === 'cancel') return answer(await cancelReset(database(), who, input))
    if (body.action !== 'run') return json(400, { error: 'invalid', fields: { action: 'unknown' } })
    try {
      return answer(await runReset(database(), who, input, process.env, documentStorage()))
    } catch (e) {
      // The signed form of a retail checkpoint is filed in the bucket (INV-54).
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)
