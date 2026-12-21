import '../profil/account.css'
import { EmptyState, Icon } from '@1vest/ui'
import NextLink from 'next/link'
import {
  account,
  STAFF_CATEGORIES,
  type StaffCategory,
  type StaffNotification,
} from '../../../lib/account'
import {
  byPeriod,
  filtered,
  notificationIcon,
  notificationLine,
  notificationText,
} from '../../../lib/notification-lines'
import { words } from '../../../lib/say'
import { markAllRead } from './actions'
import { NotificationFilters } from './filters'

const SETTINGS = '/profil/securite#notif'
/** « Afficher les notifications plus anciennes » reads one more page of fifty, ten at most. */
const MAX_PAGES = 10

/**
 * BO-10 « Notifications » (D3 v238 `BO-10-notifications-page`, its 390 px frame and state 5 of
 * `BO-10-compte-pages-etats`, #1244): what happened for the member's tasks, answers and
 * operations, by day, each line naming its category; « Toutes » or « Non lues », one category;
 * a line opens through the portal, which marks it read, then its screen. Beside, what the member
 * receives and where to set it.
 */
export default async function Notifications({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const query = await searchParams
  const { say, locale } = await words()
  const pages = Math.min(MAX_PAGES, Math.max(1, Number.parseInt(query.pages ?? '1', 10) || 1))
  const showUnread = query.vue === 'non-lues'
  const category = STAFF_CATEGORIES.find((c): c is StaffCategory => c === query.categorie) ?? null
  const unread = await account.unread()
  const all: StaffNotification[] = []
  let next: string | null = null
  let unreadable = false
  for (let i = 0; i < pages; i++) {
    const page = await account.notifications(next)
    if (!page) {
      unreadable = i === 0
      next = null
      break
    }
    all.push(...page.items)
    next = page.next
    if (!next) break
  }
  const now = new Date()
  const shown = filtered(all, { unread: showUnread, category })
  const older = new URLSearchParams(
    Object.entries({ ...query, pages: String(pages + 1) }).filter(
      (e): e is [string, string] => typeof e[1] === 'string',
    ),
  )

  const state = unreadable ? (
    <div className="bo-notif__state">
      <EmptyState
        icon="error"
        title={say('bo.notif.unreadable')}
        action={
          <a className="iv-button iv-button--secondary iv-button--sm" href="/notifications">
            {say('bo.notif.retry')}
          </a>
        }
      />
    </div>
  ) : all.length === 0 ? (
    <div className="bo-notif__state">
      <EmptyState icon="notifications" title={say('bo.notif.empty')}>
        {say('bo.notif.empty.body')}
      </EmptyState>
    </div>
  ) : shown.length === 0 && showUnread && !category ? (
    <div className="bo-notif__state">
      <EmptyState icon="check-circle" title={say('bo.notif.read.done')}>
        {say('bo.notif.read.done.body')}
      </EmptyState>
    </div>
  ) : shown.length === 0 ? (
    <div className="bo-notif__state">
      <EmptyState icon="notifications" title={say('bo.notif.empty.category')}>
        {say('bo.notif.empty.category.body')}
      </EmptyState>
    </div>
  ) : null

  return (
    <div className="bo-acc-cols">
      <section className="iv-box bo-notif" aria-label={say('portal.page.notifications')}>
        <NotificationFilters
          showUnread={showUnread}
          category={category}
          categories={STAFF_CATEGORIES.map((c) => ({
            value: c,
            label: say(`bo.notif.group.${c}`),
          }))}
          canMark={category ? all.some((n) => !n.readAt && n.group === category) : unread > 0}
          markAllRead={markAllRead}
          texts={{
            shown: say('bo.notif.shown'),
            all: say('bo.notif.all'),
            unread:
              unread > 0 ? say('bo.notif.unread', { n: unread }) : say('bo.notif.unread.none'),
            category: say('bo.notif.category'),
            allCategories: say('bo.notif.category.all'),
            markAll: say('bo.notif.markall'),
            marked: { one: say('bo.notif.marked.one'), many: say('bo.notif.marked.many') },
            failed: say('bo.notif.markall.failed'),
          }}
          locale={locale}
        />
        {state ?? (
          <div className="iv-notifpanel__list">
            {byPeriod(shown, now).map(({ period, items }) => (
              <div key={period}>
                <p className="iv-notifpanel__group">{say(`bo.notif.${period}`)}</p>
                {items.map((n) => (
                  <a
                    key={n.id}
                    className={n.readAt ? 'iv-notif iv-notif--read' : 'iv-notif'}
                    href={`/notifications/${encodeURIComponent(n.id)}`}
                  >
                    <Icon name={notificationIcon(n)} />
                    <span className="iv-notif__text">
                      {!n.readAt && <span className="iv-sr">{say('ui.notif.unread')}</span>}
                      {notificationText(n, say, locale)}
                      <small>{notificationLine(n, say, locale, now)}</small>
                    </span>
                    {!n.readAt && <span className="iv-notif__dot" aria-hidden="true" />}
                  </a>
                ))}
              </div>
            ))}
          </div>
        )}
        {!state && next && pages < MAX_PAGES && (
          <div className="bo-notif__older">
            <NextLink
              className="iv-button iv-button--secondary iv-button--sm"
              href={`/notifications?${older.toString()}`}
              scroll={false}
            >
              {say('bo.notif.older')}
            </NextLink>
          </div>
        )}
      </section>
      <section className="iv-box" aria-labelledby="h-receive">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="h-receive">
            {say('bo.notif.receive')}
          </h2>
        </div>
        <p className="bo-sub bo-notif__choose">{say('bo.notif.receive.body')}</p>
        <NextLink className="iv-link" href={SETTINGS}>
          {say('bo.notif.choose')}
        </NextLink>
      </section>
    </div>
  )
}
