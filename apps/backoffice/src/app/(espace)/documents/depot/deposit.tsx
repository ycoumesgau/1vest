'use client'

import type { Locale } from '@1vest/i18n'
import { sendToCore, type Uploaded } from '@1vest/portal/upload'
import { AiTag, Combobox, FileDrop, Icon, Select, StatusBanner } from '@1vest/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import {
  allAccepted,
  allSent,
  confidenceSaid,
  countsSaid,
  type Deposit,
  type DepositFields,
  type DepositFile,
  fieldsOf,
  filesSaid,
  hasTarget,
  isClear,
  kept,
  type Names,
  namesOf,
  pagesSaid,
  proposalSaid,
  toCheck,
} from '../../../../lib/deposit'
import { formatsOf, type Say } from '../../../../lib/formats'
import {
  classOf,
  dayOfPeriod,
  GENERIC_CATEGORIES,
  type HolderChoice,
  PERSONAL_CATEGORIES,
  periodLabel,
} from '../../../../lib/library'
import { typeOfName, unzip } from '../../../../lib/unzip'
import {
  acceptFiles,
  changeFile,
  fileSent,
  openDeposit,
  prepareFile,
  publishDeposit,
  readFile,
} from './actions'
import { CancelDeposit, usePhone } from './cancel'

export type FundChoice = {
  id: string
  name: string
  classes: { id: string; code: string; isin: string | null }[]
}

const MB = 1024 * 1024
const MAX_BYTES = 20 * MB
const MAX_FILES = 200
/** Files sent, and read, at once. */
const AT_ONCE = 3
/** After this many failed sendings, the page offers to remove the file (D3 v202 state 2). */
const TRIES = 3

/** A file of step 1 as the browser holds it, before and while it is sent. */
type Local = {
  key: string
  name: string
  state: 'waiting' | 'sending' | 'sent' | 'refused' | 'failed' | 'gone'
  pct: number
  /** Why it was refused: `type`, `size`, `zip`, `too_many`, `daily_cap`, `content`, `locked`… */
  reason: string | null
  /** Its size in MB, said when it is too large. */
  size: number
  file: File
  /** `core`'s file once prepared: removed before a new try, or by « Retirer ». */
  fileId: string | null
  tries: number
}

const nameKey = (name: string, n: number) => `${n}:${name}`

/** A file's name that may break after each « _ », as the canvas lets it (`iv-upload__name`). */
export function Breakable({ name }: { name: string }) {
  const parts = name.split(/(?<=_)/)
  return (
    <>
      {parts.map((part, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one name, in their order
        <Fragment key={i}>
          {part}
          {i < parts.length - 1 && <wbr />}
        </Fragment>
      ))}
    </>
  )
}

/** The steps' header (`iv-hsteps`, D3 v145; at 390 px, v202 `-depot-390`, no notes). */
function Steps({ step, notes, say }: { step: 1 | 2 | 3; notes: string[]; say: Say }) {
  const labels: [string, string][] = [
    [say('bo.dep.step.drop'), say('bo.dep.step.drop')],
    [say('bo.dep.step.assign'), say('bo.dep.step.assign')],
    [say('bo.dep.step.publish'), say('bo.dep.step.publish.short')],
  ]
  return (
    <div className="iv-box bo71-steps">
      <ol className="iv-hsteps" aria-label={say('bo.dep.steps')}>
        {labels.map(([label, short], i) => {
          const n = (i + 1) as 1 | 2 | 3
          const done = n < step
          return (
            <li
              key={label}
              className={`iv-hsteps__step${done ? ' is-done' : ''}`}
              aria-current={n === step ? 'step' : undefined}
            >
              <span className="iv-hsteps__dot" aria-hidden="true">
                {done ? <Icon name="check" /> : n}
              </span>
              <span className="iv-hsteps__label">
                {label === short ? (
                  label
                ) : (
                  <>
                    <span className="bo71-wide">{label}</span>
                    <span className="bo71-narrow">{short}</span>
                  </>
                )}
                {done && <span className="iv-sr">{say('bo.dep.step.done')}</span>}
                {n > step && <span className="iv-sr">{say('bo.dep.step.later')}</span>}
                {notes[i] && <small className="bo71-wide">{notes[i]}</small>}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export function DepositSteps({
  deposit,
  step,
  funds,
  holders,
  publish,
  locale,
}: {
  deposit: Deposit | null
  step: 1 | 2
  funds: FundChoice[]
  holders: HolderChoice[]
  /** Step 3's table, rendered on the server. */
  publish?: React.ReactNode
  locale: Locale
}) {
  const w = useMemo(() => formatsOf(locale), [locale])
  const say = w.say
  const files = deposit ? kept(deposit) : []
  const removed = deposit ? deposit.files.filter((f) => f.state === 'removed').length : 0
  // Step 1's note comes from the page's own queue (« 5 sur 8 envoyés »); once done, « 8 fichiers ».
  const [dropNote, setDropNote] = useState('')
  const notes = [
    step === 1 && !publish ? dropNote : files.length > 0 ? filesSaid(files.length, say) : '',
    publish
      ? countsSaid(
          [
            ['bo.dep.count.assigned', files.filter((f) => f.accepted).length],
            ['bo.dep.count.removed', removed],
          ],
          say,
        )
      : step === 2 && toCheck(files, say).length > 0
        ? say('bo.dep.step.assign.check', { n: toCheck(files, say).length })
        : '',
    '',
  ]
  return (
    <>
      <div className="bo-head bo71-back">
        <Link className="iv-link iv-link--back" href="/documents">
          <Icon name="chevron-left" />
          {say('portal.nav.backoffice.documents')}
        </Link>
      </div>
      <Steps step={publish ? 3 : step} notes={notes} say={say} />
      {publish ??
        (step === 1 ? (
          <DropStep deposit={deposit} say={say} locale={locale} onNote={setDropNote} />
        ) : (
          <AssignStep
            deposit={deposit as Deposit}
            funds={funds}
            holders={holders}
            say={say}
            w={w}
            locale={locale}
          />
        ))}
    </>
  )
}

// ---------------------------------------------------------------------------------------------
// Step 1, « Déposer »

function DropStep({
  deposit,
  say,
  locale,
  onNote,
}: {
  deposit: Deposit | null
  say: Say
  locale: Locale
  onNote: (note: string) => void
}) {
  const router = useRouter()
  const phone = usePhone()
  const [depositId, setDepositId] = useState(deposit?.id ?? null)
  const [locals, setLocals] = useState<Local[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const counter = useRef(0)
  const known = deposit ? kept(deposit) : []
  // A file `core` holds as expected that this page is not sending: its sending was cut off.
  const cut = known.filter(
    (f) => f.state === 'expected' && !locals.some((l) => l.fileId === f.id && l.state !== 'gone'),
  )

  const patch = (key: string, change: Partial<Local>) =>
    setLocals((all) => all.map((l) => (l.key === key ? { ...l, ...change } : l)))

  const sendOne = async (id: string, local: Local) => {
    patch(local.key, { state: 'sending', pct: 0 })
    // A new try leaves no prepared file behind it.
    if (local.fileId) await changeFile(id, local.fileId, 'remove').catch(() => undefined)
    const sent = { current: null as { file: File; uploaded: Uploaded } | null }
    let fileId: string | null = null
    const prepare = async (
      place: { depositId: string; fileName: string },
      file: { mimeType: string; sizeBytes: number },
    ) => {
      const ready = await prepareFile(place, file)
      if ('error' in ready) return ready
      fileId = ready.file.id
      patch(local.key, { fileId })
      return { key: ready.key, url: ready.url }
    }
    const answer = await sendToCore(
      local.file,
      { depositId: id, fileName: local.name },
      prepare,
      sent,
      { progress: (pct) => patch(local.key, { pct }) },
    ).catch(() => ({ error: 'failed' }))
    const tries = local.tries + 1
    if ('error' in answer) {
      const refused = ['type', 'size', 'too_many', 'daily_cap'].includes(answer.error)
      return patch(local.key, {
        state: refused ? 'refused' : 'failed',
        reason: refused ? answer.error : null,
        tries,
      })
    }
    const checked = await fileSent(id, fileId as unknown as string).catch(() => ({
      error: 'failed',
    }))
    if ('error' in checked)
      return patch(local.key, {
        state: checked.error === 'failed' ? 'failed' : 'refused',
        reason: checked.error === 'failed' ? null : checked.error,
        tries,
      })
    patch(local.key, { state: 'sent', fileId: checked.id })
  }

  const run = async (id: string, queue: Local[]) => {
    const left = [...queue]
    const worker = async () => {
      for (let next = left.shift(); next; next = left.shift()) await sendOne(id, next)
    }
    await Promise.all(Array.from({ length: AT_ONCE }, worker))
    router.refresh()
  }

  const line = (file: File, reason: string | null, size = file.size): Local => {
    counter.current += 1
    return {
      key: nameKey(file.name, counter.current),
      name: file.name,
      state: reason ? 'refused' : 'waiting',
      pct: 0,
      reason,
      size: Math.ceil(size / MB),
      file,
      fileId: null,
      tries: 0,
    }
  }

  const drop = async (dropped: File[]) => {
    setNotice(null)
    const lines: Local[] = []
    let room = MAX_FILES - known.length - locals.filter((l) => l.state !== 'refused').length
    const take = (file: File, forced: string | null = null, size = file.size) => {
      const type = file.type || typeOfName(file.name)
      const reason =
        forced ??
        (!['application/pdf', 'image/jpeg', 'image/png'].includes(type)
          ? 'type'
          : size > MAX_BYTES
            ? 'size'
            : room <= 0
              ? 'too_many'
              : null)
      if (!reason) room -= 1
      lines.push(
        line(type && !file.type ? new File([file], file.name, { type }) : file, reason, size),
      )
    }
    for (const file of dropped) {
      if (/\.zip$/i.test(file.name) || file.type === 'application/zip') {
        const inside = await unzip(await file.arrayBuffer())
        if (!inside) {
          take(file, 'zip')
          continue
        }
        for (const entry of inside) {
          const type = typeOfName(entry.name)
          const opened = new File([entry.bytes as BlobPart], entry.name, type ? { type } : {})
          if (entry.unreadable) take(opened, 'content')
          else if (entry.tooBig) take(opened, 'size', entry.size ?? MAX_BYTES + 1)
          else take(opened)
        }
      } else take(file)
    }
    setLocals((all) => [...all, ...lines])
    const queue = lines.filter((l) => l.state === 'waiting')
    if (queue.length === 0) return
    let id = depositId
    if (!id) {
      const opened = await openDeposit().catch(() => ({ error: 'failed' }))
      if ('error' in opened) {
        // Nothing sent: each line says its failure and keeps « Réessayer ».
        for (const l of queue) patch(l.key, { state: 'failed', tries: l.tries + 1 })
        setNotice(say('bo.dep.error.failed'))
        return
      }
      id = opened.id
      setDepositId(id)
    }
    await run(id, queue)
  }

  const retry = async (local: Local) => {
    let id = depositId
    if (!id) {
      const opened = await openDeposit().catch(() => ({ error: 'failed' }))
      if ('error' in opened) return patch(local.key, { tries: local.tries + 1 })
      id = opened.id
      setDepositId(id)
    }
    void run(id, [{ ...local, state: 'waiting', reason: null }])
  }

  // « Retirer »: a call that fails leaves the line, said once at the top.
  const remove = async (fileId: string | null | undefined) => {
    if (!depositId || !fileId) return true
    const answer = await changeFile(depositId, fileId, 'remove').catch(() => ({ error: 'failed' }))
    if (answer && 'error' in answer) {
      setNotice(say('bo.dep.error.failed'))
      return false
    }
    return true
  }
  const forget = async (local: Local) => {
    if (!(await remove(local.fileId))) return
    patch(local.key, { state: 'gone' })
    router.refresh()
  }

  const live = locals.filter((l) => l.state !== 'gone')
  const fromCore = known.filter(
    (f) => f.state !== 'expected' && !live.some((l) => l.fileId === f.id && l.state !== 'sent'),
  )
  const sentCount = fromCore.length
  const count = (state: Local['state'], reason?: string) =>
    live.filter((l) => l.state === state && (reason === undefined || l.reason === reason)).length
  const sending = count('sending')
  const waiting = count('waiting')
  const failed = count('failed')
  const capped = count('refused', 'daily_cap')
  const refused = count('refused') - capped
  const inFlight = live.filter(
    (l) =>
      l.state === 'waiting' ||
      l.state === 'sending' ||
      l.state === 'failed' ||
      (l.state === 'sent' && !fromCore.some((f) => f.id === l.fileId)),
  )
  const total = fromCore.length + inFlight.length + capped + cut.length
  const ready = allSent(known) && sending === 0 && waiting === 0 && failed === 0 && cut.length === 0
  const stuck = live.find((l) => l.state === 'failed' && l.tries >= TRIES)
  const capReached = capped > 0 || deposit?.capped?.files === true

  const note = total + refused === 0 ? '' : say('bo.dep.step.drop.note', { sent: sentCount, total })
  useEffect(() => onNote(note), [note, onNote])

  const counts = countsSaid(
    [
      ['bo.dep.count.sent', sentCount],
      ['bo.dep.count.running', sending, false],
      ['bo.dep.count.waiting', waiting, false],
      ['bo.dep.count.failed', failed, false],
      ['bo.dep.count.capped', capped, false],
      ['bo.dep.count.refused', refused],
    ],
    say,
  )

  const actions = [
    stuck ? (
      <button
        key="stuck"
        type="button"
        className="iv-button iv-button--secondary"
        onClick={() => void forget(stuck)}
      >
        {say('bo.dep.failed.remove', { name: stuck.name })}
      </button>
    ) : null,
    <CancelDeposit
      key="cancel"
      depositId={depositId}
      files={known.length}
      className={`iv-button ${phone ? 'iv-button--tertiary' : 'iv-button--secondary'}`}
      locale={locale}
    />,
    ready ? (
      <Link key="go" className="iv-button iv-button--primary" href="/documents/depot?etape=2">
        {say('bo.dep.to_assign')}
      </Link>
    ) : (
      <button
        key="go"
        type="button"
        className="iv-button iv-button--primary"
        aria-disabled="true"
        aria-describedby="bo71d-pourquoi"
      >
        {say('bo.dep.to_assign')}
      </button>
    ),
  ]

  return (
    <>
      {refused > 0 && (
        <StatusBanner
          tone="warning"
          wide
          locale={locale}
          title={say(refused === 1 ? 'bo.dep.refused.banner.one' : 'bo.dep.refused.banner.many', {
            n: refused,
          })}
        >
          {say(refused === 1 ? 'bo.dep.refused.banner.text.one' : 'bo.dep.refused.banner.text')}
        </StatusBanner>
      )}
      {capReached && (
        <StatusBanner tone="info" wide locale={locale} title={say('bo.dep.cap.files.title')}>
          {say('bo.dep.cap.files.text')}
        </StatusBanner>
      )}
      {notice && (
        <StatusBanner tone="error" wide locale={locale} title={notice}>
          {null}
        </StatusBanner>
      )}
      <div className="bo-cols bo-cols--2 bo71-depot">
        <section className="iv-box" aria-labelledby="bo71d-zone">
          <div className="iv-box__head bo71-wide">
            <h2 className="iv-box__title" id="bo71d-zone">
              {say('bo.dep.drop.title')}
            </h2>
          </div>
          <FileDrop
            title={say(phone ? 'bo.dep.drop.choose' : 'bo.dep.drop.zone')}
            overTitle={say('bo.dep.drop.over')}
            hint={say(phone ? 'bo.dep.drop.hint.short' : 'bo.dep.drop.hint')}
            chooseLabel={say('bo.dep.drop.choose')}
            multiple
            onFiles={(files) => void drop(files)}
            locale={locale}
          />
          <p className="iv-note bo71-wide">
            <Icon name="info" />
            <span>{say('bo.dep.drop.note')}</span>
          </p>
        </section>
        <section className="iv-box" aria-labelledby="bo71d-liste">
          <div className="iv-box__head">
            <h2 className="iv-box__title" id="bo71d-liste">
              {filesSaid(total + refused, say)}
            </h2>
            <span className="iv-muted">{counts}</span>
          </div>
          {total + refused === 0 ? (
            <p className="bo-sub">{say('bo.dep.list.empty')}</p>
          ) : (
            <ul className="iv-uploads" aria-label={say('bo.dep.list.label', { note })}>
              {fromCore.map((f) => (
                <li key={f.id} className="iv-upload iv-upload--done">
                  <Icon name="document" />
                  <span className="iv-upload__name" title={f.fileName}>
                    <Breakable name={f.fileName} />
                  </span>
                  <span className="iv-upload__state">
                    <Icon name="check-circle" />
                    {say('bo.dep.sent', { pages: pagesSaid(f.pageCount, say) })}
                  </span>
                </li>
              ))}
              {live
                .filter((l) => !(l.state === 'sent' && fromCore.some((f) => f.id === l.fileId)))
                .map((l) => (
                  <UploadLine key={l.key} local={l} retry={(x) => void retry(x)} say={say} />
                ))}
              {cut.map((f) => (
                <li key={f.id} className="iv-upload iv-upload--error">
                  <Icon name="document" />
                  <span className="iv-upload__name" title={f.fileName}>
                    <Breakable name={f.fileName} />
                  </span>
                  <span className="iv-upload__state bo71-refused">
                    <Icon name="error" />
                    {say('bo.dep.cut')}
                  </span>
                  <button
                    type="button"
                    className="iv-button iv-button--tertiary iv-button--sm"
                    onClick={async () => {
                      if (await remove(f.id)) router.refresh()
                    }}
                  >
                    {say('bo.dep.remove')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <div className="bo-head bo71-foot">
        <p className="bo-sub">{say(failed > 0 ? 'bo.dep.failed.wait' : 'bo.dep.exit')}</p>
        <div className="bo-actions">{phone ? [...actions].reverse() : actions}</div>
      </div>
      {!ready && failed === 0 && (
        <p className="bo-sub bo71-why" id="bo71d-pourquoi">
          {say('bo.dep.to_assign.why')}
        </p>
      )}
    </>
  )
}

function UploadLine({ local, retry, say }: { local: Local; retry: (l: Local) => void; say: Say }) {
  const name = (
    <span className="iv-upload__name" title={local.name}>
      <Breakable name={local.name} />
    </span>
  )
  if (local.state === 'sending')
    return (
      <li className="iv-upload">
        <Icon name="document" />
        {name}
        <span className="iv-upload__state">{say('bo.dep.sending', { pct: local.pct })}</span>
        <span
          className="iv-upload__bar"
          role="progressbar"
          aria-label={say('bo.dep.sending.label', { name: local.name })}
          aria-valuenow={local.pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span style={{ width: `${local.pct}%` }} />
        </span>
      </li>
    )
  if (local.state === 'waiting' || local.state === 'sent')
    return (
      <li className="iv-upload iv-upload--waiting">
        <Icon name="document" />
        {name}
        <span className="iv-upload__state">
          {say(local.state === 'sent' ? 'bo.dep.checking' : 'bo.dep.waiting')}
        </span>
      </li>
    )
  return (
    <li className="iv-upload iv-upload--error">
      <Icon name="document" />
      {name}
      <span className="iv-upload__state bo71-refused">
        <Icon name="error" />
        {local.state === 'failed'
          ? say('bo.dep.failed')
          : say(`bo.dep.refused.${local.reason ?? 'content'}`, { size: local.size }) ||
            say('bo.dep.refused.content')}
      </span>
      {local.state === 'failed' && (
        <span className="bo71-retry">
          <button
            type="button"
            className="iv-button iv-button--tertiary iv-button--sm"
            onClick={() => retry(local)}
          >
            {say('bo.dep.retry')}
          </button>
        </span>
      )}
    </li>
  )
}

// ---------------------------------------------------------------------------------------------
// Step 2, « Affecter »

type Line = {
  file: DepositFile
  /** The reading failed on every file: one error atop, none on the lines (v202 state 5). */
  down: boolean
  reading: boolean
  editing: boolean
  refusal: Record<string, string> | null
  /** The day's readings spent: an unread file says so and is assigned by hand (state 6). */
  capped: boolean
}

type LineActions = {
  onAccept: (fields: DepositFields) => void
  onEdit: () => void
  onCancelEdit: () => void
  onRemove: () => void
  onRetry: () => void
}

function AssignStep({
  deposit,
  funds,
  holders,
  say,
  w,
  locale,
}: {
  deposit: Deposit
  funds: FundChoice[]
  holders: HolderChoice[]
  say: Say
  w: ReturnType<typeof formatsOf>
  locale: Locale
}) {
  const router = useRouter()
  const phone = usePhone()
  const files = kept(deposit)
  const [reading, setReading] = useState<Set<string>>(new Set())
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<string | null>(null)
  const [refusals, setRefusals] = useState<Record<string, Record<string, string>>>({})
  const [notice, setNotice] = useState<string | null>(null)
  const [capped, setCapped] = useState(deposit.capped?.readings === true)
  const started = useRef(false)

  const names: Names = useMemo(() => namesOf(funds, holders), [funds, holders])

  const readAll = async (ids: string[]) => {
    if (ids.length === 0) return
    const queue = [...ids]
    setReading((all) => new Set([...all, ...queue]))
    const worker = async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        const answer = await readFile(deposit.id, id).catch(() => ({ error: 'unavailable' }))
        if ('error' in answer && answer.error === 'daily_cap') setCapped(true)
        setReading((all) => {
          const next = new Set(all)
          next.delete(id as string)
          return next
        })
      }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, worker))
    router.refresh()
  }

  // The files sent and not read yet are read on arrival, a few at a time (« Lecture en cours »).
  useEffect(() => {
    if (started.current) return
    started.current = true
    void readAll(files.filter((f) => f.state === 'sent').map((f) => f.id))
  })

  const accept = async (entries: { id: string; fields: DepositFields }[]) => {
    if (entries.length === 0) return
    const answer = await acceptFiles(deposit.id, entries)
    if ('error' in answer) return setNotice(say('bo.dep.error.failed'))
    setRefusals((all) => {
      const next = { ...all }
      for (const id of answer.accepted) delete next[id]
      return { ...next, ...answer.refused }
    })
    if (answer.accepted.includes(editing ?? '')) setEditing(null)
    setPicked(new Set())
    router.refresh()
  }
  const change = async (id: string, what: 'remove' | 'reopen') => {
    const answer = await changeFile(deposit.id, id, what)
    if ('error' in answer) return setNotice(say('bo.dep.error.failed'))
    if (what === 'reopen') setEditing(id)
    router.refresh()
  }

  const selectable = files.filter((f) => !f.accepted && hasTarget(fieldsOf(f.proposal, say)))
  const entryOf = (f: DepositFile) => ({
    id: f.id,
    fields: fieldsOf(f.proposal, say) as DepositFields,
  })
  const pickedEntries = selectable.filter((f) => picked.has(f.id)).map(entryOf)
  const clear = files.filter((f) => !f.accepted && isClear(f, say))
  const waiting = files.filter((f) => !f.accepted).length
  const unread = files.filter((f) => f.state === 'unread' && !reading.has(f.id))
  const read = files.filter((f) => f.proposal !== null).length
  // State 5: no file has a proposal and the readings were not capped: the engine is down.
  const down = !capped && reading.size === 0 && unread.length > 0 && read === 0
  const checking = toCheck(files, say).length
  const caption = down
    ? say('bo.dep.assign.caption.none', { files: filesSaid(files.length, say) })
    : capped && unread.length > 0
      ? say('bo.dep.assign.caption.capped', {
          files: filesSaid(files.length, say),
          read: say(read <= 1 ? 'bo.dep.read.count.one' : 'bo.dep.read.count', { n: read }),
          unread: say(unread.length <= 1 ? 'bo.dep.unread.count.one' : 'bo.dep.unread.count', {
            n: unread.length,
          }),
        })
      : say('bo.dep.assign.caption.text', { files: filesSaid(files.length, say) })

  const lineOf = (f: DepositFile): Line => ({
    file: f,
    down,
    reading: reading.has(f.id),
    editing: editing === f.id,
    refusal: refusals[f.id] ?? null,
    capped,
  })
  const actionsOf = (f: DepositFile): LineActions => ({
    onAccept: (fields) => void accept([{ id: f.id, fields }]),
    onEdit: () => (f.accepted ? void change(f.id, 'reopen') : setEditing(f.id)),
    onCancelEdit: () => setEditing(null),
    onRemove: () => void change(f.id, 'remove'),
    onRetry: () => void readAll([f.id]),
  })
  const why =
    waiting > 0 ? (
      <p className="iv-note bo71-reason" id="bo71-raison">
        <Icon name="info" />
        <span>
          {say(waiting === 1 ? 'bo.dep.continue.why.one' : 'bo.dep.continue.why.many', {
            n: waiting,
          })}
        </span>
      </p>
    ) : null
  const go = allAccepted(files) ? (
    <Link className="iv-button iv-button--primary" href="/documents/depot?etape=3">
      {say('bo.dep.continue')}
    </Link>
  ) : (
    <button
      type="button"
      className="iv-button iv-button--primary"
      aria-disabled="true"
      aria-describedby="bo71-raison"
    >
      {say('bo.dep.continue')}
    </button>
  )

  const banners = (
    <>
      {notice && (
        <StatusBanner tone="warning" wide title={notice} locale={locale}>
          {null}
        </StatusBanner>
      )}
      {down && (
        <StatusBanner
          tone="error"
          wide
          role="alert"
          locale={locale}
          title={say('bo.dep.read.down.title')}
          actions={
            <button
              type="button"
              className="iv-button iv-button--secondary iv-button--sm"
              onClick={() => void readAll(unread.map((f) => f.id))}
            >
              {say(unread.length === 1 ? 'bo.dep.reread.all.one' : 'bo.dep.reread.all', {
                n: unread.length,
              })}
            </button>
          }
        >
          {say('bo.dep.read.down.text')}
        </StatusBanner>
      )}
      {capped && unread.length > 0 && (
        <StatusBanner tone="info" wide locale={locale} title={say('bo.dep.read.cap.title')}>
          {unread.length === 1
            ? say('bo.dep.read.cap.one')
            : say('bo.dep.read.cap', { n: unread.length })}
        </StatusBanner>
      )}
    </>
  )

  if (phone)
    return (
      <div className="bo-stack">
        <p className="iv-note">
          <AiTag locale={locale} />
          <span>{say('bo.dep.assign.lede.short')}</span>
        </p>
        {banners}
        <div className="bo-head bo71-headrow">
          <h2 className="iv-t-title-3">{filesSaid(files.length, say)}</h2>
          {checking > 0 && (
            <span className="iv-muted">{say('bo.dep.step.assign.check', { n: checking })}</span>
          )}
        </div>
        <ul className="bo-flist" aria-label={say('bo.dep.assign.caption')}>
          {files.map((f) => (
            <AssignCard
              key={f.id}
              line={lineOf(f)}
              act={actionsOf(f)}
              names={names}
              funds={funds}
              holders={holders}
              say={say}
              locale={locale}
            />
          ))}
        </ul>
        <div className="bo-actions bo71-column">
          {clear.length > 0 && !down && (
            <button
              type="button"
              className="iv-button iv-button--secondary"
              onClick={() => void accept(clear.map(entryOf))}
            >
              {say('bo.dep.accept.clear', { n: clear.length })}
            </button>
          )}
          {go}
          <Link className="iv-button iv-button--secondary" href="/documents/depot?etape=1">
            {say('bo.dep.back')}
          </Link>
          <CancelDeposit
            depositId={deposit.id}
            files={files.length}
            className="iv-button iv-button--tertiary"
            locale={locale}
          />
        </div>
        {waiting > 0 && (
          <p className="bo-sub" id="bo71-raison">
            {say(waiting === 1 ? 'bo.dep.continue.left.one' : 'bo.dep.continue.left.many', {
              n: waiting,
            })}
          </p>
        )}
      </div>
    )

  return (
    <div className="bo-stack bo-stack--lg">
      <div className="bo-head">
        <p className="iv-note bo71-ai">
          <AiTag locale={locale} />
          <span>{say('bo.dep.assign.lede')}</span>
        </p>
        {!down && (
          <div className="bo-actions">
            <button
              type="button"
              className="iv-button iv-button--secondary"
              disabled={pickedEntries.length === 0 || undefined}
              onClick={() => void accept(pickedEntries)}
            >
              {say('bo.dep.accept.selection', { n: pickedEntries.length })}
            </button>
          </div>
        )}
      </div>
      {banners}
      {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
      <div
        className="iv-datatable-wrap"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
        tabIndex={0}
        role="region"
        aria-labelledby="bo71-fichiers"
      >
        <table className="iv-datatable iv-datatable--dense bo71-table">
          <caption id="bo71-fichiers">
            {say('bo.dep.assign.caption')}
            <small>{caption}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col" className="bo71-c-pick">
                <span className="iv-sr">{say('bo.dep.col.pick')}</span>
              </th>
              <th scope="col" className="bo71-c-file">
                {say('bo.dep.col.file')}
              </th>
              <th scope="col">{say('bo.dep.col.proposal')}</th>
              <th scope="col" className="bo71-c-conf">
                {say('bo.dep.col.confidence')}
              </th>
              <th scope="col" className="bo71-c-actions">
                <span className="iv-sr">{say('bo.dep.col.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {files.map((f) => (
              <AssignRow
                key={f.id}
                line={lineOf(f)}
                act={actionsOf(f)}
                picked={picked.has(f.id)}
                pickable={selectable.includes(f)}
                names={names}
                funds={funds}
                holders={holders}
                say={say}
                locale={locale}
                onPick={(on) =>
                  setPicked((all) => {
                    const next = new Set(all)
                    if (on) next.add(f.id)
                    else next.delete(f.id)
                    return next
                  })
                }
              />
            ))}
          </tbody>
        </table>
      </div>
      <div className="iv-box__foot">
        <Link className="iv-button iv-button--secondary" href="/documents/depot?etape=1">
          {say('bo.dep.back')}
        </Link>
        {go}
        {why}
        <CancelDeposit
          depositId={deposit.id}
          files={files.length}
          className="iv-button iv-button--tertiary"
          locale={locale}
        />
      </div>
    </div>
  )
}

/**
 * The line's file: its name, then « 3 pages. Code ISIN lu : FR1V63091634 » (a class is proposed
 * only from an ISIN read, `core`'s `matchRead`) or a partial name.
 */
function fileSub(file: DepositFile, funds: FundChoice[], say: Say) {
  const classId = file.proposal?.shareClassId?.value
  const isin = classId ? funds.flatMap((f) => f.classes).find((c) => c.id === classId)?.isin : null
  return [
    pagesSaid(file.pageCount, say),
    file.proposal?.holderPartial && !file.proposal.holderId
      ? say('bo.dep.partial', { name: file.proposal.holderPartial })
      : '',
    isin ? say('bo.dep.isin', { isin }) : '',
  ]
    .filter(Boolean)
    .join(say('bo.dep.sub.sep'))
}

/** « 3e trimestre » with its ordinal raised, as the canvas writes it (« 3<sup>e</sup> »). */
function Ordinals({ text }: { text: string }) {
  const parts = text.split(/(?<=\b\d{1,2})(er|re|e)(?=\s)/)
  return (
    <>
      {parts.map((part, i) =>
        // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed string
        i % 2 === 1 ? <sup key={i}>{part}</sup> : <Fragment key={i}>{part}</Fragment>,
      )}
    </>
  )
}

/** What the « Proposition » cell says, but for the correction (D3 v145, v202 states 4 to 6). */
function ProposalCell({ line, names, say }: { line: Line; names: Names; say: Say }) {
  const { file, reading, refusal, capped, down } = line
  const shown = file.accepted ? (file.assignment as DepositFields) : fieldsOf(file.proposal, say)
  if (reading)
    return (
      <span className="iv-muted" role="status">
        {say('bo.dep.reading')}
      </span>
    )
  if (file.state === 'unread')
    return (
      <>
        <span className="iv-muted">{say('bo.dep.none')}</span>
        {capped ? (
          <span className="bo-sub">{say('bo.dep.unread.capped')}</span>
        ) : down ? null : (
          <span className="bo-sub bo71-refused">{say('bo.dep.unread.text')}</span>
        )}
      </>
    )
  if (shown && hasTarget(shown)) {
    const said = proposalSaid(shown, names, say)
    return (
      <>
        {said.main}
        <span className="bo-sub">
          <Ordinals text={said.sub} />
        </span>
        {refusal && <span className="iv-field__error">{say('bo.dep.refused.line')}</span>}
      </>
    )
  }
  return (
    <>
      <span className="iv-muted">{say('bo.dep.no_target')}</span>
      <span className="bo-sub">{say('bo.dep.no_target.text')}</span>
    </>
  )
}

function ConfidenceCell({ file, say }: { file: DepositFile; say: Say }) {
  if (file.accepted)
    return (
      <span className="iv-conf">
        <Icon name="check-circle" />
        {say(file.asProposed === false ? 'bo.dep.accepted.corrected' : 'bo.dep.accepted')}
      </span>
    )
  const conf = file.confidence ? confidenceSaid(file.confidence, say) : null
  if (!conf && file.state !== 'unread') return null
  return (
    <span className="iv-conf">
      <span className="iv-conf__bars" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <i key={n} className={conf && n <= conf.bars ? 'is-on' : undefined} />
        ))}
      </span>
      {conf ? conf.text : say('bo.dep.unread')}
    </span>
  )
}

function LineButtons({ line, act, say }: { line: Line; act: LineActions; say: Say }) {
  const { file, capped } = line
  const shown = file.accepted ? (file.assignment as DepositFields) : fieldsOf(file.proposal, say)
  const button = (variant: 'secondary' | 'tertiary', label: string, onClick: () => void) => (
    <button
      type="button"
      className={`iv-button iv-button--${variant} iv-button--sm`}
      onClick={onClick}
    >
      {say(label)}
    </button>
  )
  return (
    <span className="bo-row">
      {file.accepted ? (
        button('tertiary', 'bo.dep.correct', act.onEdit)
      ) : file.state === 'unread' && !capped ? (
        <>
          {button('secondary', 'bo.dep.reread', act.onRetry)}
          {button('tertiary', 'bo.dep.assign', act.onEdit)}
        </>
      ) : shown && hasTarget(shown) && file.state !== 'unread' ? (
        <>
          {button('secondary', 'bo.dep.accept', () => act.onAccept(shown))}
          {button('tertiary', 'bo.dep.correct', act.onEdit)}
        </>
      ) : (
        <>
          {button('secondary', 'bo.dep.assign', act.onEdit)}
          {button('tertiary', 'bo.dep.remove', act.onRemove)}
        </>
      )}
    </span>
  )
}

function AssignRow({
  line,
  act,
  picked,
  pickable,
  names,
  funds,
  holders,
  say,
  locale,
  onPick,
}: {
  line: Line
  act: LineActions
  picked: boolean
  pickable: boolean
  names: Names
  funds: FundChoice[]
  holders: HolderChoice[]
  say: Say
  locale: Locale
  onPick: (on: boolean) => void
}) {
  const { file, editing, reading } = line
  const sub = fileSub(file, funds, say)
  return (
    <tr aria-current={editing ? 'true' : undefined}>
      <td>
        <label className="iv-check">
          <input
            type="checkbox"
            checked={picked}
            disabled={!pickable || undefined}
            onChange={(e) => onPick(e.target.checked)}
          />
          <span className="iv-sr">{say('bo.dep.pick', { name: file.fileName })}</span>
        </label>
      </td>
      <td>
        <b className="bo71-name">
          <Breakable name={file.fileName} />
        </b>
        {sub && <span className="bo-sub">{sub}</span>}
      </td>
      <td>
        {editing ? (
          <Correction
            line={line}
            funds={funds}
            holders={holders}
            say={say}
            locale={locale}
            act={act}
          />
        ) : (
          <ProposalCell line={line} names={names} say={say} />
        )}
      </td>
      <td>
        <ConfidenceCell file={file} say={say} />
      </td>
      <td>{!editing && !reading && <LineButtons line={line} act={act} say={say} />}</td>
    </tr>
  )
}

/** A file at 390 px (D3 v202 `BO-71-affectation-390`): its card, proposal, confidence, actions. */
function AssignCard({
  line,
  act,
  names,
  funds,
  holders,
  say,
  locale,
}: {
  line: Line
  act: LineActions
  names: Names
  funds: FundChoice[]
  holders: HolderChoice[]
  say: Say
  locale: Locale
}) {
  const { file, editing, reading } = line
  const sub = fileSub(file, funds, say)
  return (
    <li aria-current={editing ? 'true' : undefined}>
      <b className="bo71-name">
        <Breakable name={file.fileName} />
      </b>
      {sub && <small>{sub}</small>}
      <dl className="bo-flist__kv bo71-kv">
        <div>
          <dt>{say('bo.dep.col.proposal')}</dt>
          <dd>
            {editing ? say('bo.dep.to_fix') : <ProposalCell line={line} names={names} say={say} />}
          </dd>
        </div>
      </dl>
      {editing && (
        <Correction
          line={line}
          funds={funds}
          holders={holders}
          say={say}
          locale={locale}
          act={act}
        />
      )}
      <small>
        <ConfidenceCell file={file} say={say} />
      </small>
      {!editing && !reading && <LineButtons line={line} act={act} say={say} />}
    </li>
  )
}

/**
 * A line corrected in place (`BO-71-affectation`, `scan_0412.pdf`; a generic one, v202
 * `BO-71-etats` 11): Classe, Catégorie, then a holder and a subscription, or a fund, a share
 * class (« Toutes les parts » first), the document's date and its language.
 */
function Correction({
  line,
  funds,
  holders,
  say,
  locale,
  act,
}: {
  line: Line
  funds: FundChoice[]
  holders: HolderChoice[]
  say: Say
  locale: Locale
  act: LineActions
}) {
  const { file, refusal } = line
  const start = file.accepted ? (file.assignment as DepositFields) : fieldsOf(file.proposal, say)
  const [klass, setKlass] = useState<'generic' | 'personal'>(
    start ? (classOf(start.category) ?? 'personal') : 'personal',
  )
  const [category, setCategory] = useState(start?.category ?? '')
  const [fundId, setFundId] = useState(start?.fundId ?? '')
  const [shareClassId, setShareClassId] = useState(start?.shareClassId ?? '')
  const [holderId, setHolderId] = useState(start?.holderId ?? '')
  const [subscriptionId, setSubscriptionId] = useState(start?.subscriptionId ?? '')
  const [period, setPeriod] = useState(
    start?.periodEnd ? periodLabel(start.category, start.periodEnd, say) : '',
  )
  const [language, setLanguage] = useState<'fr' | 'en'>(start?.language ?? 'fr')
  const [periodError, setPeriodError] = useState<string | undefined>()
  const id = `bo71-${file.id}`
  const fund = funds.find((f) => f.id === fundId)
  const holder = holders.find((h) => h.id === holderId)
  const categories = (klass === 'generic' ? GENERIC_CATEGORIES : PERSONAL_CATEGORIES).map((c) => ({
    value: c,
    label: say(`bo.lib.cat.${c}`),
  }))
  const complete = category !== '' && (klass === 'generic' ? fundId !== '' : holderId !== '')
  const errorOf = (field: string) =>
    refusal?.[field]
      ? say(`bo.lib.error.${field}.${refusal[field]}`) || say('bo.dep.refused.line')
      : undefined
  const submit = () => {
    const periodEnd = klass === 'generic' ? dayOfPeriod(period) : (start?.periodEnd ?? null)
    if (periodEnd === undefined) return setPeriodError(say('bo.lib.period.invalid'))
    setPeriodError(undefined)
    act.onAccept({
      category,
      title:
        start?.category === category && start.title ? start.title : say(`bo.lib.cat.${category}`),
      fundId: klass === 'generic' ? fundId || null : null,
      shareClassId: klass === 'generic' ? shareClassId || null : null,
      holderId: klass === 'personal' ? holderId || null : null,
      subscriptionId: klass === 'personal' ? subscriptionId || null : null,
      periodEnd,
      language,
    })
  }
  return (
    <div className="bo-stack bo71-correct">
      <Select
        id={`${id}-class`}
        label={say('bo.lib.f.class')}
        value={klass}
        options={[
          { value: 'personal', label: say('bo.lib.class.personal') },
          { value: 'generic', label: say('bo.lib.class.generic') },
        ]}
        onChange={(e) => {
          setKlass(e.target.value as 'generic' | 'personal')
          setCategory('')
        }}
        locale={locale}
      />
      <Select
        id={`${id}-category`}
        label={say('bo.lib.f.category')}
        value={category}
        placeholder={say('bo.lib.f.choose')}
        options={categories}
        onChange={(e) => setCategory(e.target.value)}
        error={errorOf('category')}
        locale={locale}
      />
      {klass === 'personal' ? (
        <>
          <Combobox
            id={`${id}-holder`}
            label={say('bo.dep.f.target')}
            entries={holders.map((h) => ({ value: h.id, label: h.name }))}
            value={holderId}
            onChange={(value) => {
              setHolderId(value ?? '')
              setSubscriptionId('')
            }}
            help={say('bo.dep.f.target.help')}
            error={errorOf('holderId')}
            locale={locale}
          />
          <Select
            id={`${id}-subscription`}
            label={say('bo.lib.f.subscription')}
            value={subscriptionId}
            disabled={!holder || undefined}
            options={[
              { value: '', label: say('bo.lib.f.subscription.none') },
              ...(holder?.subscriptions ?? []).map((s) => ({
                value: s.id,
                label: say('bo.lib.f.subscription.option', {
                  reference: s.reference,
                  fund: s.fund,
                  code: s.shareClass,
                }),
              })),
            ]}
            onChange={(e) => setSubscriptionId(e.target.value)}
            error={errorOf('subscriptionId')}
            locale={locale}
          />
        </>
      ) : (
        <>
          <Select
            id={`${id}-fund`}
            label={say('bo.lib.f.fund')}
            value={fundId}
            placeholder={say('bo.lib.f.choose')}
            options={funds.map((f) => ({ value: f.id, label: f.name }))}
            onChange={(e) => {
              setFundId(e.target.value)
              setShareClassId('')
            }}
            error={errorOf('fundId')}
            locale={locale}
          />
          <Select
            id={`${id}-share`}
            label={say('bo.lib.f.share')}
            value={shareClassId}
            disabled={!fund || undefined}
            options={[
              { value: '', label: say('bo.lib.all_classes') },
              ...(fund?.classes ?? []).map((c) => ({
                value: c.id,
                label: c.isin
                  ? say('bo.dep.share_isin', { code: c.code, isin: c.isin })
                  : say('bo.lib.share_class', { code: c.code }),
              })),
            ]}
            onChange={(e) => setShareClassId(e.target.value)}
            error={errorOf('shareClassId')}
            locale={locale}
          />
          <div className="iv-field bo-fill">
            <label className="iv-field__label" htmlFor={`${id}-date`}>
              {say('bo.dep.f.date')}
            </label>
            <div className="iv-input bo-w-sm">
              <input
                id={`${id}-date`}
                type="text"
                inputMode="numeric"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                aria-invalid={periodError ? true : undefined}
                aria-describedby={`${id}-date-help`}
              />
            </div>
            <span className="iv-field__help" id={`${id}-date-help`}>
              {periodError ?? say('bo.dep.f.date.help')}
            </span>
          </div>
          <Select
            id={`${id}-language`}
            label={say('bo.lib.f.language')}
            value={language}
            options={[
              { value: 'fr', label: say('bo.lib.lang.fr') },
              { value: 'en', label: say('bo.lib.lang.en') },
            ]}
            onChange={(e) => setLanguage(e.target.value as 'fr' | 'en')}
            locale={locale}
          />
        </>
      )}
      <span className="bo-row">
        <button
          type="button"
          className="iv-button iv-button--primary iv-button--sm"
          disabled={!complete || undefined}
          onClick={submit}
        >
          {say('bo.dep.accept')}
        </button>
        <button
          type="button"
          className="iv-button iv-button--tertiary iv-button--sm"
          onClick={act.onCancelEdit}
        >
          {say('bo.dep.cancel_edit')}
        </button>
      </span>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// Step 3, « Vérifier et publier »: its foot (the table is the server's)

export function PublishFoot({
  depositId,
  count,
  files,
  locale,
}: {
  depositId: string
  count: number
  /** The deposit's files, said by « Annuler le dépôt »'s confirmation. */
  files: number
  locale: Locale
}) {
  const say = useMemo(() => formatsOf(locale).say, [locale])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const publish = async () => {
    if (busy) return
    setBusy(true)
    setFailed(null)
    const answer = await publishDeposit(depositId).catch(() => ({ error: 'failed' }))
    if (answer && 'error' in answer) {
      setFailed(answer.error === 'refused' ? 'bo.dep.pub.refused' : 'bo.dep.error.failed')
      setBusy(false)
    }
  }
  return (
    <>
      {failed && (
        <StatusBanner tone="error" wide locale={locale}>
          {say(failed)}
        </StatusBanner>
      )}
      <div className="iv-box__foot bo71-publish-foot">
        {busy ? (
          <span className="iv-button iv-button--secondary" aria-disabled="true">
            {say('bo.dep.back')}
          </span>
        ) : (
          <Link className="iv-button iv-button--secondary" href="/documents/depot?etape=2">
            {say('bo.dep.back')}
          </Link>
        )}
        <button
          type="button"
          className="iv-button iv-button--primary"
          onClick={() => void publish()}
          aria-disabled={busy || undefined}
        >
          {busy ? (
            <>
              <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
              {say('bo.dep.pub.running')}
            </>
          ) : (
            say(count === 1 ? 'bo.dep.pub.go.one' : 'bo.dep.pub.go.many', { n: count })
          )}
        </button>
        <CancelDeposit
          depositId={depositId}
          files={files}
          disabled={busy}
          className="iv-button iv-button--tertiary bo71-cancel-end"
          locale={locale}
        />
      </div>
    </>
  )
}
