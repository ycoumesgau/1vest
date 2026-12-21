import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { staffAttestationPdf } from '../../../../../../../../domain/remuneration/firm-remuneration'

export const dynamic = 'force-dynamic'

/**
 * BO-51 « Ouvrir l'attestation 2025 »: a year's version in force, `?locale=en` for English;
 * `?version=1`, a version a correction replaced (« Ouvrir la version 1 »).
 */
export const GET = route(async ({ params, query, rights }) => {
  const locale = query.get('locale') === 'en' ? 'en' : 'fr'
  const version = query.get('version')
  const outcome = await staffAttestationPdf(
    database(),
    rights,
    params.id as string,
    Number(params.year),
    locale,
    version === null ? undefined : Number(version),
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
