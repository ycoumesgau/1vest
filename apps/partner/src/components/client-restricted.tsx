import { type Locale, t } from '@1vest/i18n'
import { ButtonLink, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import { day, say } from '../lib/format'

/** The id « Nouvelle souscription », disabled, points to (`aria-describedby`). */
export const RESTRICTED_ID = 'par-client-restricted'

/**
 * D2 v197 PAR-avant-clic 1 a (#897): under a restricted client's head, why « Nouvelle
 * souscription » is disabled, since when, how out (« Aider à mettre à jour », a person's file),
 * and what goes on meanwhile (model D1 INV-30).
 */
export function ClientRestricted({
  restrictedAt,
  helpHref,
  locale,
}: {
  restrictedAt: string | null
  /** PAR-24 on the client's behalf; none for a company's file, not updated from here. */
  helpHref: string | null
  locale: Locale
}) {
  return (
    <div id={RESTRICTED_ID}>
      <StatusBanner
        tone="warning"
        wide
        title={t('partner.client.restricted.title', locale)}
        actions={
          helpHref ? (
            <ButtonLink as={NextLink} variant="secondary" size="sm" href={helpHref}>
              {say('partner.household.help', locale)}
            </ButtonLink>
          ) : undefined
        }
        locale={locale}
      >
        {restrictedAt
          ? ` ${say('partner.client.restricted.body', locale, { date: day(restrictedAt, locale) })}`
          : null}
        <p className="iv-t-footnote iv-muted">{t('partner.client.restricted.next', locale)}</p>
      </StatusBanner>
    </div>
  )
}
