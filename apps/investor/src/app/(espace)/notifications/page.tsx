import { when } from '@1vest/portal/server'
import { EmptyState, Icon, Notification } from '@1vest/ui'
import { MarkAllRead } from '@/components/mark-all-read'
import { api, type Notification as Note } from '@/lib/core'
import { noticeText } from '@/lib/notice'
import { sayer, type Texts } from '@/lib/text'

/**
 * INV-11, the notifications (D1 `MNotifications`, `AccueilNotifications`): the unread first,
 * then the read. A notification opens through the portal, which marks it read, then its screen.
 */
export default async function Notifications() {
  const x = await sayer()
  const all = await api.notifications()
  const unread = all.filter((n) => !n.readAt)
  const read = all.filter((n) => n.readAt)
  return (
    <div className="inv-page inv-narrow">
      {all.length === 0 ? (
        <EmptyState icon="notifications" title={x.say('inv.notif.empty')}>
          {x.say('inv.notif.empty.body')}
        </EmptyState>
      ) : (
        <>
          {unread.length > 0 && (
            <section className="inv-stack inv-tight" aria-labelledby="h-nonlues">
              <div className="iv-hstack inv-between">
                <h2 className="iv-t-headline" id="h-nonlues">
                  {x.say('inv.notif.unread', { n: unread.length })}
                </h2>
                <MarkAllRead
                  ids={unread.map((n) => n.id)}
                  label={x.say('inv.notif.markall')}
                  failed={x.say('inv.notif.markall.failed')}
                />
              </div>
              {unread.map((n) => (
                <Row key={n.id} n={n} x={x} />
              ))}
            </section>
          )}
          {read.length > 0 && (
            <section className="inv-stack inv-tight" aria-labelledby="h-lues">
              <h2 className="iv-t-headline inv-h44" id="h-lues">
                {x.say('inv.notif.read')}
              </h2>
              {read.map((n) => (
                <Row key={n.id} n={n} x={x} />
              ))}
            </section>
          )}
        </>
      )}
      <p className="iv-note">
        <Icon name="info" />
        <span>{x.say('inv.notif.note')}</span>
      </p>
    </div>
  )
}

function Row({ n, x }: { n: Note; x: Texts }) {
  const text = noticeText(n, x)
  return (
    <Notification
      href={`/notifications/${encodeURIComponent(n.id)}`}
      state={n.readAt ? 'resolved' : 'idle'}
      when={when(new Date(n.createdAt), x.l)}
      read={Boolean(n.readAt)}
      locale={x.l}
    >
      {text}
    </Notification>
  )
}
