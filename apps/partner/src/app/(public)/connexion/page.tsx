import '../inscription/join.css'
import { t } from '@1vest/i18n'
import { locale as localeOf, SignInPage } from '@1vest/portal/server'

/**
 * PAR-01, as INV-01: the e-mail, then the demo profiles; under the form, « Devenir partenaire »,
 * which opens PAR-03 (D2 v172, state 1).
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string }>
}) {
  const locale = await localeOf('partner')
  return (
    <SignInPage
      audience="partner"
      error={(await searchParams).erreur}
      after={
        <>
          <hr className="iv-portal-join" />
          <p className="iv-t-body par-join__ask">{t('partner.join.ask', locale)}</p>
          <a className="iv-button iv-button--secondary iv-button--block" href="/inscription">
            {t('partner.join.cta', locale)}
          </a>
        </>
      }
    />
  )
}
