import { t } from '@1vest/i18n'
import { locale as localeOf, PublicJourney } from '@1vest/portal/server'
import { JoinJourney } from './join'
import './join.css'

/**
 * PAR-03 « Inscription du cabinet » (D2 v172), from « Devenir partenaire » on PAR-01: before any
 * account, so no session is read. `?etape=2` or `3` opens that step.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ etape?: string }>
}) {
  const locale = await localeOf('partner')
  const asked = Number((await searchParams).etape)
  const start = asked === 2 || asked === 3 ? asked : 1
  const year = Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric' }).format(
      new Date(),
    ),
  )
  return (
    <PublicJourney
      audience="partner"
      exit={{
        href: '/connexion',
        label: t('partner.join.exit', locale),
        short: t('partner.join.exit.short', locale),
      }}
    >
      <JoinJourney locale={locale} start={start} year={year} />
    </PublicJourney>
  )
}
