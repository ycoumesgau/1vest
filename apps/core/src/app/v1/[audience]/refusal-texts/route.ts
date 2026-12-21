import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { refusalTextsFor } from '../../../../domain/files/refusal-texts-read'

export const dynamic = 'force-dynamic'

/**
 * The texts of a refusal as BO-94 « Conformité » holds them, in the reader's language: a piece's
 * (`?requirement=`) or a file's shared reasons (`?file=`). The back office's only (#574).
 */
export const GET = route(async ({ rights, query }) =>
  answer(
    await refusalTextsFor(database(), rights, {
      requirement: query.get('requirement'),
      file: query.get('file'),
    }),
  ),
)
