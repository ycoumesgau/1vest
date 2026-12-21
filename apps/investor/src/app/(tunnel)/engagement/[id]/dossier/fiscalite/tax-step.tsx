'use client'

import type { Locale, MessageKey } from '@1vest/i18n'
import { DocumentOpen } from '@1vest/portal/documents'
import {
  Badge,
  Button,
  Combobox,
  ContactCard,
  FoldCard,
  FoldCards,
  Icon,
  IconButton,
  KeyValue,
  Mark,
  Note,
  PageColumns,
  PhaseBar,
  type Phases,
  RadioCard,
  RadioCards,
  RequirementItem,
  Requirements,
  SaveState,
  StatusBanner,
  TextArea,
  TextField,
  Toast,
  Toasts,
  WhoActs,
  type WhoActsProps,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { Journey } from '@/components/journey'
import type { SpaceView } from '@/lib/dossier-frame'
import {
  type ControllingAnswer,
  type ControllingPerson,
  type EntityTax,
  NO_TIN_REASONS,
  NO_TIN_TEXT_MAX,
  type NoTin,
  ofPersonKey,
  QUESTIONS,
  type Question,
  RESIDENCES_MAX,
  type Residence,
  statusOf,
  type TaxAnswers,
  type TaxStatus,
  TIN_MAX,
  validGiin,
  type YesNo,
} from '@/lib/entity-tax'
import { dossierPath } from '@/lib/file-key'
import { type SectionPiece, SectionPieces, type SectionPiecesTexts } from '../section-pieces'
import { askCallback, confirmStatus, resendInvitation, saveTax, sendForm, sendTax } from './actions'
import '../../../../tunnel.css'
import '../dossier.css'
import './tax.css'

/** What the foot says and does (v269): an answer still owed, the send, or why it cannot go. */
export type Bar =
  | { kind: 'left'; n: number; say: string; href: string; name: string }
  | { kind: 'send' }
  | { kind: 'say'; say: string }
  /**
   * Every answer given, the form not signed yet: what it waits for ((suite) v50 2, v51 1 to 3),
   * with « Suivant : le formulaire à signer » while it is to send.
   */
  | { kind: 'form'; say: string; next: boolean }
  /** « Modifier » in review, no answer changed: the section stays in review ((suite) v50 3 a). */
  | { kind: 'kept'; say: string }

export type TaxTexts = Record<Extract<MessageKey, `inv.et.${string}`>, string>
type TextKey = keyof TaxTexts

/** An address's shape, checked on the click as the invitation's field asks ((suite) v50 1 b). */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** A sentence with one value in bold, as the frame sets it (« … déjà connue : **adresse**. »). */
const bold = (sentence: string, value: string) => {
  const at = sentence.indexOf(value)
  if (at < 0) return sentence
  return (
    <>
      {sentence.slice(0, at)}
      <b>{value}</b>
      {sentence.slice(at + value.length)}
    </>
  )
}

/** A text answer's wait before it is saved, while it is typed; a choice is saved at once. */
const TYPING_MS = 800

/** « 15:30 », Paris time, as `core`'s other times on the page. */
const hourOf = (locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date())

/** The rows as the page holds them, the register's country first (`residencesOf` in `core`). */
const rowsOf = (view: EntityTax): Residence[] =>
  view.residences.map(({ country, tin, noTin, tinFrom }) => ({
    ...(country ? { country } : {}),
    // The register's SIREN is shown, not typed: it stays out of the answers until changed.
    ...(tin && tinFrom === 'typed' ? { tin } : {}),
    ...(noTin ? { noTin } : {}),
  }))

/** A row or a person's number given: a number, or a reason (the second explained). */
const numbered = (r: { tin?: string; noTin?: NoTin }) =>
  Boolean(r.tin?.trim()) ||
  (r.noTin !== undefined && (r.noTin.reason !== 'cannot_obtain' || Boolean(r.noTin.text?.trim())))

const sameQuestions = (
  a: Record<Question, YesNo | null>,
  b: Record<Question, YesNo | null>,
): boolean => QUESTIONS.every((q) => a[q] === b[q])

type Person = ControllingPerson & { countryName: string; meta: string; card: string }

/**
 * INV-65 « Auto-certification fiscale » (D1 v269 `Fiscalite`, v247 `FiscaliteEtats`, (suite) v29
 * points 16 to 20, v31 points 19 to 21, v46 `FiscaliteEtatsRestants`): the residences, « Entité
 * américaine ? », the three questions and the status, the persons who control a passive entity, the
 * form to sign. Saved as it is typed; sent for review once the form is signed. Read by who may not
 * change it, or gone whole to 1vest, the answers as a list; the legal representative reads it and
 * signs the form from it.
 */
export function TaxStep({
  id,
  dossier,
  people,
  phases,
  at,
  who,
  saved,
  view,
  residenceNames,
  persons,
  offices,
  countries,
  typedBy,
  dates,
  pieces,
  pieceTexts,
  mode,
  preparer,
  note,
  sentBanner,
  review,
  bar,
  contact,
  texts,
  common,
  locale,
  space = null,
}: {
  id: string
  dossier: string
  /** INV-64's page, where a person's card and the legal representative's role are. */
  people: string
  /** The order's phases; none outside an order (INV-71 « Entités », #1176). */
  phases: Phases | null
  at: number
  who: Omit<WhoActsProps, 'band' | 'locale' | 'link' | 'linkAs'> | null
  saved: string | null
  view: EntityTax
  /** The residences' countries, named in the session's language. */
  residenceNames: string[]
  persons: Person[]
  /** « Présidence », « Direction générale »: each legal representative's office. */
  offices: Record<string, string>
  countries: { value: string; label: string }[]
  /** « Saisi par vous », « Saisi par Paul Estève »: who saved the answers last. */
  typedBy: string | null
  dates: {
    confirmed: string | null
    callback: string | null
    sent: { date: string; time: string } | null
    signed: { date: string; time: string } | null
    today: string
    /** The invitation sent with the form (v51 3): sent, valid until, first opened. */
    invited: {
      date: string
      time: string
      until: string
      opened: { date: string; time: string } | null
    } | null
    /** A signature no longer valid ((suite) v50 3 b): when it was given, when an answer changed. */
    previous: { signed: string; changed: string } | null
    /** When the section was last sent for review ((suite) v50 3). */
    sectionSent: string | null
  }
  pieces: SectionPiece[]
  pieceTexts: SectionPiecesTexts
  mode: 'fill' | 'reader' | 'sent'
  preparer: string | null
  note: string | null
  sentBanner: { title: string; body: string } | null
  review: { title: string; body: string } | null
  bar: Bar
  contact?: Parameters<typeof ContactCard>[0]['contact']
  texts: TaxTexts
  common: Record<
    | 'helpTitle'
    | 'helpBody'
    | 'risk'
    | 'later'
    | 'back'
    | 'mobile'
    | 'handoverTitle'
    | 'handoverBody'
    | 'close'
    | 'reviewState'
    | 'sentBar'
    | 'sentToast'
    | 'edit'
    | 'readerAnswers'
    | 'readerBadge'
    | 'sentBadge'
    | 'unanswered',
    string
  >
  locale: Locale
  /** Outside an order (#1176): the space's head, where a send lands, the update's way back. */
  space?: SpaceView | null
}) {
  const router = useRouter()
  /** A text with its values (« Envoyer à {{name}} pour signature »). */
  const say = (key: TextKey, values: Record<string, string> = {}) =>
    texts[key].replace(/\{\{(\w+)\}\}/g, (_, k: string) => values[k] ?? '')
  // Accepted by 1vest, the answers are read, not changed: no « Modifier » (the core refuses it).
  // In review it is offered ((suite) v50 3).
  const fill = mode === 'fill' && view.can.fill && view.can.edit
  const state = view.section.state
  const [answers, setAnswers] = useState<TaxAnswers>(() => ({
    ...view.answers,
    residences: rowsOf(view),
  }))
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    saved ? 'saved' : 'idle',
  )
  const [savedAt, setSavedAt] = useState(saved)
  const [giinError, setGiinError] = useState(false)
  // « Pas de numéro ? » opened on a row (`r0`) or a person (`p-{id}`), before a reason is chosen.
  const [noTinOpen, setNoTinOpen] = useState<Set<string>>(new Set())
  // A country removed, until « Annuler » or the toast's close.
  const [removed, setRemoved] = useState<{ row: Residence; at: number; name: string } | null>(null)
  const [focusRow, setFocusRow] = useState<number | null>(null)
  const [editingStatus, setEditingStatus] = useState(false)
  const [statusFailed, setStatusFailed] = useState(false)
  const [formFailed, setFormFailed] = useState(false)
  const [callbackFailed, setCallbackFailed] = useState(false)
  const [formToast, setFormToast] = useState<string | null>(null)
  // The address of a legal representative invited with the form, and why it is refused (v51 2).
  /** Typed by the preparer, when none is on file (BO-34 rule 2: one on file is her own). */
  const [typedEmail, setInviteEmail] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)
  /** `core` refused an address outside the demo mailbox: « Utiliser … » is offered (v54 1 b). */
  const [outside, setOutside] = useState(false)
  const [sentNow, setSentNow] = useState(false)
  const [toast, setToast] = useState(false)
  const [sendFailed, setSendFailed] = useState(false)
  const [editing, setEditing] = useState(
    fill && (state === 'open' || view.section.canSend || view.missing.length > 0),
  )
  const [busy, start] = useTransition()
  const latest = useRef(answers)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  // A row added: its country is the field to fill (v29 point 16 a).
  useEffect(() => {
    if (focusRow === null) return
    document.getElementById(`et-res-country-${focusRow}`)?.focus()
    setFocusRow(null)
  }, [focusRow])

  const flush = async () => {
    timer.current = null
    setSaveState('saving')
    const result = await saveTax(id, latest.current).catch(() => ({ ok: false }))
    if (!result.ok) return setSaveState('error')
    setSaveState('saved')
    setSavedAt(hourOf(locale))
    router.refresh()
  }
  /** Whatever is still waiting to be saved, saved now (before a confirmation or a send). */
  const settle = async () => {
    if (!timer.current) return
    clearTimeout(timer.current)
    await flush()
  }
  /** A change: kept on the page at once, saved after a short wait (a text) or at once. */
  const change = (next: TaxAnswers, wait = 0) => {
    latest.current = next
    setAnswers(next)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), wait)
  }
  const set = <K extends keyof TaxAnswers>(key: K, value: TaxAnswers[K], wait = 0) => {
    const next = { ...latest.current }
    if (value === undefined || value === '') delete next[key]
    else next[key] = value
    change(next, wait)
  }
  const rows = answers.residences ?? []
  const setRow = (i: number, row: Residence, wait = 0) =>
    set(
      'residences',
      (latest.current.residences ?? []).map((r, j) => (j === i ? row : r)),
      wait,
    )
  const controllingOf = (personId: string): ControllingAnswer =>
    answers.controlling?.find((c) => c.personId === personId) ?? { personId }
  const setPerson = (answer: ControllingAnswer, wait = 0) => {
    const rest = (latest.current.controlling ?? []).filter((c) => c.personId !== answer.personId)
    set('controlling', [...rest, answer], wait)
  }
  const toggleNoTin = (key: string, open: boolean) =>
    setNoTinOpen((s) => {
      const next = new Set(s)
      if (open) next.add(key)
      else next.delete(key)
      return next
    })

  // The questions as they stand: answered here, else proposed.
  const proposed = 'answers' in view.proposal ? view.proposal.answers : null
  const questions = Object.fromEntries(
    QUESTIONS.map((q) => [q, answers[q] ?? proposed?.[q] ?? null]),
  ) as Record<Question, YesNo | null>
  const status: TaxStatus | null = statusOf(questions)
  const giin = answers.giin ?? ''
  // The confirmation holds while nothing it rested on changed on the page (`confirmationHolds`).
  const confirmed =
    view.confirmed !== null &&
    view.taxStatus === status &&
    sameQuestions(view.questions, questions) &&
    (view.answers.giin ?? '') === giin
  const us = answers.us === 'yes'

  const yesNo = (key: 'us' | Question, legend: string, more?: React.ReactNode) => (
    <RadioCards legend={legend} row more={more}>
      {(['no', 'yes'] as const).map((v) => (
        <RadioCard
          key={v}
          name={`et-${key}`}
          value={v}
          label={texts[`inv.et.${v}`]}
          checked={(key === 'us' ? (answers.us ?? 'no') : questions[key]) === v}
          onChange={() => set(key, v)}
        />
      ))}
    </RadioCards>
  )

  /** « Pourquoi pas de numéro fiscal ? » (v29 points 17 and 20 b), the second explained. */
  const reasons = (
    key: string,
    value: NoTin | undefined,
    onChange: (noTin: NoTin | undefined, wait?: number) => void,
    person: boolean,
  ) => (
    <div className="inv-stack inv-gap12">
      <RadioCards legend={texts['inv.et.no_tin.legend']}>
        {NO_TIN_REASONS.map((reason) => (
          <RadioCard
            key={reason}
            name={`et-no-tin-${key}`}
            value={reason}
            label={
              reason === 'cannot_obtain' && person
                ? texts['inv.et.no_tin.cannot_obtain.person']
                : texts[`inv.et.no_tin.${reason}`]
            }
            description={
              reason === 'cannot_obtain' ? texts['inv.et.no_tin.cannot_obtain.help'] : undefined
            }
            checked={value?.reason === reason}
            onChange={() =>
              onChange(
                reason === 'cannot_obtain' ? { reason, text: value?.text ?? '' } : { reason },
              )
            }
          />
        ))}
      </RadioCards>
      {value?.reason === 'cannot_obtain' && (
        <TextArea
          label={texts['inv.et.no_tin.why']}
          value={value.text ?? ''}
          onChange={(text) =>
            onChange({ reason: 'cannot_obtain', text: text.slice(0, NO_TIN_TEXT_MAX) }, TYPING_MS)
          }
          maxLength={NO_TIN_TEXT_MAX}
          rows={2}
          locale={locale}
        />
      )}
      <div>
        <Button
          variant="tertiary"
          size="sm"
          onClick={() => {
            toggleNoTin(key, false)
            onChange(undefined)
          }}
        >
          {texts['inv.et.no_tin.back']}
        </Button>
      </div>
    </div>
  )

  const residence = (
    <section className="iv-box inv-stack inv-gap12" aria-labelledby="et-h-residence">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="et-h-residence">
          {texts['inv.et.residence.title']}
        </h2>
      </div>
      {rows.map((row, i) => {
        const fixed = i === 0 && Boolean(view.register.country)
        const key = `r${i}`
        const without = Boolean(row.noTin) || noTinOpen.has(key)
        const registerTin = i === 0 && !row.tin && !row.noTin ? view.register.tin : null
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a row is its place in the list
          <div key={i} id={`et-res-${i}`} className="inv-stack inv-gap8">
            <div className={fixed ? 'inv-et-row' : 'inv-et-row inv-et-row--added'}>
              {fixed ? (
                <TextField
                  label={texts['inv.et.country']}
                  value={residenceNames[0] ?? ''}
                  readOnly
                  locale={locale}
                />
              ) : (
                <Combobox
                  id={`et-res-country-${i}`}
                  label={texts['inv.et.country']}
                  entries={countries}
                  value={row.country ?? null}
                  onChange={(country) => {
                    const { country: _, ...rest } = row
                    setRow(i, country ? { ...rest, country } : rest)
                  }}
                  locale={locale}
                />
              )}
              {without ? (
                reasons(
                  key,
                  row.noTin,
                  (noTin, wait) => {
                    const { noTin: _, ...rest } = row
                    setRow(i, noTin ? { ...rest, noTin } : rest, wait)
                  },
                  false,
                )
              ) : (
                <TextField
                  label={texts['inv.et.tin']}
                  value={row.tin ?? registerTin ?? ''}
                  placeholder={fixed ? undefined : texts['inv.et.tin.placeholder']}
                  maxLength={TIN_MAX}
                  autoComplete="off"
                  onChange={(e) => {
                    const { tin: _, ...rest } = row
                    const tin = e.target.value
                    setRow(i, tin.trim() ? { ...rest, tin } : rest, TYPING_MS)
                  }}
                  help={
                    registerTin ? (
                      <Mark icon="entity" text={texts['inv.et.tin.register']} />
                    ) : row.tin && typedBy ? (
                      <Mark icon="edit" text={typedBy} />
                    ) : undefined
                  }
                  locale={locale}
                />
              )}
              {!fixed && (
                <IconButton
                  icon="delete"
                  label={texts['inv.et.remove']}
                  onClick={() => {
                    const all = latest.current.residences ?? []
                    setRemoved({
                      row,
                      at: i,
                      name: countries.find((c) => c.value === row.country)?.label ?? '',
                    })
                    set(
                      'residences',
                      all.filter((_, j) => j !== i),
                    )
                    toggleNoTin(key, false)
                    document.getElementById('et-add')?.focus()
                  }}
                />
              )}
            </div>
            {rows.length > 1 && !without && (
              <p className="iv-t-footnote inv-flat">
                <button type="button" className="iv-link" onClick={() => toggleNoTin(key, true)}>
                  {texts['inv.et.no_tin.row']}
                </button>
              </p>
            )}
          </div>
        )
      })}
      <div className="inv-stack inv-gap8">
        {rows.length < RESIDENCES_MAX && (
          <div>
            <Button
              id="et-add"
              variant="tertiary"
              size="sm"
              icon="add"
              onClick={() => {
                set('residences', [...(latest.current.residences ?? []), {}])
                setFocusRow(rows.length)
              }}
            >
              {texts['inv.et.add']}
            </Button>
          </div>
        )}
        {rows.length === 1 && !rows[0]?.noTin && !noTinOpen.has('r0') && (
          <p className="iv-t-footnote inv-flat">
            <button type="button" className="iv-link" onClick={() => toggleNoTin('r0', true)}>
              {texts['inv.et.no_tin.link']}
            </button>
          </p>
        )}
      </div>
    </section>
  )

  const usPart = (
    <div className="inv-stack inv-gap8" id="et-us">
      {yesNo('us', texts['inv.et.us'])}
      <p className="iv-field__help">{texts['inv.et.us.help']}</p>
      {us && (
        <div className="inv-stack inv-gap8">
          <StatusBanner tone="warning" title={texts['inv.et.us.title']} locale={locale}>
            {contact?.name
              ? say('inv.et.us.body', { name: contact.name })
              : texts['inv.et.us.body.unnamed']}
            {dates.callback ? (
              <span className="iv-confirm__done">
                <Icon name="check-circle" size="sm" />
                {say('inv.et.us.callback.done', { date: dates.callback })}
              </span>
            ) : (
              view.can.callback && (
                <span className="inv-et-callback">
                  <Button
                    variant="secondary"
                    size="sm"
                    busy={busy}
                    onClick={() =>
                      start(async () => {
                        setCallbackFailed(false)
                        await settle()
                        const r = await askCallback(id).catch(() => ({ ok: false }))
                        if (r.ok) router.refresh()
                        else setCallbackFailed(true)
                      })
                    }
                  >
                    {texts['inv.et.us.callback']}
                  </Button>
                </span>
              )
            )}
          </StatusBanner>
          {callbackFailed && (
            <StatusBanner tone="error" locale={locale}>
              {texts['inv.et.us.callback.failed']}
            </StatusBanner>
          )}
          <p className="iv-t-caption iv-muted inv-flat">{texts['inv.et.us.demo']}</p>
        </div>
      )}
    </div>
  )

  // The status's provenance: the register's proposal while the answers are its own, else the
  // answers, or the one answer a financial institution rests on (v31 19, v46 2 b).
  const fromProposal =
    proposed !== null && 'activityCode' in view.proposal && sameQuestions(questions, proposed)
  const provenance =
    status === 'financial_institution'
      ? texts['inv.et.status.from.answer']
      : fromProposal && 'activityCode' in view.proposal
        ? say('inv.et.status.from.proposal', {
            code: view.proposal.activityCode,
            year: String(view.proposal.year),
          })
        : texts['inv.et.status.from.answers']
  const giinWrong = status === 'financial_institution' && !validGiin(giin)
  const confirm = () =>
    start(async () => {
      setStatusFailed(false)
      await settle()
      const r = await confirmStatus(id, true).catch(() => ({ ok: false }))
      if (r.ok) {
        setEditingStatus(false)
        router.refresh()
      } else setStatusFailed(true)
    })
  const reopen = () =>
    start(async () => {
      setStatusFailed(false)
      const r = await confirmStatus(id, false).catch(() => ({ ok: false }))
      if (r.ok) {
        setEditingStatus(true)
        router.refresh()
      } else setStatusFailed(true)
    })
  const sentence =
    status === 'financial_institution'
      ? texts['inv.et.sentence.financial_institution']
      : status === 'active_nfe'
        ? texts['inv.et.sentence.active']
        : questions.investmentIncome === 'yes' && questions.investmentAssets === 'yes'
          ? texts['inv.et.sentence.passive.both']
          : questions.investmentIncome === 'yes'
            ? texts['inv.et.sentence.passive.income']
            : texts['inv.et.sentence.passive.assets']
  const folded = confirmed && !editingStatus

  const statusPart = (
    <section className="inv-stack inv-gap16" aria-labelledby="et-h-status">
      <h2 className="iv-t-headline" id="et-h-status">
        {texts['inv.et.status.title']}
      </h2>
      {folded ? (
        <div className="inv-stack inv-gap4">
          <p className="iv-field__label inv-flat">{texts['inv.et.status.answers']}</p>
          <p className="iv-t-body inv-flat">{sentence}</p>
          {status === 'financial_institution' && giin && (
            <KeyValue stacked items={[{ label: texts['inv.et.giin'], value: giin }]} />
          )}
        </div>
      ) : (
        <>
          <p className="iv-t-subhead inv-flat">
            {proposed ? texts['inv.et.status.lead'] : texts['inv.et.status.lead.none']}
          </p>
          {'reason' in view.proposal && status === null && (
            <Note>
              {say('inv.et.status.none', {
                why: texts[`inv.et.status.none.${view.proposal.reason}`],
              })}
            </Note>
          )}
          <div className="inv-stack inv-gap8">
            {yesNo(
              'financialInstitution',
              texts['inv.et.q.financialInstitution'],
              questions.financialInstitution === 'yes' ? (
                <div id="et-giin">
                  <TextField
                    label={texts['inv.et.giin']}
                    value={giin}
                    maxLength={19}
                    autoComplete="off"
                    onChange={(e) => {
                      const typed = e.target.value.toUpperCase()
                      // Never while typing: an error shown goes once the GIIN is right.
                      if (giinError && validGiin(typed)) setGiinError(false)
                      set('giin', typed.trim() ? typed : undefined, TYPING_MS)
                    }}
                    onBlur={(e) =>
                      setGiinError(Boolean(e.target.value.trim()) && !validGiin(e.target.value))
                    }
                    help={texts['inv.et.giin.help']}
                    error={giinError && <span role="alert">{texts['inv.et.giin.error']}</span>}
                    locale={locale}
                  />
                </div>
              ) : undefined,
            )}
            <p className="iv-field__help">{texts['inv.et.q.financialInstitution.help']}</p>
          </div>
          {questions.financialInstitution !== 'yes' && (
            <>
              <div className="inv-stack inv-gap8">
                {yesNo('investmentIncome', texts['inv.et.q.investmentIncome'])}
                <p className="iv-field__help">{texts['inv.et.q.investmentIncome.help']}</p>
              </div>
              {yesNo('investmentAssets', texts['inv.et.q.investmentAssets'])}
            </>
          )}
        </>
      )}
      <section className="iv-box inv-stack inv-gap12" aria-labelledby="et-h-status-box">
        <div className="iv-box__head">
          <h3 className="iv-box__title" id="et-h-status-box">
            {status && !folded ? texts['inv.et.status.proposed'] : texts['inv.et.status.box']}
          </h3>
          {folded && <Badge tone="success">{texts['inv.et.status.confirmed']}</Badge>}
        </div>
        {status ? (
          <>
            <KeyValue
              stacked
              items={[
                {
                  label: texts['inv.et.status.label'],
                  value: (
                    <>
                      {texts[`inv.et.status.${status}`]}{' '}
                      <Mark
                        icon="fact-check"
                        text={
                          folded && dates.confirmed && view.confirmed
                            ? view.confirmed.by.you
                              ? say('inv.et.status.confirmed.by', { date: dates.confirmed })
                              : say('inv.et.status.confirmed.by.other', {
                                  name: view.confirmed.by.name,
                                  date: dates.confirmed,
                                })
                            : provenance
                        }
                      />
                    </>
                  ),
                },
              ]}
            />
            <p className="iv-t-footnote inv-flat">{texts[`inv.et.status.note.${status}`]}</p>
            {statusFailed && (
              <StatusBanner tone="error" locale={locale}>
                {texts['inv.et.status.failed']}
              </StatusBanner>
            )}
            <div className="iv-box__foot">
              {folded ? (
                <Button variant="tertiary" size="sm" busy={busy} onClick={reopen}>
                  {texts['inv.et.status.edit']}
                </Button>
              ) : (
                <Button
                  id="et-confirm"
                  variant="secondary"
                  size="sm"
                  icon="check"
                  busy={busy}
                  // A GIIN still owed or wrong holds the confirmation (v31 19 b).
                  disabled={giinWrong || !view.can.fill}
                  aria-describedby={giinWrong ? 'et-giin' : undefined}
                  onClick={confirm}
                >
                  {texts['inv.et.status.confirm']}
                </Button>
              )}
            </div>
          </>
        ) : (
          <>
            <KeyValue
              stacked
              items={[
                {
                  label: texts['inv.et.status.label'],
                  value: <span className="iv-muted">{texts['inv.et.status.pending']}</span>,
                },
              ]}
            />
            <p className="iv-t-footnote inv-flat">{texts['inv.et.status.pending.note']}</p>
          </>
        )}
      </section>
    </section>
  )

  const personCard = (p: Person) => {
    const answer = controllingOf(p.personId)
    const key = `p-${p.personId}`
    const without = Boolean(answer.noTin) || noTinOpen.has(key)
    const left = !p.country ? 2 : numbered(answer) ? 0 : 1
    return (
      <FoldCard
        key={p.personId}
        id={`et-person-${p.personId}`}
        title={p.name}
        meta={p.meta}
        lead={{ person: p.name }}
        state={
          left === 0
            ? 'done'
            : {
                tone: 'warning',
                label:
                  left === 1
                    ? texts['inv.et.person.left.one']
                    : say('inv.et.person.left.other', { n: String(left) }),
              }
        }
        locale={locale}
      >
        {!p.country ? (
          <div className="inv-stack inv-gap8">
            <Note icon="info">{texts['inv.et.person.no_residence']}</Note>
            <p className="inv-flat">
              <NextLink className="iv-link" href={p.card}>
                {texts['inv.et.person.card']}
              </NextLink>
            </p>
          </div>
        ) : (
          <div className="inv-stack inv-gap8">
            <div className="inv-et-row">
              <TextField
                label={texts['inv.et.country']}
                value={p.countryName}
                readOnly
                locale={locale}
              />
              {without ? (
                reasons(
                  key,
                  answer.noTin,
                  (noTin, wait) => {
                    const { noTin: _, ...rest } = answer
                    setPerson(noTin ? { ...rest, noTin } : rest, wait)
                  },
                  true,
                )
              ) : (
                <TextField
                  label={texts['inv.et.tin']}
                  value={answer.tin ?? ''}
                  maxLength={TIN_MAX}
                  autoComplete="off"
                  onChange={(e) => {
                    const { tin: _, ...rest } = answer
                    const tin = e.target.value
                    setPerson(tin.trim() ? { ...rest, tin } : rest, TYPING_MS)
                  }}
                  help={answer.tin && typedBy ? <Mark icon="edit" text={typedBy} /> : undefined}
                  locale={locale}
                />
              )}
            </div>
            {!without && (
              <p className="iv-t-footnote inv-flat">
                <button type="button" className="iv-link" onClick={() => toggleNoTin(key, true)}>
                  {texts['inv.et.no_tin.person']}
                </button>
              </p>
            )}
          </div>
        )}
      </FoldCard>
    )
  }

  const personsPart = status === 'passive_nfe' && (
    <section className="inv-stack inv-gap16" aria-labelledby="et-h-persons" id="et-persons">
      <h2 className="iv-t-headline" id="et-h-persons">
        {texts['inv.et.persons.title']}
      </h2>
      {view.controlling.state === 'list' ? (
        <>
          <p className="iv-t-subhead inv-flat">
            {persons.some((p) => p.basis === 'legal_representative')
              ? texts['inv.et.persons.lead.representative']
              : texts['inv.et.persons.lead']}
          </p>
          <FoldCards label={texts['inv.et.persons.title']}>{persons.map(personCard)}</FoldCards>
        </>
      ) : (
        // « Ouvrir Détention et contrôle » waits for INV-63's page: the words alone (#897).
        <Note icon="info">{texts[`inv.et.persons.${view.controlling.state}`]}</Note>
      )}
    </section>
  )

  // The form (v269 point 5, v31 21, v46 3): who signs it, and where it stands.
  const form = view.form
  const signer = form.signer
  // Her address on file is the only one: a line says it, nothing to type (D1 (suite) v54 2).
  const knownEmail = signer && !signer.reachable ? signer.email : null
  const inviteEmail = knownEmail ?? typedEmail
  const ready = view.missing.length === 0
  const several = form.representatives.length > 1
  const choosing = several && form.state === 'to_sign' && mode === 'fill'
  // A legal representative with no access is invited with the form, once 1vest validated her
  // powers (#1152, D1 (suite) v51): the address is asked then, checked on the click.
  const inviting = Boolean(signer && !signer.reachable)
  /** « d’Aurélie Montclar »: the signer's name after « de ». */
  const ofName = signer ? say(ofPersonKey(signer.name), { name: signer.name }) : ''
  const focusEmail = () => document.getElementById('et-invite-email')?.focus()
  const sendForSignature = () => {
    const typed = inviteEmail.trim()
    setOutside(false)
    if (inviting && !knownEmail) {
      const problem = !typed
        ? say('inv.et.invite.email.required', { ofName })
        : EMAIL.test(typed)
          ? null
          : texts['inv.et.invite.email.invalid']
      setEmailError(problem)
      if (problem) return focusEmail()
    }
    start(async () => {
      setFormFailed(false)
      await settle()
      const r = await sendForm(id, true, inviting ? typed : undefined).catch(() => null)
      if (r?.ok) {
        setFormToast(
          say(inviting ? 'inv.et.invite.toast' : 'inv.et.form.sent.toast', {
            name: signer?.name ?? '',
          }),
        )
        router.refresh()
      } else if (inviting && r && !r.ok && r.fields?.email) {
        // `core` judged the address: outside the demo mailbox, already in use, or no address.
        // Her powers or her address on file changed meanwhile (`powers_not_accepted`, an address
        // put on file, `not_this_person`, or the line's refused): the page read again says it.
        const code = r.fields.email
        if (code === 'powers_not_accepted' || code === 'not_this_person' || knownEmail) {
          router.refresh()
          return
        }
        setOutside(code === 'outside_demo_mailbox')
        setEmailError(
          code === 'outside_demo_mailbox'
            ? texts['inv.et.invite.email.outside']
            : code === 'required'
              ? say('inv.et.invite.email.required', { ofName })
              : code === 'invalid'
                ? texts['inv.et.invite.email.invalid']
                : say('inv.et.invite.email.taken', { ofName }),
        )
        focusEmail()
      } else if (r && !r.ok && r.status === 409) {
        // Her powers or the answers changed meanwhile: the page read again says what holds it.
        router.refresh()
      } else setFormFailed(true)
    })
  }
  const cancelSending = () =>
    start(async () => {
      setFormFailed(false)
      const r = await sendForm(id, false).catch(() => ({ ok: false }))
      if (r.ok) router.refresh()
      else setFormFailed(true)
    })
  // « Renvoyer l'invitation » (v51 3 b): a new link of 14 days, to the same address.
  const resend = () =>
    start(async () => {
      setFormFailed(false)
      const r = await resendInvitation(id).catch(() => null)
      if (r?.ok) {
        setFormToast(say('inv.et.invite.toast', { name: signer?.name ?? '' }))
        router.refresh()
      } else if (r && !r.ok && r.status === 409) router.refresh()
      else setFormFailed(true)
    })
  const formHref = `${dossierPath(id)}/fiscalite/formulaire`
  const invitation = form.invitation
  const lineState =
    form.state === 'signed'
      ? 'accepted'
      : form.state === 'sent'
        ? invitation?.expired
          ? 'todo'
          : 'checking'
        : 'todo'
  const lineLabel =
    form.state === 'signed'
      ? texts['inv.et.form.signed']
      : form.state === 'sent'
        ? signer?.you && mode !== 'fill'
          ? texts['inv.et.form.to_sign.you']
          : invitation && !invitation.openedAt
            ? invitation.expired
              ? texts['inv.et.invite.expired']
              : texts['inv.et.invite.sent']
            : texts['inv.et.form.sent']
        : form.resign
          ? texts['inv.et.form.resign']
          : texts['inv.et.form.to_sign']
  const assignee = signer
    ? {
        name: signer.name,
        label: signer.you
          ? texts['inv.et.form.representative.you']
          : say('inv.et.form.representative', { name: signer.name }),
      }
    : undefined
  const formTitle = signer
    ? texts['inv.et.form.name']
    : form.representatives.length === 0
      ? texts['inv.et.form.none']
      : texts['inv.et.form.choose']

  let formMeta: React.ReactNode = texts['inv.et.form.meta']
  let formAction: React.ReactNode = null
  let formBelow: React.ReactNode = null
  /** Under the list, not in the line ((suite) v50 3 a). */
  let formAfter: React.ReactNode = null
  // To send (v46 3 b-c, v51 1-2): under the choice, the address when she is invited, the button,
  // « Voir le formulaire », and the sentence that says why the button waits or what follows.
  let toSend: React.ReactNode = null
  if (form.state === 'signed' && form.signed && dates.signed) {
    formMeta = say(`inv.et.form.signed.line.${form.signed.method}`, {
      name: form.signed.name,
      date: dates.signed.date,
      time: dates.signed.time,
    })
    formAction = (
      <DocumentOpen
        className="iv-button iv-button--secondary iv-button--sm"
        href={formHref}
        title={texts['inv.et.form.title']}
        made
        locale={locale}
      >
        {texts['inv.et.form.open']}
      </DocumentOpen>
    )
    // « Modifier » in review: an answer changed reopens it ((suite) v50 3 a).
    if (state === 'in_review' && mode === 'fill')
      formAfter = <p className="iv-t-caption iv-muted">{texts['inv.et.form.signed.editing']}</p>
    else formBelow = <Note icon="info">{texts['inv.et.form.signed.note']}</Note>
  } else if (form.state === 'sent' && form.sent && dates.sent) {
    if (signer?.you) {
      // v31 21 e: the legal representative reads the form, then signs it (INV-68).
      formMeta = say('inv.et.form.reader.sent', { name: form.sent.by.name, date: dates.sent.date })
      formAction = view.can.sign && (
        <NextLink
          className="iv-button iv-button--primary iv-button--sm"
          href={`${dossierPath(id)}/fiscalite/signer`}
        >
          {texts['inv.et.form.reader.sign']}
        </NextLink>
      )
    } else if (invitation?.expired && dates.invited) {
      // v51 3 b: the link past its 14 days, unsigned; sent again without the field.
      formMeta = say('inv.et.invite.expired.line', {
        date: dates.invited.date,
        until: dates.invited.until,
      })
      formAction = view.can.resend && (
        <Button variant="secondary" size="sm" icon="send" busy={busy} onClick={resend}>
          {texts['inv.et.invite.resend']}
        </Button>
      )
    } else {
      const cancel = view.can.cancel && (
        <Button variant="tertiary" size="sm" busy={busy} onClick={cancelSending}>
          {texts['inv.et.form.cancel']}
        </Button>
      )
      formAction = cancel
      if (invitation && dates.invited && !dates.invited.opened) {
        // v51 3 a: sent with the invitation, its address and the end of its link.
        formMeta = say('inv.et.invite.sent.line', {
          date: dates.invited.date,
          time: dates.invited.time,
          email: invitation.email,
          until: dates.invited.until,
        })
        formBelow = mode === 'fill' && <Note icon="info">{texts['inv.et.invite.sent.note']}</Note>
      } else {
        // (suite) v50 1 d: her access opened, the line of 21 b with when.
        formMeta = dates.invited?.opened
          ? say('inv.et.invite.opened', {
              name: signer?.name ?? '',
              date: dates.sent.date,
              time: dates.sent.time,
              openedDate: dates.invited.opened.date,
              openedTime: dates.invited.opened.time,
            })
          : say('inv.et.form.sent.line', {
              name: signer?.name ?? '',
              date: dates.sent.date,
              time: dates.sent.time,
            })
        formBelow = mode === 'fill' && <Note icon="info">{texts['inv.et.form.sent.note']}</Note>
      }
    }
  } else if (mode !== 'fill') {
    // v31 21 d: the legal representative before the form is sent; no button.
    if (signer?.you)
      formMeta = preparer
        ? say('inv.et.form.reader.before', { name: preparer })
        : texts['inv.et.form.reader.before.unnamed']
  } else if (form.representatives.length === 0) {
    // v46 3 a: nobody to sign; the role is given in « Personnes ».
    formAction = (
      <Button variant="secondary" size="sm" icon="lock" disabled aria-describedby="et-form-why">
        {texts['inv.et.form.send.unnamed']}
      </Button>
    )
    formBelow = (
      <p className="iv-t-footnote inv-flat" id="et-form-why">
        {texts['inv.et.form.none.body']}{' '}
        <NextLink className="iv-link" href={people}>
          {texts['inv.et.form.none.open']}
        </NextLink>
      </p>
    )
  } else {
    // (suite) v50 3 b: an answer changed after the signature, the form to sign again.
    if (form.resign && dates.previous)
      formMeta = say('inv.et.form.resign.line', {
        date: dates.previous.changed,
        signed: dates.previous.signed,
      })
    const name = signer?.name ?? ''
    const powers = inviting ? signer?.powers : null
    const canSend =
      Boolean(signer) && ready && view.can.send && (!inviting || powers === 'validated')
    // Another legal representative: who already has access (v51 1 a), or any (1 b).
    const reachableOther = form.representatives.find(
      (r) => r.personId !== signer?.personId && r.reachable,
    )
    const anyOther = form.representatives.find(
      (r) => r.personId !== signer?.personId && (r.reachable || r.powers === 'validated'),
    )
    const why = !signer
      ? texts['inv.et.form.who.first']
      : powers === 'in_review'
        ? reachableOther
          ? say('inv.et.invite.review.other', { name, other: reachableOther.name })
          : say('inv.et.invite.review', { name })
        : powers === 'to_correct'
          ? anyOther
            ? say('inv.et.invite.correct.other', { ofName, other: anyOther.name })
            : say('inv.et.invite.correct', { ofName })
          : !canSend
            ? texts['inv.et.form.locked']
            : inviting
              ? say('inv.et.invite.ready', { ofName })
              : say('inv.et.form.ready', { name })
    toSend = (
      <>
        {inviting && powers === 'validated' && knownEmail && (
          <p className="iv-hstack inv-et-known">
            <Icon name="mail" />
            <span>
              {bold(
                say('inv.et.invite.email.own', { ofName, name, email: knownEmail }),
                knownEmail,
              )}
            </span>
          </p>
        )}
        {inviting && powers === 'validated' && !knownEmail && (
          // The help stays beside the error (v54 1 b): field, error, help, then « Utiliser … ».
          <div className="inv-et-invite">
            <TextField
              id="et-invite-email"
              type="email"
              autoComplete="off"
              label={say('inv.et.invite.email', { ofName })}
              help={texts['inv.et.invite.email.help']}
              errorRef={emailError ? 'et-invite-email-error et-invite-email-help' : undefined}
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              locale={locale}
            />
            {emailError && (
              <>
                <p className="iv-field__error" id="et-invite-email-error" role="alert">
                  {emailError}
                </p>
                <p className="iv-field__help" id="et-invite-email-help">
                  {texts['inv.et.invite.email.help']}
                </p>
              </>
            )}
            {outside && form.demoAddress && (
              <Button
                variant="tertiary"
                size="sm"
                onClick={() => {
                  setInviteEmail(form.demoAddress ?? '')
                  setEmailError(null)
                  setOutside(false)
                  focusEmail()
                }}
              >
                {say('inv.et.invite.email.use', {
                  address: `${form.demoAddress.slice(0, form.demoAddress.indexOf('@'))}@…`,
                })}
              </Button>
            )}
          </div>
        )}
        <div className="iv-hstack">
          <Button
            variant="secondary"
            size="sm"
            icon={canSend ? 'send' : 'lock'}
            disabled={!canSend}
            busy={busy}
            aria-describedby="et-form-why"
            onClick={sendForSignature}
          >
            {!signer
              ? texts['inv.et.form.send.unnamed']
              : inviting
                ? say('inv.et.invite.send', { name })
                : say('inv.et.form.send', { name })}
          </Button>
          {canSend && (
            <DocumentOpen
              className="iv-link iv-t-footnote"
              href={formHref}
              title={texts['inv.et.form.title']}
              made
              locale={locale}
            >
              {texts['inv.et.form.view']}
            </DocumentOpen>
          )}
        </div>
        <p className="iv-t-caption iv-muted" id="et-form-why">
          {why}
        </p>
      </>
    )
  }

  const formPart = (
    <section className="inv-stack inv-gap12" aria-labelledby="et-h-form">
      <h2 className="iv-t-headline" id="et-h-form">
        {texts['inv.et.form.title']}
      </h2>
      <div className="inv-et-form">
        <Requirements>
          <RequirementItem
            icon="signature"
            title={signer ? texts['inv.et.form.name'] : formTitle}
            state={lineState}
            stateLabel={lineLabel}
            assignee={assignee}
            meta={signer ? formMeta : texts['inv.et.form.meta']}
            action={formAction || undefined}
            below={formBelow || undefined}
            locale={locale}
          />
        </Requirements>
        {formAfter}
      </div>
      {choosing && (
        <div className="inv-stack inv-gap8">
          <RadioCards legend={texts['inv.et.form.who']}>
            {form.representatives.map((r) => (
              <RadioCard
                key={r.personId}
                name="et-signer"
                value={r.personId}
                label={r.name}
                // Her powers, for one with no access yet (v51 1 and 2).
                description={
                  [offices[r.personId], r.reachable ? '' : texts[`inv.et.powers.${r.powers}`]]
                    .filter(Boolean)
                    .join(' · ') || undefined
                }
                checked={answers.signerId === r.personId}
                onChange={() => {
                  setEmailError(null)
                  setOutside(false)
                  set('signerId', r.personId)
                }}
              />
            ))}
          </RadioCards>
          <p className="iv-field__help">{texts['inv.et.form.who.help']}</p>
        </div>
      )}
      {toSend && <div className="inv-stack inv-gap8">{toSend}</div>}
      {formFailed && (
        <StatusBanner tone="error" locale={locale}>
          {texts['inv.et.form.failed']}
        </StatusBanner>
      )}
    </section>
  )

  // « Modifier » in review ((suite) v50 3): the review's box gives way to a banner atop, which
  // says nothing leaves while no answer changes; once one changed, the form is to sign again.
  const reviewed = fill && editing && Boolean(dates.sectionSent)
  const editingBanner =
    reviewed && (state === 'in_review' || form.resign) ? (
      <StatusBanner tone="info" title={texts['inv.et.editing.title']} locale={locale}>
        {state === 'in_review'
          ? say('inv.et.editing.body', { date: dates.sectionSent ?? '' })
          : say('inv.et.editing.changed', { date: dates.sectionSent ?? '' })}
      </StatusBanner>
    ) : null
  const editForm = (
    <>
      {editingBanner}
      {residence}
      {usPart}
      {!us && statusPart}
      {!us && personsPart}
      {!us && formPart}
    </>
  )

  // The answers as a list: sent for review, read by who may not change them, or gone whole.
  const kv = (r: Residence | ControllingAnswer, country: string) =>
    r.tin ? `${country}, ${r.tin}` : r.noTin ? `${country}, ${texts['inv.et.kv.no_tin']}` : country
  const unanswered = <span className="iv-muted">{common.unanswered}</span>
  const summary = [
    ...view.residences.map((r, i) => ({
      key: `res-${i}`,
      label: texts['inv.et.kv.residence'],
      value: r.country ? kv(r, residenceNames[i] ?? r.country) : unanswered,
    })),
    {
      key: 'us',
      label: texts['inv.et.kv.us'],
      value: view.answers.us ? texts[`inv.et.${view.answers.us}`] : texts['inv.et.no'],
    },
    ...(view.answers.us === 'yes'
      ? []
      : [
          {
            key: 'status',
            label: texts['inv.et.kv.status'],
            value: view.taxStatus ? texts[`inv.et.status.${view.taxStatus}`] : unanswered,
          },
          ...(view.taxStatus === 'financial_institution'
            ? [
                {
                  key: 'giin',
                  label: texts['inv.et.kv.giin'],
                  value: view.answers.giin ?? unanswered,
                },
              ]
            : []),
          ...(view.taxStatus === 'passive_nfe'
            ? persons.map((p) => {
                const a = view.answers.controlling?.find((c) => c.personId === p.personId)
                return {
                  key: p.personId,
                  label: p.name,
                  value: a && numbered(a) ? kv(a, p.countryName) : unanswered,
                }
              })
            : []),
          { key: 'form', label: texts['inv.et.kv.form'], value: lineLabel },
        ]),
  ]
  const list = (
    <section className="iv-box inv-stack inv-gap12" aria-labelledby="et-h-sent">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="et-h-sent">
          {mode === 'reader' ? common.readerAnswers : texts['inv.et.title']}
        </h2>
        {mode === 'reader' ? (
          <Badge tone="warning">{common.readerBadge}</Badge>
        ) : mode === 'sent' ? (
          <Badge tone="info">{common.sentBadge}</Badge>
        ) : state === 'in_review' ? (
          <Badge tone="info">{common.reviewState}</Badge>
        ) : null}
      </div>
      {mode === 'sent' && sentBanner ? (
        <StatusBanner tone="info" wide title={sentBanner.title} locale={locale}>
          {sentBanner.body}
        </StatusBanner>
      ) : (
        mode === 'fill' &&
        review && (
          <StatusBanner tone="info" title={review.title} locale={locale}>
            {review.body}
          </StatusBanner>
        )
      )}
      <KeyValue stacked items={summary} />
      {fill && (
        <div className="iv-box__foot">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setSentNow(false)
              setEditing(true)
            }}
          >
            {common.edit}
          </Button>
        </div>
      )}
    </section>
  )

  const main = (
    <div className="inv-stack inv-gap24">
      {note ? (
        <p className="iv-note inv-flat">
          <Icon name="visibility" />
          <span>{note}</span>
        </p>
      ) : (
        <p className="iv-t-subhead inv-flat">{texts['inv.et.lead']}</p>
      )}
      {editing && fill ? editForm : list}
      {/* The legal representative signs from her reading of the section (v31 21 d, e). */}
      {!editing && mode !== 'fill' && signer?.you && view.answers.us !== 'yes' && formPart}
      {pieces.length > 0 && (
        <section className="inv-stack inv-gap12" aria-labelledby="et-h-pieces">
          <div className="inv-ei-reqs">
            <SectionPieces id={id} pieces={pieces} texts={pieceTexts} locale={locale} />
          </div>
        </section>
      )}
    </div>
  )

  const side = (
    <>
      <section className="iv-box inv-stack inv-gap8" aria-labelledby="et-h-why">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="et-h-why">
            {texts['inv.et.why.title']}
          </h2>
        </div>
        <p className="iv-t-footnote">{texts['inv.et.why.body']}</p>
      </section>
      <section className="iv-box inv-stack inv-gap8" aria-labelledby="et-h-help">
        <h2 className="iv-t-headline" id="et-h-help">
          {common.helpTitle}
        </h2>
        <p className="iv-t-footnote">{common.helpBody}</p>
        <ContactCard contact={contact} plain locale={locale} />
      </section>
    </>
  )

  const send = () => {
    if (busy) return
    setSendFailed(false)
    start(async () => {
      await settle()
      const result = await sendTax(id).catch(() => ({ ok: false, status: 500 }))
      // Refused for a reason `core` names (409): the bar takes the reason's sentence once read again.
      if (result.ok && space?.sent) router.push(`${space.sent}tax`)
      else if (result.ok) {
        setEditing(false)
        setSentNow(true)
        setToast(true)
        router.refresh()
      } else if (result.status === 409) router.refresh()
      else setSendFailed(true)
    })
  }

  // The foot (v269): what is still to answer, the form to sign, or why the section cannot go;
  // freed, « Section complète » and « Envoyer pour revue ». A GIIN typed wrong holds it, said once
  // the field is left.
  const open = bar.kind === 'send' && !giinError && (editing || mode === 'sent')
  // In review, « Modifier » opened and no answer changed: the section stays in review (3 a).
  const kept = state === 'in_review' && editing && fill
  // Sent for review before, the section goes back: « Renvoyer pour revue » ((suite) v50 3).
  const sendLabel = reviewed ? texts['inv.et.resend'] : texts['inv.et.send']
  const bare = mode === 'reader' || (mode === 'sent' && !open && !sentNow)
  const fixing = bar.kind === 'send' && giinError
  const waits = bar.kind === 'say' || bar.kind === 'form' || kept || open
  return (
    <Journey
      space={space}
      phases={
        <>
          {phases && <PhaseBar phases={phases} at={at} linkAs={NextLink} locale={locale} />}
          {who && <WhoActs {...who} band locale={locale} />}
        </>
      }
      back={
        <NextLink className="iv-link iv-link--back" href={dossier}>
          <Icon name="chevron-left" />
          {texts['inv.et.back']}
        </NextLink>
      }
      title={texts['inv.et.title']}
      save={
        saveState === 'idle' ? undefined : (
          <SaveState
            state={saveState}
            time={savedAt ?? undefined}
            onRetry={() => void flush()}
            locale={locale}
          />
        )
      }
      left={
        bare
          ? undefined
          : sentNow
            ? { left: 0, nature: 'points', doneSay: common.sentBar }
            : kept
              ? {
                  left: 1,
                  nature: 'points',
                  say: texts['inv.et.editing.bar'],
                  next: { name: '', href: '#et-h-residence' },
                }
              : open
                ? { left: 0, nature: 'points', doneSay: texts['inv.et.bar.signed'] }
                : fixing
                  ? {
                      left: 1,
                      nature: 'points',
                      say: say('inv.et.fix.one', { name: texts['inv.et.missing.giin'] }),
                      next: { name: '', href: '#et-giin' },
                    }
                  : bar.kind === 'left'
                    ? {
                        left: bar.n,
                        nature: 'points',
                        say: bar.say,
                        next: { name: bar.name, href: bar.href },
                      }
                    : bar.kind === 'form'
                      ? {
                          // What the form waits for ((suite) v50 2, v51 1 to 3); to send, the
                          // link to it.
                          left: 1,
                          nature: 'points',
                          say: bar.say,
                          sayNext: bar.next,
                          next: { name: texts['inv.et.bar.to_send.next'], href: '#et-h-form' },
                        }
                      : {
                          left: 1,
                          nature: 'points',
                          say: bar.kind === 'say' ? bar.say : common.reviewState,
                          next: { name: '', href: '#et-h-form' },
                        }
      }
      next={
        bare
          ? undefined
          : sentNow
            ? { href: dossier, label: common.back }
            : open && !kept
              ? { href: '#', label: sendLabel, onClick: send, busy }
              : {
                  href:
                    bar.kind === 'left'
                      ? bar.href
                      : fixing
                        ? '#et-giin'
                        : bar.kind === 'form'
                          ? '#et-h-form'
                          : '#et-h-residence',
                  blocked: true,
                  label: sendLabel,
                }
      }
      // What waits on someone else says « Revenir au dossier » ((suite) v50 2, v51).
      foot={sentNow || bare ? 'none' : waits ? 'later' : 'all'}
      laterHref={dossier}
      texts={{
        railTitle: '',
        railLabel: '',
        later: waits ? common.back : common.later,
        mobile: common.mobile,
        next: sendLabel,
        handoverTitle: common.handoverTitle,
        handoverBody: common.handoverBody,
        close: common.close,
      }}
      locale={locale}
    >
      <div className="inv-tunnel inv-stack inv-gap24">
        <Toasts>
          {toast && (
            <Toast icon="check-circle" onClose={() => setToast(false)} locale={locale}>
              {common.sentToast}
            </Toast>
          )}
          {formToast && (
            <Toast icon="check-circle" onClose={() => setFormToast(null)} locale={locale}>
              {formToast}
            </Toast>
          )}
          {removed && (
            <Toast
              icon="delete"
              action={{
                label: texts['inv.et.undo'],
                onClick: () => {
                  const all = [...(latest.current.residences ?? [])]
                  all.splice(removed.at, 0, removed.row)
                  set('residences', all)
                  setRemoved(null)
                },
              }}
              onClose={() => setRemoved(null)}
              locale={locale}
            >
              {say('inv.et.removed', { country: removed.name })}
            </Toast>
          )}
        </Toasts>
        {sendFailed && (
          <StatusBanner tone="error" wide locale={locale}>
            {texts['inv.et.send.failed']}
          </StatusBanner>
        )}
        {saveState === 'error' && (
          <StatusBanner tone="error" wide locale={locale}>
            {texts['inv.et.save.failed']}
          </StatusBanner>
        )}
        <PageColumns main={main} side={side} stay />
        {!space && <p className="iv-t-caption iv-muted inv-tunnel-risk">{common.risk}</p>}
      </div>
    </Journey>
  )
}
