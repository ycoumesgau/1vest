import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { readCompanyDocument } from '../../../../../../../../../domain/institutional/company-review'

export const dynamic = 'force-dynamic'

/**
 * The document read in the viewer, as it stands (D1 (suite) v64 3 b « Lu le … »): the version
 * the viewer showed, refused when the file changed it since.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const b = (body ?? {}) as Record<string, unknown>
    return answer(
      await readCompanyDocument(
        database(),
        writer(),
        params.id as string,
        params.document,
        b.version,
      ),
    )
  },
  { body: true },
)
