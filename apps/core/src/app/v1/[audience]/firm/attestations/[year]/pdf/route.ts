import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { attestationPdf } from '../../../../../../../domain/households/attestation'

export const dynamic = 'force-dynamic'

/**
 * PAR-62 « Voir l'attestation » (`?part=all`) and the joined list « Voir » (`?part=list`),
 * `?locale=en` for its English, `?version=` for a version sent before (PAR-60 « Voir »). The firm
 * head only.
 */
export const GET = route(async ({ params, query, writer }) => {
  const part = query.get('part') === 'list' ? 'list' : 'all'
  const locale = query.get('locale') === 'en' ? 'en' : 'fr'
  const raw = query.get('version')
  const version = raw && /^\d{1,3}$/.test(raw) ? Number(raw) : undefined
  const outcome = await attestationPdf(
    database(),
    writer(),
    Number(params.year),
    part,
    locale,
    version,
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
})
