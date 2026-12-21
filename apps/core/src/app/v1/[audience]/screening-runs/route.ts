import { database } from '../../../../api/context'
import { answer, route, str } from '../../../../api/domain'
import { screeningProvider } from '../../../../domain/files/live-screening'
import { relaunchScreening } from '../../../../domain/files/screening-monitor'
import { getScreeningRuns } from '../../../../domain/reads/screening'

export const dynamic = 'force-dynamic'

const instant = (v: string | null) => {
  const d = v ? new Date(v) : null
  return d && !Number.isNaN(d.getTime()) ? d : null
}

/**
 * BO-44 « Exécutions »: one line per subject screened, newest first. `?subject=` (a name or an
 * order's reference), `?trigger=` (`file_submitted`, `subscription`, `scheduled`, `manual`),
 * `?result=` (`hits`, `none`), `?since=` and `?until=` (ISO times), `?pass=` (one scheduled
 * pass), `?holder=` (one holder's runs), `?page=` (from 1), `?perPage=` (8 by default, 100 at most). Compliance's only.
 */
export const GET = route(async ({ rights, query }) =>
  answer(
    await getScreeningRuns(database(), rights, {
      subject: query.get('subject') ?? undefined,
      trigger: query.get('trigger') ?? undefined,
      result: query.get('result') ?? undefined,
      since: instant(query.get('since')),
      until: instant(query.get('until')),
      pass: query.get('pass') ?? undefined,
      holder: query.get('holder') ?? undefined,
      page: Number(query.get('page')) || 1,
      perPage: Number(query.get('perPage')) || undefined,
    }),
  ),
)

/**
 * « Relancer un criblage » `{ holderId }`: compliance screens a holder now; 503
 * `provider_unavailable` when the provider does not answer (nothing screened).
 */
export const POST = route(
  async ({ body, writer }) => {
    const db = database()
    const w = writer()
    return answer(
      await relaunchScreening(
        db,
        w,
        str(body, 'holderId') ?? '',
        screeningProvider(db, w.rights.userId),
      ),
      201,
    )
  },
  { body: true },
)
