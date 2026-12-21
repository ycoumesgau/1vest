import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { transmitCompanyReport } from '../../../../../../../../../domain/institutional/company-review'

export const dynamic = 'force-dynamic'

/**
 * « Transmettre à 1vest » (D2 v212 5): INV-62's « Signaler une erreur du registre », filled with
 * the representative's words and proof (`lines`, `text`, `documentId`), goes to compliance.
 */
export const POST = route(
  async ({ params, body, writer }) =>
    answer(
      await transmitCompanyReport(
        database(),
        writer(),
        params.id as string,
        params.section,
        (body ?? {}) as Record<string, unknown>,
      ),
    ),
  { body: true },
)
