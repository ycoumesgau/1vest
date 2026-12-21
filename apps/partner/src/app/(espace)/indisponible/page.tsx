import { t } from '@1vest/i18n'
import { ButtonLink, EmptyState } from '@1vest/ui'
import { session } from '../../../lib/session'

/**
 * Where a download lands when `core` fails (`telecharger/[id]`): the same words as the space's
 * error state, and « Réessayer » back to that download only.
 */
export default async function Unavailable({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { locale } = await session()
  const wanted = (await searchParams).reessayer ?? ''
  const retry = /^\/telecharger\/[^/?#]+$/.test(wanted) ? wanted : '/'
  return (
    <EmptyState
      icon="warning"
      title={t('partner.error.title', locale)}
      action={
        <ButtonLink variant="secondary" href={retry}>
          {t('partner.error.retry', locale)}
        </ButtonLink>
      }
    >
      {t('partner.error.body', locale)}
    </EmptyState>
  )
}
