'use client'

import { sendToCore, type Uploaded } from '@1vest/portal/upload'
import {
  AiTag,
  DateField,
  Dialog,
  FileDrop,
  FileRow,
  Icon,
  KeyValue,
  Proposal,
  Select,
  StatusBanner,
  TextArea,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useRef, useState } from 'react'
import {
  type AttributionsView,
  dayBefore,
  firmsOpening,
  type InstructionProposal,
  quarterStart,
  shareOf,
  type ToAttribute,
  unitsOf,
} from '../../../../lib/attributions'
import { dayOfInput } from '../../../../lib/events'
import { typedDay } from '../../../../lib/paper'
import { changeFirmAction, prepareInstruction, readInstructionAction } from './actions'
import type { ChangeWords } from './words'

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))

/** A holding the dialog may move: one a firm carries, or a line of « À attribuer ». */
type Choice = {
  value: string
  holderId: string
  shareClassId: string
  className: string
  /** The firm it leaves; null for a transfer, which has none. */
  fromFirm: { id: string; name: string } | null
  operationId: string | null
  since: string
  label: string
}

const WITHOUT = 'none'
type Field = 'key' | 'holding' | 'firm' | 'effectiveOn' | 'reason'

const choiceValue = (x: ToAttribute) =>
  x.operationId ? `t.${x.operationId}` : `${x.holderId}.${x.class.shareClassId}.${x.firm?.id ?? ''}`

function choicesOf(view: AttributionsView, w: ChangeWords, locale: 'fr' | 'en'): Choice[] {
  const named = (c: ToAttribute['class']) =>
    fill(w.classLong, { fund: c.fundShortName, code: c.classCode })
  const label = (name: string, c: ToAttribute['class'], units: number) =>
    fill(w.holdingOption, {
      name,
      class: named(c),
      units: unitsOf(units, c.unitDecimals, locale),
    })
  return [
    ...view.holdings.map((h) => ({
      value: `${h.holderId}.${h.class.shareClassId}.${h.firm.id}`,
      holderId: h.holderId,
      shareClassId: h.class.shareClassId,
      className: named(h.class),
      fromFirm: h.firm,
      operationId: null,
      since: h.since,
      label: label(h.holderName, h.class, h.unitsScaled),
    })),
    ...view.toAttribute.map((x) => ({
      value: choiceValue(x),
      holderId: x.holderId,
      shareClassId: x.class.shareClassId,
      className: named(x.class),
      fromFirm: x.firm ? { id: x.firm.id, name: x.firm.name } : null,
      operationId: x.operationId,
      since: x.since,
      label: label(x.holderName, x.class, x.unitsScaled),
    })),
  ]
}

type Piece =
  | { phase: 'sending'; name: string; pct: number; stop: AbortController }
  | { phase: 'reading'; name: string; uploaded: Uploaded }
  | { phase: 'error'; name: string; message: string }
  | {
      phase: 'done'
      name: string
      uploaded: Uploaded
      read: InstructionProposal | null
      why: 'empty' | 'unavailable' | 'cap' | null
    }

/**
 * « Changer le cabinet d'une détention » (D3 v172 `BO-85-changement`), and « Attribuer » on a
 * line of « À attribuer » (v172 `BO-85-attribuer`: the same dialog, the holding fixed): the
 * client's written instruction first. Dropped, it goes from the browser to `core`'s signed URL;
 * the automatic reading fills the holding, the firm, the effective day and the reason, each
 * marked « IA » for the person to check; a field not read stays empty and says so (v172
 * `BO-85-etats` 4, 5). « Enregistrer » without the instruction says so under the drop zone and
 * goes there (state 8); a firm already the holding's, or one whose agreement does not open the
 * class, is said under the field (9, 10); a day in a quarter already issued, under the day (6).
 */
export function ChangeDialog({
  view,
  row,
  close,
  words: w,
  locale,
}: {
  view: AttributionsView
  row: ToAttribute | null
  close: string
  words: ChangeWords
  locale: 'fr' | 'en'
}) {
  const router = useRouter()
  const choices = choicesOf(view, w, locale)
  const [holding, setHolding] = useState(row ? choiceValue(row) : '')
  const [firm, setFirm] = useState('')
  const [effective, setEffective] = useState(w.proposed?.day ?? '')
  const [reason, setReason] = useState('')
  const [piece, setPiece] = useState<Piece | null>(null)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [refusal, setRefusal] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const dropZone = useRef<HTMLDivElement>(null)

  const chosen = choices.find((c) => c.value === holding) ?? null
  const effectiveOn = dayOfInput(effective)
  const read = piece?.phase === 'done' ? piece.read : null
  const page = read?.page ?? null
  const opening = chosen ? firmsOpening(view.firms, chosen.shareClassId, effectiveOn) : []
  // The current firm stays in the list, so that an instruction naming it reads its error (D3
  // v172 `BO-85-etats` 9); a firm read whose agreement does not open the class stays too, in
  // error, until another is chosen (10).
  const readFirm = read?.firmId ? view.firms.find((f) => f.id === read.firmId) : undefined
  const listed = [
    ...opening,
    ...(chosen?.fromFirm && !opening.some((f) => f.id === chosen.fromFirm?.id)
      ? [chosen.fromFirm]
      : []),
    ...(readFirm &&
    !opening.some((f) => f.id === readFirm.id) &&
    readFirm.id !== chosen?.fromFirm?.id
      ? [readFirm]
      : []),
  ]
  const firmOptions = [
    ...listed.map((f) => ({ value: f.id, label: f.name })),
    // A transfer is given to a firm; « Sans cabinet » on it is the row's own action.
    ...(chosen && !chosen.operationId && chosen.fromFirm
      ? [{ value: WITHOUT, label: w.firmNone }]
      : []),
  ]
  const firmName = firmOptions.find((f) => f.value === firm)?.label ?? ''
  const firmProblem =
    chosen && firm && firm === chosen.fromFirm?.id
      ? fill(w.firmSame, { firm: firmName, date: typedDay(chosen.since) })
      : chosen && firm && firm !== WITHOUT && !opening.some((f) => f.id === firm)
        ? fill(w.firmNotOpen, { firm: firmName, class: chosen.className })
        : null
  const back = () => router.push(close, { scroll: false })

  const drop = async (files: File[]) => {
    const file = files[0]
    if (!file) return
    const stop = new AbortController()
    sent.current = null
    setRefusal(null)
    setErrors((e) => ({ ...e, key: undefined }))
    setPiece({ phase: 'sending', name: file.name, pct: 0, stop })
    const uploaded = await sendToCore(file, null, prepareInstruction, sent, {
      progress: (pct) =>
        setPiece((p) => (p?.phase === 'sending' && p.stop === stop ? { ...p, pct } : p)),
      signal: stop.signal,
    })
    if ('error' in uploaded) {
      if (uploaded.error === 'cancelled') return setPiece(null)
      const message =
        uploaded.error === 'daily_cap' ? w.cap : uploaded.error === 'content' ? w.content : w.failed
      return setPiece({ phase: 'error', name: file.name, message })
    }
    setPiece({ phase: 'reading', name: file.name, uploaded })
    const answer = await readInstructionAction(uploaded).catch(() => null)
    if (!answer || 'error' in answer) {
      if (answer?.error === 'content')
        return setPiece({ phase: 'error', name: file.name, message: w.content })
      return setPiece({
        phase: 'done',
        name: file.name,
        uploaded,
        read: null,
        why: answer?.error === 'daily_cap' ? 'cap' : 'unavailable',
      })
    }
    setPiece({
      phase: 'done',
      name: file.name,
      uploaded,
      read: answer,
      why: answer.filled === 0 ? 'empty' : null,
    })
    // What was read fills the fields; the holding « Attribuer » fixed stays.
    const h = answer.holding
    if (h && !row) {
      const match = choices.find(
        (c) =>
          c.holderId === h.holderId &&
          c.shareClassId === h.shareClassId &&
          (c.fromFirm?.id ?? null) === h.firmId,
      )
      if (match) setHolding(match.value)
    }
    if (answer.firmId) setFirm(answer.firmId)
    if (answer.effectiveOn) setEffective(typedDay(answer.effectiveOn))
    if (answer.reason) setReason(answer.reason)
  }

  const removed = () => {
    sent.current = null
    setPiece(null)
  }

  const uploaded = piece?.phase === 'done' ? piece.uploaded : null
  const submit = async () => {
    if (busy) return
    const missing: Partial<Record<Field, string>> = {}
    if (!uploaded) missing.key = w.instructionMissing
    if (!chosen) missing.holding = w.holdingMissing
    if (!firm) missing.firm = w.firmMissing
    if (!effectiveOn) missing.effectiveOn = w.effectiveMissing
    if (!reason.trim()) missing.reason = w.reasonMissing
    setErrors(missing)
    setRefusal(null)
    if (missing.key) {
      // D3 v172 `BO-85-etats` 8: the error under the drop zone, and the focus goes there.
      dropZone.current?.querySelector<HTMLElement>('[tabindex], button, input')?.focus()
      return
    }
    if (Object.keys(missing).length > 0 || firmProblem || !uploaded || !chosen) return
    setBusy(true)
    const answer = await changeFirmAction({
      holderId: chosen.holderId,
      shareClassId: chosen.shareClassId,
      fromFirmId: chosen.fromFirm?.id ?? null,
      operationId: chosen.operationId,
      firmId: firm === WITHOUT ? null : firm,
      effectiveOn: effective,
      reason: reason.trim(),
      key: uploaded.key,
      mimeType: uploaded.mimeType,
      title: uploaded.title,
      instructionOn: read?.signedOn ?? null,
    }).catch(() => ({ error: w.failed, field: null }))
    // A redirect leaves the dialog; a refusal comes back to its field, or above the form.
    if (answer && 'error' in answer) {
      const field = answer.field as Field | null
      if (field && ['key', 'firm', 'effectiveOn', 'reason'].includes(field))
        setErrors({ [field]: answer.error })
      else setRefusal(answer.error)
    }
    setBusy(false)
  }

  const ai = (said: string): ReactNode => (
    <>
      <AiTag locale={locale} /> {said}
    </>
  )
  const onPage = (withPage: string, noPage: string) => (page ? fill(withPage, { page }) : noPage)
  // What the reading counts: the holding, firm and day of a change (D3 v145 `BO-85-changement`),
  // the firm and reason of an attribution, whose holding is fixed (v172 `BO-85-attribuer`).
  const counted: ('holding' | 'firm' | 'effective' | 'reason')[] = row
    ? ['firm', 'reason']
    : ['holding', 'firm', 'effective']
  const got = read
    ? counted.filter((f) =>
        f === 'holding'
          ? read.holding !== null
          : f === 'firm'
            ? read.firmId !== null
            : f === 'effective'
              ? read.effectiveOn !== null
              : read.reason !== null,
      )
    : []
  const list = new Intl.ListFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { type: 'conjunction' })
  const named = (fields: typeof counted, capital = true) => {
    const said = list.format(fields.map((f) => w.read.names[f]))
    return capital ? said.charAt(0).toUpperCase() + said.slice(1) : said
  }
  const readOn = (fields: typeof counted) =>
    fill(
      fields.length === 1
        ? page
          ? w.read.someOne
          : w.read.someOneNoPage
        : page
          ? w.read.some
          : w.read.someNoPage,
      { fields: named(fields, fields.length > 1), page: page ?? '' },
    )
  const lost = counted.filter((f) => !got.includes(f))
  const summary = !read
    ? ''
    : lost.length === 0
      ? row
        ? readOn(got)
        : onPage(w.read.every, w.read.everyNoPage)
      : `${readOn(got)} ${fill(lost.length === 1 ? w.read.missing.one : w.read.missing.many, {
          fields: named(lost, false),
        })}`

  const readHolding =
    read?.holding && chosen && chosen.holderId === read.holding.holderId
      ? onPage(w.holdingRead, w.holdingReadNoPage)
      : null
  const current = chosen?.fromFirm
    ? fill(w.holdingCurrent, { firm: chosen.fromFirm.name, date: typedDay(chosen.since) })
    : chosen
      ? w.holdingNone
      : ''
  const share = effectiveOn ? shareOf(effectiveOn) : null
  const shared =
    share &&
    chosen?.fromFirm &&
    firm &&
    firm !== WITHOUT &&
    !firmProblem &&
    share.before > 0 &&
    !row
      ? share.before === share.after
        ? fill(w.shareSame, { days: share.before })
        : fill(w.shareTwo, {
            before: share.before,
            from: chosen.fromFirm.name,
            after: share.after,
            to: firmName,
          })
      : ''
  const effectiveHelp =
    read?.effectiveOn && effectiveOn === read.effectiveOn
      ? ai(`${onPage(w.effectiveRead, w.effectiveReadNoPage)} ${shared}`.trim())
      : read && !row && !read.effectiveOn && !effective
        ? w.effectiveNotRead
        : w.proposed && effective === w.proposed.day
          ? w.proposed.help
          : shared || undefined
  // « Attribuer » a transfer: the days before the effective day stay without a firm (v172).
  const note =
    row && w.noteFrom && effectiveOn && firm && firm !== WITHOUT && !firmProblem
      ? effectiveOn > row.since
        ? fill(w.noteGap, {
            from: typedDay(row.since),
            to: typedDay(dayBefore(effectiveOn)),
            quarter: w.quarters[quarterStart(effectiveOn)] ?? '',
            firm: firmName,
            date: typedDay(effectiveOn),
          })
        : fill(w.noteFrom, {
            quarter: w.quarters[quarterStart(effectiveOn)] ?? '',
            firm: firmName,
            date: typedDay(effectiveOn),
          })
      : w.note

  return (
    <Dialog
      open
      onClose={back}
      title={w.title}
      wide
      stack
      locale={locale}
      actions={
        <>
          <button type="button" className="iv-button iv-button--tertiary" onClick={back}>
            {w.close}
          </button>
          <button
            type="button"
            className="iv-button iv-button--primary"
            aria-disabled={
              busy || piece?.phase === 'sending' || piece?.phase === 'reading' || undefined
            }
            aria-busy={busy || undefined}
            onClick={() => {
              if (piece?.phase === 'sending' || piece?.phase === 'reading') return
              void submit()
            }}
          >
            {w.submit}
          </button>
        </>
      }
    >
      {refusal && (
        <StatusBanner tone="error" locale={locale}>
          {refusal}
        </StatusBanner>
      )}
      {w.fixed && (
        <KeyValue
          items={[
            { label: w.fixed.holding, value: w.fixed.holdingValue },
            {
              label: w.fixed.origin,
              value: w.fixed.originSub ? (
                <>
                  {w.fixed.originValue}
                  <span className="bo-sub">{w.fixed.originSub}</span>
                </>
              ) : (
                w.fixed.originValue
              ),
            },
          ]}
        />
      )}
      <div ref={dropZone} className={errors.key ? 'iv-field iv-field--error' : undefined}>
        <span className="iv-field__label">{w.instruction}</span>
        {piece === null ? (
          <FileDrop
            title={w.drop}
            overTitle={w.over}
            hint={w.hint}
            accept="application/pdf,image/jpeg,image/png"
            maxBytes={20 * 1024 * 1024}
            onFiles={(files) => void drop(files)}
            locale={locale}
          />
        ) : piece.phase === 'sending' ? (
          <FileRow
            name={piece.name}
            state="sending"
            progress={piece.pct}
            onCancel={() => piece.stop.abort()}
            locale={locale}
          />
        ) : piece.phase === 'reading' ? (
          <FileRow name={piece.name} state="reading" locale={locale} />
        ) : piece.phase === 'error' ? (
          <FileRow
            name={piece.name}
            state="error"
            message={piece.message}
            onReplace={removed}
            locale={locale}
          />
        ) : (
          <div className="iv-docrow">
            <span className="iv-docrow__icon">
              <Icon name="document" />
            </span>
            <span className="iv-docrow__text">
              <span className="iv-docrow__title">{piece.name}</span>
              <span className="iv-docrow__meta">{w.dropped}</span>
            </span>
            <button
              type="button"
              className="iv-button iv-button--tertiary iv-button--sm"
              onClick={removed}
            >
              {w.remove}
            </button>
          </div>
        )}
        {errors.key ? (
          <span className="iv-field__error" role="alert">
            {errors.key}
          </span>
        ) : (
          <span className="iv-field__help">{w.instructionHelp}</span>
        )}
      </div>
      {piece?.phase === 'done' &&
        (read && piece.why === null ? (
          <Proposal
            title={
              lost.length === 0
                ? fill(got.length === 1 ? w.read.all.one : w.read.all.many, { n: got.length })
                : fill(w.read.part, { n: got.length, total: counted.length })
            }
            source={w.read.src}
            locale={locale}
          >
            {summary}
            {read.signedOn && ` ${fill(w.read.signed, { date: typedDay(read.signedOn) })}`}
          </Proposal>
        ) : (
          <div className="iv-banner iv-banner--warning" role="status">
            <Icon name="warning" />
            <div className="iv-banner__body">
              <b>
                {piece.why === 'empty'
                  ? w.notRead.title
                  : piece.why === 'cap'
                    ? w.readCap.title
                    : w.unavailable.title}
              </b>
              {piece.why === 'empty'
                ? w.notRead.text
                : piece.why === 'cap'
                  ? w.readCap.text
                  : w.unavailable.text}
            </div>
          </div>
        ))}
      {!row && (
        <Select
          label={w.holding}
          name="holding"
          placeholder={w.holdingChoose}
          value={holding}
          onChange={(event) => {
            setHolding(event.target.value)
            setFirm('')
            setErrors((e) => ({ ...e, holding: undefined }))
          }}
          options={choices.map((c) => ({ value: c.value, label: c.label }))}
          help={readHolding ? ai(`${readHolding} ${current}`) : current || undefined}
          error={errors.holding}
          locale={locale}
        />
      )}
      <Select
        label={w.firm}
        name="firm"
        placeholder={w.firmChoose}
        value={firmOptions.some((f) => f.value === firm) ? firm : ''}
        onChange={(event) => {
          setFirm(event.target.value)
          setErrors((e) => ({ ...e, firm: undefined }))
        }}
        options={firmOptions}
        help={
          read?.firmId && read.firmId === firm
            ? ai(`${onPage(w.firmRead, w.firmReadNoPage)} ${w.firmHelp}`)
            : w.firmHelp
        }
        error={firmProblem ?? errors.firm}
        locale={locale}
      />
      <DateField
        label={w.effective}
        name="effectiveOn"
        value={effective}
        onChange={(event) => {
          setEffective(event.target.value)
          setErrors((e) => ({ ...e, effectiveOn: undefined }))
        }}
        autoComplete="off"
        help={effectiveHelp}
        error={errors.effectiveOn}
        locale={locale}
      />
      <TextArea
        label={w.reason}
        name="reason"
        value={reason}
        onChange={(value) => {
          setReason(value)
          setErrors((e) => ({ ...e, reason: undefined }))
        }}
        rows={2}
        maxLength={300}
        help={read?.reason && reason === read.reason ? ai(w.reasonRead) : w.reasonHelp}
        error={errors.reason}
        locale={locale}
      />
      <p className="iv-note">
        <Icon name="info" />
        <span>{note}</span>
      </p>
    </Dialog>
  )
}
