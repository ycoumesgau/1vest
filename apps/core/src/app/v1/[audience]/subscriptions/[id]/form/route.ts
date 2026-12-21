import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { formPdf } from '../../../../../../domain/signing/service'

export const dynamic = 'force-dynamic'

/** The subscription form of the order as it stands, as a PDF to read before signing (INV-54). */
export const GET = route(async ({ params, writer }) => {
  const outcome = await formPdf(database(), writer(), params.id as string)
  if (!outcome.ok) return answer(outcome)
  return new Response(Buffer.from(outcome.value.bytes), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${outcome.value.filename}"`,
      'cache-control': 'private, no-store',
    },
  })
})
