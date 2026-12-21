import { t } from '@1vest/i18n'
import { locale as localeOf } from '@1vest/portal/server'
import { ButtonLink, EmptyState } from '@1vest/ui'
import NextLink from 'next/link'

/** A client, an order or a document the adviser does not read: the same page as one that is not. */
export default async function NotFound() {
  const locale = await localeOf('partner')
  return (
    <EmptyState
      icon="search"
      title={t('partner.not_found.title', locale)}
      action={
        <ButtonLink as={NextLink} variant="secondary" href="/">
          {t('partner.not_found.back', locale)}
        </ButtonLink>
      }
    >
      {t('partner.not_found.body', locale)}
    </EmptyState>
  )
}
