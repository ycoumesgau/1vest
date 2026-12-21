import { answer, route } from '../../../../api/domain'
import { glossaryLocale } from '../../../../api/glossary'
import { cmsPayload, readGlossary } from '../../../../cms/glossary/read'
import { invalid } from '../../../../domain/outcome'

export const dynamic = 'force-dynamic'

/**
 * The lexicon (foundations 3.1, #92) for the help of a term and the lexicon panel: the entries
 * the session's audience sees, in `?locale=fr|en` or the account's language. Searched by the
 * portal (D0 v53): the list is short.
 */
export const GET = route(async ({ rights, query }) => {
  const locale = await glossaryLocale(query, rights)
  if (locale === 'invalid') return answer(invalid({ locale: 'fr_or_en' }))
  const entries = await readGlossary(await cmsPayload(), rights.audience, locale)
  return answer({ ok: true, value: { locale, entries } })
})
