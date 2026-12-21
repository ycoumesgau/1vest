'use client'

import { type Locale, t } from '@1vest/i18n'
import { StatusBanner } from '@1vest/ui'

/**
 * The daily cap of uploads (#216; D0 v95, DemoLimits): an information banner, never red, over the
 * drop zone, closable, that says what the demonstration limits, that the file did not go, and
 * when it comes back. Its verb is kept on one line, as D0 does (`iv-nowrap`).
 */
export function UploadCap({ onDismiss, locale }: { onDismiss: () => void; locale: Locale }) {
  const [before, after] = t('partner.upload.cap.body', locale).split('{{verb}}')
  return (
    <StatusBanner
      className="iv-demolimit"
      title={t('partner.upload.cap.title', locale)}
      onDismiss={onDismiss}
      locale={locale}
    >
      {' '}
      <span>
        {before}
        <span className="iv-nowrap">{t('partner.upload.cap.verb', locale)}</span>
        {after}
      </span>
    </StatusBanner>
  )
}
