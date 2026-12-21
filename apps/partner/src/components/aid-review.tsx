import type { Locale } from '@1vest/i18n'
import { saidFor } from '@1vest/portal/refusal'
import { Badge, ButtonLink, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import { Fragment, type ReactNode } from 'react'
import type { AidCard } from '../lib/aid'
import { type CompanyRefusal, companyRefusal, REFUSED_STEP } from '../lib/aid-company'
import { say } from '../lib/format'
import './aid.css'

/**
 * The body of « Aider le client » on a person's file review (D2 v173 `PAR-26-suite` state 3):
 * the banner that the client confirms and signs, then one card per step; a block entered for
 * the client shows « Adresse » and « Avant », and who entered it. `form` is the drawer's form,
 * which its foot's main action submits; it carries what the sending needs.
 */
export function AidReview({
  name,
  female,
  cards,
  form,
  hidden,
  action,
  failed,
  banner,
  refused,
  company,
  locale,
}: {
  name: string
  female: boolean
  cards: AidCard[]
  form: string
  hidden: Record<string, string>
  action: (form: FormData) => Promise<void>
  /** The sending refused: `closed`, `limit` (#897), or anything else in the drawer's words. */
  failed: string | undefined
  /** In place of the banner that the client confirms: a company's file under review (state 5). */
  banner?: ReactNode
  /**
   * A company's sending refused, as the page holds it until the fix (D2 v218 `PAR-26-kbis-suite`
   * 9): the banner says why, after a sending; the card at fault is already marked.
   */
  refused?: CompanyRefusal | null
  /** A company's name: the extract to upload when `core` found another company's (v218 9). */
  company?: string | null
  locale: Locale
}) {
  const fault = refused ? cards.find((c) => c.key === REFUSED_STEP[refused]) : undefined
  // A company's refusal the fix has cleared says nothing more; one not fixed yet, its banner.
  const said = companyRefusal(failed) ? (refused ? failed : undefined) : failed
  return (
    <form id={form} action={action} className="iv-vstack par-aid">
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {said && (
        <StatusBanner tone="error" wide locale={locale}>
          {refused ? (
            <>
              <b>{say('partner.aid.kbis.refused.lead', locale)}</b>{' '}
              {say(`partner.aid.kbis.refused.${refused}`, locale, { company: company ?? '' })}
              {fault?.modify && (
                <>
                  {' '}
                  <NextLink className="iv-link" href={fault.modify}>
                    {say('partner.aid.kbis.refused.open', locale, { step: fault.title })}
                  </NextLink>
                </>
              )}
            </>
          ) : said === 'closed' ? (
            say('partner.aid.id.closed', locale)
          ) : (
            saidFor(said, say('partner.updates.aid.failed', locale), locale)
          )}
        </StatusBanner>
      )}
      {banner ?? (
        <StatusBanner tone="info" wide locale={locale}>
          <b>{say('partner.updates.aid.review.lead', locale, { name })}</b>{' '}
          {say(
            female ? 'partner.updates.aid.review.info.f' : 'partner.updates.aid.review.info',
            locale,
          )}
        </StatusBanner>
      )}
      {cards.map((card) => (
        <section
          key={card.key}
          className="iv-box par-aid__card"
          aria-labelledby={`aid-${card.key}`}
        >
          <div className="par-aid__head">
            <div className="iv-vstack par-aid__title">
              <h3 id={`aid-${card.key}`} className="iv-t-headline">
                {card.title}
              </h3>
              <p className="iv-t-footnote iv-muted">{card.line}</p>
            </div>
            <div className="par-aid__tools">
              {card.badge === 'mine' && (
                <Badge tone="info">{say('partner.updates.aid.modified.mine', locale)}</Badge>
              )}
              {card.badge === 'fix' && (
                <Badge tone="error">{say('partner.aid.kbis.fix', locale)}</Badge>
              )}
              {card.badge === 'due' && (
                <Badge tone="warning">{say('partner.aid.co.due', locale)}</Badge>
              )}
              {card.badge === 'reserved' && (
                <Badge tone="plain">
                  {say(
                    female ? 'partner.updates.aid.reserved.f' : 'partner.updates.aid.reserved',
                    locale,
                  )}
                </Badge>
              )}
              {card.modify && (
                <ButtonLink
                  as={NextLink}
                  variant="tertiary"
                  size="sm"
                  icon="edit"
                  href={card.modify}
                  aria-label={say(
                    card.modifyLabel
                      ? 'partner.aid.kbis.fix.label'
                      : 'partner.updates.aid.modify.label',
                    locale,
                    { step: card.title },
                  )}
                >
                  {card.modifyLabel ?? say('partner.updates.aid.modify', locale)}
                </ButtonLink>
              )}
            </div>
          </div>
          {card.change && (
            <div className="iv-confirm par-aid__change">
              {card.change.rows.length > 0 && (
                <dl className="iv-kv par-aid__kv">
                  {card.change.rows.map((row) => (
                    <Fragment key={row.label}>
                      <dt>{row.label}</dt>
                      <dd>{row.after}</dd>
                      <dt>{say('partner.updates.aid.before', locale)}</dt>
                      <dd>{row.before}</dd>
                    </Fragment>
                  ))}
                </dl>
              )}
              <p className="iv-t-footnote iv-muted">{card.change.note}</p>
            </div>
          )}
        </section>
      ))}
    </form>
  )
}
