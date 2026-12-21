import { type Locale, t } from '@1vest/i18n'
import { Badge, ButtonLink, Icon, List, ListItem } from '@1vest/ui'
import { clock, day, say } from '../lib/format'
import { meetingPacks } from '../lib/meeting-pack'
import type { PackLine } from '../lib/meeting-pack-shape'

/** The line's state: shared stays shared; else waiting for « Régénérer »; else a draft. */
function badgeOf(line: PackLine, locale: Locale) {
  if (line.sharedAt)
    return (
      <Badge tone="success">
        {say('partner.par71.list.shared', locale, { date: day(line.sharedAt, locale) })}
      </Badge>
    )
  if (line.needsRegeneration)
    return <Badge tone="warning">{t('partner.par71.list.regenerate', locale)}</Badge>
  return <Badge tone="plain">{t('partner.par71.list.draft', locale)}</Badge>
}

/**
 * « Dossiers de rendez-vous » on a client's or a household's file (D2 v164 `PAR-71-etats-suite`
 * state 7; « À régénérer », v168 13 c): the packs prepared for them, newest first, each reopened
 * as it was left; « Préparer un rendez-vous » opens a new one for them. Empty, it says so (D2
 * v182 15 g).
 */
export async function MeetingPacksBox({
  of,
  locale,
}: {
  of: { kind: 'client' | 'household'; id: string }
  locale: Locale
}) {
  const lines =
    of.kind === 'client'
      ? await meetingPacks.ofClient(of.id)
      : await meetingPacks.ofHousehold(of.id)
  if (lines === null) return null
  const titleId = `packs-${of.id}`
  return (
    <section className="iv-box" aria-labelledby={titleId}>
      <div className="iv-box__head">
        <h2 id={titleId} className="iv-box__title">
          {t('partner.par71.list.title', locale)}
        </h2>
        <ButtonLink
          variant="secondary"
          size="sm"
          href={`/rendez-vous/nouveau/${of.kind === 'client' ? 'client' : 'foyer'}/${of.id}`}
        >
          {t('partner.par71.list.prepare', locale)}
        </ButtonLink>
      </div>
      {lines.length === 0 && (
        // D2 v182 15 g: the block stays, with its button, and says there is none yet.
        <p className="iv-t-footnote iv-muted" style={{ margin: 0 }}>
          {t('partner.par71.list.none', locale)}
        </p>
      )}
      {lines.length > 0 && (
        <List>
          {lines.map((line) => {
            const purpose =
              line.purpose === 'other' && line.purposeText
                ? line.purposeText
                : t(`partner.pack.purpose.${line.purpose}`, locale)
            return (
              <ListItem
                key={line.id}
                icon="document"
                href={`/rendez-vous/${line.id}`}
                title={
                  line.purpose === 'fund_presentation' && line.funds.length > 0
                    ? say('partner.par71.list.with', locale, {
                        purpose,
                        funds: line.funds.join(', '),
                      })
                    : purpose
                }
                meta={say('partner.par71.list.meta', locale, {
                  date: day(line.assembledAt, locale),
                  time: clock(line.assembledAt, locale),
                  name: line.assembledBy.name,
                })}
                trail={
                  <>
                    {badgeOf(line, locale)}
                    <Icon name="chevron-right" />
                  </>
                }
              />
            )
          })}
        </List>
      )}
    </section>
  )
}
