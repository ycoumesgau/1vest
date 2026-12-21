import { type Locale, t } from '@1vest/i18n'
import { ButtonLink, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import { day, say } from '../lib/format'
import { WRITE_TO_ONEVEST } from './client-refused'

/** The id the household's « Nouvelle souscription », disabled, points to. */
export const HOUSEHOLD_NONE_ID = 'par-household-none'

export type BlockedSubscriber = {
  name: string
  /** Refused by 1vest on a day, or restricted since when; a refusal wins (D2 v202, rules). */
  block: { kind: 'rejected'; on: string | null } | { kind: 'restricted'; at: string | null }
  /** « Aider Corentin à mettre à jour »: a restricted person's PAR-24; none for a refused one. */
  help: { first: string; href: string } | null
}

/**
 * D2 v202 PAR-dossier-refuse 3 (#1057): no subscriber of the household can subscribe, one of them
 * at least refused by 1vest. One line per subscriber (the decision and its day, never the
 * reason; the restriction and its day); only a restricted person has a way out. Every subscriber
 * refused: « 1vest n'a pas validé les dossiers du foyer », with no update button.
 */
export function HouseholdRefused({
  subscribers,
  locale,
}: {
  subscribers: BlockedSubscriber[]
  locale: Locale
}) {
  const everyRefused = subscribers.every((s) => s.block.kind === 'rejected')
  const helps = subscribers.flatMap((s) => (s.help ? [s.help] : []))
  return (
    <div id={HOUSEHOLD_NONE_ID}>
      <StatusBanner
        tone="error"
        icon="info"
        role="status"
        wide
        title={t(
          everyRefused ? 'partner.household.none.title.rejected' : 'partner.household.none.title',
          locale,
        )}
        locale={locale}
      >
        <ul className="par-household__none">
          {subscribers.map((s) => (
            <li key={s.name}>{lineOf(s, locale)}</li>
          ))}
        </ul>
        <div className="iv-banner__actions">
          {helps.map((h) => (
            <ButtonLink key={h.href} as={NextLink} variant="secondary" size="sm" href={h.href}>
              {say('partner.household.none.help', locale, { name: h.first })}
            </ButtonLink>
          ))}
          <ButtonLink
            as={NextLink}
            variant={helps.length > 0 ? 'tertiary' : 'secondary'}
            size="sm"
            icon="mail"
            href={WRITE_TO_ONEVEST}
          >
            {t('partner.client.rejected.write', locale)}
          </ButtonLink>
        </div>
        <p className="iv-t-footnote iv-muted">{t('partner.household.none.foot', locale)}</p>
      </StatusBanner>
    </div>
  )
}

function lineOf({ name, block }: BlockedSubscriber, l: Locale) {
  if (block.kind === 'rejected')
    return block.on
      ? say('partner.household.none.rejected', l, { name, date: day(block.on, l) })
      : say('partner.household.none.rejected.undated', l, { name })
  return block.at
    ? say('partner.household.none.restricted', l, { name, date: day(block.at, l) })
    : say('partner.household.none.restricted.undated', l, { name })
}
