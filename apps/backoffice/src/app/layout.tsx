import '@1vest/ui/styles.css'
import '@1vest/portal/styles.css'
import './bo.css'
import { t } from '@1vest/i18n'
import { PortalBody } from '@1vest/portal/server'
import type { Metadata } from 'next'
import type { ReactNode } from 'react'

/** Read at each render, so that a title replaced in the CMS shows (foundations 2). */
export async function generateMetadata(): Promise<Metadata> {
  return { title: t('app.backoffice.name'), robots: { index: false, follow: false } }
}

/** Every page: the skip link, the demonstration banner (R10), then the page. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return <PortalBody audience="backoffice">{children}</PortalBody>
}
