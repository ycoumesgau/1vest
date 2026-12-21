'use client'

import type { Locale } from '@1vest/i18n'
import {
  Button,
  Check,
  DateField,
  Dialog,
  FileDrop,
  FileRow,
  Icon,
  jpegOf,
  RadioCard,
  RadioCards,
  SegmentedControl,
  Switch,
  Toast,
  Toasts,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type MutableRefObject, useRef, useState } from 'react'
import {
  prepareReviewDocument,
  recordHouseholdReview,
} from '../app/(espace)/clients/foyers/actions'
import type { ReviewChannel, ReviewOutcome } from '../lib/core'
import { say } from '../lib/format'
import { readDay, showDay } from '../lib/paper'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES, type Uploaded } from '../lib/upload'
import { sendToCore } from './send-to-core'

const CHANNELS: readonly ReviewChannel[] = ['meeting', 'video', 'phone', 'mail']
const OUTCOMES: readonly ReviewOutcome[] = ['done', 'offered_declined', 'offered_no_answer']

const todayIso = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())

export type ReviewPerson = {
  personId: string
  name: string
  female: boolean
  /** Under the name, in the list of the clients present: what the person subscribes in. */
  detail: string | null
}

type FileState = { name: string; state: 'sending' | 'ok' | 'error'; progress: number }
/** One client's review when « La même revue pour tout le foyer » is off (D2 v151 state 13). */
type Block = {
  date: string
  channel: ReviewChannel
  outcome: ReviewOutcome
  file: FileState | null
  error: string | null
}
type Sent = MutableRefObject<{ file: File; uploaded: Uploaded } | null>

/**
 * « Enregistrer une revue annuelle » from a client's or a household's file: the window of
 * PAR-62 · États, state 3 (D2 v148), with « Clients présents à la revue » when the household has
 * several clients, without it for a client alone (D2 v150 `PAR-21-foyer-etats` state 2). The
 * review is written by `core` for each client checked; a client absent keeps their line. With
 * several clients, « La même revue pour tout le foyer » off gives each client checked their own
 * block (D2 v151 state 13): its date, channel, result and report, and « Vaut pour ». Switching off
 * copies the values entered into each block, the report staying with the first; switching on
 * applies the first block's to all, after a confirmation when the blocks differ. Each block is
 * recorded as its own review, in the list's order.
 */
export function HouseholdReview({
  householdId,
  year,
  people,
  title,
  sub,
  primary,
  paths,
  locale,
}: {
  householdId: string
  year: number
  people: ReviewPerson[]
  /** The window's title: « Revue annuelle de Margaux Delorme », « Enregistrer une revue annuelle ». */
  title: string
  /** The line under the title, for a client alone. */
  sub: string | null
  /** No review yet: the button is the box's primary action (D2 v150 state 1). */
  primary: boolean
  /** The pages to read again once recorded. */
  paths: string[]
  locale: Locale
}) {
  const router = useRouter()
  const many = people.length > 1
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(showDay(todayIso()))
  const [channel, setChannel] = useState<ReviewChannel>('video')
  const [outcome, setOutcome] = useState<ReviewOutcome>('done')
  const [present, setPresent] = useState<Set<string>>(new Set(people.map((p) => p.personId)))
  const [file, setFile] = useState<{
    name: string
    state: 'sending' | 'ok' | 'error'
    progress: number
  } | null>(null)
  const [error, setError] = useState<{ field: 'date' | 'clients' | 'form'; text: string } | null>(
    null,
  )
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [same, setSame] = useState(true)
  const [blocks, setBlocks] = useState<Record<string, Block>>({})
  const [confirm, setConfirm] = useState(false)
  const uploaded = useRef<Uploaded | null>(null)
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  // Each block's report, by person.
  const blockUploads = useRef<Record<string, Uploaded | null>>({})
  const blockSent = useRef<Record<string, Sent>>({})
  const sentOf = (id: string): Sent => {
    blockSent.current[id] ??= { current: null }
    return blockSent.current[id]
  }
  const separate = many && !same
  const ticked = people.filter((p) => present.has(p.personId))
  const female = people.length === 1 && Boolean(people[0]?.female)
  const g = female ? 'f' : 'm'

  const reset = () => {
    setDate(showDay(todayIso()))
    setChannel('video')
    setOutcome('done')
    setPresent(new Set(people.map((p) => p.personId)))
    setFile(null)
    setError(null)
    setSame(true)
    setBlocks({})
    setConfirm(false)
    uploaded.current = null
    sent.current = null
    blockUploads.current = {}
    blockSent.current = {}
  }
  const changed =
    date !== showDay(todayIso()) ||
    channel !== 'video' ||
    outcome !== 'done' ||
    file !== null ||
    present.size !== people.length ||
    !same

  const choose = async (files: File[]) => {
    const f = files[0]
    if (!f) return
    uploaded.current = null
    setFile({ name: f.name, state: 'sending', progress: 0 })
    const answer = await sendToCore(f, householdId, prepareReviewDocument, sent, {
      progress: (pct) => setFile((s) => (s?.state === 'sending' ? { ...s, progress: pct } : s)),
    })
    if ('error' in answer) {
      setFile(answer.error === 'cancelled' ? null : { name: f.name, state: 'error', progress: 0 })
      return
    }
    uploaded.current = answer
    setFile({ name: f.name, state: 'ok', progress: 100 })
  }

  const fresh = (): Block => ({ date, channel, outcome, file: null, error: null })
  const blockOf = (id: string): Block => blocks[id] ?? fresh()
  const setBlock = (id: string, change: Partial<Block>) =>
    setBlocks((b) => ({ ...b, [id]: { ...(b[id] ?? fresh()), ...change } }))
  // Off: each block takes the values entered, the report going to the first one checked.
  const splitUp = () => {
    const first = ticked[0]?.personId
    const next: Record<string, Block> = {}
    for (const p of people) {
      next[p.personId] = {
        date,
        channel,
        outcome,
        file: p.personId === first ? file : null,
        error: null,
      }
    }
    blockUploads.current = first ? { [first]: uploaded.current } : {}
    blockSent.current = first ? { [first]: { current: sent.current } } : {}
    setBlocks(next)
    setSame(false)
    setError(null)
  }
  // On: the first block's values hold for all.
  const joinUp = () => {
    const first = ticked[0]?.personId
    const b = first ? blockOf(first) : null
    if (b) {
      setDate(b.date)
      setChannel(b.channel)
      setOutcome(b.outcome)
      setFile(b.file)
      uploaded.current = (first && blockUploads.current[first]) || null
      sent.current = (first && blockSent.current[first]?.current) || null
    }
    setSame(true)
    setConfirm(false)
    setError(null)
  }
  const differ = () => {
    const all = ticked.map((p) => blockOf(p.personId))
    const [a, ...rest] = all
    return rest.some(
      (b) =>
        b.date !== a?.date ||
        b.channel !== a?.channel ||
        b.outcome !== a?.outcome ||
        Boolean(b.file) !== Boolean(a?.file),
    )
  }
  const chooseFor = async (id: string, files: File[]) => {
    const f = files[0]
    if (!f) return
    blockUploads.current[id] = null
    setBlock(id, { file: { name: f.name, state: 'sending', progress: 0 } })
    const answer = await sendToCore(f, householdId, prepareReviewDocument, sentOf(id), {
      progress: (pct) =>
        setBlocks((b) => {
          const x = b[id]
          return x?.file?.state === 'sending'
            ? { ...b, [id]: { ...x, file: { ...x.file, progress: pct } } }
            : b
        }),
    })
    if ('error' in answer) {
      setBlock(id, {
        file: answer.error === 'cancelled' ? null : { name: f.name, state: 'error', progress: 0 },
      })
      return
    }
    blockUploads.current[id] = answer
    setBlock(id, { file: { name: f.name, state: 'ok', progress: 100 } })
  }

  const saveSeparate = async (): Promise<boolean> => {
    if (ticked.length === 0) {
      setError({ field: 'clients', text: say('partner.attest.error.clients', locale) })
      return false
    }
    let wrong = false
    const days: Record<string, string> = {}
    for (const p of ticked) {
      const iso = readDay(blockOf(p.personId).date)
      if (!iso || iso.slice(0, 4) !== String(year) || iso > todayIso()) {
        setBlock(p.personId, { error: say('partner.attest.error.date', locale, { year }) })
        wrong = true
      } else days[p.personId] = iso
    }
    if (wrong) return false
    if (ticked.some((p) => blockOf(p.personId).file?.state === 'sending')) return false
    setBusy(true)
    for (const p of ticked) {
      const b = blockOf(p.personId)
      const answer = await recordHouseholdReview({
        householdId,
        personIds: [p.personId],
        reviewedOn: days[p.personId] as string,
        outcome: b.outcome,
        channel: b.channel,
        report: blockUploads.current[p.personId] ?? null,
        paths,
      }).catch(() => null)
      if (!answer?.ok) {
        setBusy(false)
        // The reviews before this one are recorded: the page shows them.
        router.refresh()
        setBlock(p.personId, {
          error: say(
            answer?.error === 'date'
              ? 'partner.attest.error.date'
              : answer?.error === 'file'
                ? 'partner.attest.error.file'
                : 'partner.attest.error.failed',
            locale,
            { year },
          ),
        })
        return false
      }
    }
    setBusy(false)
    setOpen(false)
    reset()
    setSaved(true)
    router.refresh()
    return true
  }

  const save = async (): Promise<boolean> => {
    if (separate) return saveSeparate()
    const iso = readDay(date)
    if (!iso || iso.slice(0, 4) !== String(year) || iso > todayIso()) {
      setError({ field: 'date', text: say('partner.attest.error.date', locale, { year }) })
      return false
    }
    if (present.size === 0) {
      setError({ field: 'clients', text: say('partner.attest.error.clients', locale) })
      return false
    }
    if (file?.state === 'sending') return false
    setBusy(true)
    const answer = await recordHouseholdReview({
      householdId,
      personIds: [...present],
      reviewedOn: iso,
      outcome,
      channel,
      report: uploaded.current,
      paths,
    }).catch(() => null)
    setBusy(false)
    if (answer?.ok) {
      setOpen(false)
      reset()
      setSaved(true)
      router.refresh()
      return true
    }
    const field =
      answer?.error === 'date' ? 'date' : answer?.error === 'clients' ? 'clients' : 'form'
    const key =
      answer?.error === 'date'
        ? 'partner.attest.error.date'
        : answer?.error === 'clients'
          ? 'partner.attest.error.clients'
          : answer?.error === 'file'
            ? 'partner.attest.error.file'
            : 'partner.attest.error.failed'
    setError({ field, text: say(key, locale, { year }) })
    return false
  }

  const close = () => {
    setOpen(false)
    reset()
  }
  return (
    <>
      <Button
        variant={primary ? 'primary' : 'secondary'}
        size="sm"
        onClick={() => {
          setSaved(false)
          setOpen(true)
        }}
      >
        {say('partner.household.review.record', locale)}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={title}
        wide
        stack
        unsaved={changed ? { onSave: save, onDiscard: reset } : undefined}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {say('partner.household.dialog.cancel', locale)}
            </Button>
            <Button variant="primary" onClick={() => void save()} busy={busy}>
              {many && present.size > 1
                ? say('partner.household.dialog.submit.many', locale, { count: present.size })
                : say('partner.household.dialog.submit', locale)}
            </Button>
          </>
        }
        locale={locale}
      >
        {sub && <p>{sub}</p>}
        {many && (
          <fieldset className="par-review__present">
            <legend className="iv-field__label">
              {say('partner.household.dialog.present', locale)}
            </legend>
            {people.map((p) => (
              <Check
                key={p.personId}
                label={p.name}
                description={p.detail ?? undefined}
                checked={present.has(p.personId)}
                onChange={() => {
                  setError(null)
                  setPresent((s) => {
                    const n = new Set(s)
                    if (n.has(p.personId)) n.delete(p.personId)
                    else n.add(p.personId)
                    return n
                  })
                }}
              />
            ))}
            {error?.field === 'clients' && (
              <p className="iv-field__error" role="alert">
                {error.text}
              </p>
            )}
          </fieldset>
        )}
        {many && (
          <Switch
            className="par-review__same"
            label={
              <>
                {say('partner.household.dialog.same', locale)}
                <span className="iv-t-footnote par-review__same-help">
                  {say('partner.household.dialog.same.help', locale)}
                </span>
              </>
            }
            checked={same}
            onChange={() => {
              if (same) splitUp()
              else if (differ()) setConfirm(true)
              else joinUp()
            }}
          />
        )}
        {separate ? (
          ticked.map((p, i) => {
            const b = blockOf(p.personId)
            const key = `${householdId}-${i}`
            return (
              <fieldset key={p.personId} className="iv-box iv-vstack par-review__block">
                <legend className="iv-sr">
                  {say('partner.household.dialog.block', locale, { name: p.name })}
                </legend>
                <div>
                  <p className="iv-t-body par-review__who">{p.name}</p>
                  {p.detail && (
                    <p className="iv-t-footnote iv-muted par-review__covers">
                      {say('partner.household.dialog.covers', locale, {
                        // « en nom propre » inside the sentence; a company keeps its capital.
                        subscribers: p.detail.startsWith(
                          say('partner.household.dialog.member.own', locale),
                        )
                          ? p.detail.charAt(0).toLocaleLowerCase(locale) + p.detail.slice(1)
                          : p.detail,
                      })}
                    </p>
                  )}
                </div>
                <div className="iv-hstack par-review__when">
                  <DateField
                    label={say('partner.attest.panel.date', locale)}
                    value={b.date}
                    onChange={(e) => setBlock(p.personId, { date: e.target.value, error: null })}
                    help={null}
                    error={b.error ?? undefined}
                    className="par-review__date"
                    locale={locale}
                  />
                  <div className="iv-field par-review__channel">
                    <span className="iv-field__label">
                      {say('partner.attest.panel.channel', locale)}
                    </span>
                    <SegmentedControl<ReviewChannel>
                      label={say('partner.attest.panel.channel', locale)}
                      options={CHANNELS.map((c) => ({
                        value: c,
                        label: say(`partner.attest.channel.label.${c}`, locale),
                      }))}
                      value={b.channel}
                      onChange={(c) => setBlock(p.personId, { channel: c })}
                    />
                  </div>
                </div>
                <RadioCards legend={say('partner.attest.panel.result', locale)}>
                  {OUTCOMES.map((o) => (
                    <RadioCard
                      key={o}
                      name={`outcome-${key}`}
                      checked={b.outcome === o}
                      onChange={() => setBlock(p.personId, { outcome: o })}
                      label={say(`partner.attest.outcome.${o}`, locale)}
                    />
                  ))}
                </RadioCards>
                {b.file ? (
                  <FileRow
                    name={b.file.name}
                    state={b.file.state}
                    progress={b.file.state === 'sending' ? b.file.progress : undefined}
                    message={
                      b.file.state === 'error'
                        ? say('partner.attest.error.file', locale)
                        : undefined
                    }
                    onRemove={
                      b.file.state !== 'sending'
                        ? () => {
                            blockUploads.current[p.personId] = null
                            sentOf(p.personId).current = null
                            setBlock(p.personId, { file: null })
                          }
                        : undefined
                    }
                    locale={locale}
                  />
                ) : (
                  <label className="iv-link iv-t-footnote par-review__attach">
                    <Icon name="attach" size="sm" />
                    {say('partner.household.dialog.attach', locale)}
                    <input
                      type="file"
                      className="iv-sr"
                      accept={ACCEPTED_DOCUMENTS.join(',')}
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        e.target.value = ''
                        if (!f) return
                        void jpegOf(f).then((file) =>
                          file.size <= MAX_DOCUMENT_BYTES
                            ? chooseFor(p.personId, [file])
                            : setBlock(p.personId, {
                                file: { name: file.name, state: 'error', progress: 0 },
                              }),
                        )
                      }}
                    />
                  </label>
                )}
              </fieldset>
            )
          })
        ) : (
          <>
            <DateField
              label={say('partner.attest.panel.date', locale)}
              value={date}
              onChange={(e) => {
                setDate(e.target.value)
                setError(null)
              }}
              help={null}
              error={error?.field === 'date' ? error.text : undefined}
              className="par-review__date"
              locale={locale}
            />
            <RadioCards legend={say('partner.attest.panel.result', locale)}>
              {OUTCOMES.map((o) => (
                <RadioCard
                  key={o}
                  name={`outcome-${householdId}`}
                  checked={outcome === o}
                  onChange={() => setOutcome(o)}
                  label={
                    o === 'offered_declined' && !many
                      ? say(`partner.household.result.declined.${g}`, locale)
                      : say(`partner.attest.outcome.${o}`, locale)
                  }
                  description={
                    o === 'done'
                      ? many
                        ? say('partner.attest.result.done.many', locale)
                        : say(`partner.household.result.done.${g}`, locale)
                      : o === 'offered_declined' && !many
                        ? say(`partner.household.result.declined.text.${g}`, locale)
                        : say(`partner.attest.result.${o}`, locale)
                  }
                />
              ))}
            </RadioCards>
            <div className="iv-field par-review__channel">
              <span className="iv-field__label">{say('partner.attest.panel.channel', locale)}</span>
              <SegmentedControl<ReviewChannel>
                label={say('partner.attest.panel.channel', locale)}
                options={CHANNELS.map((c) => ({
                  value: c,
                  label: say(`partner.attest.channel.label.${c}`, locale),
                }))}
                value={channel}
                onChange={setChannel}
              />
            </div>
            <div className="iv-field">
              <span className="iv-field__label">
                {say('partner.attest.panel.report', locale)}{' '}
                {say('partner.attest.panel.optional', locale)}
              </span>
              {file ? (
                <FileRow
                  name={file.name}
                  state={file.state}
                  progress={file.state === 'sending' ? file.progress : undefined}
                  message={
                    file.state === 'error' ? say('partner.attest.error.file', locale) : undefined
                  }
                  onRemove={
                    file.state !== 'sending'
                      ? () => {
                          uploaded.current = null
                          sent.current = null
                          setFile(null)
                        }
                      : undefined
                  }
                  locale={locale}
                />
              ) : (
                <FileDrop
                  title={say('partner.attest.panel.drop', locale)}
                  overTitle={say('partner.attest.panel.over', locale)}
                  hint={say('partner.attest.panel.hint', locale)}
                  accept={ACCEPTED_DOCUMENTS.join(',')}
                  maxBytes={MAX_DOCUMENT_BYTES}
                  onFiles={choose}
                  locale={locale}
                />
              )}
            </div>
          </>
        )}
        {error?.field === 'form' && (
          <p className="iv-field__error" role="alert">
            {error.text}
          </p>
        )}
      </Dialog>
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={say('partner.household.dialog.join.title', locale)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              {say('partner.household.dialog.join.keep', locale)}
            </Button>
            <Button variant="primary" onClick={joinUp}>
              {say('partner.household.dialog.join.apply', locale)}
            </Button>
          </>
        }
        locale={locale}
      >
        <p>{say('partner.household.dialog.join.body', locale, { name: ticked[0]?.name ?? '' })}</p>
      </Dialog>
      {saved && (
        <Toasts>
          <Toast onClose={() => setSaved(false)} locale={locale}>
            {say('partner.household.dialog.saved', locale)}
          </Toast>
        </Toasts>
      )}
    </>
  )
}
