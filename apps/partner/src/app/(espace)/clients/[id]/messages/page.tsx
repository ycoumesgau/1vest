import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { DocumentShelf } from '@1vest/portal/documents'
import { Button, ButtonLink, List, ListItem, Note, RequestThread } from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { CopyEmail, MarkRead } from '../../../../../components/client-messages'
import { clientRecord } from '../../../../../lib/client'
import { capital, messageAt } from '../../../../../lib/client-messages'
import { partner } from '../../../../../lib/core'
import { day, holderName, say } from '../../../../../lib/format'
import { concernOf, markOf, sizeOf } from '../../../../../lib/message-view'
import { session } from '../../../../../lib/session'
import { keepUnread, readMessage } from './actions'

/**
 * PAR-21 « Messages » (D2 v214 `PAR-messages-client`, #1258): the client's messages to the firm.
 * Left, the list, newest first; centre, the message opened, word for word, with its attachment;
 * right, « Répondre à … » with the record's « Contact » details: the message gets no answer in the
 * space. Opening a message marks it read for the reader (`MarkRead`); « Marquer comme non lu »
 * sets it back. At 390 px the list shows alone until a line is opened (states 9, 9 b).
 */
export default async function ClientMessagesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id } = await params
  const asked = await searchParams
  const { locale } = await session()
  const record = await clientRecord(id)
  // A company's messages are filed with it, in its panel: it has no tab (D2 v217 state 7).
  if (!record || record.holder.type !== 'person') notFound()
  const [messages, contact] = await Promise.all([
    partner.clientMessages(id),
    partner.holderContact(id),
  ])
  if (!messages || messages.items.length === 0) notFound()
  const name = holderName(record.holder)
  const now = new Date()
  const wanted = typeof asked.message === 'string' ? asked.message : null
  const open = (wanted && messages.items.find((m) => m.id === wanted)) || messages.items[0]
  if (!open) notFound()
  // After « Marquer comme non lu », the message stays open and unread.
  const kept = asked.garde === '1'
  const reading = open.unread && !kept
  const base = `/clients/${id}/messages`
  // D2 v217 state 5: only what she writes in her own name; her companies' are filed with them.
  const entities = messages.entities ?? []
  const email = contact?.person?.email ?? open.author.email
  const phone = contact?.person?.phone ?? open.author.phone
  const who = contact?.person?.name ?? open.author.name ?? name
  const subject = t(`adviser_message.subject.${open.subject}` as MessageKey, locale)
  const concern = concernOf(open, locale)
  const mail = email
    ? `mailto:${email}?subject=${encodeURIComponent(
        say('partner.msg.mail_subject', locale, { date: day(open.createdAt, locale) }),
      )}`
    : null
  const tel = phone ? `tel:${phone.replace(/[ .]/g, '')}` : null

  const keep = open.recipient && (reading || !open.unread)
  return (
    <>
      {entities.map((e) => (
        <Note key={e.holderId}>
          {say('partner.em.note', locale, { name: e.name })}{' '}
          <NextLink
            className="iv-link"
            href={`${e.page}?societe=${e.holderId}`}
            aria-haspopup="dialog"
          >
            {say('partner.em.note.link', locale, { n: String(e.count) })}
          </NextLink>
        </Note>
      ))}
      <div className={`par-msgs${wanted ? ' par-msgs--open' : ''}`}>
        <section
          className="iv-box par-msgs__list"
          aria-label={say('partner.msg.list', locale, { name })}
        >
          <List>
            {messages.items.map((m) => {
              const about = concernOf(m, locale, true)
              return (
                <ListItem
                  key={m.id}
                  href={`${base}?message=${m.id}`}
                  linkAs={NextLink}
                  icon="mail"
                  current={m.id === open.id}
                  selected={m.id === open.id}
                  title={
                    <>
                      {m.unread && (
                        <span className="iv-sr">{t('partner.msg.unread.sr', locale)}</span>
                      )}
                      {t(`adviser_message.subject.${m.subject}` as MessageKey, locale)}
                    </>
                  }
                  meta={
                    <>
                      {entities.length > 0 && (
                        <span className="par-msgs__line">{t('partner.em.own', locale)}</span>
                      )}
                      {about && <span className="par-msgs__line">{about}</span>}
                      <span className="par-msgs__line">
                        {capital(messageAt(m.createdAt, locale, now))}
                      </span>
                    </>
                  }
                  trail={
                    m.unread ? (
                      <span className="iv-notif__dot par-msgs__dot" aria-hidden="true" />
                    ) : (
                      <span />
                    )
                  }
                />
              )
            })}
          </List>
        </section>
        <div className="par-msgs__open">
          {/* State 9 b: at 390 px the message takes the screen, « Retour aux messages » above it. */}
          {wanted && (
            <NextLink className="iv-link par-msgs__narrow par-msgs__back" href={base}>
              {t('partner.msg.back', locale)}
            </NextLink>
          )}
          {reading && (
            <MarkRead
              key={open.id}
              read={readMessage.bind(null, id, open.id)}
              then={`${base}?message=${open.id}&lu=1`}
            />
          )}
          {/* Its attachment opens in the viewer over the page (D2 v213 PAR-visionneuse). */}
          <DocumentShelf
            documents={
              open.attachment
                ? [{ href: `${base}/piece/${open.id}`, title: open.attachment.name }]
                : []
            }
            locale={locale}
          >
            <RequestThread
              id={`message-${open.id}`}
              title={subject}
              meta={
                <>
                  {(concern || open.subscription?.open) && (
                    <span className="par-msgs__line">
                      {concern}
                      {open.subscription?.open && (
                        <>
                          {concern ? ' · ' : ''}
                          <NextLink
                            className="iv-link"
                            href={`/souscriptions/${open.subscription.id}`}
                          >
                            <span className="par-msgs__wide">
                              {t('partner.msg.open_order', locale)}
                            </span>
                            <span className="par-msgs__narrow">
                              {t('partner.msg.open_order.short', locale)}
                            </span>
                          </NextLink>
                        </>
                      )}
                    </span>
                  )}
                  <span className="par-msgs__line par-msgs__wide">
                    {say('partner.msg.reference', locale, { reference: open.reference })}
                  </span>
                </>
              }
              status={markOf(open, asked.lu === '1', locale)}
              messages={[
                {
                  id: open.id,
                  who: open.author.name ?? name,
                  time: messageAt(open.createdAt, locale, now),
                  dateTime: open.createdAt,
                  body: <span className="par-msgs__text">{open.message}</span>,
                  attachments: open.attachment
                    ? [
                        {
                          name: `${open.attachment.name} · ${sizeOf(open.attachment.sizeBytes, locale)}`,
                          href: `${base}/piece/${open.id}`,
                        },
                      ]
                    : undefined,
                },
              ]}
              locale={locale}
            >
              {(tel || mail) && (
                <div className="par-msgs__narrow par-msgs__reach">
                  {tel && (
                    <ButtonLink href={tel} variant="secondary" size="sm" icon="call">
                      {t('partner.msg.call', locale)}
                    </ButtonLink>
                  )}
                  {mail && (
                    <ButtonLink href={mail} variant="secondary" size="sm" icon="mail">
                      {t('partner.msg.write.short', locale)}
                    </ButtonLink>
                  )}
                </div>
              )}
              <div className="par-msgs__foot">
                <p className="iv-t-footnote iv-muted par-msgs__wide">
                  {t('partner.msg.closed', locale)}
                </p>
                {keep && (
                  <form action={keepUnread.bind(null, id, open.id)}>
                    <Button type="submit" variant="tertiary" size="sm">
                      {t('partner.msg.keep_unread', locale)}
                    </Button>
                  </form>
                )}
              </div>
            </RequestThread>
          </DocumentShelf>
        </div>
        {(email || phone) && (
          <section className="iv-box par-msgs__reply" aria-labelledby="repondre">
            <div className="iv-box__head">
              <h2 id="repondre" className="iv-box__title">
                {say('partner.msg.reply', locale, { name: who })}
              </h2>
            </div>
            <dl className="iv-kv par-msgs__details">
              {phone && (
                <>
                  <dt>{t('partner.msg.phone', locale)}</dt>
                  <dd>{phone}</dd>
                </>
              )}
              {email && (
                <>
                  <dt>{t('partner.msg.email', locale)}</dt>
                  <dd>{email}</dd>
                </>
              )}
            </dl>
            <div className="iv-vstack par-msgs__buttons">
              {tel && (
                <ButtonLink href={tel} variant="secondary" icon="call">
                  {t('partner.msg.call', locale)}
                </ButtonLink>
              )}
              {mail && (
                <ButtonLink href={mail} variant="secondary" icon="mail">
                  {t('partner.msg.write', locale)}
                </ButtonLink>
              )}
              {email && (
                <CopyEmail
                  email={email}
                  label={t('partner.msg.copy', locale)}
                  said={say('partner.msg.copy.of', locale, { name: who })}
                  copied={t('partner.msg.copied', locale)}
                />
              )}
            </div>
            <p className="iv-t-footnote iv-muted par-msgs__note">
              {t('partner.msg.reply.note', locale)}
            </p>
          </section>
        )}
      </div>
    </>
  )
}
