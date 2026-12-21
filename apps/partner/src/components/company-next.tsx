import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { fill } from '@1vest/ui'

const say = (key: MessageKey, locale: Locale, values: Record<string, string> = {}) =>
  fill(t(key, locale), values)

/**
 * Step 1's aside (D2 v198 `PAR-22-societe`): « Ce qui suit », three steps then a footnote, and
 * « Un dossier par souscripteur », before the company is added and once it is.
 */
export function CompanyNextAside({
  clientName,
  female,
  company,
  locale,
}: {
  clientName: string
  female: boolean
  /** The company chosen, once there is one. */
  company: string | null
  locale: Locale
}) {
  return (
    <div className="iv-vstack par-company__side">
      <section className="iv-box" aria-labelledby="company-next">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="company-next">
            {t('partner.company.next.title', locale)}
          </h2>
        </div>
        <ol className="iv-vstack par-company__next">
          <li>{t('partner.company.next.1', locale)}</li>
          <li>{t('partner.company.next.2', locale)}</li>
          <li>{say('partner.company.next.3', locale, { name: clientName })}</li>
        </ol>
        <p className="iv-t-footnote iv-muted">{t('partner.company.next.4', locale)}</p>
      </section>
      <section className="iv-box iv-vstack" aria-labelledby="company-one">
        <h2 className="iv-box__title" id="company-one">
          {t('partner.company.one_file.title', locale)}
        </h2>
        <p>
          {say(
            female ? 'partner.company.one_file.body.f' : 'partner.company.one_file.body',
            locale,
            { name: clientName, company: company ?? '…' },
          )}
        </p>
        <p className="iv-t-footnote iv-muted">{t('partner.company.one_file.rep', locale)}</p>
      </section>
    </div>
  )
}
