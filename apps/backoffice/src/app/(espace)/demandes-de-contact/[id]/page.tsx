import { Badge, EmptyState, Icon, OwnerBadge, StatusBanner, TextArea } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  CONTACT_TASK,
  caseSub,
  caseWords,
  clientKey,
  contactClosed,
  contactLines,
  handledBy,
  phoneShown,
  phoneWords,
  requestOf,
} from '../../../../lib/contacts'
import { type ContactTask, fileOf, type Holder, holderName, holderOf } from '../../../../lib/core'
import { ordersOf } from '../../../../lib/records'
import { short, type Words, words } from '../../../../lib/say'
import { contactTaskOf, fundWords } from '../../../../lib/subjects'
import { SubmitOnce } from '../../_parts/client'
import { Outcome, one, Page, type Query } from '../../_parts/frame'
import { Region } from '../../_parts/region'
import { markContacted } from '../actions'

export const dynamic = 'force-dynamic'

/**
 * BO-26 « Demande de contact » (D3 v108 `BO-26-contact`, `BO-26-contact-fait`; v113 by e-mail, her
 * firm told, and a task older than her line): a client on a case
 * the demo holds but does not run asked to be contacted (investor PRD 5, core #284). The page
 * shows her case, how to reach her and her message, staff's only; a member of the middle office
 * closes the task with « Cliente contactée » and an optional note. Closed, it says who closed it,
 * the note, and the two lines of her history. `core` serves the task; one it does not serve is
 * not found.
 */
export default async function ContactRequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const answer = await contactTaskOf(id)
  if (answer.status === 404) notFound()
  if (answer.status !== 200) {
    return (
      <Page title={say('bo.contact.back')}>
        <div className="bo-head">
          <Link className="iv-link iv-link--back" href="/">
            <Icon name="chevron-left" />
            {say('bo.contact.back')}
          </Link>
        </div>
        <EmptyState icon="info" title={say('bo.contact.unavailable')} headingLevel="h2" box />
      </Page>
    )
  }
  const task = answer.body
  if (task.kind !== CONTACT_TASK) notFound()
  const holder = await holderOf(task.holderId)
  const [file, orders] = await Promise.all([
    holder?.file ? fileOf(holder.file.id) : null,
    ordersOf(task.holderId),
  ])
  const g = clientKey(holder)
  const name = holderName(holder)
  const closed = contactClosed(task)
  const req = requestOf(task)
  const firm = task.told?.firm?.name ?? holder?.adviserFirm?.name ?? null
  const direct = !holder?.adviserFirmId
  const error = one(query.erreur)
  return (
    <Page title={say('bo.contact.back')}>
      {error && <Outcome query={{ erreur: error }} w={w} />}
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href="/">
          <Icon name="chevron-left" />
          {say('bo.contact.back')}
        </Link>
      </div>
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.contact.title')}</h2>
          {closed ? (
            <Badge tone="success">{say(`bo.contact.status.done${g}`)}</Badge>
          ) : (
            <>
              <Badge tone="info">{say('bo.contact.status.open')}</Badge>
              {/* `core` serves the task to the middle office alone, whose action it awaits. */}
              <OwnerBadge owner="me" locale={locale} />
            </>
          )}
        </div>
        <dl className="iv-facts">
          <div>
            <dt>{say(`bo.contact.client${g}`)}</dt>
            <dd>
              <Link
                className="iv-link"
                href={`/investisseurs/${encodeURIComponent(task.holderId)}`}
              >
                {name}
              </Link>
              <small>
                {direct
                  ? say(`bo.contact.client.direct${g}`)
                  : say(`bo.contact.client.advised${g}`, { firm: firm ?? '' })}
              </small>
            </dd>
          </div>
          <div>
            <dt>{say('bo.contact.case')}</dt>
            <dd>
              {task.request ? caseWords(say, req.case) : say('bo.contact.case.none')}
              <small>{say(caseSub(task))}</small>
            </dd>
          </div>
          <div>
            <dt>{say(`bo.contact.channel${g}`)}</dt>
            <dd>
              {req.channel
                ? say(`bo.contact.channel.${req.channel}`)
                : say('bo.contact.channel.none')}
              <small>{reachWords(req, say)}</small>
            </dd>
          </div>
          <div>
            <dt>{say('bo.contact.requested')}</dt>
            <dd>
              {w.date(req.requestedAt)}
              <small>
                {task.request
                  ? say('bo.contact.requested.sub', { time: w.time(req.requestedAt) })
                  : say('bo.contact.requested.sub.before')}
              </small>
            </dd>
          </div>
        </dl>
      </div>
      {closed && task.doneAt && (
        <StatusBanner
          tone="success"
          wide
          title={say(`bo.contact.closed.title${g}`)}
          locale={locale}
        >
          {task.doneBy && task.doneBy.id === w.me?.user.id
            ? say(`bo.contact.closed.text.me${g}`, {
                date: w.date(task.doneAt),
                time: w.time(task.doneAt),
                name,
              })
            : say(`bo.contact.closed.text${g}`, {
                by: short(task.doneBy?.name),
                date: w.date(task.doneAt),
                time: w.time(task.doneAt),
                name,
              })}
        </StatusBanner>
      )}
      <div className="iv-pagecols">
        <div className="iv-pagecols__main">
          <Message task={task} g={g} direct={direct} w={w} />
          {closed ? (
            <>
              <Closure task={task} w={w} />
              <History task={task} name={name} g={g} w={w} />
            </>
          ) : (
            <AfterCall task={task} g={g} direct={direct} w={w} />
          )}
        </div>
        <aside
          className="iv-pagecols__side iv-pagecols__side--stay"
          aria-label={say(g === '.f' ? 'bo.contact.side' : 'bo.contact.side.m')}
        >
          <Adviser task={task} holder={holder} direct={direct} name={name} g={g} w={w} />
          <TheClient
            holder={holder}
            approvedUntil={file?.status === 'approved' ? file.nextReviewAt : null}
            status={file?.status ?? holder?.file?.status ?? null}
            orders={orders ?? []}
            direct={direct}
            g={g}
            w={w}
          />
        </aside>
      </div>
    </Page>
  )
}

/** « Son message », with the lock note: staff and the client read it, never her firm. */
function Message({
  task,
  g,
  direct,
  w,
}: {
  task: ContactTask
  g: string
  direct: boolean
  w: Words
}) {
  const { say } = w
  const req = requestOf(task)
  // D3 v113: with no message, the box says so alone, without the badge or the lock note.
  if (!req.message) {
    return (
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.contact.message')}</h2>
        </div>
        <p className="bo-sub" style={{ margin: 0 }}>
          {say(task.request ? `bo.contact.message.none${g}` : 'bo.contact.message.none.before')}
        </p>
      </div>
    )
  }
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.contact.message')}</h2>
        {!direct && <Badge tone="plain">{say('bo.contact.message.hidden')}</Badge>}
      </div>
      <div className="bo-stack">
        <div className="bo-subcard">
          <p>{req.message}</p>
        </div>
        <p className="iv-note">
          <Icon name="lock" />
          <span>
            {say(direct ? `bo.contact.message.note.direct${g}` : `bo.contact.message.note${g}`)}
          </span>
        </p>
      </div>
    </div>
  )
}

/** « Après l'appel »: the note and « Cliente contactée », for the middle office. */
function AfterCall({
  task,
  g,
  direct,
  w,
}: {
  task: ContactTask
  g: string
  direct: boolean
  w: Words
}) {
  const { say, locale } = w
  const req = requestOf(task)
  const channel = req.channel
  const by = handledBy(task, direct)
  return (
    <form className="iv-box" aria-labelledby="bo26-titre" action={markContacted}>
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo26-titre">
          {say(channel === 'email' ? 'bo.contact.after.email' : 'bo.contact.after')}
        </h2>
      </div>
      <div className="bo-stack">
        <p>{say(`bo.contact.lead.${channel ?? 'none'}${by === 'adviser' ? '' : `.${by}`}${g}`)}</p>
        <input type="hidden" name="task" value={task.id} />
        <TextArea
          className="bo-fill"
          name="note"
          label={say('bo.contact.note')}
          help={say(`bo.contact.note.help${g}`)}
          optional="feminine"
          maxLength={NOTE_MAX}
          rows={4}
          locale={locale}
        />
      </div>
      <div className="iv-box__foot">
        <SubmitOnce
          className="iv-button iv-button--primary"
          label={say(`bo.contact.status.done${g}`)}
        />
        <Link className="iv-button iv-button--tertiary" href="/">
          {say('bo.contact.cancel')}
        </Link>
      </div>
    </form>
  )
}

/** « Après l'appel », closed: who closed it, when, and the note. */
function Closure({ task, w }: { task: ContactTask; w: Words }) {
  const { say } = w
  const req = requestOf(task)
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">
          {say(req.channel === 'email' ? 'bo.contact.after.email' : 'bo.contact.after')}
        </h2>
      </div>
      <dl className="iv-kv">
        <dt>{say('bo.contact.closed.by')}</dt>
        <dd>
          {say('bo.contact.closed.by.value', { name: short(task.doneBy?.name) })}
          {task.doneAt && (
            <span className="bo-sub">
              {say('bo.contact.closed.at', {
                date: w.date(task.doneAt),
                time: w.time(task.doneAt),
              })}
            </span>
          )}
        </dd>
        <dt>{say('bo.contact.closed.note')}</dt>
        <dd>{task.note ?? say('bo.contact.closed.note.none')}</dd>
      </dl>
    </div>
  )
}

/** « Dans l'historique de la cliente »: the two lines of this request, newest first. */
function History({ task, name, g, w }: { task: ContactTask; name: string; g: string; w: Words }) {
  const { say } = w
  const req = requestOf(task)
  const kase = caseWords(say, req.case)
  const channel = req.channel ? say(`bo.contact.history.channel.${req.channel}`) : ''
  return (
    <Region cls="iv-datatable-wrap" by="bo26h-titre">
      <table className="iv-datatable iv-datatable--compact">
        <caption id="bo26h-titre">
          {say(`bo.contact.history${g}`)}
          <small>{say('bo.contact.history.sub')}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col" style={{ width: 150 }}>
              {say('bo.contact.history.col.at')}
            </th>
            <th scope="col">{say('bo.contact.history.col.event')}</th>
            <th scope="col" style={{ width: 220 }}>
              {say('bo.contact.history.col.by')}
            </th>
          </tr>
        </thead>
        <tbody>
          {contactLines(task).map((line) => (
            <tr key={line.kind}>
              <td className="iv-nowrap">
                {w.date(line.at)}
                <span className="bo-sub">{w.time(line.at)}</span>
              </td>
              {line.kind === 'done' ? (
                <>
                  <td>
                    {say(`bo.contact.history.done${g}`)}
                    <span className="bo-sub">
                      {say(
                        task.note
                          ? 'bo.contact.history.done.note'
                          : 'bo.contact.history.done.nonote',
                      )}
                    </span>
                  </td>
                  <td>
                    {short(line.by?.name)}
                    <span className="bo-sub">{say('bo.contact.history.team')}</span>
                  </td>
                </>
              ) : (
                <>
                  <td>
                    {say(`bo.contact.history.asked${g}`)}
                    {task.request && channel && (
                      <span className="bo-sub">
                        {say(
                          req.message
                            ? 'bo.contact.history.asked.sub'
                            : 'bo.contact.history.asked.sub.none',
                          { case: kase, channel },
                        )}
                      </span>
                    )}
                  </td>
                  <td>
                    {name}
                    <span className="bo-sub">{say('bo.contact.history.space')}</span>
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </Region>
  )
}

/**
 * « Son conseiller »: who was told in the app when she asked, and what they know (D3 v108; v113
 * for a direct client, her firm told, nobody told, and a request older than `told`).
 */
function Adviser({
  task,
  holder,
  direct,
  name,
  g,
  w,
}: {
  task: ContactTask
  holder: Holder | null
  direct: boolean
  name: string
  g: string
  w: Words
}) {
  const { say } = w
  const { told } = task
  const head = (
    <div className="iv-box__head">
      <h2 className="iv-box__title">{say('bo.contact.adviser')}</h2>
    </div>
  )
  if (told?.kind === 'referent' && told.referent?.name) {
    const referent = { ...told.referent, name: told.referent.name }
    const a = referent.gender === 'female' ? '.f' : '.m'
    return (
      <div className="iv-box">
        {head}
        <dl className="iv-kv iv-kv--stacked">
          <dt>{say(`bo.contact.referent${a}`)}</dt>
          <dd>
            {told.firm
              ? say('bo.contact.referent.value', { name: referent.name, firm: told.firm.name })
              : referent.name}
          </dd>
          <dt>{say(`bo.contact.knows${a}`)}</dt>
          <dd>{say(`bo.contact.knows.text${a}${g}`, { name })}</dd>
        </dl>
      </div>
    )
  }
  // Her referent today, from her record: `core` serves neither the adviser's gender nor since when.
  const now = holder?.referent?.name ?? null
  const firm = holder?.adviserFirm?.name ?? null
  return (
    <div className="iv-box">
      {head}
      <dl className="iv-kv iv-kv--stacked">
        {direct ? (
          <>
            <dt>{say('bo.contact.adviser.label')}</dt>
            <dd>{say(`bo.contact.adviser.none${g}`)}</dd>
          </>
        ) : (
          <>
            <dt>{say('bo.contact.referent')}</dt>
            <dd>
              {now
                ? firm && told?.kind !== 'firm'
                  ? say('bo.contact.referent.value', { name: now, firm })
                  : now
                : say('bo.contact.referent.none')}
              {told?.kind === 'firm' && (
                <span className="bo-sub">{say('bo.contact.referent.then')}</span>
              )}
            </dd>
          </>
        )}
        {told?.kind === 'firm' && told.firm ? (
          <>
            <dt>{say('bo.contact.told.firm')}</dt>
            <dd>
              {say('bo.contact.told.firm.text', {
                firm: told.firm.name,
                date: w.date(requestOf(task).requestedAt),
              })}
            </dd>
          </>
        ) : (
          <>
            <dt>{say('bo.contact.told')}</dt>
            <dd>
              {told?.kind === 'none'
                ? say(`bo.contact.told.none${g}`)
                : say('bo.contact.told.unknown')}
            </dd>
          </>
        )}
      </dl>
    </div>
  )
}

/** How to reach her, under « Être contactée »: her number, her file's address, or her file. */
function reachWords(req: ReturnType<typeof requestOf>, say: Words['say']) {
  if (req.channel === 'phone' && req.phone)
    return phoneShown(req.phone)
      ? say('bo.contact.phone.sub', { phone: phoneWords(req.phone) })
      : say('bo.contact.phone.masked', { phone: req.phone })
  if (req.channel === 'email') return say('bo.contact.email.sub')
  if (!req.channel) return say('bo.contact.channel.none.sub')
  return ''
}

/** `core` refuses a longer note (`assisted/service.ts`): the field stops at it. */
const NOTE_MAX = 2000

/** Her subscriptions named in « La cliente »; the others are counted, on her record. */
const SHOWN = 3

/** « La cliente »: her file and her subscriptions, from her record's reads. */
async function TheClient({
  holder,
  approvedUntil,
  status,
  orders,
  direct,
  g,
  w,
}: {
  holder: Holder | null
  approvedUntil: string | null
  status: string | null
  orders: Awaited<ReturnType<typeof ordersOf>> & object
  direct: boolean
  g: string
  w: Words
}) {
  const { say } = w
  const lines = await Promise.all(
    orders.slice(0, SHOWN).map(async (s) => ({
      id: s.id,
      text: say('bo.contact.subs.line', {
        reference: s.reference,
        fund: (await fundWords(s, w)).short,
      }),
    })),
  )
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say(`bo.contact.client.box${g}`)}</h2>
      </div>
      <dl className="iv-kv iv-kv--stacked">
        {status && (
          <>
            <dt>{say('bo.contact.file')}</dt>
            <dd>
              {approvedUntil
                ? say('bo.contact.file.approved', { date: w.date(approvedUntil) })
                : say(`bo.file.status.${status}`)}
            </dd>
          </>
        )}
        <dt>{say('bo.contact.subs')}</dt>
        <dd>
          {orders.length === 0
            ? say('bo.contact.subs.none')
            : direct
              ? say(`bo.contact.subs.direct${g}`)
              : holder?.person
                ? say('bo.contact.subs.n', { n: orders.length })
                : String(orders.length)}
          {lines.map((l) => (
            <span key={l.id} className="bo-sub">
              {l.text}
            </span>
          ))}
          {orders.length > SHOWN && (
            <span className="bo-sub">
              {say('bo.contact.subs.more', { n: String(orders.length - SHOWN) })}
            </span>
          )}
        </dd>
      </dl>
    </div>
  )
}
