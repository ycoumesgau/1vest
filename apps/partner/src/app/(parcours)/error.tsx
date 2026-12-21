'use client'

import { type Locale, t } from '@1vest/i18n'
import { Button, EmptyState } from '@1vest/ui'
import { useEffect, useState } from 'react'

/**
 * A read of `core` failed (`CoreUnavailable`): said as such, with « Réessayer », never drawn as an
 * empty list or a page not found. The language is the page's own (`<html lang>`).
 */
export default function Failed({ reset }: { error: Error; reset: () => void }) {
  // Read once mounted: the boundary may first render where there is no document.
  const [locale, setLocale] = useState<Locale>('fr')
  useEffect(() => setLocale(document.documentElement.lang === 'en' ? 'en' : 'fr'), [])
  return (
    <EmptyState
      icon="warning"
      title={t('partner.error.title', locale)}
      action={
        <Button variant="secondary" onClick={reset}>
          {t('partner.error.retry', locale)}
        </Button>
      }
    >
      {t('partner.error.body', locale)}
    </EmptyState>
  )
}
