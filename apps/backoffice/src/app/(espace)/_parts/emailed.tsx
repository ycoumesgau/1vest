import { Icon, TextArea } from '@1vest/ui'
import Link from 'next/link'
import type { ReactNode } from 'react'
import {
  closedHref,
  emailedState,
  type Gender,
  type Gesture,
  gestureHref,
  scheduleOf,
} from '../../../lib/emailed'
import type { RequestThreadRead } from '../../../lib/requests'
import type { Words } from '../../../lib/say'
import { answerForHolder, emailNotFound } from '../emailed-actions'
import { EmailedAttach } from './emailed-attach'

const note = (icon: 'mail' | 'clock', text: ReactNode) => (
  <p className="iv-note">
    <Icon name={icon} />
    <span>{text}</span>
  </p>
)

/** The errors the attach form says in place, by `outcome`'s codes. */
const ATTACH_ERRORS = [
  'conflict.wrong_status.not_sent_by_email',
  'conflict.wrong_status.answered',
  'conflict.wrong_status.closed',
  'conflict.wrong_status.cancelled',
  'forbidden',
  'notfound',
  'session',
  'limit',
  'failed',
]

/**
 * The foot of an open request on the holder's side (D3 v209 `BO-21-email-etats`, states 2 to 5;
 * BO-41 state 6): said sent by e-mail, who said it and when, the reminders stopped, and the
 * middle office's three gestures, each opened under the thread by the address; said not found
 * since, who said so and when, and the reminders that resumed. Any other open request keeps
 * « Pas encore de réponse. », followed on a file by its calendar. `core` decides who may act: the gestures are offered to who may
 * answer the request (`canAnswer`).
 */
export function RequestFoot({
  r,
  holder,
  gender,
  advised,
  canAnswer,
  gesture,
  tab,
  staffName,
  w,
}: {
  r: RequestThreadRead
  holder: string
  gender: Gender
  /** The holder has an adviser, who reads what is answered for her. */
  advised: boolean
  canAnswer: boolean
  gesture: Gesture | null
  /** The tab's address, as the page was opened. */
  tab: string
  staffName: (id: string | null | undefined) => string
  w: Words
}) {
  const { say, locale } = w
  const state = emailedState(r)
  // The calendar is drawn on a file's request (`BO-24-dossier-etats` 5) and after « Pièce
  // introuvable » (`BO-21-email-etats` 5); an order's other requests keep « Pas encore de réponse. ».
  const schedule = r.investorFileId || state === 'not_found' ? scheduleOf(r) : null
  const waiting = schedule
    ? say(schedule.key, {
        remind: w.date(schedule.remind),
        adviser: schedule.adviser ? w.date(schedule.adviser) : '',
        office: w.date(schedule.office),
      })
    : say('bo.req.waiting')
  if (state === 'not_found') {
    return (
      <>
        {note(
          'mail',
          say(`bo.req.notfound.said.${gender}`, {
            by: staffName(r.emailNotFoundBy),
            date: w.date(r.emailNotFoundAt ?? null),
            time: w.time(r.emailNotFoundAt ?? null),
            name: holder,
          }),
        )}
        {note('clock', waiting)}
      </>
    )
  }
  if (state !== 'emailed') return note('clock', waiting)
  const me = w.me?.user.displayName ?? ''
  const cancel = closedHref(tab, r.id)
  const said = note(
    'mail',
    say('bo.req.emailed.said', {
      name: holder,
      date: w.date(r.sentByEmailAt ?? null),
      time: w.time(r.sentByEmailAt ?? null),
    }),
  )
  if (!canAnswer || !gesture) {
    return (
      <>
        {said}
        {canAnswer && (
          <div className="bo-actions">
            <Link className="iv-button iv-button--primary" href={gestureHref(tab, 'attach', r.id)}>
              {say('bo.req.emailed.attach')}
            </Link>
            <Link className="iv-button iv-button--secondary" href={gestureHref(tab, 'reply', r.id)}>
              {say('bo.req.emailed.reply')}
            </Link>
            <Link
              className="iv-button iv-button--tertiary"
              href={gestureHref(tab, 'notFound', r.id)}
            >
              {say('bo.req.emailed.notfound')}
            </Link>
          </div>
        )}
      </>
    )
  }
  const back = gestureHref(tab, gesture, r.id).split('#')[0] ?? tab
  if (gesture === 'attach') {
    return (
      <EmailedAttach
        requestId={r.id}
        back={back}
        cancel={cancel}
        words={{
          dropTitle: say('bo.req.emailed.drop.title'),
          dropOver: say('bo.req.emailed.drop.over'),
          dropHint: say(`bo.req.emailed.drop.hint.${gender}`),
          origin: say('bo.req.emailed.origin', { date: w.date(new Date().toISOString()) }),
          sending: say('bo.req.emailed.sending'),
          failed: say('bo.req.emailed.failed'),
          content: say('bo.req.emailed.content'),
          message: say('bo.req.emailed.message', { name: holder }),
          help: say(advised ? 'bo.req.emailed.help' : 'bo.req.emailed.help.direct', {
            name: holder,
            me,
          }),
          submit: say('bo.req.emailed.submit'),
          missing: say('bo.req.emailed.missing'),
          cancel: say('bo.cancel'),
          errors: Object.fromEntries(
            ATTACH_ERRORS.map((code) => [
              code,
              say(`bo.error.${code}`) || say(`bo.error.${code.split('.')[0]}`) || '',
            ]).filter(([, text]) => text),
          ),
        }}
        locale={locale}
      />
    )
  }
  if (gesture === 'reply') {
    return (
      <>
        {said}
        <form action={answerForHolder} className="bo-stack">
          <input type="hidden" name="request" value={r.id} />
          <input type="hidden" name="back" value={back} />
          <TextArea
            name="body"
            label={say('bo.req.reply.label', { name: holder })}
            rows={3}
            help={say('bo.req.reply.help', { name: holder, me })}
            required
            locale={locale}
          />
          <div className="bo-actions">
            <button type="submit" className="iv-button iv-button--primary">
              {say('bo.req.reply.submit')}
            </button>
            <Link className="iv-button iv-button--tertiary" href={cancel}>
              {say('bo.cancel')}
            </Link>
          </div>
        </form>
      </>
    )
  }
  return (
    <>
      {said}
      <form action={emailNotFound} className="bo-subcard bo-stack">
        <input type="hidden" name="request" value={r.id} />
        <input type="hidden" name="back" value={back} />
        <p>
          <b>{say('bo.req.notfound.title')}</b>
        </p>
        <p className="bo-sub">
          {say('bo.req.notfound.read', {
            name: holder,
            sentence: say('request.email_not_found'),
          })}
        </p>
        <p className="bo-sub">
          {r.dueOn
            ? say('bo.req.notfound.next', { date: w.date(r.dueOn) })
            : say('bo.req.notfound.next.undated')}
        </p>
        <div className="bo-actions">
          <button type="submit" className="iv-button iv-button--primary">
            {say(`bo.req.notfound.submit.${gender}`)}
          </button>
          <Link className="iv-button iv-button--tertiary" href={cancel}>
            {say('bo.cancel')}
          </Link>
        </div>
      </form>
    </>
  )
}
