import { pdfResponse, toolContextOf } from '../../../../../../../api/assistant'
import { answer, route } from '../../../../../../../api/domain'
import { pinPdf } from '../../../../../../../domain/assistant/pins'
import { invalid } from '../../../../../../../domain/outcome'

export const dynamic = 'force-dynamic'

/** « Exporter en PDF » of a pinned view (#447, D0 v104): filled now, `?locale=en` for English. */
export const GET = route(async ({ rights, params, query }) => {
  const ctx = await toolContextOf(rights, query.get('locale') ?? undefined)
  if (!ctx) return answer(invalid({ locale: 'fr_or_en' }))
  const pdf = await pinPdf(ctx, params.id as string)
  return pdf.ok ? pdfResponse(pdf.value) : answer(pdf)
})
