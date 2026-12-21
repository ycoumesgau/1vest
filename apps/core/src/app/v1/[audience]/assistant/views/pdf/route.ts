import { pdfResponse, toolContextOf } from '../../../../../../api/assistant'
import { answer, route } from '../../../../../../api/domain'
import { answerViewPdf } from '../../../../../../domain/assistant/pins'
import { invalid } from '../../../../../../domain/outcome'

export const dynamic = 'force-dynamic'

/**
 * « Exporter en PDF » of a view in an answer (#447, D0 v104): `{ conversationId, toolCallId,
 * locale? }`, the `render_view` of the user's own conversation, filled now.
 */
export const POST = route(
  async ({ rights, body }) => {
    const ctx = await toolContextOf(rights, body.locale)
    if (!ctx) return answer(invalid({ locale: 'fr_or_en' }))
    const pdf = await answerViewPdf(ctx, {
      conversationId: body.conversationId,
      toolCallId: body.toolCallId,
    })
    return pdf.ok ? pdfResponse(pdf.value) : answer(pdf)
  },
  { body: true },
)
