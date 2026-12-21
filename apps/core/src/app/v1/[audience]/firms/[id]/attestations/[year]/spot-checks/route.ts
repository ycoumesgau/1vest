import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { sendSpotCheck } from '../../../../../../../../domain/remuneration/spot-checks'

export const dynamic = 'force-dynamic'

/** BO-51 « Contrôler par sondage »: « Envoyer N demandes » (D3 v200). */
export const POST = route(
  async ({ params, body, writer }) =>
    answer(
      await sendSpotCheck(
        database(),
        writer(),
        params.id as string,
        Number(params.year),
        body ?? {},
      ),
    ),
  { body: true },
)
