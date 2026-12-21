'use client'

import type { Locale } from '@1vest/i18n'
import { Icon, Select, StatusBanner, TextArea, TextField, Toast, Toasts } from '@1vest/ui'
import { useActionState, useEffect, useState, useTransition } from 'react'
import { formatsOf } from '../../../../lib/formats'
import { type AssemblyVote, MAJORITIES, type VoteState } from '../../../../lib/votes'
import { Region } from '../../_parts/region'
import {
  addResolutionAction,
  openVoteAction,
  type Removed,
  removeResolutionAction,
  restoreResolutionAction,
  updateResolutionAction,
  type VoteFormState,
} from './vote-actions'

type Resolution = AssemblyVote['resolutions'][number]

/** A field's refusal as the page says it: `bo.vote.error.{field}.{code}`, or the generic one. */
function fieldError(
  say: ReturnType<typeof formatsOf>['say'],
  state: VoteFormState,
  field: string,
  values: Record<string, string> = {},
) {
  const code = state?.fields?.[field]
  if (!code) return undefined
  return say(`bo.vote.error.${field}.${code}`, values) || say('bo.error.invalid')
}

function MajoritySelect({
  value,
  error,
  help,
  locale,
}: {
  value?: string
  error?: string
  help: string
  locale: Locale
}) {
  const { say } = formatsOf(locale)
  return (
    <Select
      name="majority"
      label={say('bo.vote.add.majority')}
      help={help}
      error={error}
      defaultValue={value ?? 'simple'}
      options={MAJORITIES.map((m) => ({ value: m, label: say(`bo.vote.majority.${m}`) }))}
      locale={locale}
    />
  )
}

/** The three fields of a resolution (D3 v145 « Ajouter une résolution », v228 2 « Modifier »). */
function ResolutionFields({
  state,
  given,
  locale,
}: {
  state: VoteFormState
  given?: Pick<Resolution, 'title' | 'text' | 'majority'>
  locale: Locale
}) {
  const { say } = formatsOf(locale)
  // What was typed comes back with a refusal; else the resolution's values, or nothing.
  const typed = state?.values
  return (
    <>
      {/* D3 v228 2: in the row's form, the title keeps a field's width. */}
      <div className={given ? 'bo82v-title' : undefined}>
        <TextField
          name="title"
          label={say('bo.vote.add.title')}
          defaultValue={typed?.title ?? given?.title}
          maxLength={200}
          error={fieldError(say, state, 'title')}
          locale={locale}
        />
      </div>
      <TextArea
        name="text"
        label={say('bo.vote.add.text')}
        help={say('bo.vote.add.text.help')}
        defaultValue={typed?.text ?? given?.text ?? ''}
        maxLength={4000}
        rows={4}
        error={fieldError(say, state, 'text')}
        locale={locale}
      />
      <div className="bo82v-half">
        <MajoritySelect
          value={typed?.majority || given?.majority}
          error={fieldError(say, state, 'majority')}
          // D3 v228 2: in the row's form, the short help; v145's in « Ajouter une résolution ».
          help={say(given ? 'bo.vote.edit.majority.help' : 'bo.vote.add.majority.help')}
          locale={locale}
        />
      </div>
    </>
  )
}

/**
 * « Résolutions » (D3 v145 `BO-82-resolutions`): number, title and text, majority; before the
 * vote opens, « Modifier » turns the row into the form, « Retirer » removes it at once with a
 * toast « Rétablir » (D3 v228 2). Once opened, the caption says why they no longer change:
 * programmed, open, or cancelled with the assembly (v228 1 bis, 1, 4).
 */
export function ResolutionsTable({
  eventId,
  resolutions,
  editable,
  state,
  neverOpened,
  locale,
}: {
  eventId: string
  resolutions: Resolution[]
  editable: boolean
  state?: VoteState
  /** Cancelled before its opening day (D3 v229 1): « Le vote n'a jamais été ouvert ». */
  neverOpened?: boolean
  locale: Locale
}) {
  const { say } = formatsOf(locale)
  const [editing, setEditing] = useState<string | null>(null)
  const [removed, setRemoved] = useState<Removed | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [busy, start] = useTransition()
  const remove = (r: Resolution) =>
    start(async () => {
      setFailed(null)
      const answer = await removeResolutionAction(eventId, r.id)
      if ('error' in answer) setFailed(answer.error)
      else setRemoved(answer.removed)
    })
  const restore = () =>
    start(async () => {
      if (!removed) return
      const answer = await restoreResolutionAction(eventId, removed)
      setRemoved(null)
      if (answer) setFailed(answer.error)
    })
  // The kit's table with its caption, as « Résultat pondéré des votes » (D3 v228 2).
  return (
    <>
      {failed && (
        <StatusBanner tone="error" locale={locale}>
          {say(`bo.error.${failed}`) || say('bo.error.failed')}
        </StatusBanner>
      )}
      <Region cls="iv-datatable-wrap" by="bo82v-resolutions">
        <table className="iv-datatable bo82v-resolutions">
          <caption id="bo82v-resolutions">
            {say('bo.vote.resolutions')}
            <small>
              {say(
                editable
                  ? 'bo.vote.resolutions.note'
                  : state === 'upcoming'
                    ? 'bo.vote.resolutions.upcoming'
                    : state === 'cancelled'
                      ? neverOpened
                        ? 'bo.vote.resolutions.neverOpened'
                        : 'bo.vote.resolutions.cancelled'
                      : 'bo.vote.resolutions.frozen',
              )}
            </small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.vote.col.rank')}</th>
              <th scope="col">{say('bo.vote.col.resolution')}</th>
              <th scope="col">{say('bo.vote.col.majority')}</th>
              {editable && (
                <th scope="col">
                  <span className="iv-sr">{say('bo.vote.col.actions')}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {resolutions.map((r) =>
              editing === r.id ? (
                <tr key={r.id}>
                  <td>{r.rank}</td>
                  <td colSpan={3}>
                    <EditResolution
                      eventId={eventId}
                      resolution={r}
                      onDone={() => setEditing(null)}
                      locale={locale}
                    />
                  </td>
                </tr>
              ) : (
                <tr key={r.id}>
                  <td>{r.rank}</td>
                  <td>
                    <b>{r.title}</b>
                    <span className="bo-sub">{r.text}</span>
                  </td>
                  <td>{say(`bo.vote.majority.${r.majority}`)}</td>
                  {editable && (
                    <td>
                      <span className="bo-actions">
                        <button
                          type="button"
                          className="iv-link"
                          disabled={busy}
                          onClick={() => setEditing(r.id)}
                        >
                          {say('bo.vote.edit')}
                          <span className="iv-sr"> {say('bo.vote.of', { n: r.rank })}</span>
                        </button>
                        <button
                          type="button"
                          className="iv-link"
                          disabled={busy}
                          onClick={() => remove(r)}
                        >
                          {say('bo.vote.remove')}
                          <span className="iv-sr"> {say('bo.vote.of', { n: r.rank })}</span>
                        </button>
                      </span>
                    </td>
                  )}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </Region>
      <Toasts>
        {removed && (
          <Toast
            title={say('bo.vote.removed')}
            action={{ label: say('bo.vote.removed.undo'), onClick: restore }}
            onClose={() => setRemoved(null)}
            locale={locale}
          >
            {say('bo.vote.removed.title', { title: removed.title })}
          </Toast>
        )}
      </Toasts>
    </>
  )
}

function EditResolution({
  eventId,
  resolution,
  onDone,
  locale,
}: {
  eventId: string
  resolution: Resolution
  onDone: () => void
  locale: Locale
}) {
  const { say } = formatsOf(locale)
  const [state, act, sending] = useActionState(updateResolutionAction, null)
  useEffect(() => {
    if (state?.done) onDone()
  }, [state?.done, onDone])
  return (
    <form action={act} className="bo-stack bo82v-form">
      <input type="hidden" name="event" value={eventId} />
      <input type="hidden" name="resolution" value={resolution.id} />
      {state?.error && (
        <StatusBanner tone="error" locale={locale}>
          {say(`bo.error.${state.error}`) || say('bo.error.failed')}
        </StatusBanner>
      )}
      <ResolutionFields state={state} given={resolution} locale={locale} />
      <div className="bo-actions">
        <button type="submit" className="iv-button iv-button--primary" disabled={sending}>
          {say('bo.vote.save')}
        </button>
        <button type="button" className="iv-link" onClick={onDone}>
          {say('bo.vote.cancel')}
        </button>
      </div>
    </form>
  )
}

/** « Ajouter une résolution » (D3 v145): its fields empty again once `core` took it. */
export function AddResolution({ eventId, locale }: { eventId: string; locale: Locale }) {
  const { say } = formatsOf(locale)
  const [state, act, sending] = useActionState(addResolutionAction, null)
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.vote.add')}</h2>
      </div>
      {/* A new key empties the form once a resolution was added. */}
      <form key={state?.done ?? 0} action={act} className="bo-stack bo82v-form">
        <input type="hidden" name="event" value={eventId} />
        {state?.error && (
          <StatusBanner tone="error" locale={locale}>
            {say(`bo.error.${state.error}`) || say('bo.error.failed')}
          </StatusBanner>
        )}
        <ResolutionFields state={state} locale={locale} />
        <div>
          <button type="submit" className="iv-button iv-button--secondary" disabled={sending}>
            {say('bo.vote.add.go')}
          </button>
        </div>
      </form>
    </div>
  )
}

/**
 * « Ouvrir le vote » (D3 v145; v228 3): its two dates, what follows, the button. Not offered with
 * no resolution or no committed holder: the reason is said and the button inactive. A field
 * refused comes back under it, the button staying active.
 */
export function OpenVote({
  eventId,
  fund,
  dueDate,
  today,
  cannot,
  locale,
}: {
  eventId: string
  fund: string
  dueDate: string
  today: string
  cannot: AssemblyVote['cannotOpen']
  locale: Locale
}) {
  const w = formatsOf(locale)
  const { say } = w
  const [state, act, sending] = useActionState(openVoteAction, null)
  const dates = { today: w.date(today), due: w.date(dueDate) }
  // « La clôture doit être après l'ouverture, le {date} »: the opening day as typed.
  const [opening, setOpening] = useState(w.date(today))
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.vote.open')}</h2>
      </div>
      {/* D3 v228 3: the reason written above the fields, the button inactive. */}
      {cannot === 'no_resolution' && (
        <p className="iv-note" id="bo82v-open-why">
          <Icon name="info" />
          <span>{say('bo.vote.open.noResolution')}</span>
        </p>
      )}
      {cannot === 'no_holder' && (
        <div id="bo82v-open-why">
          <StatusBanner tone="info" title={say('bo.vote.open.noHolder.title')} locale={locale}>
            {say('bo.vote.open.noHolder.text', { fund })}
          </StatusBanner>
        </div>
      )}
      {state?.error && (
        <StatusBanner tone="error" locale={locale}>
          {say(`bo.error.${state.error}`) || say('bo.error.failed')}
        </StatusBanner>
      )}
      {/* Refused by `core` since the page was read: no resolution, no committed holder. */}
      {state?.fields?.vote && (
        <StatusBanner tone="error" locale={locale}>
          {say(`bo.vote.error.vote.${state.fields.vote}`, { fund }) || say('bo.error.invalid')}
        </StatusBanner>
      )}
      <form action={act} className="bo-stack bo82v-form">
        <input type="hidden" name="event" value={eventId} />
        <div className="bo82v-dates">
          <TextField
            name="opensOn"
            label={say('bo.vote.open.opensOn')}
            help={say('bo.vote.open.opensOn.help')}
            defaultValue={state?.values?.opensOn ?? w.date(today)}
            onChange={(e) => setOpening(e.target.value)}
            inputMode="numeric"
            error={fieldError(say, state, 'opensOn', dates)}
            locale={locale}
          />
          <TextField
            name="closesAt"
            label={say('bo.vote.open.closesAt')}
            help={say('bo.vote.open.closesAt.help')}
            defaultValue={state?.values?.closesAt ?? `${w.date(dueDate)}, 18:00`}
            error={fieldError(say, state, 'closesAt', { ...dates, opening })}
            locale={locale}
          />
        </div>
        <p>{say('bo.vote.open.text')}</p>
        <div>
          {cannot ? (
            <button
              type="button"
              className="iv-button iv-button--primary"
              aria-disabled="true"
              aria-describedby="bo82v-open-why"
            >
              {say('bo.vote.open.go')}
            </button>
          ) : (
            <button type="submit" className="iv-button iv-button--primary" disabled={sending}>
              {say('bo.vote.open.go')}
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
