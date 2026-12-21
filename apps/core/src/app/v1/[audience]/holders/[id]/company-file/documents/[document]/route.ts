import { database } from '../../../../../../../../api/context'
import { answer, documentStorage, route } from '../../../../../../../../api/domain'
import { pdfPageCount } from '../../../../../../../../domain/documents/pages'
import { companyDocumentPdf } from '../../../../../../../../domain/institutional/company-review'

export const dynamic = 'force-dynamic'

/** D1 (suite) v64 3 a « Lire »: the document as the file stands; signed, the stored piece. */
export const GET = route(async ({ params, writer }) => {
  const outcome = await companyDocumentPdf(
    database(),
    writer(),
    params.id as string,
    params.document,
    documentStorage(),
  )
  if (!outcome.ok) return answer(outcome)
  const bytes = Buffer.from(outcome.value.bytes)
  const pages = pdfPageCount(bytes)
  return new Response(bytes, {
    status: 200,
    headers: {
      ...(pages ? { 'x-page-count': String(pages) } : {}),
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${String(params.document).replace(/[^a-z_]/g, '')}.pdf"`,
      'cache-control': 'private, no-store',
    },
  })
})
