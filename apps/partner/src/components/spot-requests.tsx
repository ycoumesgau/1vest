import { type Locale, t } from '@1vest/i18n'
import { DocumentShelf } from '@1vest/portal/documents'
import {
  Age,
  Badge,
  type BadgeTone,
  Icon,
  List,
  ListItem,
  RequestThread,
  Requirements,
  StatusBanner,
  type ThreadMessage,
} from '@1vest/ui'
import NextLink from 'next/link'
import { Suspense } from 'react'
import type { SpotRequest } from '../lib/core'
import { clock, counted, day, daysSince, say } from '../lib/format'
import { SpotAnswer, SpotSentToast } from './spot-answer'

/**
 * A sampling check's requests on a client's or a household's sheet (D2 v194 to v196
 * `PAR-62-sondage`): the line of « Ce qui est attendu », and the block « Demandes de 1vest »
 * with each request, its thread and, while it is open, the answer.
 */

const TONE: Record<SpotRequest['state'], BadgeTone> = {
  to_provide: 'warning',
  late: 'error',
  sent: 'info',
  answered: 'success',
  closed: 'neutral',
}

const open = (r: SpotRequest) => r.state === 'to_provide' || r.state === 'late'

/** « Demande de 1vest : compte rendu de la revue annuelle » (D2 v194 9 a, 11 b). */
export function spotExpected(list: SpotRequest[], locale: Locale) {
  return list.filter(open).map((r) => {
    const late = r.state === 'late'
    return (
      <ListItem
        key={`spot-${r.id}`}
        href={`#demande-${r.id}`}
        linkAs={NextLink}
        icon="attach"
        title={t('partner.spot.expected.title', locale)}
        meta={say(late ? 'partner.spot.expected.meta.late' : 'partner.spot.expected.meta', locale, {
          year: r.year,
          date: day(r.dueOn, locale),
        })}
        trail={
          <>
            {late && (
              <Age level="red" locale={locale}>
                {say('partner.spot.age.late', locale, { days: daysSince(r.dueOn) })}
              </Age>
            )}
            <span className="iv-owner">
              <span className="iv-sr">{t('partner.client.expected.owner', locale)}</span>
              {t('partner.spot.owner', locale)}
            </span>
          </>
        }
      />
    )
  })
}

function meta(r: SpotRequest, locale: Locale) {
  if (r.state === 'sent')
    return say('partner.spot.item.meta.sent', locale, { date: day(r.answeredOn ?? '', locale) })
  if (r.state === 'answered')
    return say('partner.spot.item.meta.answered', locale, {
      date: day(r.answeredOn ?? '', locale),
      name: r.answeredBy ?? '',
    })
  // Closed by 1vest with no answer (D2 v198 16): the day, shorter at 390 px.
  if (r.state === 'closed' && r.closedOn) {
    const date = day(r.closedOn, locale)
    return (
      <>
        <span className="par-spot__wide">
          {say('partner.spot.item.meta.closed', locale, { date })}
        </span>
        <span className="par-spot__narrow">
          {say('partner.spot.item.meta.closed.short', locale, { date })}
        </span>
      </>
    )
  }
  if (r.state === 'closed')
    return say('partner.spot.item.meta.closed.due', locale, { due: day(r.dueOn, locale) })
  return say('partner.spot.item.meta', locale, {
    on: day(r.requestedAt, locale),
    due: day(r.dueOn, locale),
  })
}

/**
 * « Demande adressée au cabinet. » then who may answer (D2 v198 15 b): the only head by her or
 * his civility, several heads « La direction du cabinet »; the adviser and the client by theirs;
 * the only head who follows the household answers alone.
 */
export function whoAnswers(
  r: Pick<SpotRequest, 'head' | 'adviser' | 'client' | 'headFollows'>,
  locale: Locale,
) {
  const g = (c: 'Mme' | 'M.' | null) => (c === 'Mme' ? 'f' : 'm')
  const heads = t(
    `partner.spot.thread.heads.${r.head === 'Mme' || r.head === 'M.' ? g(r.head) : 'many'}`,
    locale,
  )
  const client = t(`partner.spot.thread.client.${g(r.client)}`, locale)
  if (r.headFollows && (r.head === 'Mme' || r.head === 'M.'))
    return say('partner.spot.thread.meta.follows', locale, { heads, client })
  return say('partner.spot.thread.meta', locale, {
    heads,
    adviser: t(`partner.spot.thread.adviser.${g(r.adviser)}`, locale),
    client,
  })
}

/** The thread: 1vest's request worded from its kind, then the messages (D2 v194 9 a, 9 c). */
function messages(r: SpotRequest, name: string, locale: Locale): ThreadMessage[] {
  const at = (iso: string) =>
    say('partner.track.thread.at', locale, { date: day(iso, locale), time: clock(iso, locale) })
  return [
    {
      id: `${r.id}-asked`,
      who: t('partner.spot.thread.onevest', locale),
      initials: '1V',
      time: at(r.requestedAt),
      dateTime: r.requestedAt,
      body: say('partner.spot.thread.first', locale, { year: r.year, name }),
    },
    ...r.thread.map((m) => ({
      id: m.id,
      who:
        m.from === 'firm'
          ? say('partner.spot.thread.firm', locale, { name: m.by ?? '' })
          : t('partner.spot.thread.onevest', locale),
      ...(m.from === 'onevest' ? { initials: '1V' } : {}),
      mine: m.from === 'firm',
      time: at(m.at),
      dateTime: m.at,
      body: m.body,
      attachments: m.documents.map((d) => ({ name: d.name, href: `/telecharger/${d.id}` })),
    })),
  ]
}

export function SpotRequestsBox({
  list,
  name,
  paths,
  locale,
}: {
  list: SpotRequest[]
  /** The client's or the household's name, in 1vest's first message. */
  name: string
  paths: string[]
  locale: Locale
}) {
  if (list.length === 0) return null
  const opened = list.filter(open).length
  return (
    <section className="iv-box" aria-labelledby="demandes-onevest-titre" id="demandes-onevest">
      <div className="iv-box__head">
        <h2 id="demandes-onevest-titre" className="iv-box__title">
          {t('partner.track.requests', locale)}
        </h2>
        {opened > 0 ? (
          <Badge tone="warning">{counted('partner.track.requests.open', opened, locale)}</Badge>
        ) : (
          <Badge>{t('partner.spot.box.none', locale)}</Badge>
        )}
      </div>
      <Requirements>
        {list.map((r) => (
          <li key={r.id}>
            <div className="iv-req">
              <span className="iv-req__icon">
                <Icon name="document" />
              </span>
              <div>
                <span className="iv-req__title">
                  {say('partner.spot.item', locale, { year: r.year })}
                </span>
                <span className="iv-req__meta">
                  <Badge tone={TONE[r.state]}>{t(`partner.spot.state.${r.state}`, locale)}</Badge>
                  <span>{meta(r, locale)}</span>
                </span>
              </div>
            </div>
          </li>
        ))}
      </Requirements>
      {list.map((r) => (
        <div key={r.id} id={`demande-${r.id}`} className="iv-vstack par-thread">
          {/* The pieces of the answers open in the viewer, through those of the thread (D2 v213). */}
          <DocumentShelf
            documents={r.thread.flatMap((m) =>
              m.documents.map((d) => ({
                href: `/telecharger/${d.id}`,
                title: d.name,
                meta: say('partner.spot.thread.title', locale, { year: r.year }),
              })),
            )}
            locale={locale}
          >
            <RequestThread
              id={`fil-${r.id}`}
              title={say('partner.spot.thread.title', locale, { year: r.year })}
              meta={whoAnswers(r, locale)}
              messages={messages(r, name, locale)}
              locale={locale}
            >
              {open(r) && (
                <SpotAnswer
                  requestId={r.id}
                  householdId={r.householdId}
                  recorded={r.recorded}
                  late={r.state === 'late'}
                  paths={paths}
                  locale={locale}
                />
              )}
            </RequestThread>
          </DocumentShelf>
        </div>
      ))}
      <Suspense>
        <SpotSentToast locale={locale} />
      </Suspense>
    </section>
  )
}

/** The sheet a request is answered on: its only client's, else the household's (D2 v194 9 a). */
const sheetOf = (r: SpotRequest) =>
  r.holderId
    ? `/clients/${encodeURIComponent(r.holderId)}#demande-${r.id}`
    : `/clients/foyers/${encodeURIComponent(r.householdId)}#demande-${r.id}`

/**
 * PAR-62's info banner while a request of the year's spot-check is open (D2 v198 17, in place of
 * `PAR-62-etats` 9): how many requests and the nearest date, then each request, the nearest
 * first, with its state and a link to its sheet. Null with none open.
 */
export function SpotAttestationBanner({
  list,
  year,
  locale,
}: {
  list: SpotRequest[]
  year: number
  locale: Locale
}) {
  const own = list
    .filter((r) => r.year === year && r.state !== 'closed')
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.requestedAt.localeCompare(b.requestedAt))
  const waiting = own.filter(open)
  const first = waiting[0]
  if (!first) return null
  const one = own.length === 1
  return (
    <StatusBanner
      wide
      title={
        one
          ? say('partner.spot.att.title.one', locale, { year })
          : say('partner.spot.att.title.many', locale, { n: own.length, year })
      }
      locale={locale}
    >
      {' '}
      {one
        ? t('partner.spot.att.text.one', locale)
        : say('partner.spot.att.text.many', locale, { date: day(first.dueOn, locale) })}
      <List className="par-spot__list">
        {own.map((r) => (
          <ListItem
            key={r.id}
            href={sheetOf(r)}
            linkAs={NextLink}
            title={r.householdName ?? ''}
            meta={say('partner.spot.att.meta', locale, { date: day(r.dueOn, locale) })}
            trail={
              <>
                <Badge tone={TONE[r.state]}>{t(`partner.spot.state.${r.state}`, locale)}</Badge>
                <Icon name="chevron-right" />
              </>
            }
          />
        ))}
      </List>
    </StatusBanner>
  )
}
