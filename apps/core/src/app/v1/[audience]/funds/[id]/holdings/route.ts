import { database } from '../../../../../../api/context'
import { answer, later, route } from '../../../../../../api/domain'
import { translator } from '../../../../../../api/holdings-engines'
import { withoutSource } from '../../../../../../domain/funds/service'
import { addHolding, fundHoldings } from '../../../../../../domain/holdings/holdings'
import { translateHolding } from '../../../../../../domain/holdings/translation'

export const dynamic = 'force-dynamic'
/** The machine's English is asked after the answer, inside this function's life. */
export const maxDuration = 300

/** BO-63 « Participations du fonds »: the lines of the fund's latest report, under `fund.manage`. */
export const GET = route(async ({ rights, params }) =>
  answer(await fundHoldings(database(), rights, params.id as string)),
)

/**
 * BO-63 « Ajouter la participation »: `{ name, asOf, sourceDocumentId }` and any of `weightBp`,
 * `sector`, `country`, `activity` (`{ fr, en? }`: an English left out is translated by the
 * machine, #533), `sourcePage`, `sourcePageLast`, and `basis` for a weight at a
 * date with no weighted line yet (D3 v152, v155); 201 with the line as listed.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const w = writer()
    const added = await addHolding(database(), w, params.id as string, withoutSource(body))
    // An activity given without its English: the machine translates it after the answer.
    if (added.ok && added.value.translation === 'running') {
      const id = added.value.id
      later(async () => {
        await translateHolding(database(), { ...w, now: new Date() }, translator(), id)
      })
    }
    return answer(added, 201)
  },
  { body: true },
)
