import { type Locale, t } from '@1vest/i18n'
import { ButtonLink, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import { day, say } from '../lib/format'

/** The id « Nouvelle souscription », disabled, points to (`aria-describedby`). */
export const REFUSED_ID = 'par-client-refused'

/**
 * Where « Écrire à 1vest » leads in the partner portal, as elsewhere in it (PAR-33's cancel
 * line, the payment banner, the profile): the help page, until the message to the firm's 1vest
 * contact exists.
 */
export const WRITE_TO_ONEVEST = '/aide'

/**
 * D2 v202 PAR-dossier-refuse 1 a (#1057): under the head of a client whose file 1vest refused,
 * on every page of the record, the decision and its day, what no longer happens, what goes on,
 * and whom to ask. Never the reason nor who decided (#981); no « Aider à mettre à jour » nor
 * « Relancer », the file no longer changing.
 */
export function ClientRefused({
  name,
  rejectedOn,
  form,
  locale,
}: {
  name: string
  /** The day of 1vest's decision, when the session reads it. */
  rejectedOn: string | null
  /** « pour elle », « pour lui », or a company's « pour elle » / « it ». */
  form: 'female' | 'male' | 'entity'
  locale: Locale
}) {
  return (
    <div id={REFUSED_ID}>
      <StatusBanner
        tone="error"
        icon="info"
        role="status"
        wide
        title={say('partner.client.rejected.title', locale, { name })}
        locale={locale}
      >
        {' '}
        {rejectedOn
          ? `${say('partner.client.rejected.decided', locale, { date: day(rejectedOn, locale) })} `
          : null}
        {t(`partner.client.rejected.body.${form}`, locale)}
        <div className="iv-banner__actions">
          <ButtonLink
            as={NextLink}
            variant="secondary"
            size="sm"
            icon="mail"
            href={WRITE_TO_ONEVEST}
          >
            {t('partner.client.rejected.write', locale)}
          </ButtonLink>
        </div>
        <p className="iv-t-footnote iv-muted">
          {say('partner.client.rejected.foot', locale, { name })}
        </p>
      </StatusBanner>
    </div>
  )
}
