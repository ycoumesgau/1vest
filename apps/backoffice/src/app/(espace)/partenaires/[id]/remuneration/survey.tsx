import { Badge, Icon, Select, TextArea } from '@1vest/ui'
import Link from 'next/link'
import { Fragment } from 'react'
import {
  type AttestationHousehold,
  clientsOf,
  type FirmAttestation,
  type FirmRemuneration,
  listOrder,
  staffName,
} from '../../../../../lib/firm-remuneration'
import type { Words } from '../../../../../lib/say'
import {
  addDays,
  askable,
  drawPool,
  FILTER_KEY,
  type HouseholdSurvey,
  ongoing,
  panelReview,
  type SpotCheckView,
  SURVEY_FILTERS,
  type SurveyMessage,
  surveyCounts,
  typed,
  waiting,
} from '../../../../../lib/spot-check'
import { SubmitOnce } from '../../../_parts/client'
import { EnterDone } from '../../../_parts/enter'
import { closeSpotCheck, relaunchSpotCheck, sendSpotCheck } from './actions'
import { type PanelRow, ReplyDialog, SpotCheckPanel } from './spot-check'

/**
 * BO-51 « Contrôler par sondage » on the tab « Rémunération » (D3 v200): the line of the
 * attestation box, its buttons, the list's column and filter, the panel, the firm's answer and the
 * toast. The page is the server's; the panel and the dialog are the browser's (`spot-check.tsx`).
 */

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
const plural = (w: Words, key: string, n: number, values: Record<string, string | number> = {}) =>
  w.say(`${key}.${n === 1 ? 'one' : 'many'}`, { n, ...values })
const gender = (a: FirmAttestation) =>
  a.signer.civility === 'Mme' ? 'f' : a.signer.civility === 'M.' ? 'm' : 'x'

/** The parameter of the list's filter « Sondage », and of the panel and the answer read. */
export const PANEL = 'controler'
export const FILTER = 'sondage'
export const REPLY = 'reponse'
export const THREAD = 'demande'

/** One check's sentence in the attestation box (`-suivi`, `-suivi-etats`). */
function checkLine(c: SpotCheckView, a: FirmAttestation, w: Words) {
  const { say } = w
  const households = plural(w, 'bo.spot.box.households', c.households)
  const received = c.reports + c.messages
  const on = w.date(c.requestedOn)
  const due = w.date(c.dueOn)
  if (c.reopenedOn && !c.closed && c.closedOn) return reopenedLine(c, a, w)
  if (c.closed && c.closedOn) {
    const parts = (
      [
        ['reports', c.reports],
        ['messages', c.messages],
        ['unanswered', c.unanswered],
      ] as const
    ).flatMap(([key, n]) => (n > 0 ? [plural(w, `bo.spot.box.${key}`, n)] : []))
    return (
      <>
        {say('bo.spot.box.closed', {
          on,
          households,
          date: w.date(c.closedOn),
          name: staffName(c.closedBy),
        })}
        {parts.join(say('bo.spot.box.and'))}
        {say('bo.spot.box.end')}
      </>
    )
  }
  if (received === 0 && c.late === 0)
    return plural(w, 'bo.spot.box.sent', c.households, { on, due })
  if (c.waiting === 0 && c.late === 0)
    return say('bo.spot.box.all', {
      on,
      households,
      received: plural(w, 'bo.spot.box.received', received),
      date: c.lastAnswerOn ? w.date(c.lastAnswerOn) : '',
    })
  const pieces = [
    received > 0 ? (
      <Fragment key="r">{plural(w, 'bo.spot.box.received', received)}</Fragment>
    ) : null,
    c.waiting > 0 ? (
      <Fragment key="w">{plural(w, 'bo.spot.box.waiting', c.waiting)}</Fragment>
    ) : null,
    c.late > 0 ? <strong key="l">{plural(w, 'bo.spot.box.late', c.late)}</strong> : null,
  ].filter(Boolean)
  return (
    <>
      {say('bo.spot.box.partway', { on, households, due })}
      {pieces.map((p, i) => (
        <Fragment key={(p as { key: string }).key}>
          {i > 0 && say('bo.spot.box.and')}
          {p}
        </Fragment>
      ))}
      {say('bo.spot.box.end')}
    </>
  )
}

/**
 * A closed check a relaunch reopened (v202 `-suivi-etats-suite`, state 4): its closing stays, the
 * reopening in bold, then which requests were relaunched and until when.
 */
function reopenedLine(c: SpotCheckView, a: FirmAttestation, w: Words) {
  const { say } = w
  const names = c.relaunched.map(
    (r) => a.list.find((h) => h.householdId === r.householdId)?.name ?? say('bo.spot.box.someone'),
  )
  const due = c.relaunched.reduce((d, r) => (r.dueOn > d ? r.dueOn : d), c.dueOn)
  return (
    <>
      {say('bo.spot.box.closed.again', {
        on: w.date(c.requestedOn),
        households: plural(w, 'bo.spot.box.households', c.households),
        date: w.date(c.closedOn ?? ''),
        name: staffName(c.closedBy),
      })}
      <b>{say('bo.spot.box.reopened', { date: w.date(c.reopenedOn ?? '') })}</b>
      {plural(w, 'bo.spot.box.relaunched', names.length, {
        names: new Intl.ListFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR').format(names),
        due: w.date(due),
      })}
    </>
  )
}

/** « Contrôle par sondage » in the attestation box's facts: one sentence per check of the year. */
export function SurveyFacts({ id, a, w }: { id: string; a: FirmAttestation; w: Words }) {
  const checks = a.spotChecks.checks
  if (checks.length === 0) return null
  return (
    <>
      <dt>{w.say('bo.spot.box')}</dt>
      <dd>
        {checks.map((c) => (
          <p key={c.id} className="bo51r-spot">
            {checkLine(c, a, w)}{' '}
            <Link
              className="iv-link"
              href={`${tabPath(id)}?${FILTER}=demandes#bo51r-foyers`}
              scroll={false}
            >
              {w.say('bo.spot.box.see')}
            </Link>
          </p>
        ))}
      </dd>
    </>
  )
}

const tabPath = (id: string) => `/partenaires/${encodeURIComponent(id)}/remuneration`

/** The box's buttons: « Contrôler par sondage », and « Clore le contrôle » when it may close. */
export function SurveyActions({ id, a, w }: { id: string; a: FirmAttestation; w: Words }) {
  const closable = a.spotChecks.checks.filter((c) => c.closable)
  return (
    <>
      {closable.map((c) => (
        <form key={c.id} action={closeSpotCheck} className="bo-contents">
          <input type="hidden" name="firm" value={id} />
          <input type="hidden" name="year" value={a.year} />
          <input type="hidden" name="check" value={c.id} />
          <SubmitOnce className="iv-button iv-button--secondary" label={w.say('bo.spot.close')} />
        </form>
      ))}
      <Link
        className="iv-button iv-button--secondary"
        href={`${tabPath(id)}?${PANEL}=1`}
        scroll={false}
        aria-haspopup="dialog"
      >
        {w.say('bo.spot.open')}
      </Link>
    </>
  )
}

/** The note under the box once a check exists (`-suivi`). */
export function SurveyNote({ a, w }: { a: FirmAttestation; w: Words }) {
  if (a.spotChecks.checks.length === 0) return null
  return <p className="bo-sub">{w.say('bo.spot.box.note')}</p>
}

/** The filter « Sondage » of the joined list, with its live counts (`-suivi`). */
export function SurveyFilterSelect({
  a,
  value,
  w,
}: {
  a: FirmAttestation
  value: string
  w: Words
}) {
  const counts = surveyCounts(a.list, a.spotChecks)
  return (
    <Select
      className="bo51r-f-survey"
      name={FILTER}
      label={w.say('bo.spot.filter')}
      defaultValue={value}
      options={[
        { value: '', label: w.say('bo.spot.filter.all', { n: a.list.length }) },
        ...SURVEY_FILTERS.map((f) => ({
          value: f,
          label: w.say(`bo.spot.filter.${FILTER_KEY[f]}`, { n: counts[f] }),
        })),
      ]}
      locale={w.locale}
    />
  )
}

/** The cell « Sondage » of a household (`-suivi`, `-suivi-etats`). */
export function SurveyCell({
  id,
  h,
  s,
  acts,
  w,
}: {
  id: string
  h: AttestationHousehold
  s: HouseholdSurvey | undefined
  acts: boolean
  w: Words
}) {
  const { say } = w
  if (!s) return <span className="iv-muted">{say('bo.spot.state.never')}</span>
  const on = w.date(s.requestedOn)
  const due = w.date(s.dueOn)
  const date = s.answer ? w.date(s.answer.on) : ''
  // v202 `-suivi-etats-suite`: « En retard » warns, « Message reçu » informs, a report succeeds.
  const tone =
    s.state === 'late'
      ? 'warning'
      : s.state === 'message'
        ? 'info'
        : s.state === 'report'
          ? 'success'
          : 'neutral'
  const pieces = s.answer?.documents.length ?? 0
  const sub =
    s.state === 'requested'
      ? s.relaunchedOn && s.answer
        ? say('bo.spot.state.relaunched.sub', {
            on: w.date(s.relaunchedOn),
            due,
            date,
          })
        : say('bo.spot.state.requested.sub', { on, due })
      : s.state === 'report'
        ? say('bo.spot.state.report.sub', { date, on })
        : s.state === 'message'
          ? pieces === 0
            ? say('bo.spot.state.message.sub.none', { date })
            : plural(w, 'bo.spot.state.message.sub', pieces, { date })
          : s.state === 'late'
            ? say('bo.spot.state.late.sub', { due })
            : say('bo.spot.state.unanswered.sub', { due })
  return (
    <>
      <Badge tone={tone}>{say(`bo.spot.state.${s.state}`)}</Badge>
      <span className="bo-sub">{sub}</span>
      {s.state === 'late' && acts && (
        <Link
          className="iv-link"
          href={`${tabPath(id)}?${THREAD}=${encodeURIComponent(h.householdId)}`}
          scroll={false}
          aria-haspopup="dialog"
        >
          {say('bo.spot.open_request')}
          <span className="iv-sr">{say('bo.spot.read.what', { name: h.name })}</span>
        </Link>
      )}
      {s.state === 'message' && (
        <Link
          className="iv-link"
          href={`${tabPath(id)}?${REPLY}=${encodeURIComponent(h.householdId)}`}
          scroll={false}
          aria-haspopup="dialog"
        >
          {say('bo.spot.read')}
          <span className="iv-sr">{say('bo.spot.read.what', { name: h.name })}</span>
        </Link>
      )}
    </>
  )
}

/** The report a firm answered with: the household's « Compte rendu » link (`-suivi`). */
export const answeredReport = (s: HouseholdSurvey | undefined) =>
  s?.state === 'report' ? (s.answer?.documents[0]?.id ?? null) : null

/** « Réponse du cabinet, … » (state 3), for the household named by the address. */
export function SurveyReply({
  id,
  a,
  acts,
  householdId,
  w,
}: {
  id: string
  a: FirmAttestation
  acts: boolean
  householdId: string
  w: Words
}) {
  const { say, locale } = w
  const h = a.list.find((x) => x.householdId === householdId)
  const s = a.spotChecks.households[householdId]
  if (!h || !s?.answer) return null
  const by =
    s.answer.role === 'adviser'
      ? 'bo.spot.reply.by.adviser'
      : s.answer.role === 'firm_admin'
        ? 'bo.spot.reply.by.head'
        : 'bo.spot.reply.by.x'
  const docs = s.answer.documents
  return (
    <ReplyDialog
      title={say('bo.spot.reply.title', { name: h.name })}
      close={`${tabPath(id)}#bo51r-foyers`}
      closeLabel={say('bo.spot.reply.close')}
      write={
        acts && a.spotChecks.checks.some((c) => c.id === s.checkId)
          ? {
              href: `${tabPath(id)}?${THREAD}=${encodeURIComponent(householdId)}`,
              label: say('bo.spot.write'),
            }
          : null
      }
      locale={locale}
    >
      <div className="bo-stack">
        <div>
          <Badge tone={s.state === 'report' ? 'success' : 'info'}>
            {say(s.state === 'report' ? 'bo.spot.state.report' : 'bo.spot.state.message')}
          </Badge>
        </div>
        <dl className="iv-kv">
          <dt>{say('bo.spot.reply.asked')}</dt>
          <dd>
            {say('bo.spot.reply.asked.value', {
              date: w.date(s.requestedOn),
              name: staffName(s.requestedBy),
            })}
          </dd>
          <dt>{say('bo.spot.reply.answer')}</dt>
          <dd>
            {say(by, { date: w.date(s.answer.on), name: s.answer.by ?? '' })}
            {s.answer.body && <p>{say('bo.firm.rem.quoted', { text: s.answer.body })}</p>}
          </dd>
          {docs.length > 0 && (
            <>
              <dt>{plural(w, 'bo.spot.reply.piece', docs.length)}</dt>
              <dd>
                {docs.map((d) => (
                  <p key={d.id}>
                    <a
                      aria-haspopup="dialog"
                      className="iv-link"
                      href={`/piece/${encodeURIComponent(d.id)}`}
                    >
                      {d.name}
                    </a>
                    {d.pages ? plural(w, 'bo.spot.reply.pages', d.pages) : ''}
                  </p>
                ))}
              </dd>
            </>
          )}
        </dl>
      </div>
    </ReplyDialog>
  )
}

/** Who wrote a message of the thread: 1vest's staff, the firm's head or an adviser. */
function author(m: SurveyMessage, w: Words) {
  const key =
    m.role === 'onevest'
      ? 'bo.spot.thread.by.onevest'
      : m.role === 'adviser'
        ? 'bo.spot.reply.by.adviser'
        : m.role === 'firm_admin'
          ? 'bo.spot.reply.by.head'
          : 'bo.spot.reply.by.x'
  return w.say(key, { date: w.date(m.on), name: m.by ?? '' })
}

/**
 * « Ouvrir la demande » and « Écrire au cabinet » (v202 `-suivi-etats-suite` 3, `-reponse-390`):
 * the request's thread, oldest first, and a message to the firm. Sent, the request is « Demandé »
 * again until its date (the check's, or today plus the proposed delay), and a closed check reopens.
 */
export function SurveyThread({
  id,
  a,
  householdId,
  today,
  w,
}: {
  id: string
  a: FirmAttestation
  householdId: string
  today: string
  w: Words
}) {
  const { say, locale } = w
  const h = a.list.find((x) => x.householdId === householdId)
  const s = a.spotChecks.households[householdId]
  const check = a.spotChecks.checks.find((c) => c.id === s?.checkId)
  if (!h || !s || !check) return null
  const due = check.dueOn > today ? check.dueOn : addDays(today, a.spotChecks.settings.defaultDays)
  return (
    <ReplyDialog
      title={say('bo.spot.thread.title', { name: h.name })}
      close={`${tabPath(id)}#bo51r-foyers`}
      closeLabel={say('bo.spot.reply.close')}
      locale={locale}
    >
      <div className="bo-stack">
        <dl className="iv-kv">
          <dt>{say('bo.spot.reply.asked')}</dt>
          <dd>
            {say('bo.spot.reply.asked.value', {
              date: w.date(s.requestedOn),
              name: staffName(s.requestedBy),
            })}
          </dd>
          {s.thread.map((m) => (
            <Fragment key={m.id}>
              <dt>
                {say(m.role === 'onevest' ? 'bo.spot.thread.onevest' : 'bo.spot.reply.answer')}
              </dt>
              <dd>
                {author(m, w)}
                {m.body && (
                  <span className="bo-sub">{say('bo.firm.rem.quoted', { text: m.body })}</span>
                )}
                {m.documents.map((d) => (
                  <span key={d.id} className="bo-sub">
                    <a
                      aria-haspopup="dialog"
                      className="iv-link"
                      href={`/piece/${encodeURIComponent(d.id)}`}
                    >
                      {d.name}
                    </a>
                    {d.pages ? plural(w, 'bo.spot.reply.pages', d.pages) : ''}
                  </span>
                ))}
              </dd>
            </Fragment>
          ))}
        </dl>
        {s.waitingIn ? (
          // One open request a household (D3 v208 `-relance-etats` 6): no message field, the
          // reason and the way to the request in course, before any click.
          <p className="iv-note">
            <Icon name="lock" />
            <span>
              {say('bo.spot.thread.waiting', {
                name: h.name,
                date: w.date(s.waitingIn.dueOn),
              })}
              {s.waitingIn.year === a.year &&
                a.spotChecks.checks.some((c) => c.id === s.waitingIn?.checkId) && (
                  <>
                    {' '}
                    <Link
                      className="iv-link"
                      href={`${tabPath(id)}?${THREAD}=${encodeURIComponent(householdId)}`}
                      scroll={false}
                    >
                      {say('bo.spot.thread.waiting.open')}
                    </Link>
                  </>
                )}
            </span>
          </p>
        ) : (
          <form action={relaunchSpotCheck} className="bo-stack">
            <input type="hidden" name="firm" value={id} />
            <input type="hidden" name="year" value={a.year} />
            <input type="hidden" name="check" value={check.id} />
            <input type="hidden" name="request" value={s.requestId} />
            <TextArea
              name="body"
              label={say('bo.spot.thread.field')}
              help={say(check.closed ? 'bo.spot.thread.help.closed' : 'bo.spot.thread.help', {
                date: w.date(due),
              })}
              required
              maxLength={2000}
              locale={locale}
            />
            <div>
              <SubmitOnce
                className="iv-button iv-button--primary"
                label={say('bo.spot.thread.send')}
              />
            </div>
          </form>
        )}
      </div>
    </ReplyDialog>
  )
}

/** « En nom propre. Revue faite le 30/06/2026, en visio. Compte rendu non joint ». */
function rowSmall(h: AttestationHousehold, w: Words) {
  const review = panelReview(h)
  const who = h.grouped && h.people.length > 0 ? clientsOf(h, w) : w.say('bo.spot.row.own')
  const what = review
    ? w.say(`bo.spot.row.${review.outcome}`, {
        date: w.date(review.reviewedOn),
        channel: w.say(`bo.spot.channel.${review.channel}`),
      })
    : w.say('bo.spot.row.none')
  const report = review ? w.say(review.report ? 'bo.spot.row.report' : 'bo.spot.row.no_report') : ''
  return [who, what, report].filter(Boolean).join('. ')
}

/** What a household asked before says in the panel's list (state 7). */
function rowAsked(s: HouseholdSurvey | undefined, w: Words) {
  if (!s) return null
  const on = w.date(s.requestedOn)
  if (s.state === 'requested' || s.state === 'late')
    return w.say('bo.spot.row.waiting', { on, due: w.date(s.dueOn) })
  if (s.state === 'unanswered') return w.say('bo.spot.row.unanswered', { on })
  return w.say(`bo.spot.row.answered.${s.state}`, { on, date: s.answer ? w.date(s.answer.on) : '' })
}

/**
 * The draw's radio (v200, v202 `-suivi-etats-suite` 1): drawn among the pool, or, when the pool is
 * no larger than the draw, the pool whole: every household of the firm, or those never asked.
 */
function drawMode(pool: number, households: number, size: number, firm: string, w: Words) {
  const { say } = w
  if (pool > size || pool === 0)
    return {
      modeDraw:
        households === 1
          ? say('bo.spot.mode.draw.one')
          : say('bo.spot.mode.draw', { n: households }),
      modeDrawHelp: say('bo.spot.mode.draw.help'),
    }
  const n = pool === 1 ? 'one' : pool === 2 ? 'two' : 'many'
  const all = pool === households
  return {
    modeDraw: say(`bo.spot.mode.${all ? 'all' : 'rest'}.${pool === 1 ? 'one' : 'many'}`, {
      n: pool,
    }),
    modeDrawHelp: say(`bo.spot.mode.${all ? 'all' : 'rest'}.help.${n}`, {
      n: pool,
      draw: size,
      firm,
    }),
  }
}

/** The panel, built here from the attestation; the browser draws it (`SpotCheckPanel`). */
export function SurveyPanel({
  id,
  r,
  a,
  today,
  w,
}: {
  id: string
  r: FirmRemuneration
  a: FirmAttestation
  today: string
  w: Words
}) {
  const { say, locale } = w
  const s = a.spotChecks
  const order = listOrder(a.list).filter(askable)
  const rows: PanelRow[] = order.map((h) => ({
    id: h.householdId,
    name: h.name,
    small: rowSmall(h, w),
    asked: rowAsked(s.households[h.householdId], w),
    disabled: waiting(s, h.householdId),
    search: fold([h.name, ...h.clients.map((c) => c.name)].join(' ')),
  }))
  const pool = drawPool(order, s).map((h) => h.householdId)
  const limit = addDays(today, s.settings.horizonDays)
  const current = ongoing(s)
  const g = gender(a)
  const head = a.signer.name ?? ''
  // The same draw on the server and in the browser: the day's seed, a new one at « Tirer à nouveau ».
  const seed = Number(today.replaceAll('-', '')) + a.version
  return (
    <SpotCheckPanel
      rows={rows}
      pool={pool}
      size={s.settings.draw}
      seed={seed}
      dueDefault={typed(addDays(today, s.settings.defaultDays))}
      today={today}
      horizonDays={s.settings.horizonDays}
      hidden={{ firm: id, year: a.year, version: a.version }}
      close={tabPath(id)}
      texts={{
        title: say('bo.spot.title'),
        close: say('bo.spot.reply.close'),
        lede: say('bo.spot.lede', { year: a.year, firm: r.firm.name }),
        mode: say('bo.spot.mode'),
        ...drawMode(pool.length, order.length, s.settings.draw, r.firm.name, w),
        modePick: say('bo.spot.mode.pick'),
        modePickHelp: say('bo.spot.mode.pick.help'),
        drawnOne: say('bo.spot.drawn.one'),
        drawnMany: say('bo.spot.drawn.many', { n: '{{n}}' }),
        drawnNone: say('bo.spot.drawn.none'),
        redraw: say('bo.spot.redraw'),
        q: say('bo.firm.rem.list.q'),
        qPlaceholder: say('bo.firm.rem.list.q.placeholder'),
        list: say('bo.spot.list'),
        countNone: say('bo.spot.list.count.none', { total: '{{total}}' }),
        countOne: say('bo.spot.list.count.one', { total: '{{total}}' }),
        countMany: say('bo.spot.list.count.many', { n: '{{n}}', total: '{{total}}' }),
        listEmpty: say('bo.spot.list.empty'),
        due: say('bo.spot.due'),
        duePlaceholder: say('bo.spot.due.placeholder'),
        dueHelp: say('bo.spot.due.help', { n: s.settings.horizonDays, date: w.date(limit) }),
        note: say(`bo.spot.note.${head ? g : 'x'}`, { head }),
        cancel: say('bo.spot.cancel'),
        submitNone: say('bo.spot.submit.none'),
        submitOne: say('bo.spot.submit.one'),
        submitMany: say('bo.spot.submit.many', { n: '{{n}}' }),
        errorNone: say('bo.spot.error.none'),
        errorFormat: say('bo.spot.error.format'),
        errorPast: say('bo.spot.error.past', { date: w.date(addDays(today, 1)) }),
        errorBeyond: say('bo.spot.error.beyond', {
          n: s.settings.horizonDays,
          date: w.date(limit),
        }),
        refusedTitle: say('bo.spot.refused.title'),
        refusedText: say('bo.spot.refused.text'),
        ongoingTitle: say('bo.spot.ongoing.title'),
        ongoing: current
          ? plural(w, 'bo.spot.ongoing', current.households, {
              on: w.date(current.requestedOn),
              due: w.date(current.dueOn),
            })
          : null,
      }}
      action={sendSpotCheck}
      locale={locale}
    />
  )
}

/** The toast once sent (`-etats`, state 6): how many, to whom, the date, who is told. */
export function SurveySent({
  r,
  a,
  n,
  dueOn,
  here,
  w,
}: {
  r: FirmRemuneration
  a: FirmAttestation
  n: number
  dueOn: string
  here: string
  w: Words
}) {
  const head = a.signer.name ?? ''
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dueOn) ? w.date(dueOn) : ''
  return (
    <EnterDone
      title={plural(w, 'bo.spot.sent', n, { firm: r.firm.name })}
      text={w.say(`bo.spot.sent.text.${head ? gender(a) : 'x'}`, { date, head })}
      close={here}
      locale={w.locale}
    />
  )
}
