'use client'

import type { Locale } from '@1vest/i18n'
import { sendToCore, type Uploaded } from '@1vest/portal/upload'
import { AiTag, DateField, FileDrop, Icon, Proposal, SidePanel, StatusBanner } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import {
  type AgreementDraft,
  type AgreementProposal,
  afterReading,
  bpOf,
  changeSaid,
  dayBefore,
  type FieldName,
  fieldKey,
  fieldOf,
  fieldsOf,
  filledOf,
  filledTitle,
  keyOf,
  megabytes,
  type RateField,
  rateProblem,
  readChangesOf,
  readOf,
  refusalText,
  type TypedRate,
  type TypedTerms,
  termsEntry,
  typedRates,
  typedTerms,
  wherePhrase,
} from '../../../../../lib/agreement-version'
import { dayOfInput } from '../../../../../lib/events'
import { formatsOf } from '../../../../../lib/formats'
import { typedDay } from '../../../../../lib/paper'
import type { Words } from '../../../../../lib/say'
import { prepareAgreement, readAgreementAction, saveVersionAction } from './actions'
import { AddPart, inputId, Rates, type Source, Terms, termId, useNarrow } from './version-parts'

const MAX_BYTES = 20 * 1024 * 1024

type Piece =
  | { phase: 'sending'; name: string; size: number; pct: number; stop: AbortController }
  | { phase: 'reading'; name: string; file: File; uploaded: Uploaded }
  | { phase: 'refused'; name: string; message: string }
  | {
      phase: 'done'
      name: string
      file: File
      uploaded: Uploaded
      read: AgreementProposal | null
      why: 'empty' | 'unavailable' | 'cap' | null
      /** The file's pages, read or counted by `core` (« PDF, 6 pages », D3 v187, states 3, 12). */
      pages: number | null
    }

/** A PDF whose bytes name an encryption dictionary does not open without its password. */
async function locked(file: File) {
  try {
    const text = new TextDecoder('latin1').decode(await file.arrayBuffer())
    return /\/Encrypt\b/.test(text)
  } catch {
    return false
  }
}

/** The id each field's error in the summary leads to (D3 v187, state 5). */
function anchorOf(key: string) {
  if (key === 'key') return 'bo51v-file'
  if (key === 'signedOn') return 'bo51v-signed'
  if (key === 'startsOn') return 'bo51v-starts'
  if (key === 'parts') return 'bo51v-parts'
  if (key === 'terms.minimumAmount') return termId('minimum')
  if (key.startsWith('terms.')) return termId(key.slice(6) as 'model' | 'frequency' | 'invoicing')
  const [id, field] = key.split('.')
  return field ? inputId(id as string, field as RateField) : `bo51v-class-${id}`
}

/**
 * BO-51 « Nouvelle version de la convention » (D3 v176 `BO-51-nouvelle-version`; its states,
 * D3 v187 `BO-51-nouvelle-version-etats`, and its sheet under 600 px, `-390`) and « Première
 * convention » (D3 v187 `BO-51-premiere-convention`). The signed agreement is dropped first;
 * sent from the browser to `core`'s signed URL, it is read, and the reading fills the day it was
 * signed, the day it takes effect, a first agreement's terms and classes, and the rates of its
 * annex, each marked « IA » for the person to check; it never replaces a value typed by hand,
 * it says what it read under it. What the reading changes is computed against the version
 * followed, from the values read. A rate is checked against its maximum as the person leaves its field; `core` refuses one
 * above it. « Enregistrer » stays active: what is missing is said on the click, in a summary
 * that leads to each field, and under each field.
 */
export function VersionPanel({
  firmId,
  firmName,
  draft,
  close,
  locale,
}: {
  firmId: string
  firmName: string
  /** Null: `core` did not serve the version to follow; the panel says so. */
  draft: AgreementDraft | null
  close: string
  locale: Locale
}) {
  const router = useRouter()
  const w: Words = { ...formatsOf(locale), me: null }
  const { say } = w
  const narrow = useNarrow()
  const classes = draft?.classes ?? []
  const follows = draft?.follows ?? null
  const first = draft !== null && follows === null
  const version = draft?.version ?? 0
  const [piece, setPiece] = useState<Piece | null>(null)
  const [signed, setSigned] = useState('')
  const [starts, setStarts] = useState('')
  const [rates, setRates] = useState<TypedRate[]>(() => typedRates(classes, locale))
  // A first agreement lists the classes it opens: those read, and those added by hand.
  const [listed, setListed] = useState<string[]>([])
  const [terms, setTerms] = useState<TypedTerms>(() => typedTerms(null, locale))
  // What the person typed or chose by hand: the reading leaves it as it is.
  const [hand, setHand] = useState<Set<string>>(() => new Set())
  const handNow = useRef(hand)
  handNow.current = hand
  const [editing, setEditing] = useState<string | null>(null)
  const [left, setLeft] = useState<Set<string>>(() => new Set())
  const [submitted, setSubmitted] = useState(false)
  const [served, setServed] = useState<Record<string, string>>({})
  const [refusal, setRefusal] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const summary = useRef<HTMLDivElement>(null)
  const back = () => router.push(close, { scroll: false })

  const read = piece?.phase === 'done' ? piece.read : null
  const uploaded = piece?.phase === 'done' ? piece.uploaded : null
  const pending = piece?.phase === 'sending' || piece?.phase === 'reading'
  const signedOn = dayOfInput(signed)
  const startsOn = dayOfInput(starts)
  const shown = first ? classes.filter((c) => listed.includes(c.shareClassId)) : classes
  // The reading's box says what it read (state 6), never what was typed over it.
  const changes = first || !read ? [] : readChangesOf(classes, read.rates)

  // « Voir »: the file dropped, opened from the browser, before `core` files it.
  const viewed = piece?.phase === 'done' ? piece.file : null
  const viewUrl = useMemo(
    () =>
      viewed && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(viewed) : null,
    [viewed],
  )
  useEffect(() => () => void (viewUrl && URL.revokeObjectURL(viewUrl)), [viewUrl])

  const touch = (key: string) => {
    setHand((h) => new Set(h).add(key))
    setServed((s) => {
      if (!(key in s)) return s
      const next = { ...s }
      delete next[key]
      return next
    })
  }

  /** What the reading gave, in the fields the person has not typed. */
  const apply = (answer: AgreementProposal) => {
    const now = handNow.current
    if (answer.signedOn && !now.has('signedOn')) setSigned(typedDay(answer.signedOn))
    if (answer.startsOn && !now.has('startsOn')) setStarts(typedDay(answer.startsOn))
    if (first) {
      const ids = answer.rates
        .map((r) => r.shareClassId)
        .filter((id) => classes.some((c) => c.shareClassId === id))
      setListed((l) => [...l, ...ids.filter((id) => !l.includes(id))])
      const given = typedTerms(answer.terms, locale)
      setTerms((t) => ({
        model: now.has('terms.model') || !given.model ? t.model : given.model,
        frequency: now.has('terms.frequency') || !given.frequency ? t.frequency : given.frequency,
        minimum: now.has('terms.minimum') || !given.minimum ? t.minimum : given.minimum,
        invoicing: now.has('terms.invoicing') || !given.invoicing ? t.invoicing : given.invoicing,
      }))
    }
    setRates((r) => afterReading(classes, r, now, answer, locale))
  }

  const drop = async (files: File[]) => {
    const file = files[0]
    if (!file) return
    sent.current = null
    setRefusal(null)
    setServed((s) => {
      const { key: _, ...rest } = s
      return rest
    })
    const pdf = file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name))
    if (!pdf)
      return setPiece({
        phase: 'refused',
        name: file.name,
        message: say('bo.firm.version.file.not_pdf'),
      })
    if (file.size > MAX_BYTES)
      return setPiece({
        phase: 'refused',
        name: file.name,
        message: say('bo.firm.version.file.too_big', { size: megabytes(file.size, w) }),
      })
    if (await locked(file))
      return setPiece({
        phase: 'refused',
        name: file.name,
        message: say('bo.firm.version.file.locked'),
      })
    const stop = new AbortController()
    setPiece({ phase: 'sending', name: file.name, size: file.size, pct: 0, stop })
    const sentNow = await sendToCore(file, firmId, prepareAgreement, sent, {
      progress: (n) =>
        setPiece((p) => (p?.phase === 'sending' && p.stop === stop ? { ...p, pct: n } : p)),
      signal: stop.signal,
    })
    if ('error' in sentNow) {
      if (sentNow.error === 'cancelled') return setPiece(null)
      const message = say(
        sentNow.error === 'daily_cap'
          ? 'bo.firm.version.file.cap'
          : sentNow.error === 'content'
            ? 'bo.firm.version.file.content'
            : 'bo.firm.version.file.failed',
      )
      return setPiece({ phase: 'refused', name: file.name, message })
    }
    setPiece({ phase: 'reading', name: file.name, file, uploaded: sentNow })
    const answer = await readAgreementAction(firmId, sentNow).catch(() => null)
    if (!answer || 'error' in answer) {
      if (answer?.error === 'content')
        return setPiece({
          phase: 'refused',
          name: file.name,
          message: say('bo.firm.version.file.content'),
        })
      return setPiece({
        phase: 'done',
        name: file.name,
        file,
        uploaded: sentNow,
        read: null,
        why: answer?.error === 'daily_cap' ? 'cap' : 'unavailable',
        pages: answer && 'pageCount' in answer ? (answer.pageCount ?? null) : null,
      })
    }
    const filled = filledOf(answer)
    const nothing = filled.dates + filled.terms + filled.parts + filled.rates === 0
    setPiece({
      phase: 'done',
      name: file.name,
      file,
      uploaded: sentNow,
      read: nothing ? null : answer,
      why: nothing ? 'empty' : null,
      pages: answer.pageCount,
    })
    if (!nothing) apply(answer)
  }

  // ---- What is wrong, said on « Enregistrer », and as a rate's field is left. ----
  const termsGiven = termsEntry(terms)
  const missing: Record<string, string> = {}
  if (!uploaded) missing.key = say('bo.firm.version.error.file_missing')
  if (!signedOn)
    missing.signedOn = say(
      signed.trim() ? 'bo.firm.version.error.not_a_day' : 'bo.firm.version.error.signed.required',
    )
  if (!startsOn)
    missing.startsOn = say(
      starts.trim() ? 'bo.firm.version.error.not_a_day' : 'bo.firm.version.error.starts.required',
    )
  if (first && 'fields' in termsGiven)
    for (const term of termsGiven.fields)
      missing[`terms.${term}`] = say(`bo.firm.version.error.terms.${term}`)
  if (first && shown.length === 0) missing.parts = say('bo.firm.version.error.parts')
  const rateMissing: Record<string, string> = {}
  for (const c of shown)
    for (const field of fieldsOf(c, first ? terms.model : null)) {
      const typed = rates.find((r) => r.shareClassId === c.shareClassId)?.[field] ?? ''
      const problem = rateProblem(c, field, typed, w)
      if (problem) rateMissing[fieldKey(c.shareClassId, field)] = problem
    }
  const errors: Record<string, string> = {}
  for (const [key, text] of Object.entries(missing)) if (submitted) errors[key] = text
  for (const [key, text] of Object.entries(rateMissing))
    if ((submitted || left.has(key)) && editing !== key) errors[key] = text
  for (const [key, text] of Object.entries(served)) errors[key] = text

  // The summary's order: the file, the days, the terms, the classes, each rate in the table's.
  const order = [
    'key',
    'signedOn',
    'startsOn',
    'terms.model',
    'terms.frequency',
    'terms.minimumAmount',
    'terms.invoicing',
    'parts',
    ...shown.flatMap((c) => [
      c.shareClassId,
      fieldKey(c.shareClassId, 'entry'),
      fieldKey(c.shareClassId, 'retro'),
    ]),
  ]
  // The summary lists the drawer's own checks; `core`'s refusals stay under their fields.
  const summarised = order.filter((key) => key in errors && !(key in served))
  const fundOf = (id: string) => classes.find((c) => c.shareClassId === id)?.fund.name ?? ''
  const labelOf = (key: string) => {
    if (key === 'key') return say('bo.firm.version.field.key')
    if (key === 'signedOn') return say('bo.firm.version.signed')
    if (key === 'startsOn') return say('bo.firm.version.starts')
    if (key === 'parts') return say('bo.firm.version.field.parts')
    if (key === 'terms.minimumAmount') return say('bo.firm.terms.minimum')
    if (key.startsWith('terms.')) return say(`bo.firm.terms.${key.slice(6)}`)
    const [id, field] = key.split('.')
    if (!field) return fundOf(id as string)
    return say(`bo.firm.version.field.${field}`, { fund: fundOf(id as string) })
  }
  const goTo = (key: string) => {
    const target = document.getElementById(anchorOf(key))
    const focusable =
      target?.matches('input, button, [tabindex]') === true
        ? target
        : target?.querySelector<HTMLElement>('input, button, [role="combobox"]')
    ;(focusable ?? target)?.focus()
  }

  const submit = async () => {
    if (busy || pending || !draft) return
    // « Enregistrer » leaves the field being typed in: its check is said with the others.
    setEditing(null)
    setSubmitted(true)
    setRefusal(null)
    if (Object.keys(missing).length + Object.keys(rateMissing).length > 0) {
      setTimeout(() => summary.current?.focus())
      return
    }
    if (!uploaded || !signedOn || !startsOn) return
    setBusy(true)
    const model = first ? terms.model : null
    const answer = await saveVersionAction(firmId, {
      key: uploaded.key,
      title: uploaded.title,
      signedOn,
      startsOn,
      rates: shown.map((c) => {
        const t = rates.find((r) => r.shareClassId === c.shareClassId)
        const fields = fieldsOf(c, model)
        return {
          shareClassId: c.shareClassId,
          entryFeeCapBp: fields.includes('entry') ? bpOf(t?.entry ?? '') : null,
          retrocessionBp: fields.includes('retro') ? bpOf(t?.retro ?? '') : null,
        }
      }),
      terms: first && 'terms' in termsGiven ? termsGiven.terms : null,
    }).catch(() => ({ fields: {}, error: say('bo.firm.version.error.failed') }))
    // A redirect leaves the panel; a refusal comes back under its field, or above the form.
    if (answer) {
      const next: Record<string, string> = {}
      let elsewhere: string | null = answer.error
      for (const [name, code] of Object.entries(answer.fields)) {
        const f: FieldName | null = fieldOf(name)
        if (!f) {
          elsewhere = elsewhere ?? say('bo.firm.version.error.invalid')
          continue
        }
        next[keyOf(f)] = refusalText(
          f,
          code,
          draft,
          w,
          piece?.phase === 'done' ? piece.file.size : null,
        )
      }
      setServed(next)
      setRefusal(elsewhere)
      // A refusal of `core` is said under its field alone, without the summary (state 8).
      const firstServed = order.find((key) => key in next)
      if (firstServed) setTimeout(() => goTo(firstServed))
    }
    setBusy(false)
  }

  // ---- The words under the days. ----
  const ai = (said: string): ReactNode => (
    <>
      <AiTag locale={locale} /> {said}
    </>
  )
  const stops =
    startsOn && follows && startsOn > follows.startsOn
      ? say('bo.firm.version.starts.stops', {
          version: follows.version,
          date: typedDay(dayBefore(startsOn)),
        })
      : ''
  const dayHelp = (
    key: 'signedOn' | 'startsOn',
    day: string | null,
    readDay: string | null,
    where: { page: number } | { article: string } | null,
    then: string,
  ): ReactNode => {
    if (readDay && where && day === readDay) {
      const said =
        'page' in where
          ? say('bo.firm.version.signed.read', where)
          : say('bo.firm.version.starts.read', where)
      return ai(`${said} ${then}`.trim())
    }
    if (readDay && where && hand.has(key)) {
      const said =
        'page' in where
          ? say('bo.firm.version.day.read.page', { ...where, value: typedDay(readDay) })
          : say('bo.firm.version.day.read.article', { ...where, value: typedDay(readDay) })
      return (
        <>
          {ai(said)}
          {then && <> {then}</>}
        </>
      )
    }
    return then || undefined
  }
  const signedHelp = dayHelp(
    'signedOn',
    signedOn,
    read?.signedOn ?? null,
    read?.signedPage != null ? { page: read.signedPage } : null,
    '',
  )
  const startsHelp = dayHelp(
    'startsOn',
    startsOn,
    read?.startsOn ?? null,
    read?.startsArticle ? { article: read.startsArticle } : null,
    stops,
  )

  const sourceOf = (id: string, field: RateField): Source =>
    hand.has(fieldKey(id, field))
      ? 'typed'
      : readOf(read, id, field) !== null
        ? 'read'
        : follows
          ? 'followed'
          : 'empty'
  const setRate = (id: string, field: RateField, value: string) => {
    setRates((all) => all.map((r) => (r.shareClassId === id ? { ...r, [field]: value } : r)))
    setEditing(fieldKey(id, field))
    touch(fieldKey(id, field))
    setServed((s) => {
      if (!(id in s)) return s
      const next = { ...s }
      delete next[id]
      return next
    })
  }
  const addPart = (id: string) => {
    setListed((l) => (l.includes(id) ? l : [...l, id]))
    touch('parts')
    setTimeout(() => document.getElementById(inputId(id, 'entry'))?.focus())
  }
  const leave = (id: string, field: RateField) => {
    setEditing(null)
    setLeft((l) => new Set(l).add(fieldKey(id, field)))
  }
  const setTerm = (term: keyof TypedTerms, value: string) => {
    setTerms((t) => ({ ...t, [term]: value }))
    touch(`terms.${term}`)
    if (term === 'minimum') touch('terms.minimumAmount')
    if (term === 'invoicing') touch('terms.invoicingMode')
  }

  const filled = read ? filledOf(read) : null
  const said = changeSaid(changes, follows?.version ?? 0, w)
  const where = read && !narrow ? wherePhrase(read, w) : ''
  const picked = (
    <input
      ref={picker}
      type="file"
      className="iv-sr"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(event) => {
        const files = Array.from(event.target.files ?? [])
        event.target.value = ''
        void drop(files)
      }}
    />
  )

  const fileBlock = (
    <div
      id="bo51v-file"
      tabIndex={-1}
      className={errors.key ? 'iv-field iv-field--error' : undefined}
    >
      {piece === null ? (
        <FileDrop
          title={say('bo.firm.version.drop')}
          overTitle={say('bo.firm.version.drop.over')}
          hint={say('bo.firm.version.drop.hint')}
          onFiles={(files) => void drop(files)}
          locale={locale}
        />
      ) : piece.phase === 'sending' ? (
        <div className="iv-file" role="status">
          <span className="iv-file__thumb">
            <Icon name="document" />
          </span>
          <span className="iv-file__text">
            <span className="iv-file__name">{piece.name}</span>
            <span className="iv-file__meta">
              {say('bo.firm.version.file.sending', {
                done: megabytes((piece.size * piece.pct) / 100, w),
                total: megabytes(piece.size, w),
              })}
            </span>
            <span
              className="iv-progress"
              role="progressbar"
              aria-label={say('bo.firm.version.file.progress')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(piece.pct)}
            >
              <span style={{ width: `${piece.pct}%` }} />
            </span>
          </span>
          <button
            type="button"
            className="iv-button iv-button--tertiary iv-button--sm"
            onClick={() => piece.stop.abort()}
          >
            {say('bo.firm.version.file.cancel')}
          </button>
        </div>
      ) : piece.phase === 'reading' ? (
        <div className="iv-file" role="status">
          <span className="iv-file__thumb iv-file__thumb--reading">
            <Icon name="document" />
          </span>
          <span className="iv-file__text">
            <span className="iv-file__name">{piece.name}</span>
            <span className="iv-file__meta">{say('bo.firm.version.file.reading')}</span>
          </span>
        </div>
      ) : piece.phase === 'refused' ? (
        // The file refused is not kept: « Choisir un autre fichier », not « Remplacer » (state 4).
        <div className="iv-file iv-file--error" role="alert">
          <span className="iv-file__thumb">
            <Icon name="document" />
          </span>
          <span className="iv-file__text">
            <span className="iv-file__name">{piece.name}</span>
            <span className="iv-file__meta">{piece.message}</span>
          </span>
          <button
            type="button"
            className="iv-button iv-button--secondary iv-button--sm"
            onClick={() => picker.current?.click()}
          >
            {say('bo.firm.version.file.other')}
          </button>
        </div>
      ) : (
        // The row as D3 v176 draws it, in the kit's classes: « Voir » and « Remplacer » beside a
        // file kept, which FileRow gives a refused file only.
        // biome-ignore lint/a11y/useSemanticElements: the kit's file row is a div, named as D3 draws it
        <div
          className="iv-file iv-file--ok"
          role="group"
          aria-label={say('bo.firm.version.file.label')}
        >
          <span className="iv-file__thumb">
            <Icon name="document" />
          </span>
          <span className="iv-file__text">
            <span className="iv-file__name">{piece.name}</span>
            <span className="iv-file__meta">
              {piece.pages
                ? say('bo.firm.version.file.pages', { n: piece.pages })
                : say('bo.firm.version.file.dropped')}
            </span>
          </span>
          {viewUrl && (
            <a
              className="iv-button iv-button--tertiary iv-button--sm"
              href={viewUrl}
              target="_blank"
              rel="noopener"
              aria-label={say('bo.firm.version.file.view.label', { name: piece.name })}
            >
              {say('bo.firm.version.file.view')}
            </a>
          )}
          <button
            type="button"
            className="iv-button iv-button--tertiary iv-button--sm"
            onClick={() => picker.current?.click()}
          >
            {say('bo.firm.version.file.replace')}
          </button>
        </div>
      )}
      {piece !== null && picked}
      {errors.key && (
        <span className="iv-field__error" role="alert">
          {errors.key}
        </span>
      )}
    </div>
  )

  const reading =
    piece?.phase === 'done' &&
    (read && filled && piece.why === null ? (
      <Proposal
        title={filledTitle(read, w)}
        source={
          !first && changes.length === 0
            ? say('bo.firm.version.read.src.same', { version })
            : say('bo.firm.version.read.src')
        }
        locale={locale}
      >
        {first ? (
          where || wherePhrase(read, w)
        ) : (
          <>
            {`${where} ${said.head}`.trim()}
            {said.lines.map((line) => (
              <span key={line}>
                <br />
                {line}
              </span>
            ))}
          </>
        )}
      </Proposal>
    ) : piece.why === 'empty' ? (
      <StatusBanner tone="warning" title={say('bo.firm.version.notread.title')} locale={locale}>
        {say('bo.firm.version.notread.text')}
      </StatusBanner>
    ) : piece.why === 'cap' ? (
      <StatusBanner tone="info" title={say('bo.firm.version.readcap.title')} locale={locale}>
        {say('bo.firm.version.readcap.text', { n: draft?.readingCap ?? 0 })}
      </StatusBanner>
    ) : (
      <StatusBanner tone="info" title={say('bo.firm.version.unread.title')} locale={locale}>
        {say('bo.firm.version.unread.text')}
      </StatusBanner>
    ))

  const ratesProps = {
    classes: shown,
    rates,
    errors,
    editing,
    sourceOf,
    read,
    follows,
    model: first ? terms.model : null,
    version,
    narrow,
    onRate: setRate,
    onLeave: leave,
    w,
    locale,
  }
  const offered = first ? classes.filter((c) => !listed.includes(c.shareClassId)) : []
  const ratesRead = read && filled && filled.rates > 0 && read.annexPage !== null

  return (
    <SidePanel
      open
      onClose={back}
      title={say(
        first
          ? 'bo.firm.version.first.title'
          : narrow
            ? 'bo.firm.version.title.short'
            : 'bo.firm.version.title',
      )}
      sub={
        draft
          ? first
            ? say('bo.firm.version.first.sub', { firm: firmName, version })
            : say('bo.firm.version.sub', {
                firm: firmName,
                version,
                previous: follows?.version ?? '',
              })
          : undefined
      }
      size="wide"
      state={draft ? 'ready' : 'failed'}
      failed={say('bo.firm.version.unavailable')}
      submit={
        draft
          ? {
              label: first
                ? say('bo.firm.version.first.submit')
                : say('bo.firm.version.submit', { version }),
              onClick: () => void submit(),
              busy,
              disabled: pending || undefined,
              // « Annuler » only closes (D3 v187: a tertiary button in the drawer's foot).
              cancel: 'tertiary',
            }
          : undefined
      }
      unsaved={
        piece || signed || starts
          ? {
              onSave: () => void submit(),
              onDiscard: () => {
                sent.current = null
                setPiece(null)
              },
            }
          : undefined
      }
      locale={locale}
    >
      {refusal && (
        <StatusBanner tone="error" locale={locale}>
          {refusal}
        </StatusBanner>
      )}
      {submitted && summarised.length > 0 && (
        <div ref={summary} tabIndex={-1} className="bo51v-summary">
          <StatusBanner
            tone="error"
            title={
              summarised.length === 1
                ? say('bo.firm.version.summary.one')
                : say('bo.firm.version.summary.many', { n: summarised.length })
            }
            locale={locale}
          >
            {summarised.map((key, i) => (
              <span key={key}>
                <a
                  className="iv-link"
                  href={`#${anchorOf(key)}`}
                  onClick={(event) => {
                    event.preventDefault()
                    goTo(key)
                  }}
                >
                  {labelOf(key)}
                </a>
                {i < summarised.length - 1 ? ', ' : '.'}
              </span>
            ))}
          </StatusBanner>
        </div>
      )}
      <section className="iv-sidepanel__sec" aria-labelledby="sp51-signee">
        <h3 id="sp51-signee">{say('bo.firm.version.signed.title')}</h3>
        {fileBlock}
        {reading}
        <div className="bo-cols bo-cols--2">
          <DateField
            id="bo51v-signed"
            label={say('bo.firm.version.signed')}
            name="signedOn"
            className="bo-fill"
            value={signed}
            onChange={(event) => {
              setSigned(event.target.value)
              touch('signedOn')
            }}
            autoComplete="off"
            help={signedHelp}
            error={errors.signedOn}
            locale={locale}
          />
          <DateField
            id="bo51v-starts"
            label={say('bo.firm.version.starts')}
            name="startsOn"
            className="bo-fill"
            value={starts}
            onChange={(event) => {
              setStarts(event.target.value)
              touch('startsOn')
            }}
            autoComplete="off"
            help={startsHelp}
            error={errors.startsOn}
            locale={locale}
          />
        </div>
      </section>
      {first && (
        <section className="iv-sidepanel__sec" aria-labelledby="sp51-termes">
          <h3 id="sp51-termes">{say('bo.firm.version.terms.title')}</h3>
          <Terms
            typed={terms}
            onTerm={setTerm}
            read={read?.terms ?? null}
            hand={hand}
            errors={errors}
            w={w}
            locale={locale}
          />
        </section>
      )}
      <section className="iv-sidepanel__sec" aria-labelledby="sp51-taux">
        <h3 id="sp51-taux">
          {say(first ? 'bo.firm.version.parts.title' : 'bo.firm.version.rates.title')}
        </h3>
        {first ? (
          shown.length > 0 && (
            <p className="bo-sub">
              {ratesRead
                ? ai(say('bo.firm.version.parts.read', { page: read.annexPage as number }))
                : say('bo.firm.version.parts.text')}
            </p>
          )
        ) : (
          <p className="bo-sub">
            {ratesRead
              ? ai(
                  say(narrow ? 'bo.firm.version.rates.read.short' : 'bo.firm.version.rates.read', {
                    page: read.annexPage as number,
                  }),
                )
              : say('bo.firm.version.rates.text', { previous: follows?.version ?? '' })}
          </p>
        )}
        {first && shown.length === 0 ? (
          <div id="bo51v-parts" tabIndex={-1} className="iv-empty">
            <p>{say('bo.firm.version.parts.empty')}</p>
            <AddPart offered={offered} onAdd={addPart} w={w} />
          </div>
        ) : (
          <>
            <Rates
              p={ratesProps}
              caption={say(
                first ? 'bo.firm.version.parts.caption' : 'bo.firm.version.rates.caption',
                { version },
              )}
            />
            {first && <AddPart offered={offered} onAdd={addPart} w={w} />}
          </>
        )}
        {first && shown.length === 0 && errors.parts && (
          <span className="iv-field__error" role="alert">
            {errors.parts}
          </span>
        )}
        {first && <p className="bo-sub">{say('bo.firm.version.parts.offered')}</p>}
      </section>
      {/* The sheet under 600 px ends on its last class (D3 v187 `-390`). */}
      {(first || !narrow) && (
        <section className="iv-sidepanel__sec">
          <p className="iv-note">
            <Icon name="info" />
            <span>
              {first
                ? startsOn
                  ? say('bo.firm.version.first.note', { version, date: typedDay(startsOn) })
                  : say('bo.firm.version.first.note.undated', { version })
                : say('bo.firm.version.note', { previous: follows?.version ?? '', version })}
            </span>
          </p>
        </section>
      )}
    </SidePanel>
  )
}
