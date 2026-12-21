import './requests.css'
import {
  Avatar,
  Badge,
  Disclosure,
  Disclosures,
  Icon,
  RequestThread,
  type ThreadMessage,
  ThreadPieces,
} from '@1vest/ui'
import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'
import { bo, type Request, type Subscription, type TimelineLine } from '../../../../lib/core'
import {
  emailedBadge,
  emailedState,
  type Gender,
  gestureOn,
  sentKey,
  withOrigin,
} from '../../../../lib/emailed'
import { automatic, fundsSectionDetail, lineAt } from '../../../../lib/funds-section-line'
import { shownInHistory } from '../../../../lib/lines'
import {
  PAPER_FILED,
  type PaperReading,
  type SignedOn as SignedOnDay,
  signedOnOf,
} from '../../../../lib/paper'
import { receivedWords } from '../../../../lib/received-line'
import {
  addresseeOf,
  answerOf,
  askOf,
  authorOf,
  badgeOf,
  endedKey,
  endOf,
  layoutOf,
  type People,
  type PieceItem,
  pieceLinks,
  piecesMissing,
  piecesOf,
  piecesToDecide,
  type RequestThreadRead,
  senderOf,
} from '../../../../lib/requests'
import { short, type Words } from '../../../../lib/say'
import { adviserOf, advisers, fundWords, staff } from '../../../../lib/subjects'
import { copilotLine } from '../../_parts/copilot-history'
import { RequestFoot } from '../../_parts/emailed'
import { FundsList, PaymentLines } from '../../_parts/payments'
import { StayLink } from '../../_parts/refusal'
import { acceptPiece } from '../../actions'

/**
 * The tabs of BO-21 after « Contrôle » (D3 v92 draws « Paiement » and « Historique »; « Ordre »,
 * « Déclarations et signature », « Demandes » and « Documents » follow the PRD's content in the
 * canvas's blocks).
 */
const Box = ({
  title,
  children,
  aside,
}: {
  title: string
  children: ReactNode
  aside?: ReactNode
}) => (
  <section className="iv-box">
    <div className="iv-box__head">
      <h2 className="iv-box__title">{title}</h2>
      {aside}
    </div>
    {children}
  </section>
)

export const percent = (bp: number | null, w: Words) =>
  bp === null
    ? ''
    : new Intl.NumberFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
        style: 'percent',
        maximumFractionDigits: 2,
      }).format(bp / 10_000)

export async function Order({ s, w }: { s: Subscription; w: Words }) {
  const { say } = w
  const fund = await fundWords(s, w)
  const method = s.paymentMethod?.method ?? (s.answers.paymentMethod as string | undefined)
  return (
    <Box title={say('bo.order.title')}>
      <dl className="iv-kv bo-kv-side">
        <dt>{say('bo.order.reference')}</dt>
        <dd>{s.reference}</dd>
        <dt>{say('bo.sub.fund')}</dt>
        <dd>
          {fund.isin ? say('bo.sub.fund.isin', { fund: fund.long, isin: fund.isin }) : fund.long}
        </dd>
        <dt>{say('bo.sub.amount')}</dt>
        <dd>{w.money(s.amount, s.currency)}</dd>
        {s.entryFeeBp !== null && (
          <>
            <dt>{say('bo.order.fee')}</dt>
            <dd>{percent(s.entryFeeBp, w)}</dd>
          </>
        )}
        {method && (
          <>
            <dt>{say('bo.order.method')}</dt>
            <dd>{say(`bo.method.${method}`)}</dd>
          </>
        )}
        {s.kidOpenedAt && (
          <>
            <dt>{say('bo.order.kid')}</dt>
            <dd>
              {say('bo.order.kid.opened', {
                version: s.kidOpenedVersion ?? '',
                at: w.dateTime(s.kidOpenedAt),
              })}
            </dd>
          </>
        )}
        <dt>{say('bo.order.created')}</dt>
        <dd>{w.dateTime(s.createdAt)}</dd>
      </dl>
    </Box>
  )
}

export async function Declarations({
  s,
  holder,
  w,
}: {
  s: Subscription
  holder: string
  w: Words
}) {
  const { say } = w
  // A signature the middle office recorded from a form signed on paper (#243) is not electronic:
  // the order's latest signing line says which it was, and who recorded it.
  const signing = s.signedAt
    ? ((await bo.timeline(s.id)) ?? [])
        .filter(
          (l) => l.action === 'subscription.signed' || l.action === 'subscription.signed_offline',
        )
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]
    : undefined
  const paper = signing?.action === 'subscription.signed_offline'
  return (
    <div className="bo-cols bo-cols--2">
      <Box
        title={say('bo.decl.title')}
        aside={
          <span className="iv-badge">
            {say('bo.decl.count', { n: s.declarationsAccepted.length })}
          </span>
        }
      >
        <dl className="iv-kv bo-kv-side">
          {s.declarationsAccepted.map((d) => (
            <div key={d.key} style={{ display: 'contents' }}>
              <dt>{say(`bo.decl.${d.key}`) || d.key}</dt>
              <dd>
                {say('bo.decl.accepted', { at: w.dateTime(d.acceptedAt), version: d.version })}
              </dd>
            </div>
          ))}
        </dl>
      </Box>
      <Box title={say('bo.sign.title')}>
        <dl className="iv-kv bo-kv-side">
          <dt>{say('bo.sign.by')}</dt>
          <dd>
            {s.signedAt
              ? paper
                ? say('bo.sign.done.paper', {
                    name: holder,
                    date: w.date(s.signedAt),
                    by: short(signing?.actorName),
                  })
                : say('bo.sign.done', { name: holder, at: w.dateTime(s.signedAt) })
              : say('bo.sign.none')}
          </dd>
          <dt>{say('bo.sign.withdrawal')}</dt>
          <dd>
            {s.withdrawalEndsAt
              ? say('bo.sign.withdrawal.until', { date: w.date(s.withdrawalEndsAt) })
              : say('bo.sign.withdrawal.none')}
          </dd>
        </dl>
      </Box>
    </div>
  )
}

export async function Payment({ s, holder, w }: { s: Subscription; holder: string; w: Words }) {
  const { say } = w
  const payments = (await bo.payments(s.id)) ?? []
  const method = s.paymentMethod?.method ?? (s.answers.paymentMethod as string | undefined)
  const iban = s.payment?.dedicatedIban ?? payments.find((p) => p.dedicatedIban)?.dedicatedIban
  return (
    <>
      <div className="bo-cols bo-cols--side">
        <Box
          title={say('bo.pay.method')}
          aside={
            method ? <span className="iv-badge">{say(`bo.method.${method}`)}</span> : undefined
          }
        >
          <dl className="iv-kv bo-kv-side">
            <dt>{say('bo.pay.at_signature')}</dt>
            <dd>{method ? say(`bo.method.${method}`) : say('bo.pay.unknown')}</dd>
            {s.paymentMethod?.method === 'direct_debit' && (
              <>
                <dt>{say('bo.pay.threshold')}</dt>
                <dd>{w.money(s.paymentMethod.threshold, s.currency, 0)}</dd>
              </>
            )}
          </dl>
        </Box>
        <Box title={say('bo.funds.order.title')}>
          <FundsList funds={s.funds} s={s} w={w} />
          {iban && (
            <dl className="iv-kv iv-kv--stacked">
              <dt>{say('bo.funds.iban')}</dt>
              <dd>
                {iban}
                <span className="bo-sub">{say('bo.funds.iban.note')}</span>
              </dd>
            </dl>
          )}
        </Box>
      </div>
      <PaymentLines payments={payments} holder={holder} w={w} id="bo21-lines" />
      <p>
        <Link className="iv-link" href={`/operations?ordre=${s.id}`}>
          {say('bo.pay.see')}
        </Link>
      </p>
    </>
  )
}

/** The messages of a folded request, as the thread lists them (kit RequestThread). */
export function ThreadMessages({
  messages,
  locale,
}: {
  messages: ThreadMessage[]
  locale: Words['locale']
}) {
  return (
    <ol className="iv-msgs">
      {messages.map((m) => (
        <li key={m.id} className={m.mine ? 'iv-msg iv-msg--mine' : 'iv-msg'}>
          {!m.mine && <Avatar name={m.who} size="sm" decorative />}
          <span className="iv-msg__who">
            {m.who} <time dateTime={m.dateTime}>{m.time}</time>
          </span>
          <div className="iv-msg__body">
            {m.body}
            {m.attachments && m.attachments.length > 0 && (
              <ThreadPieces pieces={m.attachments} linkAs={StayLink} locale={locale} />
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}

/**
 * BO-21 « Demandes » (D3 v112 `BO-21-papier-demande-close`, v120 `BO-21-demandes`, `-repondue`,
 * `BO-21-demande-ordre-change`): the requests as threads. Those waiting first, newest first, each
 * open; then those ended, folded while any waits, open when none does. Each ended one says what
 * closed it. The frame beside them says what becomes of a request, or of one opened while a
 * paper form waited (`layoutOf`).
 */
export async function Requests({
  s,
  w,
  list,
  holder,
  formWaits,
  items,
  fileBy,
  query = {},
  tab = '',
  gender = 'm',
}: {
  s: Subscription
  w: Words
  /** The page's address query: which gesture on a piece sent by e-mail is open (#972). */
  query?: Record<string, string | string[] | undefined>
  /** The tab's address, as the page was opened. */
  tab?: string
  /** The holder's gender, for « selon la cliente » (D3 v209). */
  gender?: Gender
  /** `core`'s list; null when it could not be read. */
  list: Request[] | null
  holder: string
  /** A paper form waits on this order (#243): a request opened since closes by itself. */
  formWaits: boolean
  /**
   * The items asked of the holder's file and of the order, whose pieces the messages carry;
   * `null` when one could not be read.
   */
  items: PieceItem[] | null
  /** Who decided the holder's file: named as deciding its pieces (D3 v123). */
  fileBy: string | null
}) {
  const { say, locale } = w
  const reads = await Promise.all((list ?? []).map((r) => bo.request(r.id)))
  // The pieces sent with the messages, by the names of the holder's documents (D3 v121).
  const withPieces = reads.some((r) => r?.messages.some((m) => m.documentIds.length > 0))
  const docs = withPieces && s.holderId ? await bo.holderDocuments(s.holderId) : []
  // Pieces whose names, verdicts or buttons could not be read are said, not dropped in silence.
  const missing = piecesMissing(reads, docs, items)
  const layout = layoutOf(list, reads, formWaits ? s.statusChangedAt : null)
  const adviser = await adviserOf(s)
  const me = w.me?.user.id
  const people: People = {
    me: w.me ? { id: w.me.user.id, name: w.me.user.displayName } : null,
    holder,
    adviser: { id: s.adviserUserId ?? null, ...adviser },
    advisers: await advisers(),
    staff: await staff(),
  }
  const view = (r: RequestThreadRead) => {
    const { to, them, line: toLine } = addresseeOf(r, people, say)
    // Who sent it: the author of its ask, or the one who opened it without one.
    const ask = askOf(r)
    const by = senderOf(r, people, say)
    const sent = say(sentKey(r), {
      by,
      date: w.date(r.createdAt),
      time: w.time(r.createdAt),
      due: w.date(r.dueOn ?? null),
    })
    const answer = answerOf(r)
    const answeredBy = answer ? authorOf(answer, people, say) : to
    const when = { date: w.date(r.closedAt), time: w.time(r.closedAt) }
    const end = endOf(r, s.statusChangedAt)
    const messages: ThreadMessage[] = r.messages.map((m) => ({
      attachments: piecesOf(
        m,
        docs ?? [],
        items ?? [],
        people,
        say,
        (at) => w.dateTime(at),
        w.me?.staffRoles ?? [],
        fileBy,
      ).map((p) => ({
        name: p.name,
        href: p.href,
        ...withOrigin(docs, p.id, w),
        ...(p.verdict ? { verdict: p.verdict } : {}),
        ...(p.wait ? { wait: p.wait } : {}),
        ...(p.decide
          ? {
              review: {
                onAccept: acceptPiece.bind(null, s.id, p.decide),
                refuseHref: pieceLinks(s.id, p.decide).refuse,
              },
            }
          : {}),
      })),
      id: m.id,
      who: authorOf(m, people, say, m === ask),
      time: say('bo.req.msg.at', { date: w.date(m.createdAt), time: w.time(m.createdAt) }),
      dateTime: m.createdAt,
      mine: m.authorUserId === me,
      body: m.body,
    }))
    // Counted as the tab counts them: each item once, however many messages carry its piece.
    const toDecide = piecesToDecide([r], items ?? [], w.me?.staffRoles ?? []).length
    const badge = emailedState(r) === 'emailed' ? emailedBadge(gender) : badgeOf(r)
    return {
      r,
      to,
      meta: `${toLine} ${sent}`,
      messages,
      status: { tone: badge.tone, label: say(badge.key) },
      ended:
        toDecide > 0
          ? say(toDecide === 1 ? 'bo.req.ended.pieces.one' : 'bo.req.ended.pieces', {
              ended: say(endedKey(r), { ...when, by: answeredBy }),
              n: toDecide,
            })
          : say(endedKey(r), { ...when, by: answeredBy }),
      // A closed request with a piece to decide is shown open (D3 v123 `BO-21-demandes-piece`).
      toDecide,
      closed: end ? (
        <>
          <Icon name={r.status === 'answered' ? 'check-circle' : 'lock'} />
          <span>
            {say(end, {
              ...when,
              by: answeredBy,
              to,
              them,
              status: say(`status.backoffice.${s.status}`),
            })}
          </span>
        </>
      ) : null,
    }
  }
  // The middle office answers a piece said sent by e-mail (D3 v209); `core` holds the right.
  const answers = (w.me?.staffRoles ?? []).includes('middle_office')
  const staffName = (id: string | null | undefined) =>
    (id ? short(people.staff.get(id)?.name) : '') || say('bo.owner.middle_office')
  const openViews = layout.open.map(view)
  const endedViews = layout.ended.map(view)
  const frame = layout.frame
  // The paper frame names the one its request went to, once it is closed.
  const paperTo =
    frame?.kind === 'paper' ? endedViews.find((v) => v.r.id === frame.request.id)?.to : undefined
  const count = (n: number, one: string, many: string) => say(n === 1 ? one : many, { n })
  const note = (icon: ComponentProps<typeof Icon>['name'], text: string) => (
    <p className="iv-note">
      <Icon name={icon} />
      <span>{text}</span>
    </p>
  )
  return (
    <div className="iv-pagecols">
      <div className="iv-pagecols__main bo-stack">
        {layout.none && note('info', say('bo.req.none'))}
        {layout.missing && note('info', say(`bo.req.unavailable.${layout.missing}`))}
        {missing && note('info', say('bo.req.pieces.unavailable'))}
        {openViews.length > 0 && (
          <h2 className="bo-qclosed__title">
            {say('bo.req.open.title')}
            <small>{count(openViews.length, 'bo.req.open.sub.one', 'bo.req.open.sub')}</small>
          </h2>
        )}
        {openViews.map((v) => (
          <RequestThread
            key={v.r.id}
            id={`bo21q-${v.r.id}`}
            title={v.r.subject}
            meta={v.meta}
            status={v.status}
            messages={v.messages}
            linkAs={StayLink}
            locale={locale}
          >
            <RequestFoot
              r={v.r}
              holder={holder}
              gender={gender}
              advised={!!people.adviser.id}
              canAnswer={answers}
              gesture={gestureOn(query, v.r.id)}
              tab={tab}
              staffName={staffName}
              w={w}
            />
          </RequestThread>
        ))}
        {!layout.folded && endedViews.length > 0 && (
          // The threads' titles sit under a heading, drawn or not (D3 v120 draws none here).
          <h2 className="bo-qhidden">{say('bo.req.ended.title')}</h2>
        )}
        {!layout.folded &&
          endedViews.map((v) => (
            <RequestThread
              key={v.r.id}
              id={`bo21q-${v.r.id}`}
              title={v.r.subject}
              meta={v.meta}
              status={v.status}
              messages={v.messages}
              closed={v.closed}
              linkAs={StayLink}
              locale={locale}
            />
          ))}
        {layout.folded && endedViews.length > 0 && (
          <div className="bo-qclosed">
            <h2 className="bo-qclosed__title">
              {say('bo.req.ended.title')}
              <small>{count(endedViews.length, 'bo.req.ended.sub.one', 'bo.req.ended.sub')}</small>
            </h2>
            <Disclosures>
              {endedViews.map((v) => (
                <Disclosure
                  key={v.r.id}
                  open={v.toDecide > 0}
                  summary={
                    <>
                      {v.r.subject}
                      <span className="bo-sub">{v.ended}</span>
                    </>
                  }
                  meta={<Badge tone={v.status.tone}>{v.status.label}</Badge>}
                >
                  <div className="bo-qbody">
                    <p className="iv-thread__meta">{v.meta}</p>
                    <ThreadMessages messages={v.messages} locale={locale} />
                    {v.closed && <p className="iv-thread__closed">{v.closed}</p>}
                  </div>
                </Disclosure>
              ))}
            </Disclosures>
          </div>
        )}
      </div>
      {frame && (
        <aside
          className="iv-pagecols__side"
          aria-label={say(
            frame.kind === 'ordinary' ? 'bo.req.box.title' : 'bo.req.box.paper.title',
          )}
        >
          <div className="iv-box">
            <div className="iv-box__head">
              <h2 className="iv-box__title">
                {say(frame.kind === 'ordinary' ? 'bo.req.box.title' : 'bo.req.box.paper.title')}
              </h2>
            </div>
            <div className="bo-stack">
              {frame.kind === 'ordinary' && (
                <>
                  {note('person', say('bo.req.box.read'))}
                  {note('check-circle', say('bo.req.box.answer'))}
                  {note('clock', say('bo.req.box.remind'))}
                  {note('info', say('bo.req.box.kept'))}
                </>
              )}
              {frame.kind === 'waiting' && note('lock', say('bo.req.box.paper.waiting'))}
              {frame.kind === 'paper' && (
                <>
                  {note('lock', say(`bo.req.box.paper.${frame.cause}`))}
                  {note(
                    'person',
                    say('bo.req.box.paper.adviser', {
                      name: paperTo ?? say('bo.req.to.adviser'),
                    }),
                  )}
                  {note('info', say('bo.req.box.kept'))}
                </>
              )}
            </div>
          </div>
        </aside>
      )}
    </div>
  )
}

export async function Documents({ s, w }: { s: Subscription; w: Words }) {
  const { say } = w
  const docs = s.holderId ? ((await bo.holderDocuments(s.holderId)) ?? []) : []
  const mine = docs.filter((d) => !d.subscriptionId || d.subscriptionId === s.id)
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby="bo21-docs">
      <table className="iv-datatable iv-datatable--compact">
        <caption id="bo21-docs">
          {say('bo.docs.title')}
          <small>{say('bo.docs.note')}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col">{say('bo.docs.col.title')}</th>
            <th scope="col">{say('bo.docs.col.source')}</th>
            <th scope="col">{say('bo.docs.col.date')}</th>
          </tr>
        </thead>
        <tbody>
          {mine.length === 0 && (
            <tr>
              <td colSpan={3}>{say('bo.docs.none')}</td>
            </tr>
          )}
          {mine.map((d) => (
            <tr key={d.id}>
              <td>
                {d.title}
                <small>{say(`bo.docs.category.${d.category}`) || d.category}</small>
              </td>
              <td>{say(`bo.source.${d.source}`) || d.source}</td>
              <td>{w.date(d.publishedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** « Historique » (D3 `BO-21-historique`): everything that happened, latest first. */
export async function History({
  id,
  w,
  names,
  file,
  note,
}: {
  id: string
  w: Words
  names: Map<string, { name: string; role: string }>
  /** A file's history (BO-41) rather than a subscription's. */
  file?: boolean
  /** Where compliance reads the adviser's note, beside « Dossier envoyé au client » (D3 v100). */
  note?: string | null
}) {
  const { say } = w
  // A read is in the register of reads, not in the record's story (D3 draws none).
  const lines = ((file ? await bo.fileTimeline(id) : await bo.timeline(id)) ?? [])
    .filter((l) => shownInHistory(l.action))
    .sort((a, b) => lineAt(b).localeCompare(lineAt(a)))
  const meId = w.me?.user.id
  return (
    <>
      <p className="bo-sub">{say('bo.history.lead')}</p>
      {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus */}
      <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby="bo-hist">
        <table className="iv-datatable iv-datatable--compact iv-datatable--dense">
          <caption id="bo-hist">
            {say(file ? 'bo.history.file' : 'bo.history.title')}
            <small>{say('bo.history.count', { n: lines.length })}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: 112 }}>
                {say('bo.history.col.at')}
              </th>
              <th scope="col">{say('bo.history.col.event')}</th>
              <th scope="col" style={{ width: 248 }}>
                {say('bo.history.col.by')}
              </th>
              <th scope="col" style={{ width: 200 }}>
                {say('bo.history.col.source')}
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const key = l.action.replace(/\./g, '_')
              const status = (l.after?.status as string | undefined) ?? null
              const cause = typeof l.after?.cause === 'string' ? l.after.cause : null
              const named =
                (cause && say(`bo.event.${key}.${cause}`)) || say(`bo.event.${key}`) || null
              // A paper signature names the status it moved to (D3 v109 `BO-21-papier-historique`).
              const event = named
                ? l.action === 'subscription.signed_offline' && status
                  ? say('bo.event.with_status', {
                      event: named,
                      status: say(`status.backoffice.${status}`),
                    })
                  : named
                : status
                  ? say('bo.event.status', { status: say(`status.backoffice.${status}`) })
                  : l.action
              const signed = l.action === 'subscription.signed_offline' ? signedOnOf(l) : null
              // A piece received, classed (D3 v136, answer 5): its title, its day and the reason.
              // A file's history names its category, as BO-31's (« Correspondance. »).
              const received = receivedWords(l, say, w.date, !!file)
              // The copilot's draft taken up or dismissed: its subject and its copilot (D3 v149, 9).
              const copilot = copilotLine(l, event, say, !!file)
              // INV-66's section back to review, then sent again (D3 v227 4, #1192).
              const funds = fundsSectionDetail(l, say)
              const by = automatic(l)
                ? say('bo.history.auto')
                : l.actorUserId && l.actorUserId === meId
                  ? say('bo.queue.you', { name: short(l.actorName) })
                  : l.actorUserId && names.has(l.actorUserId)
                    ? short(l.actorName)
                    : (l.actorName ?? say('bo.history.auto'))
              return (
                <tr key={l.id}>
                  <td className="iv-nowrap">
                    {w.date(lineAt(l))}
                    <span className="bo-sub">{w.time(lineAt(l))}</span>
                  </td>
                  <td>
                    {received?.event ?? copilot?.event ?? event}
                    {received ? (
                      <span className="bo-sub">{received.detail}</span>
                    ) : signed ? (
                      <SignedOn signedOn={signed} reason={l.reason} w={w} />
                    ) : (
                      l.reason && (
                        <span className="bo-sub">{say('bo.quote', { text: l.reason })}</span>
                      )
                    )}
                    {funds && <span className="bo-sub">{funds}</span>}
                    {l.action === PAPER_FILED && <FiledLine l={l} w={w} />}
                    {/* BO-41 (D3 v185): the escalation, and the level kept beside the grid's. */}
                    {l.action === 'file.escalated' && (
                      <span className="bo-sub">{say('bo.event.file_escalated.sub')}</span>
                    )}
                    {l.action === 'file.vigilance_kept' &&
                      typeof l.after?.vigilance === 'string' && (
                        <span className="bo-sub">
                          {say('bo.event.file_vigilance_kept.sub', {
                            kept: say(`bo.grid.level.${l.after.vigilance}`),
                            proposed:
                              typeof l.after.proposed === 'string'
                                ? say(`bo.vigilance.${l.after.proposed}`)
                                : say('bo.none.mark'),
                          })}
                        </span>
                      )}
                    {l.action === 'file.sent_to_holder' && (
                      <SentLine met={l.after?.metInPersonOn} note={note} w={w} />
                    )}
                  </td>
                  <td>{by}</td>
                  <td>
                    {received?.source ??
                      copilot?.source ??
                      (say(`bo.source.${l.source}`) || l.source)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

/**
 * The day a paper form was signed, as the middle office recorded it (#243): read on the form and
 * kept, corrected, or entered with nothing read; and the reason, on the same line (D3 v109).
 */
function SignedOn({
  signedOn,
  reason,
  w,
}: {
  signedOn: SignedOnDay
  reason: string | null
  w: Words
}) {
  const day = w.say(`bo.event.signed_offline.${signedOn.as}`, { date: w.date(signedOn.day) })
  return (
    <span className="bo-sub">
      {reason ? w.say('bo.event.signed_offline.reason', { day, reason }) : day}
    </span>
  )
}

/** « Avec le mandat de prélèvement. Reçu le 30/11/2026, lu sur le bulletin, page 4 » (D3 v109). */
function FiledLine({ l, w }: { l: TimelineLine; w: Words }) {
  const { say } = w
  const a = l.after ?? {}
  if (typeof a.receivedAt !== 'string') return null
  const reading = a.reading as PaperReading | null | undefined
  const page = reading?.formPages?.receivedOn
  const from =
    l.source !== 'ai_proposal_accepted'
      ? say('bo.event.paper_filed.typed')
      : page
        ? say('bo.event.paper_filed.read', { page })
        : say('bo.event.paper_filed.read.nopage')
  return (
    <span className="bo-sub">
      {say(
        typeof a.mandateDocumentId === 'string'
          ? 'bo.event.paper_filed.sub.mandate'
          : 'bo.event.paper_filed.sub',
        { date: w.date(a.receivedAt), from },
      )}
    </span>
  )
}

/** « Rencontre du client déclarée : le 05/11/2026. Note pour 1vest jointe » (D3 v100). */
function SentLine({ met, note, w }: { met: unknown; note?: string | null; w: Words }) {
  const { say } = w
  if (typeof met !== 'string' && !note) return null
  return (
    <span className="bo-sub">
      {typeof met === 'string' && say('bo.event.sent.met', { date: w.date(met) })}
      {note && (
        <>
          {typeof met === 'string' && ' '}
          <Link className="iv-link" href={note}>
            {say('bo.event.sent.note')}
          </Link>{' '}
          {say('bo.event.sent.joined')}
        </>
      )}
    </span>
  )
}
