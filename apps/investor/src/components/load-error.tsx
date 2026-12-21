'use client'

import { type Locale, t } from '@1vest/i18n'
import { Button, EmptyState } from '@1vest/ui'
import { useEffect, useState } from 'react'

/**
 * What a page says when `core` failed to answer one of its reads (a 5xx, `lib/core.ts`): never
 * an empty state, which would tell the client they have nothing. « Réessayer » renders it again.
 */
export function LoadError({ reset }: { reset: () => void }) {
  const [locale, setLocale] = useState<Locale>('fr')
  useEffect(() => {
    if (document.documentElement.lang.startsWith('en')) setLocale('en')
  }, [])
  return (
    <EmptyState
      icon="warning"
      title={t('inv.error.title', locale)}
      action={
        <Button variant="secondary" onClick={reset}>
          {t('ui.retry', locale)}
        </Button>
      }
    >
      {t('inv.error.body', locale)}
    </EmptyState>
  )
}
