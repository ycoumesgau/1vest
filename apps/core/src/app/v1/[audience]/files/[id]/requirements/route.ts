import { database } from '../../../../../../api/context'
import { answer, route, shown, str } from '../../../../../../api/domain'
import { addRequirement, shownRequirement } from '../../../../../../domain/files/requirements'

export const dynamic = 'force-dynamic'

/** Compliance asks one more item of the file, with the reason the addressee reads (PRD 10.2). */
export const POST = route(
  async ({ body, params, rights, writer }) =>
    answer(
      shown(
        await addRequirement(
          database(),
          writer(),
          { investorFileId: params.id as string },
          { kind: str(body, 'kind') ?? '', reason: str(body, 'reason') ?? '' },
        ),
        (item) => shownRequirement(rights, item),
      ),
      201,
    ),
  { body: true },
)
