import { t } from '@1vest/i18n'
import { locale as localeOf } from '@1vest/portal/server'
import { ButtonLink, Icon } from '@1vest/ui'
import NextLink from 'next/link'

/**
 * A journey's order the adviser does not read, or one past the step asked: the space's page, in
 * the journey's frame. The journey has no title bar, so the page names itself with its h1.
 */
export default async function JourneyNotFound() {
  const locale = await localeOf('partner')
  return (
    <div className="iv-empty">
      <span className="iv-empty__icon">
        <Icon name="search" size="lg" />
      </span>
      <h1 className="iv-t-title-3">{t('partner.not_found.title', locale)}</h1>
      <p className="iv-t-body">{t('partner.not_found.body', locale)}</p>
      <ButtonLink as={NextLink} variant="secondary" href="/">
        {t('partner.not_found.back', locale)}
      </ButtonLink>
    </div>
  )
}
