import { LEGAL_PAGES, type Locale, type MessageKey, t } from '@1vest/i18n'

export type LegalPage = keyof typeof LEGAL_PAGES

const fill = (text: string, locale: Locale) =>
  text
    .replaceAll('{{publisher}}', t('legal.publisher', locale))
    .replaceAll('{{contact}}', t('legal.contact', locale))

/**
 * The sections a link points to, by page and number, in each language: the store's account
 * deletion address is `1vest.app/confidentialite#supprimer-mon-compte` (Google Play).
 */
export const LEGAL_ANCHORS: Partial<Record<LegalPage, Record<number, Record<Locale, string>>>> = {
  privacy: { 11: { fr: 'supprimer-mon-compte', en: 'delete-my-account' } },
}

/** The sections of one footer page, in a language (keys `legal.<page>.<n>.t` and `.b`). */
export function legalSections(page: LegalPage, locale: Locale) {
  return Array.from({ length: LEGAL_PAGES[page] }, (_, i) => ({
    id: LEGAL_ANCHORS[page]?.[i + 1]?.[locale],
    title: t(`legal.${page}.${i + 1}.t` as MessageKey, locale),
    body: fill(t(`legal.${page}.${i + 1}.b` as MessageKey, locale), locale),
  }))
}

export const legalLead = (page: LegalPage, locale: Locale) =>
  t(`legal.${page}.lead` as MessageKey, locale)

/** A footer page's text: the same in the panel, the portal's public page and the store's page. */
export function LegalDocument({
  page,
  locale,
  headings = 'h2',
}: {
  page: LegalPage
  locale: Locale
  headings?: 'h2' | 'h3'
}) {
  const Heading = headings
  return (
    <div className="iv-portal-legal" lang={locale}>
      <p className="iv-portal-legal__lead">{legalLead(page, locale)}</p>
      {legalSections(page, locale).map((s) => (
        <section key={s.title} id={s.id}>
          <Heading className="iv-t-title-3">{s.title}</Heading>
          <p>{s.body}</p>
        </section>
      ))}
      <p className="iv-portal-legal__date">{t('legal.updated', locale)}</p>
    </div>
  )
}
