'use client'

import type { Locale } from '@1vest/i18n'
import {
  Badge,
  Button,
  ContactCard,
  Dialog,
  FileDrop,
  FileRow,
  Icon,
  KeyValue,
  Mark,
  Note,
  PageColumns,
  PhaseBar,
  type Phases,
  RadioCard,
  RadioCards,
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
import { type ReactNode, useEffect, useId, useRef, useState, useTransition } from 'react'
import { putBytes, UploadCap } from '@/components/file/piece'
import { Journey } from '@/components/journey'
import type { SpaceView } from '@/lib/dossier-frame'
import {
  anchorOf,
  type Band,
  type CategoryDecided,
  type IdentityAnswers,
  LONG_MAX,
  REPORT_LINES,
  REQUEST_MAX,
  type RegistryRow,
  type ReportLine,
  type ReportMark,
  SHORT_MAX,
  SIZE_KEYS,
  type SizeKey,
  validLei,
} from '@/lib/entity-identity'
import { type SectionPiece, SectionPieces, type SectionPiecesTexts } from '../section-pieces'
import {
  filePiece,
  type PieceCategory,
  preparePiece,
  reportError,
  saveAnswers,
  sendIdentity,
} from './actions'
import { NatureBlock, type NatureBlockProps } from './nature-block'
import type { Texts } from './texts'
import '../../../../tunnel.css'
import '../dossier.css'
import './identity.css'

/** What the foot says and does (v269): an answer still owed, the send, or why it cannot go. */
export type Bar =
  | { kind: 'left'; n: number; say: string; href: string; name: string }
  | { kind: 'send' }
  | { kind: 'say'; say: string }

export const ACCEPT = 'application/pdf,image/jpeg,image/png'
export const MAX_BYTES = 20 * 1024 * 1024
/** A text answer's wait before it is saved, while it is typed; a choice is saved at once. */
const TYPING_MS = 800

type Piece = { id: string; name: string }
type Sending = { name: string; progress: number } | null

/** The answers as `core` takes them: a LEI that is not one stays on the page, unsaved. */
/** A line's report and what 1vest did with it (D3 v219 state 6): the mark, its value or answer, the request. */
function ReportedMark({ mark }: { mark: ReportMark }) {
  return (
    <>
      <Mark icon="flag" text={mark.text} />
      {mark.detail && (
        <span className="iv-t-caption iv-muted inv-ei-report-detail">{mark.detail}</span>
      )}
      {mark.link && (
        <NextLink className="iv-link iv-t-caption" href={mark.link.href}>
          {mark.link.label}
        </NextLink>
      )}
    </>
  )
}

function cleaned(a: IdentityAnswers): IdentityAnswers {
  const out: IdentityAnswers = { ...a }
  if (out.lei && !validLei(out.lei)) delete out.lei
  return out
}

/** A LEI as typed, its spaces ignored ((suite) v29 point 5). */
const leiOf = (typed: string) => typed.replace(/\s+/g, '').toUpperCase()

/** Why a LEI typed is not one, once the field is left: its length, else its check digits. */
function leiErrorOf(typed: string | undefined, texts: Texts): string | undefined {
  const lei = leiOf(typed ?? '')
  if (!lei || validLei(lei)) return undefined
  return lei.length === 20
    ? texts['lei.check']
    : texts['lei.length'].replace('{{n}}', String(lei.length))
}

/** « 15:30 », Paris time, as `core`'s other times on the page. */
const hourOf = (locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date())

/** A piece to the bucket, then filed in the entity's file (the steps of `piece.tsx`). */
export function usePieceUpload(
  place: { holderId: string; fileId: string },
  category: PieceCategory,
) {
  const [sending, setSending] = useState<Sending>(null)
  const [failed, setFailed] = useState<string | null>(null)
  // The day's uploads are spent: the banner of the demo's limits over the drop zone (#227).
  const [capped, setCapped] = useState(false)
  const upload = async (file: File): Promise<Piece | null> => {
    setFailed(null)
    setCapped(false)
    setSending({ name: file.name, progress: 0 })
    const target = { ...place, category }
    const fail = () => {
      setSending(null)
      setFailed(file.name)
      return null
    }
    const ready = await preparePiece(target, { mimeType: file.type, sizeBytes: file.size }).catch(
      () => null,
    )
    if (ready?.error === 'daily_cap') {
      setSending(null)
      setCapped(true)
      return null
    }
    if (!ready?.ok || !ready.key || !ready.url) return fail()
    const put = await putBytes(ready.url, file, (pct) =>
      setSending({ name: file.name, progress: pct }),
    )
    if (!put) return fail()
    const filed = await filePiece(target, {
      key: ready.key,
      mimeType: file.type,
      name: file.name,
    }).catch(() => null)
    if (!filed?.ok || !filed.id) return fail()
    setSending(null)
    return { id: filed.id, name: filed.title ?? file.name }
  }
  return { sending, failed, capped, uncap: () => setCapped(false), upload }
}

/**
 * INV-62 « Identité de l'entité » (D1 v269 `IdentiteEntite`, v248 `IdentiteEntiteEtats`): the
 * register's box and « Signaler une erreur »; « Ce que le registre ne dit pas », saved as it is
 * typed; « Taille de l'entité », proposed by the accounts; the category box and the request to be
 * treated as professional; the section's pieces, deposited on their lines; the aside. Sent, the
 * answers as a list with « Modifier », which brings the form back while the file is open to the
 * team. Read by who may not change it, or gone whole to 1vest, the answers as a list only, with
 * neither « Modifier » nor the bar ((suite) v29 points 2 and 3).
 */
export function IdentityStep({
  id,
  dossier,
  place,
  phases,
  at,
  who,
  first,
  saved,
  registry,
  answers: initial,
  typedBy,
  accounts,
  proposedLine,
  category,
  decided,
  mayAsk,
  requestPieces,
  pieces,
  pieceTexts,
  mode,
  note,
  sentBanner,
  state,
  canSend,
  owes,
  fill,
  review,
  summary,
  bar,
  contact,
  texts,
  common,
  locale,
  space = null,
  nature = null,
}: {
  /** INV-62's block « Nature de l'entité » (#1298), between the register and the answers. */
  nature?: NatureBlockProps | null
  id: string
  dossier: string
  place: { holderId: string; fileId: string }
  /** The order's phases; none outside an order (INV-71 « Entités », #1176). */
  phases: Phases | null
  at: number
  who: Omit<WhoActsProps, 'band' | 'locale' | 'link' | 'linkAs'> | null
  /** « Voir la première »: where the first piece left to the reader is, here or on INV-61's page. */
  first: string | null
  saved: string | null
  registry: { rows: RegistryRow[]; note: string; otherReported: ReportMark | null }
  answers: IdentityAnswers
  /** « Saisi par vous », « Saisi par Hugues Montclar »: who saved the answers last. */
  typedBy: string | null
  accounts: ({ year: number } & Partial<Record<SizeKey, Band>>) | null
  /** « Proposé d'après les comptes annuels 2025 ». */
  proposedLine: string | null
  category: { value: string | null; why: string }
  /**
   * 1vest's answer to the request to be treated as professional (D1 (suite) v47, #1133): the box
   * reads it, the same for whoever prepares the file and for a reader, with no button.
   */
  decided: CategoryDecided | null
  mayAsk: boolean
  requestPieces: Piece[]
  pieces: SectionPiece[]
  pieceTexts: SectionPiecesTexts
  /**
   * `fill`: the team's page. `reader`: who may only read the section in preparation (v29 point
   * 2). `sent`: the file gone whole to 1vest (v29 point 3).
   */
  mode: 'fill' | 'reader' | 'sent'
  /** « Vous pouvez lire cette section. Paul Estève, qui prépare le dossier, … », to a reader. */
  note: string | null
  /** « Dossier envoyé à 1vest le 26/11/2026 », atop the answers of a file gone whole. */
  sentBanner: { title: string; body: string } | null
  state: 'open' | 'in_review' | 'complete'
  canSend: boolean
  /** An answer still owed, as `core` last counted. */
  owes: boolean
  /** May change the answers: the file is open to the team. */
  fill: boolean
  review: { title: string; body: string } | null
  summary: { label: string; value: string; missing?: boolean }[]
  bar: Bar
  contact?: Parameters<typeof ContactCard>[0]['contact']
  texts: Texts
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
    | 'first'
    | 'reviewState'
    | 'pieceFailed'
    | 'fixLei'
    | 'sentBar'
    | 'readerAnswers'
    | 'readerBadge'
    | 'sentBadge',
    string
  >
  locale: Locale
  /** Outside an order (#1176): the space's head, where a send lands, the update's way back. */
  space?: SpaceView | null
}) {
  const router = useRouter()
  const [answers, setAnswers] = useState<IdentityAnswers>(initial)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    saved ? 'saved' : 'idle',
  )
  const [savedAt, setSavedAt] = useState(saved)
  const [leiError, setLeiError] = useState<string | undefined>(undefined)
  // « Envoyer pour revue » done: the confirmation in place until the page is left (v29 point 7).
  const [sentNow, setSentNow] = useState(false)
  const [toast, setToast] = useState(false)
  // Sent, the answers are a list until « Modifier »; a change not sent yet keeps the form.
  const [editing, setEditing] = useState(fill && (state === 'open' || canSend || owes))
  const [reporting, setReporting] = useState(false)
  const [sendFailed, setSendFailed] = useState(false)
  const [sending, startSend] = useTransition()
  const [request, setRequest] = useState<Piece[]>(requestPieces)
  const latest = useRef(answers)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const requestUpload = usePieceUpload(place, 'elective_professional_evidence')
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const flush = async () => {
    timer.current = null
    setSaveState('saving')
    const result = await saveAnswers(id, cleaned(latest.current)).catch(() => ({ ok: false }))
    if (!result.ok) return setSaveState('error')
    setSaveState('saved')
    setSavedAt(hourOf(locale))
    router.refresh()
  }
  /** A change: kept on the page at once, saved after a short wait (a text) or at once. */
  const change = (next: IdentityAnswers, wait = 0) => {
    latest.current = next
    setAnswers(next)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), wait)
  }
  const set = <K extends keyof IdentityAnswers>(key: K, value: IdentityAnswers[K], wait = 0) => {
    const next = { ...latest.current }
    if (value === undefined || value === '') delete next[key]
    else next[key] = value
    change(next, wait)
  }
  type TextKey =
    | 'purpose'
    | 'businessCountries'
    | 'regulator'
    | 'authorisation'
    | 'market'
    | 'ticker'
  /** A one-line answer's field: its value, saved after a short wait as it is typed. */
  const line = (key: TextKey) => ({
    value: answers[key] ?? '',
    onChange: (e: { target: { value: string } }) => set(key, e.target.value, TYPING_MS),
  })

  const send = () => {
    if (sending) return
    setSendFailed(false)
    startSend(async () => {
      const result = await sendIdentity(id).catch(() => ({ ok: false, status: 500 }))
      // Refused for a reason `core` names (409): the form stays, and the bar takes the reason's
      // sentence once read again, the button locked (v29 point 8).
      if (result.ok && space?.sent) router.push(`${space.sent}identity`)
      else if (result.ok) {
        setEditing(false)
        setSentNow(true)
        setToast(true)
        router.refresh()
      } else if (result.status === 409) router.refresh()
      else setSendFailed(true)
    })
  }

  const size = (key: SizeKey) => answers[key] ?? accounts?.[key]
  const yesNo = (key: 'regulated' | 'listed', more: ReactNode) => (
    <RadioCards legend={texts[key]} row more={answers[key] === 'yes' ? more : undefined}>
      {(['no', 'yes'] as const).map((v) => (
        <RadioCard
          key={v}
          name={`ei-${key}`}
          value={v}
          label={texts[v]}
          checked={answers[key] === v}
          onChange={() => set(key, v)}
        />
      ))}
    </RadioCards>
  )

  // « Catégorie d'investisseur » decided (D1 (suite) v47 states 2a to 2c): no button.
  const decidedBox = decided && (
    <section className="iv-box inv-stack inv-gap12" aria-labelledby="ei-h-cat">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="ei-h-cat">
          {texts['cat.title']}
        </h2>
      </div>
      <KeyValue
        stacked
        items={decided.rows.map((r) => ({
          label: r.label,
          value: (
            <>
              {r.value}
              {r.mark && (
                <>
                  {' '}
                  <Mark icon="fact-check" text={r.mark} />
                </>
              )}
              {r.badge && (
                <>
                  {' '}
                  <Badge>{r.badge}</Badge>
                </>
              )}
              {r.sub && <span className="iv-t-caption iv-muted inv-ei-dec-sub">{r.sub}</span>}
            </>
          ),
        }))}
      />
      <p className="iv-t-footnote">
        {decided.foot.before}
        <NextLink className="iv-link" href="/profil/aide?sujet=investor_file">
          {decided.foot.help}
        </NextLink>
        {decided.foot.after}
      </p>
    </section>
  )

  const form = (
    <>
      <section className="inv-stack inv-gap16" aria-labelledby="ei-h-answers">
        <h2 className="iv-t-headline" id="ei-h-answers">
          {texts['answers.title']}
        </h2>
        <div id={anchorOf('purpose')}>
          <TextArea
            label={texts.purpose}
            value={answers.purpose ?? ''}
            onChange={(value) => set('purpose', value, TYPING_MS)}
            maxLength={LONG_MAX}
            rows={2}
            help={typedBy && answers.purpose ? <Mark icon="edit" text={typedBy} /> : undefined}
            locale={locale}
          />
        </div>
        <div id={anchorOf('businessCountries')}>
          <TextField
            label={texts.countries}
            {...line('businessCountries')}
            maxLength={LONG_MAX}
            placeholder={texts['countries.placeholder']}
            help={texts['countries.help']}
            locale={locale}
          />
        </div>
        <div id={anchorOf('regulated')}>
          {yesNo(
            'regulated',
            <div className="inv-stack inv-gap16">
              <div id={anchorOf('regulator')}>
                <TextField
                  label={texts.regulator}
                  {...line('regulator')}
                  maxLength={SHORT_MAX}
                  placeholder={texts['regulator.placeholder']}
                  locale={locale}
                />
              </div>
              <div id={anchorOf('authorisation')}>
                <TextField
                  label={texts.authorisation}
                  {...line('authorisation')}
                  maxLength={SHORT_MAX}
                  help={texts['authorisation.help']}
                  locale={locale}
                />
              </div>
            </div>,
          )}
          <p className="iv-field__help">{texts['regulated.help']}</p>
        </div>
        <div id={anchorOf('listed')}>
          {yesNo(
            'listed',
            <div className="inv-stack inv-gap16">
              <div id={anchorOf('market')}>
                <TextField
                  label={texts.market}
                  {...line('market')}
                  maxLength={SHORT_MAX}
                  placeholder={texts['market.placeholder']}
                  locale={locale}
                />
              </div>
              <div id={anchorOf('ticker')}>
                <TextField
                  label={texts.ticker}
                  {...line('ticker')}
                  maxLength={SHORT_MAX}
                  help={texts['ticker.help']}
                  locale={locale}
                />
              </div>
            </div>,
          )}
          <p className="iv-field__help">{texts['listed.help']}</p>
        </div>
        <div id={anchorOf('lei')}>
          <TextField
            label={texts.lei}
            value={answers.lei ?? ''}
            onChange={(e) => {
              const lei = leiOf(e.target.value)
              // Never while typing: an error shown goes once the LEI is right, or emptied.
              if (leiError && !leiErrorOf(lei, texts)) setLeiError(undefined)
              set('lei', lei, TYPING_MS)
            }}
            onBlur={(e) => setLeiError(leiErrorOf(e.target.value, texts))}
            maxLength={30}
            autoComplete="off"
            help={texts['lei.help']}
            error={leiError && <span role="alert">{leiError}</span>}
            locale={locale}
          />
        </div>
      </section>
      <section className="inv-stack inv-gap16" aria-labelledby="ei-h-size">
        <h2 className="iv-t-headline" id="ei-h-size">
          {texts['size.title']}
        </h2>
        <p className="iv-t-subhead inv-flat">
          {accounts ? texts['size.lead'] : texts['size.lead.none']}
        </p>
        {SIZE_KEYS.map((key) => (
          <div key={key} id={anchorOf(key)}>
            <RadioCards legend={texts[`size.${key}`]} row>
              {(['below', 'above'] as const).map((band) => (
                <RadioCard
                  key={band}
                  name={`ei-${key}`}
                  value={band}
                  label={texts[`size.${key}.${band}`]}
                  checked={size(key) === band}
                  onChange={() => set(key, band)}
                />
              ))}
            </RadioCards>
            {proposedLine && accounts?.[key] !== undefined && size(key) === accounts[key] && (
              <p className="iv-field__help">
                <Mark icon="document" text={proposedLine} />
              </p>
            )}
          </div>
        ))}
      </section>
      {decidedBox || (
        <section className="iv-box inv-stack inv-gap12" aria-labelledby="ei-h-cat">
          <div className="iv-box__head">
            <h2 className="iv-box__title" id="ei-h-cat">
              {texts['cat.title']}
            </h2>
          </div>
          {category.value && (
            <KeyValue
              stacked
              items={[
                {
                  label: texts['cat.proposed'],
                  value: (
                    <>
                      {category.value} <Mark icon="fact-check" text={texts['cat.computed']} />
                    </>
                  ),
                },
              ]}
            />
          )}
          <p className="iv-t-footnote">{category.why}</p>
          {answers.categoryRequest ? (
            <div className="inv-stack inv-gap16" id={anchorOf('requestText')}>
              <h3 className="iv-t-subhead inv-ei-subhead">{texts['cat.ask']}</h3>
              <TextArea
                label={texts['cat.request.label']}
                value={answers.categoryRequest.text}
                onChange={(value) =>
                  set(
                    'categoryRequest',
                    {
                      text: value.slice(0, REQUEST_MAX),
                      documentIds: latest.current.categoryRequest?.documentIds ?? [],
                    },
                    TYPING_MS,
                  )
                }
                maxLength={REQUEST_MAX}
                rows={3}
                help={texts['cat.request.help']}
                locale={locale}
              />
              <div className="inv-stack inv-gap8">
                <p className="iv-field__label">{texts['cat.request.pieces']}</p>
                {request.map((p) => (
                  <FileRow
                    key={p.id}
                    name={p.name}
                    state="ok"
                    message={texts['cat.request.received']}
                    onRemove={() => {
                      const rest = request.filter((r) => r.id !== p.id)
                      setRequest(rest)
                      set('categoryRequest', {
                        text: latest.current.categoryRequest?.text ?? '',
                        documentIds: rest.map((r) => r.id),
                      })
                    }}
                    locale={locale}
                  />
                ))}
                {requestUpload.sending && (
                  <FileRow
                    name={requestUpload.sending.name}
                    state="sending"
                    progress={requestUpload.sending.progress}
                    locale={locale}
                  />
                )}
                {requestUpload.failed && (
                  <FileRow
                    name={requestUpload.failed}
                    state="error"
                    message={common.pieceFailed}
                    locale={locale}
                  />
                )}
                {requestUpload.capped && (
                  <UploadCap onDismiss={requestUpload.uncap} locale={locale} />
                )}
                {request.length < 10 && !requestUpload.sending && (
                  <FileDrop
                    title={texts['cat.request.drop']}
                    overTitle={texts['cat.request.drop']}
                    hint={texts['cat.request.hint']}
                    accept={ACCEPT}
                    maxBytes={MAX_BYTES}
                    plain
                    onFiles={async ([file]) => {
                      if (!file) return
                      const piece = await requestUpload.upload(file)
                      if (!piece) return
                      const all = [...request, piece]
                      setRequest(all)
                      set('categoryRequest', {
                        text: latest.current.categoryRequest?.text ?? '',
                        documentIds: all.map((r) => r.id),
                      })
                    }}
                    locale={locale}
                  />
                )}
              </div>
              <Note icon="warning">{texts['cat.request.warn']}</Note>
              <div>
                <Button
                  variant="tertiary"
                  size="sm"
                  onClick={() => {
                    setRequest([])
                    set('categoryRequest', undefined)
                  }}
                >
                  {texts['cat.request.remove']}
                </Button>
              </div>
            </div>
          ) : (
            mayAsk && (
              <div>
                <Button
                  variant="tertiary"
                  size="sm"
                  onClick={() => set('categoryRequest', { text: '', documentIds: [] })}
                >
                  {texts['cat.ask']}
                </Button>
              </div>
            )
          )}
        </section>
      )}
    </>
  )

  const sent = (
    <section className="iv-box inv-stack inv-gap12" aria-labelledby="ei-h-sent">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="ei-h-sent">
          {mode === 'reader' ? common.readerAnswers : texts.title}
        </h2>
        {mode === 'reader' ? (
          <Badge tone="warning">{common.readerBadge}</Badge>
        ) : mode === 'sent' ? (
          <Badge tone="info">{common.sentBadge}</Badge>
        ) : state === 'complete' ? (
          <Badge tone="success">{texts['complete.badge']}</Badge>
        ) : state === 'in_review' ? (
          <Badge tone="info">{texts['review.badge']}</Badge>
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
      <KeyValue
        stacked
        items={summary.map((r) => ({
          label: r.label,
          value: r.missing ? <span className="iv-muted">{r.value}</span> : r.value,
        }))}
      />
      {fill && mode === 'fill' && (
        <div className="iv-box__foot">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setSentNow(false)
              setEditing(true)
            }}
          >
            {texts['review.edit']}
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
        <p className="iv-t-subhead inv-flat">{texts.lead}</p>
      )}
      <section className="iv-box inv-stack inv-gap12" aria-labelledby="ei-h-registry">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="ei-h-registry">
            {texts['registry.title']}
          </h2>
          {fill && (
            <Button variant="tertiary" size="sm" icon="flag" onClick={() => setReporting(true)}>
              {texts['registry.report']}
            </Button>
          )}
        </div>
        <KeyValue
          stacked
          items={registry.rows.map((r) => ({
            key: r.key,
            label: r.label,
            value: r.reported ? (
              <>
                {r.value} <ReportedMark mark={r.reported} />
              </>
            ) : (
              r.value
            ),
          }))}
        />
        <p className="iv-t-caption iv-muted">
          {registry.note}
          {registry.otherReported && (
            <>
              {' '}
              <ReportedMark mark={registry.otherReported} />
            </>
          )}
        </p>
      </section>
      {nature && (
        <NatureBlock
          {...nature}
          save={{
            onSaving: () => setSaveState('saving'),
            onSaved: () => {
              setSaveState('saved')
              setSavedAt(hourOf(locale))
              router.refresh()
            },
            // The block says its own failure; « Réessayer » here would save the answers, not it.
            onFailed: () => setSaveState(savedAt ? 'saved' : 'idle'),
          }}
        />
      )}
      {editing ? (
        form
      ) : (
        <>
          {sent}
          {decidedBox}
        </>
      )}
      {pieces.length > 0 && (
        <section className="inv-stack inv-gap12" aria-labelledby="ei-h-pieces">
          <h2 className="iv-t-headline" id="ei-h-pieces">
            {texts.pieces}
          </h2>
          <div className="inv-ei-reqs">
            <SectionPieces id={id} pieces={pieces} texts={pieceTexts} locale={locale} />
          </div>
        </section>
      )}
    </div>
  )

  const side = (
    <>
      <section className="iv-box inv-stack inv-gap8" aria-labelledby="ei-h-why">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="ei-h-why">
            {texts['why.title']}
          </h2>
        </div>
        <p className="iv-t-footnote">{texts['why.body']}</p>
      </section>
      <section className="iv-box inv-stack inv-gap8" aria-labelledby="ei-h-help">
        <h2 className="iv-t-headline" id="ei-h-help">
          {common.helpTitle}
        </h2>
        <p className="iv-t-footnote">{common.helpBody}</p>
        <ContactCard contact={contact} plain locale={locale} />
      </section>
    </>
  )

  // The foot (v269): locked with what is still to answer, or why the section cannot go; freed,
  // « Section complète » and « Envoyer pour revue ». While the form is shown, a sent section
  // reopened reads `core`'s answer after each save.
  // A LEI typed that is not one holds the send until corrected or emptied (v29 point 5).
  // Said once the field is left, never while typing.
  const leiWrong = editing && Boolean(leiError)
  // A file gone whole: a piece replaced at 1vest's request goes back for review (v248), the
  // answers as they were.
  const open = bar.kind === 'send' && !leiWrong && (editing || mode === 'sent')
  // No bar to a reader, nor on a file gone whole with nothing to send again (v29 points 2, 3):
  // « Envoyer pour revue » is absent, not locked.
  const bare = mode === 'reader' || (mode === 'sent' && !open && !sentNow)
  const fixing = bar.kind === 'send' && leiWrong
  return (
    <Journey
      space={space}
      fields="required"
      phases={
        <>
          {phases && <PhaseBar phases={phases} at={at} linkAs={NextLink} locale={locale} />}
          {who && (
            <WhoActs
              {...who}
              band
              link={who.who === 'me' && first ? { label: common.first, href: first } : undefined}
              // A piece of this page: the browser's own anchor, whose `hashchange` opens its zone.
              {...(first?.startsWith('#') ? {} : { linkAs: NextLink })}
              locale={locale}
            />
          )}
        </>
      }
      back={
        <NextLink className="iv-link iv-link--back" href={dossier}>
          <Icon name="chevron-left" />
          {texts.back}
        </NextLink>
      }
      title={texts.title}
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
      // A reader has no bar: « Envoyer pour revue » is absent, not locked (v29 point 2).
      left={
        bare
          ? undefined
          : sentNow
            ? { left: 0, nature: 'points', doneSay: common.sentBar }
            : open
              ? { left: 0, nature: 'points', doneSay: texts.complete }
              : fixing
                ? {
                    left: 1,
                    nature: 'points',
                    say: common.fixLei,
                    next: { name: '', href: '#ei-lei' },
                  }
                : bar.kind === 'left'
                  ? {
                      left: bar.n,
                      nature: 'points',
                      say: bar.say,
                      next: { name: bar.name, href: bar.href },
                    }
                  : {
                      left: 1,
                      nature: 'points',
                      say: bar.kind === 'say' ? bar.say : common.reviewState,
                      next: { name: '', href: '#ei-h-pieces' },
                    }
      }
      next={
        bare
          ? undefined
          : sentNow
            ? { href: dossier, label: common.back }
            : open
              ? { href: '#', label: texts.send, onClick: send, busy: sending }
              : {
                  href: bar.kind === 'left' ? bar.href : fixing ? '#ei-lei' : '#ei-h-registry',
                  blocked: true,
                  label: texts.send,
                }
      }
      // A section locked for a reason: « Revenir au dossier » alone ((suite) v20 state 5).
      foot={sentNow || bare ? 'none' : bar.kind === 'say' ? 'later' : 'all'}
      laterHref={dossier}
      texts={{
        railTitle: '',
        railLabel: '',
        later: bar.kind === 'say' ? common.back : common.later,
        mobile: common.mobile,
        next: texts.send,
        handoverTitle: common.handoverTitle,
        handoverBody: common.handoverBody,
        close: common.close,
      }}
      locale={locale}
    >
      <div className="inv-tunnel inv-stack inv-gap24">
        {toast && (
          <Toasts>
            <Toast icon="check-circle" onClose={() => setToast(false)} locale={locale}>
              {texts['sent.toast']}
            </Toast>
          </Toasts>
        )}
        {sendFailed && (
          <StatusBanner tone="error" wide locale={locale}>
            {texts['send.failed']}
          </StatusBanner>
        )}
        {saveState === 'error' && (
          <StatusBanner tone="error" wide locale={locale}>
            {texts['save.failed']}
          </StatusBanner>
        )}
        <PageColumns main={main} side={side} stay />
        {!space && <p className="iv-t-caption iv-muted inv-tunnel-risk">{common.risk}</p>}
      </div>
      {reporting && (
        <ReportDialog
          id={id}
          place={place}
          texts={texts}
          failedPiece={common.pieceFailed}
          onClose={() => setReporting(false)}
          onDone={() => {
            setReporting(false)
            router.refresh()
          }}
          locale={locale}
        />
      )}
    </Journey>
  )
}

/**
 * « Signaler une erreur du registre » (v248): which line, what is exact (dictation), and a piece
 * if one is at hand. Sent, the line reads « Erreur signalée le … » and the register's value stays.
 * INV-63 opens it on an officer of the register with « Dirigeants » already chosen (v50 11 c).
 */
export function ReportDialog({
  id,
  place,
  texts,
  failedPiece,
  preset,
  onClose,
  onDone,
  locale,
}: {
  id: string
  place: { holderId: string; fileId: string }
  texts: Texts
  failedPiece: string
  /** The line already chosen. */
  preset?: ReportLine
  onClose: () => void
  onDone: () => void
  locale: Locale
}) {
  const [line, setLine] = useState<ReportLine | null>(preset ?? null)
  const [text, setText] = useState('')
  const [piece, setPiece] = useState<Piece | null>(null)
  const [missing, setMissing] = useState<{ line?: boolean; text?: boolean }>({})
  const [failed, setFailed] = useState(false)
  const [busy, start] = useTransition()
  const field = useId()
  const upload = usePieceUpload(place, 'registry_report_evidence')
  const labels: Record<ReportLine, string> = {
    legal_name: texts['registry.legal_name'],
    legal_form: texts['registry.legal_form'],
    siren: texts['registry.siren'],
    registered_on: texts['registry.registered_on'],
    registered_office: texts['registry.registered_office'],
    activity: texts['registry.activity'],
    share_capital: texts['registry.share_capital'],
    officers: texts['registry.officers'],
    other: texts['registry.other'],
  }
  const go = () => {
    if (busy || upload.sending) return
    const lacks = { line: !line, text: !text.trim() }
    setMissing(lacks)
    if (lacks.line || lacks.text) {
      if (!lacks.line && lacks.text) document.getElementById(field)?.focus()
      return
    }
    setFailed(false)
    start(async () => {
      if (!line) return
      const result = await reportError(id, {
        line,
        text,
        ...(piece ? { documentId: piece.id } : {}),
      }).catch(() => ({ ok: false, status: 500, fields: undefined }))
      if (result.ok) return onDone()
      if ('fields' in result && result.fields?.text === 'required') {
        setMissing({ text: true })
        return
      }
      setFailed(true)
    })
  }
  return (
    <Dialog
      open
      wide
      stack
      onClose={onClose}
      title={texts['report.title']}
      locale={locale}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {texts['report.cancel']}
          </Button>
          <Button variant="primary" aria-busy={busy || undefined} onClick={go}>
            {texts['report.send']}
          </Button>
        </>
      }
    >
      {failed && (
        <StatusBanner tone="error" locale={locale}>
          {texts['report.failed']}
        </StatusBanner>
      )}
      <p className="iv-t-subhead inv-flat">{texts['report.body']}</p>
      <RadioCards
        legend={texts['report.lines']}
        row
        error={missing.line ? texts['report.missing.lines'] : undefined}
      >
        {REPORT_LINES.map((l) => (
          <RadioCard
            key={l}
            name="ei-report-line"
            value={l}
            label={labels[l]}
            checked={line === l}
            onChange={() => {
              setLine(l)
              setMissing((m) => ({ ...m, line: false }))
            }}
          />
        ))}
      </RadioCards>
      <TextArea
        id={field}
        label={texts['report.text']}
        value={text}
        onChange={(value) => {
          setText(value.slice(0, REQUEST_MAX))
          if (missing.text && value.trim()) setMissing((m) => ({ ...m, text: false }))
        }}
        maxLength={REQUEST_MAX}
        rows={3}
        error={missing.text ? texts['report.missing.text'] : undefined}
        locale={locale}
      />
      <div className="inv-stack inv-gap8">
        <p className="iv-field__label">{texts['report.piece']}</p>
        {piece ? (
          <FileRow name={piece.name} state="ok" onRemove={() => setPiece(null)} locale={locale} />
        ) : upload.sending ? (
          <FileRow
            name={upload.sending.name}
            state="sending"
            progress={upload.sending.progress}
            locale={locale}
          />
        ) : (
          <>
            {upload.capped && <UploadCap onDismiss={upload.uncap} locale={locale} />}
            {upload.failed && (
              <FileRow name={upload.failed} state="error" message={failedPiece} locale={locale} />
            )}
            <FileDrop
              title={texts['report.drop']}
              overTitle={texts['report.drop']}
              hint={texts['report.hint']}
              accept={ACCEPT}
              maxBytes={MAX_BYTES}
              plain
              onFiles={async ([file]) => {
                if (!file) return
                const filed = await upload.upload(file)
                if (filed) setPiece(filed)
              }}
              locale={locale}
            />
          </>
        )}
      </div>
    </Dialog>
  )
}
