import { database } from '../../../../../../../../../api/context'
import { answer, later, route } from '../../../../../../../../../api/domain'
import { translator } from '../../../../../../../../../api/holdings-engines'
import { withoutSource } from '../../../../../../../../../domain/funds/service'
import { keepImport } from '../../../../../../../../../domain/holdings/import'
import { translateHoldings } from '../../../../../../../../../domain/holdings/translation'
import { ok } from '../../../../../../../../../domain/outcome'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

/**
 * BO-63 « Garder les N lignes » (D3 v151): the lines read replace those of their date; 200
 * `{ kept, asOf }`. The body may name the `basis` the person checked (D3 v158). The English of each activity is translated after the answer (« La traduction
 * anglaise de l'activité suit »).
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const w = writer()
    const kept = await keepImport(
      database(),
      w,
      params.id as string,
      params.reading as string,
      withoutSource(body),
    )
    if (!kept.ok) return answer(kept)
    const { ids, ...shown } = kept.value
    later(() => translateHoldings(database(), { ...w, now: new Date() }, translator(), ids))
    return answer(ok(shown))
  },
  { body: true, ids: ['id', 'reading'] },
)
