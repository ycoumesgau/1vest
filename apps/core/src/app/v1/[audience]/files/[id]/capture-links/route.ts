import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { createCaptureLink } from '../../../../../../domain/documents/capture'

export const dynamic = 'force-dynamic'

/** MOB-06 (#443): a link for the phone to send one photo to one piece of the file. */
export const POST = route(
  async ({ rights, params, body }) =>
    answer(
      await createCaptureLink(database(), rights, {
        fileId: params.id as string,
        category: body.category,
        requirementId: body.requirementId,
        personId: body.personId,
      }),
      201,
    ),
  { body: true },
)
