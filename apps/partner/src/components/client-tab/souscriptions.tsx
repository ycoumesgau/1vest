import { type MessageKey, t } from '@1vest/i18n'
import { Badge, EmptyState, List, ListItem, Note, ofName } from '@1vest/ui'
import NextLink from 'next/link'
import { clientRecord } from '../../lib/client'
import { partner, type Request, type Subscription } from '../../lib/core'
import { FINISHED, orderHref, STATUS_TONE } from '../../lib/dashboard'
import { directMeta, inProgress, shownSince } from '../../lib/direct'
import { day, daysSince, feminine, holderName, money, say, sayMaybe } from '../../lib/format'
import { classLine, fundIndex } from '../../lib/lines'
import { ownerOf } from '../../lib/owner'
import { session } from '../../lib/session'

/**
 * PAR-21 « Souscriptions » (D2 v133): « Avec le cabinet », the orders the firm prepared, each
 * opening its tracking (PAR-33); then « Souscriptions faites seule », what she subscribed
 * alone, read only and shown only while she agrees (#253), or the sentence of PAR-20 · Mise en
 * relation, états, state 7, which never says whether she did.
 */
export async function ClientSubscriptionsTab({
  id,
  scope = '',
}: {
  id: string
  /** Prefixes the ids of its boxes when several clients' tabs share a page (a household). */
  scope?: string
}) {
  const { me, locale } = await session()
  const record = await clientRecord(id)
  if (!record) return null
  const { holder } = record
  const name = holderName(holder)
  const female = feminine(holder)
  const g = (key: string) => (female ? key : `${key}.m`) as MessageKey
  const [funds, positions] = await Promise.all([partner.funds(), partner.positions(id)])
  const index = fundIndex(funds, positions?.positions)
  const newest = (subs: Subscription[]) =>
    [...subs].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const firm = newest(record.subscriptions)
  // Core serves her direct orders to the firm only while she shows them; the date says since.
  const shownAt = holder.directOrdersShownAt ?? null
  const own = shownAt ? newest(record.direct) : []
  // Whose turn an order waiting on a request is: its addressee's.
  const asked = new Map<string, Request[]>(
    await Promise.all(
      firm
        .filter((s) => s.ownerRole === 'request_addressee')
        .map(async (s) => [s.id, await partner.requests(s.id)] as const),
    ),
  )
  const title = (s: Subscription) =>
    [
      classLine(s.fundId, s.shareClassId, index, locale, true),
      s.amount === null ? null : money(s.amount, locale, 0, s.currency),
    ]
      .filter(Boolean)
      .join(' · ')
  const status = (s: Subscription) => sayMaybe(`status.partner.${s.status}`, locale) ?? s.status
  const badge = (s: Subscription) => (
    <Badge tone={STATUS_TONE[s.status] ?? 'info'}>{status(s)}</Badge>
  )
  const turn = (s: Subscription) => {
    const owner = ownerOf(s, me.user.id, locale, asked.get(s.id))
    if (owner.who === 'client') {
      return t(female ? 'partner.direct.turn.client.f' : 'partner.direct.turn.client', locale)
    }
    return t(`partner.direct.turn.${owner.who}` as MessageKey, locale)
  }
  const meta = (s: Subscription) =>
    FINISHED.includes(s.status)
      ? say('partner.direct.line.done', locale, {
          status: status(s),
          date: day(s.statusChangedAt, locale),
        })
      : say('partner.direct.line.open', locale, {
          status: status(s),
          turn: turn(s),
          age: say('partner.subs.days', locale, { count: daysSince(s.statusChangedAt) }),
        })
  const open = inProgress(firm)

  return (
    <div className="iv-vstack par-client__subs">
      <section className="iv-box" aria-labelledby={`${scope}with-firm`}>
        <div className="iv-box__head">
          <h2 id={`${scope}with-firm`} className="iv-box__title">
            {t('partner.direct.with_firm', locale)}
          </h2>
          {open > 0 && (
            <span className="iv-t-footnote iv-muted">
              {say('partner.direct.with_firm.count', locale, { count: open })}
            </span>
          )}
        </div>
        {firm.length === 0 ? (
          <EmptyState
            icon="document"
            title={t('partner.client.subscriptions.empty', locale)}
            headingLevel="h3"
          />
        ) : (
          <List className="par-badgeline">
            {firm.map((s) => (
              <ListItem
                key={s.id}
                href={orderHref(s)}
                linkAs={NextLink}
                icon="signature"
                title={title(s)}
                meta={meta(s)}
                trail={badge(s)}
              />
            ))}
          </List>
        )}
      </section>

      <section className="iv-box" aria-labelledby={`${scope}alone`}>
        <div className="iv-box__head">
          <h2 id={`${scope}alone`} className="iv-box__title">
            {t(g('partner.direct.block'), locale)}
          </h2>
          {shownAt && <Badge tone="plain">{t(g('partner.direct.shown'), locale)}</Badge>}
        </div>
        {shownAt ? (
          <>
            {own.length > 0 && (
              <List className="par-badgeline">
                {own.map((s) => (
                  <ListItem
                    key={s.id}
                    icon="signature"
                    title={title(s)}
                    meta={directMeta(s, positions?.positions ?? [], locale)}
                    trail={<Badge tone="plain">{t('partner.direct.badge', locale)}</Badge>}
                  />
                ))}
              </List>
            )}
            <p className="iv-t-footnote iv-muted par-client__subs-note">
              {say('partner.direct.note', locale, {
                when: shownSince(shownAt, locale),
                of: ofName(name, locale),
              })}
            </p>
          </>
        ) : (
          <Note icon="visibility-off">{say(g('partner.direct.hidden'), locale, { name })}</Note>
        )}
      </section>
    </div>
  )
}
