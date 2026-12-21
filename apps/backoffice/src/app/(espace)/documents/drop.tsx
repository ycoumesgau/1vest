'use client'

import type { Locale } from '@1vest/i18n'
import { sendToCore, type Uploaded } from '@1vest/portal/upload'
import {
  AiTag,
  Combobox,
  FileDrop,
  Icon,
  Proposal,
  SegmentedControl,
  Select,
  SidePanel,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { formatsOf } from '../../../lib/formats'
import {
  classOf,
  dayOfPeriod,
  GENERIC_CATEGORIES,
  type HolderChoice,
  type LibraryAudience,
  type LibraryClass,
  type LibraryProposal,
  ofName,
  PERSONAL_CATEGORIES,
  periodLabel,
  readingSaid,
} from '../../../lib/library'
import type { Words } from '../../../lib/say'
import { audienceOf, prepareDocument, publishDocument, readDocument } from './actions'

const MAX_BYTES = 20 * 1024 * 1024

type Piece =
  | { phase: 'sending'; name: string; size: number; pct: number; stop: AbortController }
  | { phase: 'reading'; name: string; uploaded: Uploaded }
  /** Refused at the drop or by `core` (D3 v203 state 1): the zone stays, the error under it. */
  | { phase: 'refused'; name: string; message: string }
  /** The upload failed (state 3): its line in red, « Réessayer » the same file. */
  | { phase: 'failed'; name: string; file: File }
  | {
      phase: 'done'
      name: string
      uploaded: Uploaded
      /** Why the reading filled nothing: nothing read, no engine, the day's cap. */
      why: 'empty' | 'unavailable' | 'cap' | null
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

export type FundChoice = { id: string; name: string; classes: { id: string; code: string }[] }

/** The fields of the panel, as typed or read. */
type Fields = {
  klass: LibraryClass | null
  category: string
  title: string
  fundId: string
  shareClassId: string
  holderId: string | null
  subscriptionId: string
  period: string
  language: 'fr' | 'en'
}

const EMPTY: Fields = {
  klass: null,
  category: '',
  title: '',
  fundId: '',
  shareClassId: '',
  holderId: null,
  subscriptionId: '',
  period: '',
  language: 'fr',
}

/** The field each refusal of `core` is said under. */
/** The refusals of « Publier » D3 v203 state 7 draws above the form. */
const CAUSES = new Set(['shareClassId.draft', 'shareClassId.required', 'holderId.not_allowed'])

const SERVED: Record<string, keyof Fields> = {
  category: 'category',
  title: 'title',
  fundId: 'fundId',
  shareClassId: 'shareClassId',
  holderId: 'holderId',
  subscriptionId: 'subscriptionId',
  periodEnd: 'period',
  language: 'language',
}

/** The label of each field, as section 3 names the one to correct (D3 v203 state 9). */
const LABEL: Partial<Record<keyof Fields, string>> = {
  category: 'bo.lib.f.category',
  title: 'bo.lib.f.title',
  fundId: 'bo.lib.f.fund',
  shareClassId: 'bo.lib.f.share',
  holderId: 'bo.lib.f.holder',
  subscriptionId: 'bo.lib.f.subscription',
  period: 'bo.lib.f.period',
  language: 'bo.lib.f.language',
}

/**
 * BO-70 « Déposer un document » (D3 v160 `BO-70-depot-generique`, `-depot-personnel`; at 390 px,
 * `-depot-390`; its states, `-documents-etats` 2, 3, 5 and 6, and D3 v203 `BO-70-depot-etats`,
 * `-depot-etats-390`, #876, the twelve states of the panel): one PDF, sent from the browser to
 * `core`'s signed URL, then read. The reading proposes the class, the category, the title, the
 * fund and its class or the holder and the order, the period and the language, each marked « IA »
 * with the page it was read on; it never replaces what was typed. The fields open as soon as the
 * file is sent, before the reading ends. « Qui verra ce document » is `core`'s count for the
 * fields as they stand: while it counts, « Publier » stays open (v203 state 8 [P]), `core`
 * counting again as it publishes; a field it refuses is said under the field and « Publier »
 * waits (state 9); a count that failed lets the person publish (state 10 [P]). « Publier le
 * document » opens once the class, the category and the attachment are filled; `core` checks
 * every field again, and a refusal is said above the form, which takes the focus, and under its
 * field (state 7). The day's caps are D0's DemoLimits banners, with `core`'s own `uploads` and
 * `readings` caps (v203: « if the core keeps a separate `uploads` cap, its number replaces 200 »).
 */
export function DropPanel({
  close,
  funds,
  holders,
  fundId,
  locale,
}: {
  close: string
  funds: FundChoice[]
  holders: HolderChoice[]
  /** The fund chosen before opening (BO-62's « Publier un rapport »): a fund's document, typed. */
  fundId?: string
  locale: Locale
}) {
  const router = useRouter()
  const w: Words = { ...formatsOf(locale), me: null }
  const { say } = w
  const [piece, setPiece] = useState<Piece | null>(null)
  const [proposal, setProposal] = useState<LibraryProposal | null>(null)
  const preset = fundId && funds.some((f) => f.id === fundId) ? fundId : null
  const [fields, setFields] = useState<Fields>(() =>
    preset ? { ...EMPTY, klass: 'generic', fundId: preset } : EMPTY,
  )
  // A preset fund counts as typed: the reading never replaces it.
  const [hand, setHand] = useState<Set<keyof Fields>>(
    () => new Set<keyof Fields>(preset ? ['klass', 'fundId'] : []),
  )
  const handNow = useRef(hand)
  handNow.current = hand
  const [served, setServed] = useState<Partial<Record<keyof Fields, string>>>({})
  // « Publier » refused (v203 state 7): the sentence, and the class to open for a draft.
  // `drawn`: one of v203's three causes, under its title; otherwise #880's sentence, untitled.
  const [refusal, setRefusal] = useState<{
    drawn: boolean
    text: string
    open: string | null
  } | null>(null)
  // A refusal that a new click would meet again (published, forbidden, the file gone, the day's
  // cap): « Publier » waits for a new file.
  const [stopped, setStopped] = useState(false)
  const refusalBox = useRef<HTMLDivElement>(null)
  // The day's caps (states 4 and 6), each banner closable.
  const [capped, setCapped] = useState<'uploads' | 'readings' | null>(null)
  const [busy, setBusy] = useState(false)
  // « Réessayer » of a failed count asks it again for the same fields.
  const [recount, setRecount] = useState(0)
  // « Qui verra ce document », for the fields it was counted for (`asked`). « Publier » no longer
  // waits for it (D3 v203 state 8 [P], against #880's reading of PRD BO-70: the design's proposal
  // holds until the owner says otherwise); `core` counts again as it publishes.
  const [counted, setCounted] = useState<{
    for: string
    audience: LibraryAudience | null
    refused: Partial<Record<keyof Fields, string>>
    failed: boolean
  } | null>(null)
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  // One file at a time: a second click on « Réessayer » while the first is checked is not a second
  // upload (each counts in the day's cap). Only the latest reading fills the fields.
  const dropping = useRef(false)
  const readTurn = useRef(0)
  const picker = useRef<HTMLInputElement>(null)
  const back = () => router.push(close, { scroll: false })
  // « Annuler » of the foot closes the panel and stops an upload running (state 2).
  const sending = useRef<AbortController | null>(null)
  useEffect(() => () => sending.current?.abort(), [])
  useEffect(() => {
    if (refusal) refusalBox.current?.focus()
  }, [refusal])

  const uploaded = piece?.phase === 'done' || piece?.phase === 'reading' ? piece.uploaded : null
  const pending = piece?.phase === 'sending' || piece?.phase === 'reading'
  const opened = piece?.phase === 'reading' || piece?.phase === 'done'

  // The holders « Porteur » offers: every one, and the one the reading proposed.
  const choices = useMemo(() => {
    const extra = proposal?.holder
    return extra && !holders.some((h) => h.id === extra.id) ? [...holders, extra] : holders
  }, [holders, proposal])
  const holder = choices.find((h) => h.id === fields.holderId) ?? null
  const fund = funds.find((f) => f.id === fields.fundId) ?? null

  const set = <K extends keyof Fields>(key: K, value: Fields[K], typed = true) => {
    setFields((f) => ({ ...f, [key]: value }))
    if (typed) setHand((h) => new Set(h).add(key))
    setServed((s) => {
      if (!(key in s)) return s
      const { [key]: _, ...rest } = s
      return rest
    })
  }

  /** The category chosen: its class follows, and the title takes its name while none is typed. */
  const choose = (category: string) => {
    const klass = classOf(category)
    setFields((f) => ({
      ...f,
      category,
      klass: klass ?? f.klass,
      title:
        !handNow.current.has('title') && !f.title.trim() ? say(`bo.lib.cat.${category}`) : f.title,
    }))
    setHand((h) => new Set(h).add('category'))
    setServed(({ category: _, ...rest }) => rest)
  }

  /**
   * What the reading gave, in the fields the person has not typed; read again (« Relire le
   * fichier », v203 state 5), only in the fields still empty.
   */
  const apply = (p: LibraryProposal, emptyOnly = false) => {
    const now = handNow.current
    setFields((f) => {
      const next = { ...f }
      const take = <K extends keyof Fields>(key: K, value: Fields[K] | undefined | null) => {
        if (value === undefined || value === null || now.has(key)) return
        if (emptyOnly && f[key] !== EMPTY[key] && f[key] !== '') return
        next[key] = value
      }
      take('klass', p.class?.value)
      take('category', p.category?.value)
      take('title', p.title?.value)
      take('fundId', p.fundId?.value)
      take('shareClassId', p.shareClassId?.value)
      take('holderId', p.holderId?.value)
      take('subscriptionId', p.subscriptionId?.value)
      if (p.periodEnd)
        take('period', periodLabel(p.category?.value ?? next.category, p.periodEnd.value, say))
      take('language', p.language?.value)
      if (!next.title.trim() && next.category && !now.has('title'))
        next.title = say(`bo.lib.cat.${next.category}`)
      return next
    })
  }

  /** The reading of a file sent: its proposal in the fields, or why it filled nothing. */
  const read = async (name: string, uploaded: Uploaded, again = false) => {
    setPiece({ phase: 'reading', name, uploaded })
    const turn = ++readTurn.current
    const answer = await readDocument(uploaded.key).catch(() => null)
    if (turn !== readTurn.current) return
    if (!answer || 'error' in answer) {
      if (answer?.error === 'content' || answer?.error === 'locked') {
        sent.current = null
        return setPiece({
          phase: 'refused',
          name,
          message: say(answer.error === 'locked' ? 'bo.lib.file.password' : 'bo.lib.file.content'),
        })
      }
      if (answer?.error === 'daily_cap') setCapped('readings')
      return setPiece({
        phase: 'done',
        name,
        uploaded,
        why: answer?.error === 'daily_cap' ? 'cap' : 'unavailable',
        pages: null,
      })
    }
    const said = readingSaid(answer, say)
    setProposal(answer)
    setPiece({ phase: 'done', name, uploaded, why: said ? null : 'empty', pages: answer.pageCount })
    if (said) apply(answer, again)
  }

  const drop = async (files: File[]) => {
    const file = files[0]
    if (!file || dropping.current) return
    dropping.current = true
    try {
      await dropOne(file)
    } finally {
      dropping.current = false
    }
  }

  const dropOne = async (file: File) => {
    sent.current = null
    setRefusal(null)
    setStopped(false)
    setProposal(null)
    setCapped(null)
    const pdf = file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name))
    if (!pdf)
      return setPiece({ phase: 'refused', name: file.name, message: say('bo.lib.file.not_pdf') })
    if (file.size > MAX_BYTES)
      return setPiece({
        phase: 'refused',
        name: file.name,
        // Whole megabytes, rounded up, as D3 v203 says it (« 34 Mo »): never « 20 Mo » for 20.3.
        message: say('bo.lib.file.over', {
          size: say('bo.lib.file.mb', { n: Math.ceil(file.size / (1024 * 1024)) }),
        }),
      })
    if (await locked(file))
      return setPiece({ phase: 'refused', name: file.name, message: say('bo.lib.file.password') })
    const stop = new AbortController()
    sending.current = stop
    setPiece({ phase: 'sending', name: file.name, size: file.size, pct: 0, stop })
    const sentNow = await sendToCore(file, null, prepareDocument, sent, {
      progress: (n) =>
        setPiece((p) => (p?.phase === 'sending' && p.stop === stop ? { ...p, pct: n } : p)),
      signal: stop.signal,
    })
    if (sending.current === stop) sending.current = null
    if ('error' in sentNow) {
      // « Annuler l'envoi »: back to the zone, with no message; nothing was kept (state 2).
      if (sentNow.error === 'cancelled') return setPiece(null)
      // The day's cap: the zone, under DemoLimits' banner (state 4).
      if (sentNow.error === 'daily_cap') {
        setCapped('uploads')
        return setPiece(null)
      }
      if (sentNow.error === 'content')
        return setPiece({ phase: 'refused', name: file.name, message: say('bo.lib.file.content') })
      return setPiece({ phase: 'failed', name: file.name, file })
    }
    await read(file.name, sentNow)
  }

  // « Qui verra ce document »: `core`'s count, asked again as the attachment changes.
  const klass = fields.category ? classOf(fields.category) : null
  const attached =
    klass === 'generic' ? !!fields.fundId : klass === 'personal' ? !!fields.holderId : false
  const asked =
    opened && klass && attached
      ? JSON.stringify({
          category: fields.category,
          fundId: klass === 'generic' ? fields.fundId : null,
          shareClassId: klass === 'generic' ? fields.shareClassId || null : null,
          holderId: klass === 'personal' ? fields.holderId : null,
          subscriptionId: klass === 'personal' ? fields.subscriptionId || null : null,
        })
      : null
  useEffect(() => {
    // `recount` is « Réessayer » of a failed count (state 10): the same fields, asked again.
    if (!asked || recount < 0) return
    let live = true
    const timer = setTimeout(() => {
      void audienceOf(JSON.parse(asked))
        .catch(() => null)
        .then((a) => {
          if (!live) return
          const refused: Partial<Record<keyof Fields, string>> = {}
          if (a && 'fields' in a)
            for (const [name, code] of Object.entries(a.fields)) {
              const field = SERVED[name]
              if (field) refused[field] = `${name}.${code}`
            }
          setCounted({
            for: asked,
            audience: a && 'audience' in a ? a.audience : null,
            refused,
            failed: a === null || (!('audience' in a) && !Object.keys(refused).length),
          })
        })
    }, 250)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [asked, recount])

  const count = counted && counted.for === asked ? counted : null
  const audience = count?.audience ?? null
  const countRefused = count ? (Object.keys(count.refused) as (keyof Fields)[]) : []
  // « Publier » stays open while the count runs and after it failed (v203 states 8 and 10 [P]):
  // `core` counts again as it publishes. A field the count refuses makes it wait (state 9); the
  // count refuses the three causes of state 7 too, so a refusal met at « Publier » during the
  // count is not met twice. After a refusal no field can mend, it waits for a new file.
  const ready =
    !!uploaded &&
    !pending &&
    !stopped &&
    fields.klass !== null &&
    klass === fields.klass &&
    attached &&
    countRefused.length === 0

  /** What a refusal of `core` says of its field (v203 states 7 and 9), by its code. */
  const sentence = (field: string, code: string, under = false): string => {
    if (field === 'shareClassId' && code === 'draft') {
      const cls = fund?.classes.find((c) => c.id === fields.shareClassId)
      return cls && fund
        ? say('bo.lib.refused.draft', { code: cls.code, of: ofName(fund.name, say) })
        : say('bo.lib.refused.draft.plain')
    }
    if (field === 'shareClassId' && code === 'required')
      return say(under ? 'bo.lib.refused.kid.field' : 'bo.lib.refused.kid')
    if (field === 'holderId' && code === 'not_allowed')
      return holder
        ? say('bo.lib.refused.holder', { holder: holder.name })
        : say('bo.lib.refused.holder.plain')
    if (field === 'subscriptionId' && code === 'not_the_holders' && holder)
      return say('bo.lib.refused.subscription', { holder: holder.name })
    return say(`bo.lib.error.${field}.${code}`) || say('bo.lib.error.failed')
  }
  // A field refused by the count, under its field, until the field changes.
  const errorOf = (key: keyof Fields) => {
    const code = count?.refused[key]
    if (served[key]) return served[key]
    if (!code) return undefined
    const [field = '', reason = ''] = code.split('.')
    return sentence(field, reason, true)
  }

  const submit = async () => {
    if (busy || !ready || !uploaded) return
    setRefusal(null)
    const periodEnd = dayOfPeriod(fields.period)
    if (periodEnd === undefined) {
      setServed((s) => ({ ...s, period: say('bo.lib.period.invalid') }))
      setTimeout(() => document.getElementById('bo70d-per')?.focus())
      return
    }
    setBusy(true)
    const generic = klass === 'generic'
    const answer = await publishDocument({
      key: uploaded.key,
      fileName: uploaded.title,
      category: fields.category,
      title: fields.title,
      fundId: generic ? fields.fundId : null,
      shareClassId: generic ? fields.shareClassId || null : null,
      holderId: generic ? null : fields.holderId,
      subscriptionId: generic ? null : fields.subscriptionId || null,
      periodEnd,
      language: fields.language,
    }).catch(() => ({ fields: {}, error: 'failed' }))
    // A redirect leaves the panel; a refusal is said above the form, which takes the focus, and
    // under the field at fault (D3 v203 state 7).
    if (answer) {
      const next: Partial<Record<keyof Fields, string>> = {}
      let drawn: string | null = null
      let elsewhere = answer.error
      const codes = answer.fields as Record<string, string>
      for (const [name, code] of Object.entries(codes)) {
        const field = SERVED[name]
        if (!field) {
          elsewhere = elsewhere ?? 'failed'
          continue
        }
        next[field] = sentence(name, code, true)
        // The three causes v203 draws above the form; any other field's refusal stays under it.
        if (CAUSES.has(`${name}.${code}`)) drawn = drawn ?? sentence(name, code)
      }
      setServed(next)
      const cls =
        codes.shareClassId === 'draft' && fund
          ? fund.classes.find((c) => c.id === fields.shareClassId)
          : null
      if (drawn)
        setRefusal({
          drawn: true,
          text: drawn,
          open: cls && fund ? `/fonds/${fund.id}?part=${encodeURIComponent(cls.code)}` : null,
        })
      else if (elsewhere) {
        setRefusal({
          drawn: false,
          text: say(`bo.lib.error.${elsewhere}`) || say('bo.lib.error.failed'),
          open: null,
        })
        if (elsewhere !== 'failed') setStopped(true)
      } else {
        const first = Object.keys(next)[0]
        if (first)
          setTimeout(() =>
            document.getElementById(first === 'period' ? 'bo70d-per' : `bo70d-${first}`)?.focus(),
          )
      }
    }
    setBusy(false)
  }

  // ---- The words under the fields: « IA Lu page 1. », and « Facultatif. ». ----
  const readOf = (key: keyof Fields): { page: number | null } | null => {
    if (!proposal || hand.has(key)) return null
    const p =
      key === 'klass'
        ? proposal.class
        : key === 'category'
          ? proposal.category
          : key === 'title'
            ? proposal.title
            : key === 'fundId'
              ? proposal.fundId
              : key === 'shareClassId'
                ? proposal.shareClassId
                : key === 'holderId'
                  ? proposal.holderId
                  : key === 'subscriptionId'
                    ? proposal.subscriptionId
                    : key === 'language'
                      ? proposal.language
                      : key === 'period'
                        ? proposal.periodEnd
                        : null
    if (!p) return null
    const value =
      key === 'period' ? periodLabel(fields.category, p.value as string, say) : (p.value as string)
    return fields[key] === value ? { page: p.page } : null
  }
  const help = (key: keyof Fields, optional = false): ReactNode => {
    const read = readOf(key)
    const tail = optional ? say('bo.lib.f.optional') : ''
    if (!read) return tail || undefined
    const said =
      read.page !== null ? say('bo.lib.f.read', { page: read.page }) : say('bo.lib.f.read.document')
    return (
      <>
        <AiTag locale={locale} /> {`${said} ${tail}`.trim()}
      </>
    )
  }

  const picked = (
    <input
      ref={picker}
      type="file"
      accept="application/pdf"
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

  // The day's cap of the uploads (D0 DemoLimits, v203 state 4): information, closable, never red.
  const uploadsCap = capped === 'uploads' && (
    <StatusBanner
      wide
      title={say('bo.lib.cap.title')}
      onDismiss={() => setCapped(null)}
      locale={locale}
    >
      {` ${say('bo.lib.cap.uploads')}`}
    </StatusBanner>
  )
  const refused = piece?.phase === 'refused' ? piece : null
  const fileBlock =
    piece === null || piece.phase === 'refused' ? (
      <>
        {uploadsCap}
        <FileDrop
          title={say('bo.lib.panel.drop')}
          overTitle={say('bo.lib.panel.drop.over')}
          hint={say('bo.lib.panel.drop.rule')}
          onFiles={(files) => void drop(files)}
          describedBy={refused ? 'bo70d-file-error' : undefined}
          locale={locale}
        />
        {refused && (
          <span className="iv-field__error" id="bo70d-file-error" role="alert">
            {refused.message}
          </span>
        )}
      </>
    ) : piece.phase === 'sending' || piece.phase === 'failed' ? (
      <ul className="iv-uploads" aria-label={say('bo.lib.file.uploads')}>
        <li className="iv-upload">
          <Icon name="document" />
          <span className="iv-upload__name" title={piece.name}>
            {piece.name}
          </span>
          {piece.phase === 'sending' ? (
            <>
              <span className="iv-upload__state">
                {say('bo.lib.file.progress.pct', { pct: Math.round(piece.pct) })}
              </span>
              <span
                className="iv-upload__bar"
                role="progressbar"
                aria-label={say('bo.lib.file.progress.of', { name: piece.name })}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(piece.pct)}
              >
                <span style={{ width: `${piece.pct}%` }} />
              </span>
              <span className="bo70d-upload-actions">
                <button
                  type="button"
                  className="iv-button iv-button--tertiary iv-button--sm"
                  onClick={() => piece.stop.abort()}
                >
                  {say('bo.lib.file.cancel')}
                </button>
              </span>
            </>
          ) : (
            <>
              <span className="iv-upload__state bo70d-upload-failed" role="alert">
                <Icon name="error" />
                {say('bo.lib.file.not_sent')}
              </span>
              <span className="bo-row bo70d-upload-actions">
                <button
                  type="button"
                  className="iv-button iv-button--secondary iv-button--sm"
                  onClick={() => void drop([piece.file])}
                >
                  {say('bo.lib.retry')}
                </button>
                <button
                  type="button"
                  className="iv-button iv-button--tertiary iv-button--sm"
                  onClick={() => picker.current?.click()}
                >
                  {say('bo.lib.file.other')}
                </button>
              </span>
            </>
          )}
        </li>
      </ul>
    ) : (
      // biome-ignore lint/a11y/useSemanticElements: the kit's file row is a div, named as D3 draws it
      <div className="iv-file iv-file--ok" role="group" aria-label={say('bo.lib.file.label')}>
        <span className="iv-file__thumb">
          <Icon name="document" />
        </span>
        <span className="iv-file__text">
          <span className="iv-file__name">{piece.name}</span>
          <span className="iv-file__meta">
            {piece.phase === 'reading'
              ? say('bo.lib.file.reading')
              : piece.pages && piece.pages > 1
                ? say('bo.lib.file.pages', { n: piece.pages })
                : piece.pages === 1
                  ? say('bo.lib.file.page')
                  : say('bo.lib.file.dropped')}
          </span>
        </span>
        <button
          type="button"
          className="iv-button iv-button--tertiary iv-button--sm"
          onClick={() => picker.current?.click()}
          disabled={piece.phase === 'reading' || undefined}
        >
          {say('bo.lib.file.replace')}
        </button>
      </div>
    )

  const said = proposal ? readingSaid(proposal, say) : null
  const reading =
    piece?.phase === 'reading' ? (
      <div className="iv-proposal" role="status">
        <p className="iv-proposal__head">
          <AiTag locale={locale} />
          {say('bo.lib.read.busy.title')}
        </p>
        <p>{say('bo.lib.read.busy.text')}</p>
      </div>
    ) : piece?.phase !== 'done' ? null : said && piece.why === null ? (
      <Proposal title={said.title} source={say('bo.lib.read.src')} locale={locale}>
        {said.text}
      </Proposal>
    ) : piece.why === 'empty' ? (
      <div className="iv-proposal">
        <p className="iv-proposal__head">
          <AiTag locale={locale} />
          {say('bo.lib.read.none.title')}
        </p>
        <p>{say('bo.lib.read.none.text')}</p>
      </div>
    ) : piece.why === 'cap' ? (
      // The day's readings (D0 DemoLimits, v203 state 6): no « Relire » before tomorrow.
      capped === 'readings' && (
        <StatusBanner
          wide
          title={say('bo.lib.cap.title')}
          onDismiss={() => setCapped(null)}
          locale={locale}
        >
          {` ${say('bo.lib.cap.readings')}`}
        </StatusBanner>
      )
    ) : (
      // The engine down (503, state 5): « Relire le fichier » fills the fields still empty.
      <StatusBanner
        wide
        tone="warning"
        title={say('bo.lib.read.down.title')}
        actions={
          <button
            type="button"
            className="iv-button iv-button--secondary iv-button--sm"
            onClick={() => void read(piece.name, piece.uploaded, true)}
          >
            {say('bo.lib.read.again')}
          </button>
        }
        locale={locale}
      >
        {` ${say('bo.lib.read.down.text')}`}
      </StatusBanner>
    )

  const categories = (fields.klass === 'personal' ? [] : [...GENERIC_CATEGORIES])
    .concat(fields.klass === 'generic' ? [] : ([...PERSONAL_CATEGORIES] as never[]))
    .map((c) => ({ value: c as string, label: say(`bo.lib.cat.${c}`) }))

  const whatFields = (
    <div className="iv-fieldgrid">
      <fieldset className="bo-fs" id="bo70d-klass" tabIndex={-1}>
        <legend className="iv-field__label">{say('bo.lib.f.class')}</legend>
        <SegmentedControl
          label={say('bo.lib.f.class')}
          value={fields.klass ?? undefined}
          options={[
            { value: 'generic' as const, label: say('bo.lib.class.generic') },
            { value: 'personal' as const, label: say('bo.lib.class.personal') },
          ]}
          className="bo-start"
          onChange={(value) => {
            set('klass', value)
            if (fields.category && classOf(fields.category) !== value) set('category', '', false)
          }}
        />
        <p className="iv-field__help">{say('bo.lib.f.class.help')}</p>
      </fieldset>
      <Select
        id="bo70d-category"
        name="category"
        label={say('bo.lib.f.category')}
        value={fields.category}
        placeholder={say('bo.lib.f.choose.category')}
        options={categories}
        onChange={(event) => choose(event.target.value)}
        help={help('category')}
        error={errorOf('category')}
        locale={locale}
      />
      <TextField
        id="bo70d-title"
        label={say('bo.lib.f.title')}
        value={fields.title}
        maxLength={200}
        onChange={(event) => set('title', event.target.value)}
        help={help('title')}
        error={errorOf('title')}
        locale={locale}
      />
      {fields.klass === 'personal' ? (
        <>
          <Combobox
            id="bo70d-holderId"
            label={say('bo.lib.f.holder')}
            entries={choices.map((h) => ({ value: h.id, label: h.name }))}
            value={fields.holderId}
            onChange={(value) => {
              set('holderId', value)
              set('subscriptionId', '')
            }}
            help={help('holderId')}
            error={errorOf('holderId')}
            locale={locale}
          />
          <Select
            id="bo70d-subscriptionId"
            name="subscriptionId"
            label={say('bo.lib.f.subscription')}
            value={fields.subscriptionId}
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
            onChange={(event) => set('subscriptionId', event.target.value)}
            help={help('subscriptionId', true)}
            error={errorOf('subscriptionId')}
            locale={locale}
          />
        </>
      ) : (
        <>
          <Select
            id="bo70d-fundId"
            name="fundId"
            label={say('bo.lib.f.fund')}
            value={fields.fundId}
            placeholder={say('bo.lib.f.choose.fund')}
            options={funds.map((f) => ({ value: f.id, label: f.name }))}
            onChange={(event) => {
              set('fundId', event.target.value)
              set('shareClassId', '')
            }}
            help={help('fundId')}
            error={errorOf('fundId')}
            locale={locale}
          />
          <Select
            id="bo70d-shareClassId"
            name="shareClassId"
            label={say('bo.lib.f.share')}
            value={fields.shareClassId}
            disabled={!fund || undefined}
            options={[
              // A KID is one class's (v203 state 7): no « Toutes les parts » for it.
              {
                value: '',
                label: say(
                  fields.category === 'kid' ? 'bo.lib.f.choose.share' : 'bo.lib.all_classes',
                ),
              },
              ...(fund?.classes ?? []).map((c) => ({
                value: c.id,
                label: say('bo.lib.share_class', { code: c.code }),
              })),
            ]}
            onChange={(event) => set('shareClassId', event.target.value)}
            help={readOf('shareClassId') ? help('shareClassId', true) : say('bo.lib.f.share.help')}
            error={errorOf('shareClassId')}
            locale={locale}
          />
        </>
      )}
      <TextField
        id="bo70d-per"
        label={say('bo.lib.f.period')}
        value={fields.period}
        onChange={(event) => set('period', event.target.value)}
        help={help('period', true)}
        error={errorOf('period')}
        locale={locale}
      />
      <fieldset className="bo-fs">
        <legend className="iv-field__label">{say('bo.lib.f.language')}</legend>
        <SegmentedControl
          label={say('bo.lib.f.language')}
          value={fields.language}
          options={[
            { value: 'fr' as const, label: say('bo.lib.lang.fr') },
            { value: 'en' as const, label: say('bo.lib.lang.en') },
          ]}
          className="bo-start"
          onChange={(value) => set('language', value)}
        />
        <p className="iv-field__help">{help('language', true)}</p>
      </fieldset>
    </div>
  )

  // Section 3 (v203 states 1 to 10): what the count waits for, runs, refuses or failed.
  const firstRefused = countRefused[0]
  const who = !asked ? (
    <p className="bo-sub">{say('bo.lib.who.later')}</p>
  ) : firstRefused ? (
    <p className="bo-sub">
      {firstRefused === 'shareClassId' && count?.refused.shareClassId === 'shareClassId.required'
        ? say('bo.lib.who.waits.share')
        : say('bo.lib.who.waits', { field: say(LABEL[firstRefused] ?? 'bo.lib.f.category') })}
    </p>
  ) : audience ? (
    <Who audience={audience} alone={!fields.subscriptionId} w={w} />
  ) : count?.failed ? (
    <StatusBanner
      wide
      tone="warning"
      title={say('bo.lib.who.failed.title')}
      actions={
        <button
          type="button"
          className="iv-button iv-button--secondary iv-button--sm"
          onClick={() => {
            setCounted(null)
            setRecount((n) => n + 1)
          }}
        >
          {say('bo.lib.retry')}
        </button>
      }
      locale={locale}
    >
      {` ${say('bo.lib.who.failed.text')}`}
    </StatusBanner>
  ) : (
    <Counting klass={klass} holder={holder?.name ?? null} w={w} />
  )

  return (
    <SidePanel
      open
      clear
      onClose={back}
      title={say('bo.lib.panel.title')}
      sub={say('bo.lib.panel.sub')}
      size="wide"
      submit={{
        label: say('bo.lib.panel.submit'),
        onClick: () => void submit(),
        busy,
        disabled: !ready || undefined,
      }}
      foot={say('bo.lib.panel.foot')}
      unsaved={
        piece
          ? {
              onSave: () => void submit(),
              onDiscard: () => {
                sending.current?.abort()
                sent.current = null
                setPiece(null)
              },
            }
          : undefined
      }
      locale={locale}
    >
      {refusal && (
        <div className="bo70d-refusal" tabIndex={-1} ref={refusalBox}>
          <StatusBanner
            tone="error"
            wide
            title={refusal.drawn ? say('bo.lib.refused.title') : undefined}
            locale={locale}
          >
            {refusal.drawn ? ` ${refusal.text} ${say('bo.lib.refused.none')}` : refusal.text}
            {refusal.open && (
              <>
                {' '}
                {/* A new tab: the file sent and the fields filled stay here (#876). */}
                <a className="iv-link" href={refusal.open} target="_blank" rel="noopener">
                  {say('bo.lib.refused.draft.open')}
                </a>
              </>
            )}
          </StatusBanner>
        </div>
      )}
      <section className="iv-sidepanel__sec" aria-labelledby="bo70d-1">
        <h3 id="bo70d-1">{say('bo.lib.panel.s1')}</h3>
        {fileBlock}
        {piece !== null && !refused && picked}
        {reading}
      </section>
      <section className="iv-sidepanel__sec" aria-labelledby="bo70d-2">
        <h3 id="bo70d-2">{say('bo.lib.panel.s2')}</h3>
        {opened ? whatFields : <p className="bo-sub">{say('bo.lib.panel.wait')}</p>}
      </section>
      <section className="iv-sidepanel__sec" aria-labelledby="bo70d-3">
        <h3 id="bo70d-3">{say('bo.lib.panel.s3')}</h3>
        {who}
      </section>
    </SidePanel>
  )
}

/**
 * « Qui verra ce document » while it counts. A report's (D3 v203 state 8 [P]): the spinner on the
 * first line, the skeleton on the others. A personal document's (D3 v208 state « 8 bis », #940):
 * the result's words (« Porteur », « Son cabinet », « Équipes de 1vest », « Notification »),
 * the holder and the teams known at once, the spinner on the firm, the skeleton on the notice.
 * A status said once.
 */
function Counting({
  klass,
  holder,
  w,
}: {
  klass: 'generic' | 'personal' | null
  holder: string | null
  w: Words
}) {
  const { say } = w
  const busy = (
    <span className="bo-row">
      <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
      {say('bo.lib.who.busy')}
    </span>
  )
  const skeleton = (width: number) => (
    <span className="iv-skeleton bo70d-skeleton" style={{ width }} />
  )
  const rows: [string, ReactNode][] =
    klass === 'personal'
      ? [
          ['bo.lib.who.holder', holder ?? skeleton(180)],
          ['bo.lib.who.firm', busy],
          ['bo.lib.who.teams', say('bo.lib.who.teams.text')],
          ['bo.lib.who.notice', skeleton(220)],
        ]
      : [
          ['bo.lib.who.holders', busy],
          ['bo.lib.who.advisers', skeleton(180)],
          ['bo.lib.who.notice', skeleton(220)],
        ]
  return (
    <>
      <dl className="iv-kv">
        {rows.map(([key, value]) => (
          <Fragment key={key}>
            <dt>{say(key)}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
      <p className="iv-sr" role="status">
        {say('bo.lib.who.busy.said')}
      </p>
    </>
  )
}

/** « Qui verra ce document » (D3 v160): a report's, a catalogue document's, a holder's. */
export function Who({
  audience: a,
  alone,
  w,
}: {
  audience: LibraryAudience
  alone: boolean
  w: Words
}) {
  const { say } = w
  const plural = (n: number, key: string, values: Record<string, string | number> = {}) =>
    say(`${key}.${n === 0 ? 'none' : n === 1 ? 'one' : 'many'}`, { n, ...values })
  if (a.kind === 'catalogue') {
    const fund = a.shareClass
      ? say('bo.lib.who.catalogue.class', { fund: a.fund, code: a.shareClass })
      : a.fund
    return (
      <>
        <dl className="iv-kv">
          <dt>{say('bo.lib.who.who')}</dt>
          <dd>{say('bo.lib.who.catalogue', { fund })}</dd>
          <dt>{say('bo.lib.who.notice')}</dt>
          <dd>{say('bo.lib.who.notice.catalogue')}</dd>
        </dl>
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.lib.who.note.catalogue')}</span>
        </p>
      </>
    )
  }
  if (a.kind === 'report')
    return (
      <>
        <dl className="iv-kv">
          <dt>{say('bo.lib.who.holders')}</dt>
          <dd>
            {a.shareClass
              ? plural(a.holders, 'bo.lib.who.holders.class', {
                  of: ofName(a.fund, say),
                  code: a.shareClass,
                })
              : plural(a.holders, 'bo.lib.who.holders', { of: ofName(a.fund, say) })}
          </dd>
          <dt>{say('bo.lib.who.advisers')}</dt>
          <dd>{plural(a.advisers, 'bo.lib.who.advisers')}</dd>
          <dt>{say('bo.lib.who.teams')}</dt>
          <dd>{say('bo.lib.who.teams.text')}</dd>
          <dt>{say('bo.lib.who.notice')}</dt>
          <dd>{plural(a.notified, 'bo.lib.who.notice')}</dd>
        </dl>
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.lib.who.note.report')}</span>
        </p>
      </>
    )
  const pronoun = a.civility === 'Mme' ? 'f' : a.civility === 'M.' ? 'm' : 'n'
  const firm = a.firm
    ? say(
        a.advisers === 0
          ? 'bo.lib.who.firm.zero'
          : a.advisers === 1
            ? `bo.lib.who.firm.one.${pronoun}`
            : `bo.lib.who.firm.text.${pronoun}`,
        {
          firm: a.firm,
          n: a.advisers,
        },
      )
    : say('bo.lib.who.firm.none')
  const notice =
    a.advisers === 0
      ? say('bo.lib.who.notice.personal', { holder: a.holder })
      : say(
          a.advisers === 1 ? 'bo.lib.who.notice.personal.one' : 'bo.lib.who.notice.personal.many',
          { holder: a.holder, n: a.advisers },
        )
  return (
    <>
      <dl className="iv-kv">
        <dt>{say('bo.lib.who.holder')}</dt>
        <dd>{a.holder}</dd>
        <dt>{say('bo.lib.who.firm')}</dt>
        <dd>{firm}</dd>
        <dt>{say('bo.lib.who.teams')}</dt>
        <dd>{say('bo.lib.who.teams.text')}</dd>
        <dt>{say('bo.lib.who.notice')}</dt>
        <dd>{notice}</dd>
      </dl>
      <p className="iv-note">
        <Icon name="info" />
        <span>{say(alone ? 'bo.lib.who.note.alone' : 'bo.lib.who.note.personal')}</span>
      </p>
    </>
  )
}
