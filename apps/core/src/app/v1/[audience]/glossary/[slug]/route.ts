import { answer, route } from '../../../../../api/domain'
import { glossaryLocale } from '../../../../../api/glossary'
import { cmsPayload, readGlossaryEntry } from '../../../../../cms/glossary/read'
import { invalid, notFound } from '../../../../../domain/outcome'

export const dynamic = 'force-dynamic'

/** One entry of the lexicon, as the list gives it; 404 when the session's audience does not see it. */
export const GET = route(
  async ({ rights, params, query }) => {
    const locale = await glossaryLocale(query, rights)
    if (locale === 'invalid') return answer(invalid({ locale: 'fr_or_en' }))
    const entry = await readGlossaryEntry(
      await cmsPayload(),
      rights.audience,
      locale,
      params.slug ?? '',
    )
    return answer(entry ? { ok: true, value: { locale, entry } } : notFound())
  },
  { ids: [] },
)
