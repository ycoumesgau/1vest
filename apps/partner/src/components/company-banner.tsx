import { type Locale, t } from '@1vest/i18n'
import { Badge, Scope } from '@1vest/ui'
import type { FileView, Holder } from '../lib/core'
import { feminine, fileStatusOf, holderName, say } from '../lib/format'

/**
 * « Client concerné » of PAR-22 « Ajouter une société » (D2 v198 `PAR-22-societe`): the client,
 * their own subscription with where its file stands, the company being added (or its name once
 * added), and the lead adviser.
 */
export function CompanyBanner({
  client,
  file,
  company,
  locale,
}: {
  client: Holder
  file: FileView | null
  /** The company's name once added; null on step 1 of an add. */
  company: string | null
  locale: Locale
}) {
  const name = holderName(client)
  const female = feminine(client)
  return (
    <section className="iv-box par-banner" aria-label={t('partner.journey.banner', locale)}>
      <div className="par-banner__who">
        <Scope icon="person" />
        <div className="iv-vstack par-head__text">
          <p className="iv-t-footnote iv-muted">{t('partner.journey.banner', locale)}</p>
          <p className="par-banner__name">
            <b className="iv-t-title-3">{name}</b>
            <Badge>{t('partner.client.person', locale)}</Badge>
          </p>
        </div>
      </div>
      <dl className="par-banner__facts">
        <div>
          <dt className="iv-t-footnote iv-muted">
            {t('partner.company.banner.subscribers', locale)}
          </dt>
          <dd>
            {say('partner.company.banner.own', locale, {
              file: fileStatusOf(file, female, locale).toLocaleLowerCase(locale),
            })}
          </dd>
        </div>
        <div>
          <dt className="iv-t-footnote iv-muted">
            {t(
              company ? 'partner.company.banner.company' : 'partner.company.banner.adding',
              locale,
            )}
          </dt>
          <dd>
            {company ??
              t(
                female
                  ? 'partner.company.banner.adding.value.f'
                  : 'partner.company.banner.adding.value',
                locale,
              )}
          </dd>
        </div>
        {client.referent?.name && (
          <div>
            <dt className="iv-t-footnote iv-muted">
              {t('partner.company.banner.referent', locale)}
            </dt>
            <dd>{client.referent.name}</dd>
          </div>
        )}
      </dl>
    </section>
  )
}
