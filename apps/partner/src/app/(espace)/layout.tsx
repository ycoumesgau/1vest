import { t } from '@1vest/i18n'
import { LexiconProvider } from '@1vest/portal/lexicon'
import { locale as localeOf, SpaceLayout } from '@1vest/portal/server'
import type { ReactNode } from 'react'
import { partner } from '../../lib/core'

/**
 * The signed-in pages: the session, else the sign-in page; then the shell and its menu. The
 * lexicon opens in a panel from any page (PAR-80, PAR-80-aide; #1241), « Demander à
 * l'assistante » in its foot.
 */
export default async function Layout({ children }: { children: ReactNode }) {
  const locale = await localeOf('partner')
  const entries = await partner.glossary(locale)
  return (
    <SpaceLayout audience="partner">
      <LexiconProvider
        entries={entries}
        intro={t('partner.help.lexicon.lead', locale)}
        ask
        locale={locale}
      >
        {children}
      </LexiconProvider>
    </SpaceLayout>
  )
}
