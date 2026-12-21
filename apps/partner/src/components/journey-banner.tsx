import { type Locale, t } from '@1vest/i18n'
import { Badge, Scope } from '@1vest/ui'
import './journey-banner.css'
import type { FileView, Holder } from '../lib/core'
import { day, feminine, fileStatusOf, holderName, say } from '../lib/format'
import { type CompanyParty, ownersText, signerText, subscriberText } from '../lib/subscriber-text'

/**
 * « Client concerné » (PAR-31): the client, who subscribes, the file and the referent. With
 * `order` (D2 PAR-33-remplir), the subscription and where it stands in place of the file. With
 * `party` (D2 v211 `PAR-31-etats`), a company of the client subscribes: the client first, « Via sa
 * société », then the company, its signatory and its beneficial owners.
 */
export function JourneyBanner({
  holder,
  file,
  referent,
  order,
  party = null,
  partyFile = null,
  signedBy = null,
  locale,
}: {
  /** The company that subscribes, when it signs through the client. */
  party?: CompanyParty | null
  /**
   * Its file while it waits on its representative (D2 v215 `PAR-22-societe-cas` 14: « le bandeau
   * le redit »): « Chez Étienne Rouvière, à confirmer ».
   */
  partyFile?: string | null
  /**
   * A company's draft opened by an adviser who does not follow its signatory (D2 v215
   * `PAR-22-societe-cas` 16): the company first, then « Étienne Rouvière, président · suivi par
   * Julien Abadie », alone.
   */
  signedBy?: string | null
  holder: Holder
  file: FileView | null
  referent: string | null
  /** « 1vest Founders Club 3 · 30 000 € », « En attente du client », « Depuis le … ». */
  order?: { line: string; status: string; since: string }
  locale: Locale
}) {
  if (party?.signer)
    return <ViaCompany party={party} file={partyFile} order={order} locale={locale} />
  const name = holderName(holder)
  if (signedBy)
    return (
      <section className="iv-box par-banner" aria-label={t('partner.journey.banner', locale)}>
        <div className="par-banner__who">
          <Scope icon="entity" />
          <div className="iv-vstack par-head__text">
            <p className="iv-t-footnote iv-muted">{t('partner.journey.banner', locale)}</p>
            <p className="par-banner__name">
              <b className="iv-t-title-3">{name}</b>
              <Badge>{t('partner.company.banner.company', locale)}</Badge>
            </p>
          </div>
        </div>
        <dl className="par-banner__facts">
          <div>
            <dt className="iv-t-footnote iv-muted">
              {t('partner.journey.company.signer', locale)}
            </dt>
            <dd>{signedBy}</dd>
          </div>
        </dl>
      </section>
    )
  return (
    <section className="iv-box par-banner" aria-label={t('partner.journey.banner', locale)}>
      <div className="par-banner__who">
        <Scope icon="person" />
        <div className="iv-vstack par-head__text">
          <p className="iv-t-footnote iv-muted">{t('partner.journey.banner', locale)}</p>
          <p className="par-banner__name">
            <b className="iv-t-title-3">{name}</b>
            <Badge>
              {t(
                holder.type === 'person' ? 'partner.client.person' : 'partner.client.organisation',
                locale,
              )}
            </Badge>
          </p>
        </div>
      </div>
      <dl className="par-banner__facts">
        <div>
          <dt className="iv-t-footnote iv-muted">{t('partner.journey.subscriber', locale)}</dt>
          <dd>{say('partner.journey.subscriber.own', locale, { name })}</dd>
        </div>
        {order && (
          <>
            <div>
              <dt className="iv-t-footnote iv-muted">{t('partner.fill.order', locale)}</dt>
              <dd>{order.line}</dd>
            </div>
            <div>
              <dt className="iv-t-footnote iv-muted">{order.status}</dt>
              <dd>{order.since}</dd>
            </div>
          </>
        )}
        {!order && (
          <div>
            <dt className="iv-t-footnote iv-muted">{t('partner.journey.file', locale)}</dt>
            <dd>
              {file?.status === 'approved' && file.approvedAt
                ? say('partner.journey.file.approved', locale, {
                    date: day(file.approvedAt, locale),
                  })
                : fileStatusOf(file, feminine(holder), locale)}
            </dd>
          </div>
        )}
        {referent && !order && (
          <div>
            <dt className="iv-t-footnote iv-muted">{t('partner.journey.referent', locale)}</dt>
            <dd>{referent}</dd>
          </div>
        )}
      </dl>
    </section>
  )
}

/** The banner of an order by a company of the client (D2 v211 `PAR-31-etats`). */
function ViaCompany({
  party,
  file,
  order,
  locale,
}: {
  party: CompanyParty
  file: string | null
  order?: { line: string; status: string; since: string }
  locale: Locale
}) {
  const owners = ownersText(party, locale)
  const facts = (className: string) => (
    <dl className={className}>
      <div>
        <dt className="iv-t-footnote iv-muted">{t('partner.journey.subscriber', locale)}</dt>
        <dd>{subscriberText(party, locale)}</dd>
      </div>
      <div>
        <dt className="iv-t-footnote iv-muted">{t('partner.journey.company.signer', locale)}</dt>
        <dd>{signerText(party, locale)}</dd>
      </div>
      <div>
        <dt className="iv-t-footnote iv-muted">{owners.label}</dt>
        <dd>{owners.value}</dd>
      </div>
      {file && (
        <div>
          <dt className="iv-t-footnote iv-muted">
            {t('partner.journey.company.banner.file', locale)}
          </dt>
          <dd>{file}</dd>
        </div>
      )}
      {order && (
        <>
          <div>
            <dt className="iv-t-footnote iv-muted">{t('partner.fill.order', locale)}</dt>
            <dd>{order.line}</dd>
          </div>
          <div>
            <dt className="iv-t-footnote iv-muted">{order.status}</dt>
            <dd>{order.since}</dd>
          </div>
        </>
      )}
    </dl>
  )
  return (
    <section className="iv-box par-banner" aria-label={t('partner.journey.banner', locale)}>
      <div className="par-banner__who">
        <Scope icon="person" />
        <div className="iv-vstack par-head__text">
          <p className="iv-t-footnote iv-muted">{t('partner.journey.banner', locale)}</p>
          <p className="par-banner__name">
            <b className="iv-t-title-3">{party.signer?.name}</b>
            <Badge>{t('partner.journey.company.via', locale)}</Badge>
          </p>
        </div>
      </div>
      {facts('par-banner__facts par-banner__wide')}
      {/* On a phone, one line and « Détails » (D2 v215 `PAR-22-societe-cas` 17). */}
      <div className="par-banner__narrow">
        <p className="iv-t-footnote">
          {say('partner.journey.company.banner.line', locale, {
            company: party.company,
            name: party.signer?.name ?? '',
          })}
        </p>
        <details className="par-banner__more">
          <summary className="iv-link iv-t-footnote">
            {t('partner.journey.company.banner.details', locale)}
          </summary>
          {facts('par-banner__facts')}
        </details>
      </div>
    </section>
  )
}
