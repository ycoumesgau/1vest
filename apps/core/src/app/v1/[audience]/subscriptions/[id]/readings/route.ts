import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getReadings, recordReading } from '../../../../../../domain/signing/service'

export const dynamic = 'force-dynamic'

/**
 * « Lisez les documents » (INV-54, foundations 10): the caller's readings of the order's key
 * information document, fund rules and subscription form, each in its version now.
 */
export const GET = route(async ({ params, writer }) =>
  answer(await getReadings(database(), writer(), params.id as string)),
)

/** `{ category, version, page, done? }`: the page reached, and the end once the last was shown. */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await recordReading(database(), writer(), params.id as string, {
        category: body.category,
        version: body.version,
        page: body.page,
        done: body.done,
      }),
    ),
  { body: true },
)
