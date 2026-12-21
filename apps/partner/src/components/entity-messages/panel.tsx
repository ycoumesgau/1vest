import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { DocumentShelf } from '@1vest/portal/documents'
import { Button, ButtonLink, List, ListItem, RequestThread } from '@1vest/ui'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { capital, messageAt } from '../../lib/client-messages'
import { type ClientMessage, type ClientMessages, partner } from '../../lib/core'
import { day, say } from '../../lib/format'
import type { Subscriber } from '../../lib/household'
import { concernOf, markOf, officeOf, sizeOf, writerOf } from '../../lib/message-view'
import { MarkRead } from '../client-messages'
import { UrlPanel } from '../redemption-ended/url-panel'
import { keepEntityUnread, readEntityMessage } from './actions'

/** A company whose messages this page holds (D2 v217 state 2): its line, and what it received. */
export type Hosted = {
  id: string
  name: string
  legalForm: string | null
  signatory: Subscriber['signatory']
  messages: ClientMessages
}

type Candidate = Pick<Subscriber, 'holderId' | 'name' | 'legalForm' | 'signatory'>

/**
 * The companies whose line this page holds: `core` names, for each, the page its messages open
 * on (the household's, the one-member household's client's, else its own); those that name this
 * page are kept. A company out of reach is left out; one whose read fails is named in `failed`,
 * so that its panel says so when asked for (never the page).
 */
export async function hostedEntities(
  candidates: Candidate[],
  page: string,
): Promise<Hosted[] & { failed?: Map<string, string> }> {
  const failed = new Map<string, string>()
  const read = await Promise.all(
    candidates.map(async (c) => ({
      c,
      messages: await partner.clientMessages(c.holderId).catch(() => {
        failed.set(c.holderId, c.name)
        return null
      }),
    })),
  )
  const hosted: Hosted[] & { failed?: Map<string, string> } = read.flatMap(({ c, messages }) =>
    messages && messages.page === page
      ? [
          {
            id: c.holderId,
            name: c.name,
            legalForm: c.legalForm,
            signatory: c.signatory,
            messages,
          },
        ]
      : [],
  )
  if (failed.size > 0) hosted.failed = failed
  return hosted
}

/** The address that opens a company's panel, on one of its messages. */
export const panelHref = (page: string, entity: string, message?: string) =>
  `${page}?societe=${entity}${message ? `&message=${message}` : ''}`

/** « Étienne Rouvière, au titre de la présidence » (D2 v217 state 1), never gendered. */
export function signerOf(h: Pick<Hosted, 'signatory' | 'legalForm'>, locale: Locale) {
  const s = h.signatory
  if (!s || s.type === 'self') return null
  return say('partner.em.signer', locale, {
    name: s.name,
    role: t(officeOf(s.type, h.legalForm), locale),
  })
}

/**
 * D2 v217 state 3: a company's message the reader has not opened, in « Ce qui est attendu » of
 * the page that holds its line; « Lire » opens the panel on it.
 */
export function entityExpected(hosted: Hosted[], page: string, locale: Locale): ReactNode[] {
  return hosted.flatMap((h) =>
    h.messages.items
      .filter((m) => m.unread)
      .map((m) => (
        <ListItem
          key={m.id}
          href={panelHref(page, h.id, m.id)}
          linkAs={NextLink}
          icon="mail"
          title={say('partner.em.expected', locale, { name: h.name })}
          meta={[
            say('partner.em.expected.by', locale, { name: m.author.name ?? '' }),
            `« ${t(`adviser_message.subject.${m.subject}` as MessageKey, locale)} »`,
            messageAt(m.createdAt, locale),
          ].join(' · ')}
          trail={
            <>
              <span className="iv-button iv-button--secondary iv-button--sm">
                {t('partner.msg.expected.read', locale)}
              </span>
              <span className="iv-owner iv-owner--me">
                <span className="iv-sr">{t('partner.client.expected.owner', locale)}</span>
                {t('partner.msg.expected.owner', locale)}
              </span>
            </>
          }
        />
      )),
  )
}

/**
 * D2 v217 state 2: the « Messages » cell of a subscriber's line. A company's opens its panel,
 * with the « non lu » dot; a person's leads to her « Messages » tab; without a message, empty.
 */
export function MessagesCell({
  hosted,
  person,
  page,
  locale,
}: {
  hosted?: Hosted
  /** A person with messages of her own: her tab. */
  person?: { id: string; count: number }
  page: string
  locale: Locale
}) {
  if (hosted && hosted.messages.items.length > 0) {
    const n = hosted.messages.items.filter((m) => m.unread).length
    return (
      <>
        <NextLink className="iv-link" href={panelHref(page, hosted.id)} aria-haspopup="dialog">
          {t('partner.em.cell', locale)}
          <span className="iv-sr">
            {say('partner.em.cell.of', locale, { name: hosted.name })}
            {n === 1
              ? t('partner.em.cell.unread.one', locale)
              : n > 1
                ? say('partner.em.cell.unread.many', locale, { n: String(n) })
                : ''}
          </span>
        </NextLink>
        {n > 0 && <span className="iv-notif__dot par-em__dot" aria-hidden="true" />}
      </>
    )
  }
  if (person && person.count > 0)
    return (
      <small>
        <NextLink className="iv-link" href={`/clients/${person.id}/messages`}>
          {t('partner.em.cell.person', locale)}
        </NextLink>
      </small>
    )
  return null
}

/**
 * D2 v217 `PAR-messages-entite` state 1: « Messages de [société] », the messages written on its
 * behalf, each with who wrote it and on what basis. Opened by the page's address (`?societe=`,
 * `&message=`) from the « Messages » cell, « Ce qui est attendu » and the bell, on the page that
 * holds the company's line. Opening a message marks it read for the reader; « Marquer comme non
 * lu » sets it back. The answer leaves the space, to the person who wrote.
 */
export function EntityMessagesPanel({
  hosted,
  household,
  page,
  asked,
  locale,
}: {
  hosted: Hosted[]
  /** The household in a sentence (« foyer Rouvière »), for the panel's line under its title. */
  household: string | null
  page: string
  asked: Record<string, string | string[] | undefined>
  locale: Locale
}) {
  const wanted = typeof asked.societe === 'string' ? asked.societe : null
  const h = wanted ? hosted.find((x) => x.id === wanted) : undefined
  // Its read failed (`core` out of reach): the panel says so, with « Réessayer ».
  const lost =
    wanted && !h ? (hosted as { failed?: Map<string, string> }).failed?.get(wanted) : null
  if (lost)
    return (
      <UrlPanel
        close={page}
        title={say('partner.em.panel.title', locale, { name: lost })}
        size="wide"
        failed
        locale={locale}
      />
    )
  if (!h) return null
  const close = page
  const signer = signerOf(h, locale)
  const sub = signer
    ? household
      ? say('partner.em.panel.sub', locale, { household, signer })
      : say('partner.em.panel.sub.alone', locale, { signer })
    : undefined
  const items = h.messages.items
  const asking = typeof asked.message === 'string' ? asked.message : null
  const open = (asking && items.find((m) => m.id === asking)) || items[0]
  const now = new Date()
  return (
    <UrlPanel
      close={close}
      title={say('partner.em.panel.title', locale, { name: h.name })}
      sub={sub}
      size="wide"
      locale={locale}
    >
      <div className="par-em">
        <p className="iv-t-footnote par-em__links">
          <NextLink className="iv-link" href={`/clients/${h.id}/dossier`}>
            {t('partner.em.panel.file', locale)}
          </NextLink>
          {' · '}
          <NextLink className="iv-link" href={`/clients/${h.id}/portefeuille`}>
            {t('partner.em.panel.positions', locale)}
          </NextLink>
        </p>
        {open && (
          <>
            <section
              className="iv-box par-msgs__list"
              aria-label={say('partner.em.panel.list', locale, { name: h.name })}
            >
              <List>
                {items.map((m) => (
                  <ListItem
                    key={m.id}
                    href={panelHref(page, h.id, m.id)}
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
                        <span className="par-msgs__line">{writerOf(m, locale)}</span>
                        <span className="par-msgs__line">
                          {lineOf(listedAbout(m, locale), messageAt(m.createdAt, locale, now))}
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
                ))}
              </List>
            </section>
            <Opened
              h={h}
              m={open}
              page={page}
              justRead={asked.lu === '1'}
              kept={asked.garde === '1'}
              now={now}
              locale={locale}
            />
          </>
        )}
      </div>
    </UrlPanel>
  )
}

/** « VCE 3, part A · aujourd'hui à 14:10 », « Aujourd'hui à 14:10 » alone. */
const lineOf = (about: string | null, at: string) => (about ? `${about} · ${at}` : capital(at))

/** The list's line names the order alone (« VCE 3, part A »), as drawn. */
function listedAbout(m: ClientMessage, locale: Locale) {
  if (!m.subscription) return aboutOf(m, locale, true)
  const fund = m.subscription.fundShort ?? m.subscription.fund ?? ''
  return m.subscription.shareClass
    ? say('partner.msg.order', locale, { fund, code: m.subscription.shareClass })
    : fund
}

/** What the message is about: its order, else « Dossier de la société » for her file. */
function aboutOf(m: ClientMessage, locale: Locale, short = false) {
  return m.subscription || m.subject !== 'investor_file'
    ? concernOf(m, locale, short)
    : t('partner.em.concern.file', locale)
}

function Opened({
  h,
  m,
  page,
  justRead,
  kept,
  now,
  locale,
}: {
  h: Hosted
  m: ClientMessage
  page: string
  justRead: boolean
  kept: boolean
  now: Date
  locale: Locale
}) {
  const reading = m.unread && !kept
  const keep = m.recipient && (reading || !m.unread)
  const piece = `/clients/${h.id}/messages/piece/${m.id}`
  const about = aboutOf(m, locale, true)
  const who = m.author.name ?? ''
  // The writer's own details, as the company declared them; never its representative's instead.
  const tel = m.author.phone ? `tel:${m.author.phone.replace(/[ .]/g, '')}` : null
  const mail = m.author.email
    ? `mailto:${m.author.email}?subject=${encodeURIComponent(
        say('partner.msg.mail_subject', locale, { date: day(m.createdAt, locale) }),
      )}`
    : null
  return (
    <>
      {reading && (
        <MarkRead
          key={m.id}
          read={readEntityMessage.bind(null, h.id, m.id, page)}
          then={`${panelHref(page, h.id, m.id)}&lu=1`}
        />
      )}
      <DocumentShelf
        documents={m.attachment ? [{ href: piece, title: m.attachment.name }] : []}
        locale={locale}
      >
        <RequestThread
          id={`message-${m.id}`}
          title={t(`adviser_message.subject.${m.subject}` as MessageKey, locale)}
          meta={
            <>
              <span className="par-msgs__line">
                {[say('partner.em.for', locale, { name: h.name }), about]
                  .filter(Boolean)
                  .join(' · ')}
                {m.subscription?.open && (
                  <>
                    {' · '}
                    <NextLink className="iv-link" href={`/souscriptions/${m.subscription.id}`}>
                      {t('partner.msg.open_order', locale)}
                    </NextLink>
                  </>
                )}
              </span>
              <span className="par-msgs__line">
                {`${writerOf(m, locale)} · ${say('partner.em.reference', locale, {
                  reference: m.reference,
                })}`}
              </span>
            </>
          }
          status={markOf(m, justRead, locale)}
          messages={[
            {
              id: m.id,
              who,
              time: messageAt(m.createdAt, locale, now),
              dateTime: m.createdAt,
              body: <span className="par-msgs__text">{m.message}</span>,
              attachments: m.attachment
                ? [
                    {
                      name: `${m.attachment.name} · ${sizeOf(m.attachment.sizeBytes, locale)}`,
                      href: piece,
                    },
                  ]
                : undefined,
            },
          ]}
          locale={locale}
        >
          {keep && (
            <form className="par-em__keep" action={keepEntityUnread.bind(null, h.id, m.id, page)}>
              <Button type="submit" variant="tertiary" size="sm">
                {t('partner.msg.keep_unread', locale)}
              </Button>
            </form>
          )}
        </RequestThread>
      </DocumentShelf>
      {(tel || mail) && (
        <section className="iv-box" aria-labelledby={`repondre-${m.id}`}>
          <div className="iv-box__head">
            <h2 id={`repondre-${m.id}`} className="iv-box__title">
              {say('partner.msg.reply', locale, { name: who })}
            </h2>
          </div>
          <div className="par-em__reach">
            {tel && m.author.phone && (
              <ButtonLink href={tel} variant="secondary" size="sm" icon="call">
                {say('partner.em.call', locale, { phone: m.author.phone })}
              </ButtonLink>
            )}
            {mail && (
              <ButtonLink href={mail} variant="secondary" size="sm" icon="mail">
                {t('partner.msg.write', locale)}
              </ButtonLink>
            )}
          </div>
          <p className="iv-t-footnote iv-muted par-msgs__note">
            {t('partner.em.reply.note', locale)}
          </p>
        </section>
      )}
    </>
  )
}
