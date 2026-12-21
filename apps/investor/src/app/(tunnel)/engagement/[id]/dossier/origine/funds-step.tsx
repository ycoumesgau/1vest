'use client'

import type { Locale } from '@1vest/i18n'
import { ibanValid } from '@1vest/places'
import {
  Badge,
  Button,
  Check,
  ContactCard,
  Dialog,
  FileRow,
  groupIban,
  Icon,
  KeyValue,
  Mark,
  Note,
  Outcome,
  PageColumns,
  PhaseBar,
  type Phases,
  ProposedField,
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
import { useEffect, useRef, useState, useTransition } from 'react'
import type { PieceCapture } from '@/components/file/phone-code'
import { PieceDrop, type PieceTexts } from '@/components/file/piece'
import { Journey } from '@/components/journey'
import type { SpaceView } from '@/lib/dossier-frame'
import {
  DECIDED,
  type EntityFunds,
  FUNDS_TEXT_MAX,
  type FundsAnswers,
  type FundsPiece,
  ORIGINS,
} from '@/lib/entity-funds'
import { fileItemPiece, prepareItemPiece } from '../piece-actions'
import { type SectionPiece, SectionPieces, type SectionPiecesTexts } from '../section-pieces'
import {
  acceptAccount,
  askCallback,
  readRib,
  saveFunds,
  sendFunds,
  typeAccount,
  withdrawPiece,
} from './actions'
import '../../../../tunnel.css'
import '../dossier.css'
import './funds.css'

/** What the foot says and does (v269): what is still owed, the send, or why it cannot go. */
export type Bar =
  | { kind: 'left'; n: number; say: string; also?: string; href: string; name: string }
  | { kind: 'send' }
  | { kind: 'say'; say: string }

/** The page's words, `inv.eo.*` by their key. */
export type FundsTexts = Record<string, string>

/** A text answer's wait before it is saved, while it is typed; a choice is saved at once. */
const TYPING_MS = 800
type Piece = 'evidence' | 'rib'

/** « 15:30 », Paris time, as `core`'s other times on the page. */
const hourOf = (locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date())

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))

/** The answers as `core` takes them: an empty text is no answer. */
const cleaned = (a: FundsAnswers): FundsAnswers => ({
  origin: a.origin,
  explanation: a.explanation?.trim() ? a.explanation : null,
  otherPayer: a.otherPayer
    ? {
        entityId: a.otherPayer.entityId,
        reason: a.otherPayer.reason?.trim() ? a.otherPayer.reason : null,
      }
    : null,
})

/**
 * INV-66 « Origine des fonds et compte » (D1 v269 `OrigineFonds`, `OrigineFondsEtats`, (suite) v29
 * 22 to 25, v46 1 and 2): the origin of the commitment's money, its details and its evidence; the
 * entity's account, its RIB first, read, each value accepted or, unread, typed; the entity of the
 * group that pays, if another. Saved as it goes; « Envoyer pour revue » once nothing is owed.
 */
export function FundsStep({
  id,
  dossier,
  phases,
  at,
  who,
  saved,
  view,
  typedBy,
  dates,
  where,
  captures,
  pieceTexts,
  pieces,
  sectionTexts,
  mode,
  note,
  sentBanner,
  review,
  summary,
  bar,
  contact,
  texts,
  common,
  locale,
  space = null,
}: {
  id: string
  dossier: string
  /** The order's phases; none outside an order (INV-71 « Entités », #1176). */
  phases: Phases | null
  at: number
  who: Omit<WhoActsProps, 'band' | 'locale' | 'link' | 'linkAs'> | null
  saved: string | null
  view: EntityFunds
  /** « Saisi par vous », « Saisi par Hugues Montclar »: who saved the answers last. */
  typedBy: string | null
  dates: {
    evidence: string | null
    rib: string | null
    callback: string | null
    problem: string | null
  }
  /** « en Suisse »: where an account outside the EU and the EEA is held (23 b). */
  where: string | null
  /** « Prendre la photo avec mon téléphone » on each drop zone (MOB-06). */
  captures: { evidence?: PieceCapture; rib?: PieceCapture }
  pieceTexts: Omit<PieceTexts, 'drop' | 'hint'>
  /** The section's other items, if 1vest asked one. */
  pieces: SectionPiece[]
  sectionTexts: SectionPiecesTexts
  mode: 'fill' | 'reader' | 'sent'
  note: string | null
  sentBanner: { title: string; body: string } | null
  review: { title: string; body: string } | null
  summary: { label: string; value: string; missing?: boolean }[]
  bar: Bar
  contact?: Parameters<typeof ContactCard>[0]['contact']
  texts: FundsTexts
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
    | 'complete'
    | 'send'
    | 'sendFailed'
    | 'saveFailed'
    | 'edit'
    | 'reviewBadge'
    | 'completeBadge'
    | 'readerAnswers'
    | 'readerBadge'
    | 'sentBadge'
    | 'planned'
    | 'callback'
    | 'callbackDone'
    | 'callbackFailed'
    | 'ibanError'
    | 'received'
    | 'hint'
    | 'readSource'
    | 'backToFile'
    | 'accountLead',
    string
  >
  locale: Locale
  /** Outside an order (#1176): the space's head, where a send lands, the update's way back. */
  space?: SpaceView | null
}) {
  const router = useRouter()
  const t = (key: string, values?: Record<string, string | number>) =>
    values ? fill(texts[`inv.eo.${key}`] ?? '', values) : (texts[`inv.eo.${key}`] ?? '')
  const state = view.section.state
  // Outside an order, the account alone, the page named after it: the origin of the money and who
  // pays are an order's (D1 (suite) v61 3 b, #1214).
  const accountOnly = space !== null
  const fillable = view.can.fill
  const [answers, setAnswers] = useState<FundsAnswers>(view.answers)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    saved ? 'saved' : 'idle',
  )
  const [savedAt, setSavedAt] = useState(saved)
  const [sentNow, setSentNow] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [editing, setEditing] = useState(
    fillable && (state === 'open' || view.section.canSend || view.missing.length > 0),
  )
  const [sendFailed, setSendFailed] = useState(false)
  const [removing, setRemoving] = useState<Piece | null>(null)
  const [removeFailed, setRemoveFailed] = useState(false)
  const [accountFailed, setAccountFailed] = useState(false)
  const [callbackFailed, setCallbackFailed] = useState(false)
  const [reading, setReading] = useState(false)
  const [busy, start] = useTransition()
  const latest = useRef(answers)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  // What `core` now holds of the answers, once read again (a payer gone from the graph, 2 a).
  useEffect(() => {
    if (timer.current) return
    latest.current = view.answers
    setAnswers(view.answers)
  }, [view.answers])

  const flush = async () => {
    timer.current = null
    setSaveState('saving')
    const result = await saveFunds(id, cleaned(latest.current)).catch(() => ({ ok: false }))
    if (!result.ok) return setSaveState('error')
    setSaveState('saved')
    setSavedAt(hourOf(locale))
    router.refresh()
  }
  /** Whatever is still waiting to be saved, saved now (before the send). */
  const settle = async () => {
    if (!timer.current) return
    clearTimeout(timer.current)
    await flush()
  }
  /** A change: kept on the page at once, saved after a short wait (a text) or at once. */
  const change = (next: FundsAnswers, wait = 0) => {
    latest.current = next
    setAnswers(next)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), wait)
  }

  const send = () => {
    if (busy) return
    setSendFailed(false)
    start(async () => {
      await settle()
      const result = await sendFunds(id).catch(() => ({ ok: false, status: 500 }))
      // Refused for a reason `core` names (409): the bar takes the reason's sentence once read
      // again, the button locked (v29 point 8).
      if (result.ok && space?.sent) router.push(`${space.sent}funds_and_account`)
      else if (result.ok) {
        setEditing(false)
        setSentNow(true)
        setToast(common.sentToast)
        router.refresh()
      } else if ('status' in result && result.status === 409) router.refresh()
      else setSendFailed(true)
    })
  }

  const account = view.account
  const editable = (p: FundsPiece | null) => Boolean(p && !DECIDED.includes(p.status))
  const sendTo = (p: FundsPiece) => ({
    prepare: (file: { mimeType: string; sizeBytes: number }) =>
      prepareItemPiece(id, p.itemId, file),
    file: (piece: { key: string; mimeType: string; name: string }) =>
      fileItemPiece(id, p.itemId, piece),
  })

  /** A piece of the section: its drop zone, its file with « Remplacer » and « Retirer », or read only. */
  const pieceOf = (
    kind: Piece,
    p: FundsPiece | null,
    zone: { drop: string; hint: string },
    filedLine: string,
    read?: { running: boolean; message: string | null },
  ) => {
    if (!p) return null
    const piece = p.document ? { id: p.document.id, name: p.document.name } : null
    // Accepted by 1vest, or the section no longer the team's: the file alone (v29 25 a).
    if (!editable(p) || !view.can.edit)
      return piece ? (
        <FileRow
          name={piece.name}
          state="ok"
          message={read?.message ?? filedLine}
          locale={locale}
        />
      ) : null
    const capture = captures[kind]
    return (
      <PieceDrop
        piece={piece}
        send={{ ...sendTo(p), ...(capture ? { capture } : {}) }}
        onFiled={(filed) => {
          if (kind === 'evidence') return router.refresh()
          // Read once filed (« Pièce d'abord »): its values are proposed, or left to type (23 a).
          setReading(true)
          setAccountFailed(false)
          void readRib(id, filed.id)
            .catch(() => ({ ok: false }))
            .then((r) => {
              // Refused (the RIB replaced meanwhile, the section decided): said, never left
              // reading.
              if (!r.ok) setAccountFailed(true)
              setReading(false)
              router.refresh()
            })
        }}
        onRemove={() => {
          setRemoveFailed(false)
          setRemoving(kind)
        }}
        texts={{ ...pieceTexts, ...zone, received: filedLine }}
        kept={false}
        handover={false}
        read={read ? { ...read, texts: { running: t('rib.reading') } } : undefined}
        replace={{
          label: (name) => t('piece.replace', { name }),
          removeLabel: (name) => t('piece.remove', { name }),
        }}
        locale={locale}
      />
    )
  }

  const origin = answers.origin
  const evidenceHint = `${origin ? t(`evidence.example.${origin}`) : t('evidence.hint')} ${common.hint}`
  const originPart = (
    <section className="inv-stack inv-gap12" aria-labelledby="eo-h-origin">
      <h2 className="iv-t-headline" id="eo-h-origin">
        {t('origin.title')}
      </h2>
      <div className="inv-stack inv-gap16">
        <div id="eo-origin">
          <RadioCards legend={t('origin.legend')} row>
            {ORIGINS.map((o) => (
              <RadioCard
                key={o}
                name="eo-origin"
                value={o}
                label={t(`origin.${o}`)}
                checked={origin === o}
                onChange={() => change({ ...latest.current, origin: o })}
              />
            ))}
          </RadioCards>
        </div>
        <div id="eo-explanation">
          <TextArea
            label={t('explanation')}
            value={answers.explanation ?? ''}
            onChange={(text) =>
              change({ ...latest.current, explanation: text.slice(0, FUNDS_TEXT_MAX) }, TYPING_MS)
            }
            maxLength={FUNDS_TEXT_MAX}
            rows={2}
            help={
              typedBy && answers.explanation ? (
                <Mark icon="edit" text={typedBy} />
              ) : (
                t('explanation.help')
              )
            }
            locale={locale}
          />
        </div>
        <div className="inv-stack inv-gap8" id="eo-evidence">
          <p className="iv-field__label inv-flat">{t('evidence')}</p>
          <div id={view.evidence ? `piece-${view.evidence.itemId}` : undefined}>
            {pieceOf(
              'evidence',
              view.evidence,
              { drop: t('evidence.drop'), hint: evidenceHint },
              dates.evidence ? t('filed', { date: dates.evidence }) : common.received,
            )}
          </div>
        </div>
      </div>
    </section>
  )

  // The account (D1 v269, (suite) v29 22 and 23): the RIB, then what it says.
  const proposed = account.proposed
  const readCount = proposed
    ? [proposed.iban, proposed.bic, proposed.accountHolder].filter(Boolean).length
    : 0
  const allAccepted =
    account.mode === 'read' &&
    (!proposed?.iban || account.accepted.iban) &&
    (!proposed?.accountHolder || account.accepted.accountHolder)
  const ribMessage =
    account.mode === 'read' && readCount > 0
      ? allAccepted
        ? t('rib.accepted', { n: readCount })
        : account.otherHolder
          ? t(readCount === 1 ? 'rib.read.plain.one' : 'rib.read.plain.other', { n: readCount })
          : t(readCount === 1 ? 'rib.read.one' : 'rib.read.other', { n: readCount })
      : null
  const decidedRib = !editable(view.rib)
  const acting = (field: 'iban' | 'accountHolder', accept: boolean) =>
    start(async () => {
      setAccountFailed(false)
      const r = await acceptAccount(id, field, accept).catch(() => ({ ok: false }))
      if (!r.ok) setAccountFailed(true)
      router.refresh()
    })
  const [typed, setTyped] = useState({
    iban: account.iban ? groupIban(account.iban) : '',
    accountHolder: account.accountHolder ?? '',
  })
  const [ibanLeft, setIbanLeft] = useState(false)
  const typedIban = typed.iban.replace(/\s+/g, '').toUpperCase()
  const ibanWrong = ibanLeft && typedIban !== '' && !ibanValid(typedIban)
  const saveTyped = (next: typeof typed) => {
    const iban = next.iban.replace(/\s+/g, '').toUpperCase()
    // A half-typed IBAN is never saved: the one kept stays until a whole one is typed.
    const kept = iban === '' || ibanValid(iban) ? iban : (account.iban ?? '')
    if (
      kept === (account.iban ?? '') &&
      next.accountHolder.trim() === (account.accountHolder ?? '')
    )
      return
    start(async () => {
      setAccountFailed(false)
      const r = await typeAccount(id, { iban: kept, accountHolder: next.accountHolder }).catch(
        () => ({ ok: false }),
      )
      if (!r.ok) setAccountFailed(true)
      router.refresh()
    })
  }
  const outsideBox = account.outside && where && (
    <div className="inv-stack inv-gap8">
      <Outcome title={common.planned}>
        {t('outside', { where })}
        {dates.callback ? (
          <span className="iv-confirm__done">
            <Icon name="check-circle" size="sm" />
            {fill(common.callbackDone, { date: dates.callback })}
          </span>
        ) : (
          view.can.callback && (
            <span className="inv-eo-callback">
              <Button
                variant="secondary"
                size="sm"
                icon="call"
                busy={busy}
                onClick={() =>
                  start(async () => {
                    setCallbackFailed(false)
                    const r = await askCallback(id).catch(() => ({ ok: false }))
                    if (r.ok) router.refresh()
                    else setCallbackFailed(true)
                  })
                }
              >
                {common.callback}
              </Button>
            </span>
          )
        )}
      </Outcome>
      {callbackFailed && (
        <StatusBanner tone="error" locale={locale}>
          {common.callbackFailed}
        </StatusBanner>
      )}
    </div>
  )
  const shownIban = account.iban ?? proposed?.iban ?? null
  const ibanHelp = account.fictitious ? (
    <>
      <Icon name="bank" size="sm" />
      {t('iban.fictitious')}
    </>
  ) : undefined
  const fields = reading ? (
    <div role="status" className="inv-stack inv-gap20 inv-reading-wait">
      <span className="iv-sr">{t('rib.reading.sr')}</span>
      {[30, 20, 40].map((width) => (
        <div key={width} className="inv-stack inv-gap8" aria-hidden="true">
          <span className="iv-skeleton inv-reading-wait__label" style={{ width: `${width}%` }} />
          <span className="iv-skeleton inv-reading-wait__input" />
        </div>
      ))}
    </div>
  ) : account.mode === 'none' ? (
    <Note>{t('rib.first')}</Note>
  ) : account.mode === 'read' ? (
    <>
      <div>
        <ProposedField
          id="eo-iban"
          label={t('iban')}
          state={account.accepted.iban ? 'accepted' : proposed?.iban ? 'proposed' : 'empty'}
          source={common.readSource}
          value={shownIban ? groupIban(shownIban) : ''}
          readOnly
          onAccept={decidedRib ? undefined : () => acting('iban', true)}
          onUndo={decidedRib ? undefined : () => acting('iban', false)}
          locale={locale}
        />
        {ibanHelp && <p className="iv-field__help">{ibanHelp}</p>}
      </div>
      {outsideBox}
      <TextField
        id="eo-bic"
        label={t('bic')}
        value={account.bic ?? ''}
        help={t('bic.help')}
        readOnly
        locale={locale}
      />
      {account.otherHolder ? (
        <>
          <div>
            <TextField
              id="eo-holder"
              label={t('holder')}
              value={account.otherHolder}
              error={t('holder.other', { holder: account.otherHolder, entity: view.legalName })}
              aria-describedby="eo-holder-error eo-holder-d"
              readOnly
              locale={locale}
            />
            <p className="iv-proposed__tag" id="eo-holder-d">
              <span>
                <Icon name="document" />
                {common.readSource}
              </span>
            </p>
          </div>
          <p className="iv-t-footnote inv-flat">{t('holder.payer')}</p>
        </>
      ) : (
        <ProposedField
          id="eo-holder"
          label={t('holder')}
          state={
            account.accepted.accountHolder
              ? 'accepted'
              : proposed?.accountHolder
                ? 'proposed'
                : 'empty'
          }
          source={common.readSource}
          value={account.accountHolder ?? proposed?.accountHolder ?? ''}
          readOnly
          onAccept={decidedRib ? undefined : () => acting('accountHolder', true)}
          onUndo={decidedRib ? undefined : () => acting('accountHolder', false)}
          locale={locale}
        />
      )}
    </>
  ) : (
    // Not read (23 a): typed as on the RIB, the BIC deduced once the IBAN is whole.
    <>
      <Note>{t('rib.unread')}</Note>
      <TextField
        id="eo-iban"
        label={t('iban')}
        value={typed.iban}
        help={ibanHelp}
        error={ibanWrong ? common.ibanError : undefined}
        autoComplete="off"
        spellCheck={false}
        maxLength={50}
        placeholder={t('iban.placeholder')}
        readOnly={decidedRib}
        onChange={(e) => setTyped({ ...typed, iban: e.currentTarget.value })}
        onBlur={() => {
          setIbanLeft(true)
          const next = {
            ...typed,
            iban: ibanValid(typedIban) ? groupIban(typedIban) : typed.iban,
          }
          setTyped(next)
          saveTyped(next)
        }}
        locale={locale}
      />
      {outsideBox}
      {/* 23 a: the BIC is deduced once the IBAN is typed, not drawn before. */}
      {account.bic && (
        <TextField
          id="eo-bic"
          label={t('bic')}
          value={account.bic}
          help={t('bic.help')}
          readOnly
          locale={locale}
        />
      )}
      {account.otherHolder ? (
        <>
          <TextField
            id="eo-holder"
            label={t('holder')}
            value={typed.accountHolder}
            error={t('holder.other', { holder: account.otherHolder, entity: view.legalName })}
            maxLength={200}
            readOnly={decidedRib}
            onChange={(e) => setTyped({ ...typed, accountHolder: e.currentTarget.value })}
            onBlur={() => saveTyped(typed)}
            locale={locale}
          />
          <p className="iv-t-footnote inv-flat">{t('holder.payer')}</p>
        </>
      ) : (
        <TextField
          id="eo-holder"
          label={t('holder')}
          value={typed.accountHolder}
          help={t('holder.help')}
          maxLength={200}
          readOnly={decidedRib}
          onChange={(e) => setTyped({ ...typed, accountHolder: e.currentTarget.value })}
          onBlur={() => saveTyped(typed)}
          locale={locale}
        />
      )}
    </>
  )
  const accountPart = (
    <section
      className="inv-stack inv-gap16"
      aria-labelledby={accountOnly ? undefined : 'eo-h-account'}
    >
      {!accountOnly && (
        <h2 className="iv-t-headline" id="eo-h-account">
          {t('account.title')}
        </h2>
      )}
      <div className="inv-eo-account">
        <div className="inv-stack inv-gap8" id="eo-rib">
          <p className="iv-field__label inv-flat">{t('rib')}</p>
          <div id={view.rib ? `piece-${view.rib.itemId}` : undefined}>
            {pieceOf(
              'rib',
              view.rib,
              { drop: t('rib.drop'), hint: common.hint },
              account.mode === 'unread'
                ? common.received
                : dates.rib
                  ? t('filed', { date: dates.rib })
                  : common.received,
              { running: reading, message: ribMessage },
            )}
          </div>
          <p className="iv-t-caption iv-muted inv-flat">{t('rib.why')}</p>
        </div>
        <div className="inv-stack inv-gap20">
          {fields}
          {accountFailed && (
            <StatusBanner tone="error" locale={locale}>
              {t('account.failed')}
            </StatusBanner>
          )}
        </div>
      </div>
    </section>
  )

  // The entity that pays (v269, (suite) v29 24, v46 2): only the graph's entities whose links are
  // validated; the one declared, its link to validate again, shown and not chosen.
  const payer = answers.otherPayer
  const problem = view.payerProblem
  const choices = [
    ...(problem?.kind === 'unvalidated'
      ? [{ id: problem.entityId, name: problem.name, validated: false }]
      : []),
    ...view.payers.filter((p) => p.validated),
  ]
  // The waiting link's card stays, disabled, even alone (v46 2 b).
  const selectable = choices.length > 0
  const payerPart = (
    <div className="inv-stack inv-gap16" id="eo-payer">
      <Check
        label={t('payer.check')}
        description={payer ? undefined : t('payer.help')}
        checked={payer !== null}
        onChange={(e) =>
          change({
            ...latest.current,
            otherPayer: e.currentTarget.checked ? { entityId: null, reason: null } : null,
          })
        }
      />
      {payer && (
        <>
          {problem && (
            <StatusBanner
              tone="warning"
              wide
              title={t(`payer.${problem.kind}.title`, { name: problem.name })}
              locale={locale}
            >
              {t(`payer.${problem.kind}.body`, {
                name: problem.name,
                date: dates.problem ?? '',
                entity: view.legalName,
              })}
              {problem.kind === 'unvalidated' && (
                <>
                  {' '}
                  <NextLink className="iv-link" href={`${dossier}/detention`}>
                    {t('payer.graph')}
                  </NextLink>
                </>
              )}
            </StatusBanner>
          )}
          {selectable ? (
            <>
              <RadioCards legend={t('payer.legend')} row>
                {choices.map((c) => (
                  <RadioCard
                    key={c.id}
                    name="eo-payer"
                    value={c.id}
                    label={c.name}
                    description={c.validated ? undefined : t('payer.revalidate')}
                    disabled={!c.validated}
                    checked={c.validated && payer.entityId === c.id && problem?.entityId !== c.id}
                    onChange={() =>
                      change({
                        ...latest.current,
                        otherPayer: {
                          entityId: c.id,
                          reason: latest.current.otherPayer?.reason ?? null,
                        },
                      })
                    }
                  />
                ))}
              </RadioCards>
              <p className="iv-field__help inv-eo-mark">
                <Mark icon="graph" text={t('payer.mark')} />
              </p>
            </>
          ) : (
            <div className="inv-stack inv-gap8">
              <p className="iv-field__label inv-flat">{t('payer.legend')}</p>
              {/* « Ouvrir Détention et contrôle »: INV-63's page (v46 2). */}
              <Note>
                {t(view.payersState === 'not_validated' ? 'payer.not_validated' : 'payer.none')}{' '}
                <NextLink className="iv-link" href={`${dossier}/detention`}>
                  {t('payer.graph')}
                </NextLink>
              </Note>
            </div>
          )}
          <TextArea
            label={t('payer.reason')}
            help={t('payer.reason_help')}
            value={payer.reason ?? ''}
            onChange={(text) =>
              change(
                {
                  ...latest.current,
                  otherPayer: {
                    entityId: latest.current.otherPayer?.entityId ?? null,
                    reason: text.slice(0, FUNDS_TEXT_MAX),
                  },
                },
                TYPING_MS,
              )
            }
            maxLength={FUNDS_TEXT_MAX}
            rows={2}
            locale={locale}
          />
          <Note>{t('payer.note')}</Note>
        </>
      )}
    </div>
  )

  const form = (
    <div className="inv-stack inv-gap24">
      {!accountOnly && originPart}
      {accountPart}
      {!accountOnly && payerPart}
    </div>
  )

  const sentBox = (
    <section className="iv-box inv-stack inv-gap12" aria-labelledby="eo-h-sent">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="eo-h-sent">
          {mode === 'reader' ? common.readerAnswers : accountOnly ? t('account.title') : t('title')}
        </h2>
        {mode === 'reader' ? (
          <Badge tone="warning">{common.readerBadge}</Badge>
        ) : mode === 'sent' ? (
          <Badge tone="info">{common.sentBadge}</Badge>
        ) : state === 'complete' ? (
          <Badge tone="success">{common.completeBadge}</Badge>
        ) : state === 'in_review' ? (
          <Badge tone="info">{common.reviewBadge}</Badge>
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
      {view.can.edit && mode === 'fill' && (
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
        <p className="iv-t-subhead inv-flat">{accountOnly ? common.accountLead : t('lead')}</p>
      )}
      {editing ? form : sentBox}
      {pieces.length > 0 && (
        <div className="inv-ei-reqs">
          <SectionPieces id={id} pieces={pieces} texts={sectionTexts} locale={locale} />
        </div>
      )}
    </div>
  )

  const side = (
    <>
      <section className="iv-box inv-stack inv-gap8" aria-labelledby="eo-h-know">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="eo-h-know">
            {t('know.title')}
          </h2>
        </div>
        <p className="iv-t-footnote">{t('know.body')}</p>
      </section>
      <section className="iv-box inv-stack inv-gap8" aria-labelledby="eo-h-help">
        <h2 className="iv-t-headline" id="eo-h-help">
          {common.helpTitle}
        </h2>
        <p className="iv-t-footnote">{common.helpBody}</p>
        <ContactCard contact={contact} plain locale={locale} />
      </section>
    </>
  )

  // The foot (v269): locked with what is still owed, or why the section cannot go; freed,
  // « Section complète » and « Envoyer pour revue ». Never to a reader (v29 point 2).
  const open = bar.kind === 'send' && (editing || mode === 'sent')
  const bare = mode === 'reader' || (mode === 'sent' && !open && !sentNow)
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
          {common.back}
        </NextLink>
      }
      title={t('title')}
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
            : open
              ? { left: 0, nature: 'points', doneSay: common.complete }
              : bar.kind === 'left'
                ? {
                    left: bar.n,
                    nature: 'points',
                    // v58 2: what is to review, then on its own line what is still missing.
                    say: bar.also ? (
                      <>
                        {bar.say}
                        <br />
                        {bar.also}
                      </>
                    ) : (
                      bar.say
                    ),
                    next: { name: bar.name, href: bar.href },
                  }
                : {
                    left: 1,
                    nature: 'points',
                    say: bar.kind === 'say' ? bar.say : common.reviewState,
                    next: { name: '', href: '#eo-h-origin' },
                  }
      }
      next={
        bare
          ? undefined
          : sentNow
            ? { href: dossier, label: common.backToFile }
            : open
              ? { href: '#', label: common.send, onClick: send, busy }
              : {
                  href: bar.kind === 'left' ? bar.href : '#eo-h-origin',
                  blocked: true,
                  label: common.send,
                }
      }
      foot={sentNow || bare ? 'none' : bar.kind === 'send' ? 'all' : 'later'}
      laterHref={dossier}
      texts={{
        railTitle: '',
        railLabel: '',
        later: bar.kind === 'send' ? common.later : common.backToFile,
        mobile: common.mobile,
        next: common.send,
        handoverTitle: common.handoverTitle,
        handoverBody: common.handoverBody,
        close: common.close,
      }}
      locale={locale}
    >
      <div className="inv-tunnel inv-stack inv-gap24">
        {toast && (
          <Toasts>
            <Toast icon="check-circle" onClose={() => setToast(null)} locale={locale}>
              {toast}
            </Toast>
          </Toasts>
        )}
        {sendFailed && (
          <StatusBanner tone="error" wide locale={locale}>
            {common.sendFailed}
          </StatusBanner>
        )}
        {saveState === 'error' && (
          <StatusBanner tone="error" wide locale={locale}>
            {common.saveFailed}
          </StatusBanner>
        )}
        {removeFailed && (
          <StatusBanner tone="error" wide locale={locale}>
            {t('remove.failed')}
          </StatusBanner>
        )}
        <PageColumns main={main} side={side} stay />
        {!space && <p className="iv-t-caption iv-muted inv-tunnel-risk">{common.risk}</p>}
      </div>
      {removing && (
        <Dialog
          open
          role="alertdialog"
          onClose={() => setRemoving(null)}
          title={t(`remove.${removing}.title`)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setRemoving(null)}>
                {t(`remove.${removing}.keep`)}
              </Button>
              <Button
                busy={busy}
                onClick={() =>
                  start(async () => {
                    const r = await withdrawPiece(id, removing).catch(() => ({ ok: false }))
                    setRemoving(null)
                    // The focus goes back to « Choisir un fichier » with the piece (PieceDrop, 25 c).
                    if (r.ok) setToast(t(`removed.${removing}`))
                    else setRemoveFailed(true)
                    router.refresh()
                  })
                }
              >
                {t('remove.go')}
              </Button>
            </>
          }
          locale={locale}
        >
          <p>{t(`remove.${removing}.body`)}</p>
        </Dialog>
      )}
    </Journey>
  )
}
