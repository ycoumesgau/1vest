import { type Locale, t } from '@1vest/i18n'
import { Badge, DataTable, Icon } from '@1vest/ui'
import NextLink from 'next/link'
import { say } from '../../lib/format'
import type { RequestRow } from '../../lib/redemption-requests'
import { ShowMore } from '../show-more'

/** Five lines, then « Voir les N demandes » (D2 v180 « Nombre »). */
export const REQUESTS_SHOWN = 5

/**
 * PAR-25 « Demandes de rachat » (D2 v180 `PAR-25-rachats`, states 1 to 3, #739): the requests the
 * firm prepared on any of the client's positions, under « Positions ». A table at 1280, a list at
 * 390, each line leading to its card in PAR-21, or once ended to its read-only panel (D2 v182
 * `PAR-21-rachat-fin`). With none, the block is not drawn.
 */
export function RedemptionRequests({
  rows,
  name,
  scope = '',
  locale,
}: {
  rows: RequestRow[]
  name: string
  scope?: string
  locale: Locale
}) {
  if (rows.length === 0) return null
  const id = `${scope}redemption-requests`
  const open = t('partner.rq.col.open', locale)
  const notSent = t('partner.rq.not_sent', locale)
  const body = (
    <>
      <div className="par-rq__wide">
        <DataTable
          id={`${id}-table`}
          caption={say('partner.rq.caption', locale, { name })}
          hideCaption
          rowLink
          rows={rows}
          rowKey={(r) => r.id}
          className="par-rq"
          columns={[
            { key: 'fund', header: t('partner.rq.col.fund', locale), cell: (r) => r.fund },
            {
              key: 'reference',
              header: t('partner.rq.col.reference', locale),
              // A draft is numbered when it is sent: « Pas encore envoyée » is its link (D2 v182
              // `PAR-25-rachats`).
              cell: (r) =>
                r.href ? (
                  <NextLink
                    className="iv-link iv-rowlink iv-nowrap"
                    href={r.href}
                    scroll={r.panel ? false : undefined}
                  >
                    {r.reference ?? notSent}
                  </NextLink>
                ) : (
                  (r.reference ?? notSent)
                ),
            },
            {
              key: 'ask',
              header: t('partner.rq.col.ask', locale),
              numeric: true,
              cell: (r) => r.ask,
            },
            {
              key: 'state',
              header: t('partner.rq.col.state', locale),
              cell: (r) => <Badge tone={r.state.tone}>{r.state.label}</Badge>,
            },
            { key: 'where', header: t('partner.rq.col.where', locale), cell: (r) => r.sentence },
            {
              key: 'open',
              header: open,
              cell: (r) => (r.href ? <Icon name="chevron-right" /> : null),
            },
          ]}
          locale={locale}
        />
      </div>
      <ul className="iv-list par-rq__narrow">
        {rows.map((r) => {
          const text = (
            <span className="iv-listitem__text">
              <span className="iv-listitem__title">{r.title}</span>
              <span className="iv-listitem__meta">{r.reference ?? notSent}</span>
              <span className="par-rq__badge">
                <Badge tone={r.state.tone}>{r.state.label}</Badge>
              </span>
              <span className="iv-listitem__meta">{r.sentence}</span>
            </span>
          )
          return (
            <li key={r.id}>
              {r.href ? (
                <NextLink
                  className="iv-listitem par-rq__item"
                  href={r.href}
                  scroll={r.panel ? false : undefined}
                >
                  {text}
                  <span className="iv-listitem__trail">
                    <Icon name="chevron-right" />
                  </span>
                </NextLink>
              ) : (
                <div className="iv-listitem">{text}</div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
  return (
    <section className="iv-box" aria-labelledby={`${id}-title`}>
      <div className="iv-box__head">
        <h2 id={`${id}-title`} className="iv-box__title">
          {t('partner.rq.title', locale)}
        </h2>
        <span className="iv-t-footnote iv-muted">{t('partner.rq.subtitle', locale)}</span>
      </div>
      {rows.length > REQUESTS_SHOWN ? (
        <ShowMore
          id={`${id}-rows`}
          more={say('partner.rq.more', locale, { n: rows.length })}
          less={t('partner.rq.less', locale)}
        >
          {body}
        </ShowMore>
      ) : (
        body
      )}
    </section>
  )
}
