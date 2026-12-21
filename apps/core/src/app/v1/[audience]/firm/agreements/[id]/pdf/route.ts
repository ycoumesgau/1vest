import { database } from '../../../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../../domain/documents/storage'
import { agreementPdf } from '../../../../../../../domain/remuneration/firm-documents'

export const dynamic = 'force-dynamic'

/**
 * PAR-51: a version of the firm's distribution agreement as a PDF, `?locale=en` for its English;
 * the file the firm signed once the middle office dropped it (BO-51, step 3c).
 */
export const GET = route(async ({ rights, params, query }) => {
  const locale = query.get('locale') === 'en' ? 'en' : 'fr'
  try {
    const outcome = await agreementPdf(
      database(),
      rights,
      params.id as string,
      locale,
      documentStorage(),
    )
    if (!outcome.ok) return answer(outcome)
    return new Response(Buffer.from(outcome.value.bytes), {
      status: 200,
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `inline; filename="${outcome.value.fileName}"`,
        'cache-control': 'private, no-store',
      },
    })
  } catch (e) {
    if (e instanceof StorageUnavailable) return storageUnavailable()
    throw e
  }
})
