import { type Locale, t } from '@1vest/i18n'
import { ButtonLink, Link } from '@1vest/ui'
import { cookies } from 'next/headers'
import type { ReactNode } from 'react'
import type { Audience } from '../core'
import { PATHS } from '../routes'
import { PublicFrame } from '../server'
import { locale as localeOf, SIGNIN_COOKIE } from '../session'
import { SignInHelpForm, type SignInHelpTexts } from './form'

const textsOf = (locale: Locale): SignInHelpTexts => ({
  email: t('portal.signinhelp.write.email', locale),
  message: t('portal.signinhelp.write.message', locale),
  send: t('portal.signinhelp.write.send', locale),
  sent: t('portal.signinhelp.write.sent', locale),
  errorEmail: t('portal.signinhelp.error.email', locale),
  errorMessage: t('portal.signinhelp.error.message', locale),
  errorLong: t('portal.signinhelp.error.long', locale),
  cappedTitle: t('portal.signinhelp.capped.title', locale),
  cappedBody: t('portal.signinhelp.capped.body', locale),
  downTitle: t('portal.signinhelp.down.title', locale),
  downBody: t('portal.signinhelp.down.body', locale),
})

/**
 * « Aide à la connexion » (D0 v162-v163 `SignInHelp`, #1242), `/aide-connexion` of each portal:
 * linked from the sign-in, the code and the account's creation, in the shell of the sign-in page.
 * Four cards: the demo profiles, the address, the code's ten minutes, and a message to 1vest,
 * its address prefilled from the sign-in when the visitor gave one.
 */
export async function SignInHelpPage({ audience }: { audience: Audience }) {
  const locale = await localeOf(audience)
  const known = (await cookies()).get(SIGNIN_COOKIE)?.value ?? null
  const section = (key: string, title: string, children: ReactNode) => (
    <section className="iv-signhelp__sec" aria-labelledby={`aide-${key}`}>
      <h2 className="iv-t-title-3" id={`aide-${key}`}>
        {title}
      </h2>
      {children}
    </section>
  )
  return (
    <PublicFrame audience={audience} back="/aide-connexion">
      <div className="iv-signhelp">
        <Link back href={PATHS.signIn} locale={locale}>
          {t('portal.signinhelp.back', locale)}
        </Link>
        <h1 className="iv-t-title-1">{t('portal.signin.help', locale)}</h1>
        <p className="iv-signhelp__lead">{t('portal.signinhelp.lead', locale)}</p>
        {section(
          'profils',
          t('portal.signinhelp.profiles.title', locale),
          <>
            <p>{t('portal.signinhelp.profiles.body', locale)}</p>
            <ButtonLink variant="secondary" icon="person" href={`${PATHS.signIn}#entrer`}>
              {t('portal.signinhelp.profiles.action', locale)}
            </ButtonLink>
          </>,
        )}
        {section(
          'adresse',
          t('portal.signinhelp.address.title', locale),
          <ul className="iv-signhelp__list">
            <li>{t('portal.signinhelp.address.created', locale)}</li>
            <li>{t('portal.signinhelp.address.typo', locale)}</li>
            <li>{t('portal.signinhelp.address.spam', locale)}</li>
          </ul>,
        )}
        {section(
          'code',
          t('portal.signinhelp.code.title', locale),
          <p>{t('portal.signinhelp.code.body', locale)}</p>,
        )}
        {section(
          'ecrire',
          t('portal.signinhelp.write.title', locale),
          <>
            <p>{t('portal.signinhelp.write.lead', locale)}</p>
            <SignInHelpForm email={known} texts={textsOf(locale)} locale={locale} />
          </>,
        )}
      </div>
    </PublicFrame>
  )
}
