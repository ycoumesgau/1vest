import { database } from '../../../../../../../../../api/context'
import { answer, documentStorage, route } from '../../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../../api/file-of'
import { pdfPageCount } from '../../../../../../../../../domain/documents/pages'
import { taxFormPdf } from '../../../../../../../../../domain/institutional/entity-tax'

export const dynamic = 'force-dynamic'

/** INV-65 « Voir le formulaire »: the form as the answers stand; signed, the stored piece. */
export const GET = route(async ({ rights, params, path }) => {
  const outcome = await taxFormPdf(
    database(),
    rights,
    fileOf({ params, path }),
    new Date(),
    documentStorage() ?? undefined,
  )
  if (!outcome.ok) return answer(outcome)
  const bytes = Buffer.from(outcome.value.bytes)
  const pages = pdfPageCount(bytes)
  return new Response(bytes, {
    status: 200,
    headers: {
      // The reader's « Page 2 sur 3 » before the signature (INV-68's viewer).
      ...(pages ? { 'x-page-count': String(pages) } : {}),
      'content-type': 'application/pdf',
      'content-disposition': 'inline; filename="auto-certification-fiscale.pdf"',
      'cache-control': 'private, no-store',
    },
  })
})
