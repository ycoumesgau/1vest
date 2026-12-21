import { type MessageKey, t } from '@1vest/i18n'
import { EmptyState } from '@1vest/ui'
import { locale as localeOf } from '../session'
import type { FeedAudience } from './addresses'
import './agenda.css'

/**
 * The QR code's address that no longer leads anywhere: used, run out, replaced or unknown, the
 * same page for every case, with a 404 (D1 v246 `MAgendaCodeIntrouvable`). Each portal's
 * `/flux-agenda/code` renders it from its `not-found.tsx`; the address of the code sends there.
 */
export async function AgendaCodeGone({ audience }: { audience: FeedAudience }) {
  const locale = await localeOf(audience)
  return (
    <main id="contenu" className="iv-agenda__gone">
      <EmptyState icon="link" title={t('agenda.code.gone.title', locale)} headingLevel="h3" box>
        {t(`agenda.code.gone.text.${audience}` as MessageKey, locale)}
      </EmptyState>
    </main>
  )
}
