import { database } from '../../../../../api/context'
import { answer, documentStorage, later, route } from '../../../../../api/domain'
import { currentVisitor } from '../../../../../domain/db/context'
import { announceReset, previewReset, runWhenDue } from '../../../../../domain/demo/countdown'

export const dynamic = 'force-dynamic'
// The server runs the reset when its countdown ends, after the answer (`runWhenDue`): ten seconds
// and the whole seed written again.
export const maxDuration = 120

/**
 * BO-94 (D3 v233): what a reset (`?gesture=demo|full|{checkpoint}`) erases and keeps, and the
 * people active in the last five minutes, before it is confirmed.
 */
export const GET = route(async ({ rights, query, writer, ip }) =>
  answer(
    await previewReset(
      database(),
      {
        w: writer(),
        visitor: currentVisitor()?.visitor ?? null,
        ip,
        sessionId: rights.sessionId,
        now: new Date(),
      },
      query.get('gesture'),
    ),
  ),
)

/** BO-94, confirmed: `{ gesture, code? }` announces the reset, which runs in 10 seconds. */
export const POST = route(
  async ({ body, writer, ip }) => {
    const who = { w: writer(), visitor: currentVisitor()?.visitor ?? null, ip, now: new Date() }
    const announced = await announceReset(database(), who, body)
    if (announced.ok) {
      const id = announced.value.id
      later(async () => {
        await runWhenDue(database(), id, who, process.env, documentStorage())
      })
    }
    return answer(announced, 201)
  },
  { body: true },
)
