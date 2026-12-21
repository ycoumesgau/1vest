import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { previewCentralisation } from '../../../../../domain/reads/backoffice'

export const dynamic = 'force-dynamic'

/** BO-81 « Aperçu »: `?shareClassId=` and `?cutOffDate=` (YYYY-MM-DD), nothing written. */
export const GET = route(async ({ rights, query }) =>
  answer(
    await previewCentralisation(database(), rights, {
      shareClassId: query.get('shareClassId') ?? '',
      cutOffDate: query.get('cutOffDate') ?? '',
    }),
  ),
)
