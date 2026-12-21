'use client'

import { type Locale, t } from '@1vest/i18n'
import { JourneyShell, type JourneyStep } from '@1vest/ui'
import NextLink from 'next/link'
import type { ReactNode } from 'react'

/**
 * The rail around a company file once sent (D2 v215 `PAR-22-societe-cas` 11): its six steps
 * « Terminée », folded in « Les étapes » on a phone. A client component: the rail's links are
 * Next's, which a server page cannot hand over.
 */
export function CompanySentShell({
  railTitle,
  steps,
  locale,
  children,
}: {
  railTitle: string
  steps: JourneyStep[]
  locale: Locale
  children: ReactNode
}) {
  return (
    <JourneyShell
      railTitle={railTitle}
      railLabel={t('partner.company.rail.label', locale)}
      steps={steps}
      stepName={t('partner.company.edit.sent.bar', locale)}
      linkAs={NextLink}
      locale={locale}
    >
      {children}
    </JourneyShell>
  )
}
