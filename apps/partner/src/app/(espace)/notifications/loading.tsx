import { t } from '@1vest/i18n'
import { locale as localeOf } from '@1vest/portal/server'
import { Skeleton } from '@1vest/ui'

/** The page while its reads run: one busy box, as PAR-10 state 2 (D2 v115) draws a loading page. */
export default async function Loading() {
  const locale = await localeOf('partner')
  return (
    <section
      className="iv-box iv-vstack par-loading"
      aria-busy="true"
      aria-label={t('partner.dashboard.loading', locale)}
    >
      <Skeleton width="50%" height={20} />
      <Skeleton height={48} />
      <Skeleton height={48} />
      <Skeleton height={48} />
    </section>
  )
}
