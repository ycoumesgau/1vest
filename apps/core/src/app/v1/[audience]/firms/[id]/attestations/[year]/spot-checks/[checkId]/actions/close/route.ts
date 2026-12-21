import { database } from '../../../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../../../api/domain'
import { closeSpotCheck } from '../../../../../../../../../../../domain/remuneration/spot-checks'

export const dynamic = 'force-dynamic'

/** BO-51 « Clore le contrôle » (D3 v200 `BO-51-sondage-suivi-etats`). */
export const POST = route(async ({ params, writer }) =>
  answer(
    await closeSpotCheck(
      database(),
      writer(),
      params.id as string,
      Number(params.year),
      params.checkId as string,
    ),
  ),
)
