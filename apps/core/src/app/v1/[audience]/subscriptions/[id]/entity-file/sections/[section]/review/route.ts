import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../../api/file-of'
import { screeningProvider } from '../../../../../../../../../domain/files/live-screening'
import { sendSection } from '../../../../../../../../../domain/institutional/entity-file'

export const dynamic = 'force-dynamic'

/**
 * INV-61: a section of the entity's file goes to compliance's review; the first one starts the
 * KYB and sends the file. 409 `items_missing` or `already_in_review`.
 */
export const POST = route(
  async ({ rights, params, path, writer }) =>
    answer(
      await sendSection(
        database(),
        writer(),
        fileOf({ params, path }),
        params.section as string,
        screeningProvider(database(), rights.userId),
      ),
    ),
  { body: true },
)
