import { authConfig, database } from '../../../../../../../../api/context'
import { answer, route, str } from '../../../../../../../../api/domain'
import { screeningProvider } from '../../../../../../../../domain/files/live-screening'
import { sendEntityUpdate } from '../../../../../../../../domain/institutional/entity-update-service'

export const dynamic = 'force-dynamic'

/** INV-71 « Envoyer à 1vest » `{ code }`: the update goes to compliance's review. */
export const POST = route(
  async ({ body, params, rights, writer }) =>
    answer(
      await sendEntityUpdate(
        database(),
        writer(),
        params.id as string,
        { method: str(body, 'method') === 'face_id' ? 'face_id' : 'email_code', code: body.code },
        authConfig().secret,
        screeningProvider(database(), rights.userId),
      ),
    ),
  { body: true },
)
