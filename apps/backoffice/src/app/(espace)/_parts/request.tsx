import { Check, Icon, TextField } from '@1vest/ui'
import Link from 'next/link'
import { composeFor, REQUEST_PIECES } from '../../../lib/compose'
import { type CopilotDraft, draftSource } from '../../../lib/copilot'
import type { Request } from '../../../lib/core'
import type { Words } from '../../../lib/say'
import { fileAction, subscriptionAction } from '../actions'
import { SendWhenReady, SubjectPicker } from './client'
import { DraftedMessage } from './drafted'

/** « Facultatif. Sans date : dans 7 jours, le 19/11/2026. », or without the number when unread. */
export function dueHelp(due: { days: number; dueOn: string } | null, w: Words) {
  if (!due) return w.say('bo.compose.due.file.help.unread')
  return w.say(due.days === 1 ? 'bo.compose.due.file.help.one' : 'bo.compose.due.file.help', {
    n: due.days,
    date: w.date(due.dueOn),
  })
}

/**
 * BO-24, a request (D3 v92 and v145, `BO-24-demande`): its subject (a piece, a control line or
 * free), its addressee, the message, the due date. On a subscription the date BO-94's delay gives
 * is proposed, filled (D3 v209 `BO-24-dossier-etats` 6, which ends Q22's wait for a parameter);
 * on a file the field is empty and its help says that date (#972).
 * On a subscription for the middle office, on a file for compliance (BO-41's
 * « Demander »). Opened from the copilot's « Ouvrir dans une demande » (BO-46), the draft's subject
 * and addressee are chosen and its message waits under the field, marked as the copilot's, until
 * the person takes it up or dismisses it.
 */
export function RequestComposer({
  target,
  id,
  back,
  cancel,
  context,
  investor,
  adviser,
  lines,
  open,
  adviserOnly = false,
  adviserName,
  draft = null,
  point = null,
  dueDefault = null,
  dueError = null,
  w,
}: {
  target: 'subscription' | 'file'
  id: string
  back: string
  /** Where « Annuler » leads: the record the request starts from. */
  cancel: string
  /** « Mathilde Aubrac, 1vest Capital Europe 3 ». */
  context: string
  investor: string
  /** « Benoît Lormel, Cabinet Lormel Conseil », for an advised order. */
  adviser: string | null
  /** The control's lines to name, for a subscription. */
  lines: { n: number; label: string }[]
  open: Request[]
  /**
   * A paper form waits (#243): the request goes to the adviser, who files a new form; `core`
   * refuses one to the investor then (`addressee: 'adviser_only'`).
   */
  adviserOnly?: boolean
  /** The adviser's name alone, for the notes of `BO-24-papier`. */
  adviserName?: string | null
  /**
   * The copilot's draft this request was opened from, the caller's and still to decide; `stale`
   * when the address named one of the caller's already decided (D3 v149, 7).
   */
  draft?: CopilotDraft | 'stale' | null
  /**
   * BO-42's point the request answers (D3 v187 `BO-42-registres-etats` 5): its subject is the
   * point's and cannot be changed; the point stays open.
   */
  point?: {
    id: string
    /** Null: the subject is chosen as any request's (« Autre » on a person's card, D3 v221). */
    subject: string | null
    field?: 'registerGapId' | 'registryReportId'
    /** The item the point asks, which `core` opens (a person's identity document, D3 v221). */
    kind?: string
    /** A report on a person's card: BO-42 says « Pièce demandée. » in a toast (D3 v225 8). */
    person?: boolean
  } | null
  /** A file's: what an empty due date gives today (`core`'s BO-94 delay); null when unread. */
  dueDefault?: { days: number; dueOn: string } | null
  /** The due date refused at sending, said under the field with the focus on it (v209, 3). */
  dueError?: string | null
  w: Words
}) {
  const { say, locale } = w
  const offer = composeFor(target, adviserOnly, Boolean(adviser))
  const offered = draft === 'stale' ? null : draft
  const subject = offered?.subject
  const lineOf = (n: number) => lines.find((l) => l.n === n)
  const initial =
    subject?.kind === 'piece'
      ? { mode: 'piece', subject: say(`bo.req.kind.${subject.piece}`) }
      : subject?.kind === 'line' &&
          target === 'subscription' &&
          !offer.paper &&
          lineOf(subject.line)
        ? { mode: 'line', subject: `${subject.line}. ${lineOf(subject.line)?.label}` }
        : subject?.kind === 'free'
          ? { mode: 'free', subject: subject.text }
          : { mode: target === 'subscription' && !offer.paper ? 'line' : 'piece' }
  const toAdviser = offered?.addressee === 'adviser' && offer.adviser
  const shown = offered
    ? {
        id: offered.id,
        message: offered.message,
        source: draftSource(offered.subject, say),
      }
    : draft === 'stale'
      ? 'stale'
      : null
  const modes = [
    {
      value: 'piece',
      label: say('bo.compose.mode.piece'),
      options: REQUEST_PIECES.map((kind) => ({
        value: say(`bo.req.kind.${kind}`),
        label: say(`bo.req.kind.${kind}`),
      })),
    },
    ...(target === 'subscription'
      ? [
          {
            value: 'line',
            label: say('bo.compose.mode.line'),
            options: lines.map((l) => ({
              value: `${l.n}. ${l.label}`,
              label: `${l.n}. ${l.label}`,
            })),
          },
        ]
      : []),
  ]
  return (
    <div className="bo-cols bo-cols--form">
      <form
        action={target === 'subscription' ? subscriptionAction : fileAction}
        className="iv-box"
        aria-labelledby="bo24-title"
      >
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="bo24-title">
            {say('bo.compose.title')}
          </h2>
          <span className="iv-muted">{context}</span>
        </div>
        <div className="bo-stack bo-stack--lg">
          <input type="hidden" name={target} value={id} />
          <input type="hidden" name="action" value="request_info" />
          {/* Each piece's label and its kind: the item a file's request asks (#969). */}
          <input
            type="hidden"
            name="pieces"
            value={JSON.stringify(
              Object.fromEntries(REQUEST_PIECES.map((k) => [say(`bo.req.kind.${k}`), k])),
            )}
          />
          <input type="hidden" name="back" value={back} />
          {point && <input type="hidden" name={point.field ?? 'registerGapId'} value={point.id} />}
          {point?.kind && <input type="hidden" name="requirementKind" value={point.kind} />}
          {point?.person && <input type="hidden" name="personReport" value="1" />}
          {point?.subject ? (
            <div className="bo-stack">
              <input type="hidden" name="subject" value={point.subject} />
              <p className="iv-field__label" style={{ margin: 0 }}>
                {say('bo.reg.request.point')}
              </p>
              <p style={{ margin: 0 }}>
                {point.subject}
                <span className="bo-sub">{say('bo.reg.request.point.fixed')}</span>
              </p>
            </div>
          ) : (
            <SubjectPicker
              label={say('bo.compose.mode')}
              modes={modes}
              fieldLabel={say('bo.compose.subject')}
              freeLabel={say('bo.compose.mode.free')}
              choose={say('bo.compose.choose')}
              initial={initial}
              locale={locale}
            />
          )}
          {offer.paper ? (
            <div className="bo-stack">
              <p className="iv-field__label" style={{ margin: 0 }}>
                {say('bo.compose.to')}
              </p>
              <input type="hidden" name="addressee" value="adviser" />
              <p style={{ margin: 0 }}>
                {say('bo.compose.to.adviser')}
                <span className="bo-sub">{adviser}</span>
              </p>
              <p className="iv-note" style={{ margin: 0 }}>
                <Icon name="lock" />
                <span>{say('bo.compose.paper.lock', { holder: investor })}</span>
              </p>
            </div>
          ) : target === 'subscription' ? (
            <fieldset className="iv-fieldset">
              <legend className="iv-field__label">{say('bo.compose.to')}</legend>
              {offer.investor && (
                <Check
                  type="radio"
                  name="addressee"
                  value="investor"
                  defaultChecked={!toAdviser}
                  label={say('bo.compose.to.investor')}
                  description={investor}
                />
              )}
              {offer.adviser && (
                <Check
                  type="radio"
                  name="addressee"
                  value="adviser"
                  defaultChecked={toAdviser}
                  label={say('bo.compose.to.adviser')}
                  description={adviser}
                />
              )}
            </fieldset>
          ) : (
            <>
              <input type="hidden" name="addressee" value="investor" />
              <p className="bo-sub">{say('bo.compose.to.holder', { name: investor })}</p>
            </>
          )}
          <DraftedMessage
            name="message"
            label={say('bo.compose.message')}
            placeholder={say('bo.compose.message.placeholder')}
            rows={6}
            draft={shown}
            words={{
              title: say('bo.copilot.draft.title'),
              take: say('bo.copilot.draft.take'),
              dismiss: say('bo.copilot.draft.dismiss'),
              failed: say('bo.copilot.draft.failed'),
              dismissed: say('bo.copilot.draft.dismissed'),
              taken: say('bo.copilot.draft.taken'),
              stale: {
                title: say('bo.copilot.draft.stale.title'),
                text: say('bo.copilot.draft.stale.text'),
              },
            }}
            locale={locale}
          />
          {target === 'subscription' ? (
            // An order's request (`BO-24-dossier-etats` 6): the date proposed, filled, from BO-94's
            // delay; unread, the field is empty as before.
            <TextField
              name="dueOn"
              type="date"
              label={say('bo.compose.due')}
              help={say(dueDefault ? 'bo.compose.due.help.proposed' : 'bo.compose.due.help')}
              defaultValue={dueDefault?.dueOn}
              error={dueError ?? undefined}
              autoFocus={Boolean(dueError)}
              optional
              locale={locale}
            />
          ) : (
            // A file's request (D3 v209 `BO-24-dossier-etats`): empty, `core` dates it from
            // BO-94's default, which the help says (#969); unread, the help names no number.
            <TextField
              name="dueOn"
              type="date"
              label={say('bo.compose.due')}
              help={dueHelp(dueDefault, w)}
              error={dueError ?? undefined}
              autoFocus={Boolean(dueError)}
              optional
              locale={locale}
            />
          )}
        </div>
        <div className="iv-box__foot">
          <SendWhenReady
            id="bo24-why"
            label={say('bo.compose.send')}
            needs={[
              { name: 'subject', missing: say('bo.compose.missing.subject') },
              { name: 'message', missing: say('bo.compose.missing.message') },
            ]}
          >
            <Link className="iv-button iv-button--tertiary" href={cancel}>
              {say('bo.cancel')}
            </Link>
          </SendWhenReady>
        </div>
      </form>
      <div className="bo-stack bo-stack--lg">
        <section className="iv-box">
          <div className="iv-box__head">
            <h2 className="iv-box__title">{say('bo.compose.when')}</h2>
          </div>
          <ul className="bo-stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {offer.when.map(([icon, key]) => (
              <li key={key} className="iv-note">
                <Icon name={icon} />
                <span>{say(key, { adviser: adviserName ?? '' })}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="iv-box">
          <div className="iv-box__head">
            <h2 className="iv-box__title">
              {say(target === 'subscription' ? 'bo.compose.open' : 'bo.compose.open.file')}
            </h2>
          </div>
          {open.length === 0 ? (
            <p className="bo-sub">{say('bo.compose.open.none')}</p>
          ) : (
            <ul className="bo-stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {open.map((r) => (
                <li key={r.id}>
                  {r.subject}
                  <span className="bo-sub">
                    {say('bo.compose.open.line', {
                      to: say(`bo.owner.${r.addresseeRole ?? 'other'}`) || say('bo.owner.other'),
                      date: w.date(r.createdAt),
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
