import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { abandonCorrection } from '../../../../../../../../domain/households/attestation'

export const dynamic = 'force-dynamic'

/** PAR-60 « Abandonner » the correction in preparation (D2 v148 `PAR-62-suite`, state 6). */
export const POST = route(
  async ({ params, writer }) =>
    answer(await abandonCorrection(database(), writer(), Number(params.year))),
  { body: true },
)
