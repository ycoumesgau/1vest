import '@1vest/ui/styles.css'
import '@1vest/portal/styles.css'
import './investor.css'
import { t } from '@1vest/i18n'
import { PortalBody } from '@1vest/portal/server'
import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { AppEdges } from '../components/app-edges'

/** Read at each render, so that a title replaced in the CMS shows (foundations 2). */
export async function generateMetadata(): Promise<Metadata> {
  return { title: t('app.investor.name'), robots: { index: false, follow: false } }
}

/**
 * Edge to edge on a phone, so that `env(safe-area-inset-*)` holds the bars' margins: the tab bar
 * keeps its own above the home indicator (#482).
 */
export const viewport: Viewport = { viewportFit: 'cover' }

/**
 * Every page: the skip link, the demonstration banner (R10), then the page; in the app, the root
 * marked for the floating tab bar (`AppEdges`, #483).
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <PortalBody audience="investor">
      <AppEdges />
      {children}
    </PortalBody>
  )
}
