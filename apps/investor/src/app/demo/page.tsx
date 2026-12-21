import { t } from '@1vest/i18n'
import { DemoHomePage, locale } from '@1vest/portal/server'
import type { Metadata } from 'next'

/** The page's own title, in the visitor's language (the layout's is the investor space's). */
export async function generateMetadata(): Promise<Metadata> {
  return { title: t('ui.demohome.title', await locale('investor')) }
}

/**
 * The demonstration's home page: `1vest.app` reaches it by a rewrite of `/` (next.config.ts), so
 * the investor's own home stays at `investor.1vest.app`.
 */
export default function Page() {
  return <DemoHomePage />
}
