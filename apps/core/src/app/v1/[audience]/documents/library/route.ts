import { database } from '../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../api/domain'
import { library, publishLibraryDocument } from '../../../../../domain/documents/library'

export const dynamic = 'force-dynamic'

/**
 * BO-70 « Documents » (D3 v160): the library, the newest first, with its filters
 * (`class`, `category`, `fundId`, `holder`: a name or a reference, `published`: `30d`, `3m`,
 * `12m`, `year` or `last_year`; `state`: `published`, `withdrawn` or `all`, D3 v202 #865).
 */
export const GET = route(async ({ rights, query }) =>
  answer(
    await library(
      database(),
      rights,
      {
        class: query.get('class') ?? undefined,
        category: query.get('category') ?? undefined,
        fundId: query.get('fundId') ?? undefined,
        holder: query.get('holder') ?? undefined,
        published: query.get('published') ?? undefined,
        state: query.get('state') ?? undefined,
      },
      new Date(),
    ),
  ),
)

/**
 * « Publier le document »: `{ key, fileName, category, title, fundId, shareClassId, holderId,
 * subscriptionId, periodEnd, language }`. Answers `{ document, notified }`, 201.
 */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    const holderId = typeof body.holderId === 'string' ? body.holderId : null
    return answer(await publishLibraryDocument(database(), writer(holderId), storage, body), 201)
  },
  { body: true },
)
