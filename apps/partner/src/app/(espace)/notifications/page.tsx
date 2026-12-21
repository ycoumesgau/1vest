import './notifications.css'
import { type MessageKey, t } from '@1vest/i18n'
import {
  ButtonLink,
  EmptyState,
  Icon,
  KeyValue,
  NavBar,
  Note,
  Notification,
  PageColumns,
} from '@1vest/ui'
import NextLink from 'next/link'
import { NotificationFilters } from '../../../components/notification-filters'
import {
  byPeriod,
  filtered,
  notificationLine,
  notificationText,
  received,
} from '../../../lib/account'
import {
  PARTNER_CATEGORIES,
  type PartnerCategory,
  type PartnerNotification,
  partner,
} from '../../../lib/core'
import { say } from '../../../lib/format'
import { session } from '../../../lib/session'
import { markAllRead } from './actions'

const SETTINGS = '/profil?section=notifications#notifications'
/** « Afficher les notifications plus anciennes » reads one more page of fifty, ten at most. */
const MAX_PAGES = 10

/**
 * PAR-11 « Notifications » (D2 v144 « PAR-11 » and its states): what happened for the adviser's
 * clients and subscriptions, by day, each line naming its category; « Toutes » or « Non lues »,
 * one category; a line opens through the portal, which marks it read, then its screen. Beside,
 * what the adviser receives (PAR-80).
 */
export default async function Notifications({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const query = await searchParams
  const { locale } = await session()
  const pages = Math.min(MAX_PAGES, Math.max(1, Number.parseInt(query.pages ?? '1', 10) || 1))
  const showUnread = query.vue === 'non-lues'
  const category =
    PARTNER_CATEGORIES.find((c): c is PartnerCategory => c === query.categorie) ?? null
  const [unread, settings] = await Promise.all([partner.unread(), partner.settings()])
  const all: PartnerNotification[] = []
  let next: string | null = null
  for (let i = 0; i < pages; i++) {
    const page = await partner.notifications(next)
    all.push(...page.items)
    next = page.next
    if (!next) break
  }
  const now = new Date()
  const shown = filtered(all, { unread: showUnread, category })
  const periods = byPeriod(shown, now)
  const older = new URLSearchParams(
    Object.entries({ ...query, pages: String(pages + 1) }).filter(
      (e): e is [string, string] => typeof e[1] === 'string',
    ),
  )

  const list =
    all.length === 0 ? (
      <EmptyState
        icon="notifications"
        title={t('partner.notif.empty', locale)}
        action={
          <ButtonLink as={NextLink} variant="secondary" href={SETTINGS}>
            {t('partner.notif.choose', locale)}
          </ButtonLink>
        }
        box
      >
        {t('partner.notif.empty.body', locale)}
      </EmptyState>
    ) : shown.length === 0 && showUnread && !category ? (
      <EmptyState
        icon="check-circle"
        title={t('partner.notif.read.done', locale)}
        action={
          <ButtonLink as={NextLink} variant="secondary" href="/notifications">
            {t('partner.notif.see.all', locale)}
          </ButtonLink>
        }
        box
      >
        {t('partner.notif.read.done.body', locale)}
      </EmptyState>
    ) : shown.length === 0 ? (
      <EmptyState icon="notifications" title={t('partner.notif.empty.category', locale)} box />
    ) : (
      <section
        className="iv-box par-notif__list"
        aria-label={t('portal.page.notifications', locale)}
      >
        {periods.map(({ period, items }) => (
          <div key={period} className="par-notif__period">
            <h2 className="iv-t-footnote iv-muted par-notif__day">
              {t(`partner.notif.${period}` as MessageKey, locale)}
            </h2>
            {items.map((n) => (
              <Notification
                key={n.id}
                href={`/notifications/${encodeURIComponent(n.id)}`}
                state={
                  !n.readAt &&
                  (n.group === 'client_subscriptions' || n.group === 'onevest_requests')
                    ? 'idle'
                    : 'resolved'
                }
                when={notificationLine(n, locale, now)}
                read={Boolean(n.readAt)}
                inPanel={!n.readAt}
                locale={locale}
              >
                {notificationText(n, locale)}
              </Notification>
            ))}
          </div>
        ))}
        {next && pages < MAX_PAGES && (
          <div className="par-notif__older">
            <NextLink
              className="iv-button iv-button--secondary iv-button--sm"
              href={`/notifications?${older.toString()}`}
              scroll={false}
            >
              {t('partner.notif.older', locale)}
            </NextLink>
          </div>
        )}
      </section>
    )

  const what = settings ? received(settings, locale) : null
  const side = what && (
    <section className="iv-box" aria-labelledby="h-receive">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="h-receive">
          {t('partner.notif.receive', locale)}
        </h2>
      </div>
      <KeyValue
        stacked
        items={[
          { label: t('partner.acc.inapp', locale), value: what.inApp },
          { label: t('partner.acc.byemail', locale), value: what.email },
          { label: t('partner.notif.receive.daily.label', locale), value: what.daily },
        ]}
      />
      <ButtonLink
        as={NextLink}
        variant="secondary"
        size="sm"
        href={SETTINGS}
        className="par-notif__choose"
      >
        {t('partner.notif.choose', locale)}
      </ButtonLink>
      <div className="par-notif__note">
        <Note>{t('partner.acc.web', locale)}</Note>
      </div>
    </section>
  )

  return (
    <div className="iv-vstack par-page par-notif">
      {/* State 5: the phone's bar, back, title and the settings, in place of the page's title. */}
      <div className="par-notif__navbar">
        <NavBar
          title={t('portal.page.notifications', locale)}
          leading={
            <NextLink className="iv-iconbtn" href="/" aria-label={t('partner.notif.back', locale)}>
              <Icon name="chevron-left" />
            </NextLink>
          }
          actions={
            <NextLink
              className="iv-iconbtn"
              href={SETTINGS}
              aria-label={t('partner.notif.settings', locale)}
            >
              <Icon name="settings" />
            </NextLink>
          }
          locale={locale}
        />
      </div>
      <div className="par-head">
        <div className="iv-vstack par-head__text">
          <p className="iv-t-body iv-muted">{t('partner.notif.lead', locale)}</p>
        </div>
        <NextLink
          className="iv-iconbtn par-notif__settings"
          href={SETTINGS}
          aria-label={t('partner.notif.settings', locale)}
        >
          <Icon name="settings" />
        </NextLink>
      </div>
      <PageColumns
        stay
        main={
          <div className="iv-vstack par-notif__main">
            <NotificationFilters
              unread={unread}
              showUnread={showUnread}
              category={category}
              categories={PARTNER_CATEGORIES.map((c) => ({
                value: c,
                label: t(`partner.acc.cat.${c}` as MessageKey, locale),
              }))}
              markAllRead={markAllRead}
              canMark={category ? all.some((n) => !n.readAt && n.group === category) : unread > 0}
              texts={{
                shown: t('partner.notif.shown', locale),
                all: t('partner.notif.all', locale),
                unread:
                  unread > 0
                    ? say('partner.notif.unread', locale, { n: unread })
                    : t('partner.notif.unread.none', locale),
                category: t('partner.notif.category', locale),
                allCategories: t('partner.notif.category.all', locale),
                filter: t('partner.notif.filter', locale),
                markAll: t('partner.notif.markall', locale),
                marked: {
                  one: t('partner.notif.marked.one', locale),
                  many: t('partner.notif.marked.many', locale),
                },
                failed: t('partner.notif.markall.failed', locale),
              }}
              locale={locale}
            />
            {list}
          </div>
        }
        side={side}
      />
    </div>
  )
}
