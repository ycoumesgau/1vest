import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { ribPdf } from '../../../../../../domain/payments/rib'

export const dynamic = 'force-dynamic'

/**
 * « Télécharger le RIB » (#1264, D0 v107 `RibPdf`): the bank details of the transfer the order
 * awaits, as a PDF. 404 when no transfer is awaited, or when the caller cannot read the order.
 */
export const GET = route(async ({ params, writer }) => {
  const outcome = await ribPdf(database(), writer(), params.id as string)
  if (!outcome.ok) return answer(outcome)
  return new Response(Buffer.from(outcome.value.bytes), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${outcome.value.filename}"`,
      'cache-control': 'private, no-store',
    },
  })
})
