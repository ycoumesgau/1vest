import { t } from '@1vest/i18n'
import { locale, SeenPage } from '@1vest/portal/server'
import type { Metadata } from 'next'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  return { title: t('ui.guide.progress.seen', await locale('investor')) }
}

/** « Ce que j'ai vu » (PRD 50, DL-12): served on the home's host too (next.config.ts). */
export default function Page() {
  return <SeenPage />
}
