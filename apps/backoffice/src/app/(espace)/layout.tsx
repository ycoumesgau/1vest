import { DocumentLinks } from '@1vest/portal/documents'
import { locale as localeOf, SpaceLayout } from '@1vest/portal/server'
import type { ReactNode } from 'react'
import { StickyBar } from './_parts/sticky-bar'
import './_parts/pagecols.css'
import './_parts/piece-preview.css'

/**
 * The signed-in pages: the session, else the sign-in page; then the shell and its menu. A piece
 * (`/piece/{id}`) opens in the viewer over the page (D3 BO-41-visionneuse), never in a tab.
 */
export default async function Layout({ children }: { children: ReactNode }) {
  const locale = await localeOf('backoffice')
  return (
    <SpaceLayout audience="backoffice">
      <StickyBar />
      {children}
      <DocumentLinks prefixes={['/piece/']} locale={locale} />
    </SpaceLayout>
  )
}
