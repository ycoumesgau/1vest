import { database } from '../../../../../api/context'
import { answer, later, route } from '../../../../../api/domain'
import { translator } from '../../../../../api/holdings-engines'
import { withoutSource } from '../../../../../domain/funds/service'
import { correctHolding, deleteHolding } from '../../../../../domain/holdings/holdings'
import { translateHolding } from '../../../../../domain/holdings/translation'

export const dynamic = 'force-dynamic'
/** The machine's English is asked after the answer, inside this function's life. */
export const maxDuration = 300

/**
 * BO-63 « Corriger », « Enregistrer »: any of `name`, `weightBp`, `sector`, `country`,
 * `activity` (`{ fr, en? }` or null: an English that differs is a person's, an English left
 * out or emptied is the machine's to translate again, #533), `asOf`, `sourceDocumentId`, `sourcePage`, `sourcePageLast`,
 * and `basis` on a date whose lines were all added by hand (D3 v154); the line as listed.
 */
export const PATCH = route(
  async ({ body, params, writer }) => {
    const w = writer()
    const id = params.id as string
    const corrected = await correctHolding(database(), w, id, withoutSource(body))
    // A French whose English is the machine's, or left empty, sent in this correction:
    // translated after the answer (a line still waiting for an earlier call is not asked twice).
    const sentActivity =
      typeof body === 'object' && body !== null && Object.hasOwn(body, 'activity')
    if (corrected.ok && sentActivity && corrected.value.translation === 'running')
      later(async () => {
        await translateHolding(database(), { ...w, now: new Date() }, translator(), id)
      })
    return answer(corrected)
  },
  { body: true },
)

/** BO-63 « Supprimer la ligne » (D3 v154): a line added by hand; 409 for an imported one. */
export const DELETE = route(async ({ params, writer }) => {
  const deleted = await deleteHolding(database(), writer(), params.id as string)
  return deleted.ok ? new Response(null, { status: 204 }) : answer(deleted)
})
