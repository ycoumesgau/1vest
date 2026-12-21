'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import {
  Badge,
  Button,
  ButtonLink,
  ConfirmCard,
  ConfirmPage,
  FileRow,
  groupIban,
  Icon,
  KeyValue,
  Mark,
  Note,
  OtpField,
  StatusBanner,
  TextButton,
  TextField,
  Toast,
  Toasts,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState, useTransition } from 'react'
import type {
  BankChange,
  BankReading,
  PreferenceAnswers,
  Suspended,
} from '../app/(espace)/profil/dossier/actions'
import { isDemoIban } from '../lib/demo-iban'
import type { DossierCard } from '../lib/dossier'
import { SITUATION_CARDS } from '../lib/dossier-edits'
import { BIC, ibanValid } from './file/bank'
import { type Piece, PieceDrop, type PieceSend, type PieceTexts } from './file/piece'
import { PreferencesDialog, type PreferencesTexts } from './file/preferences-dialog'

export type DossierTexts = {
  barTitle: string
  bar: string
  barFailed: string
  debit: { title: string; body: string } | null
  read: string
  readPartly: string
  reading: string
  iban: string
  /** « Nouvel IBAN (fictif) », the value shown with the code; « Nouvel IBAN » for another. */
  ibanShown: string
  ibanShownPlain: string
  /**
   * « IBAN fictif. Il remplace FR76 … », under the field; « Il remplace FR76 … » once she types
   * an IBAN that is not the demonstration's (`isDemoIban`); null when the file holds none.
   */
  ibanHelp: string | null
  ibanHelpPlain: string | null
  ibanError: string
  bic: string
  bicError: string
  holder: string
  holderError: string
  /** « Il remplace FR76 … » beside the new IBAN with the code; null when the file holds none. */
  replaces: string | null
  lock: string
  ask: string
  askFailed: string
  codeLabel: string
  sent: string
  resend: string
  wrong: { one: string; other: string }
  attempts: { title: string; body: string }
  expired: { title: string; body: string }
  confirm: string
  back: string
  cancel: string
  failed: string
  edit: string
  /** After the change: « Votre nouveau compte est en cours de contrôle », with or without a debit. */
  done: { title: string; body: string; plain: string; payment: string }
  piece: PieceTexts
  /** #345 (D1 v233): an account the back office entered, confirmed by her code. */
  entered: {
    action: string
    note: string
    confirm: string
    /** D1 v235 `DossierCompteSaisiConfirmePrelevement`: the debit her code suspended. */
    debit: string
    /** D1 v235 `DossierCompteSaisiRefus`: an account `core` refuses on its blocking points. */
    refused: { badge: string; title: string; body: string; action: string }
    /** D1 v235 `DossierCompteSaisiConfirmeOrdre`: confirmed from INV-50, back to the order. */
    confirmed: { title: string; body: string; resume: string }
  }
}

/** The actions of the page, bound to her file on the server. */
export type DossierActions = {
  read: (documentId: string) => Promise<{ ok: true; reading: BankReading } | { ok: false }>
  ask: () => Promise<{ ok: true; to: string } | { ok: false }>
  change: (
    change: BankChange,
  ) => Promise<{ ok: true; suspended: Suspended[] } | { ok: false; code?: string }>
  confirm: () => Promise<{ ok: boolean }>
  send: PieceSend
  /** #345: the account the back office entered, confirmed with her code. */
  confirmEntered: (
    blockId: string,
    code: string,
  ) => Promise<{ ok: true } | { ok: false; code?: string; refused?: true }>
}

type Code = { to: string; wrong: number; refused?: 'attempts' | 'expired' }

/**
 * INV-101 « Mon dossier investisseur » (D1 v219 `Dossier`; v223 `MDossier`): the cards of her
 * file, each with who entered it and when she confirmed it, « Tout est exact » after them. The
 * bank card opens in place (`DossierCompte`): the RIB first, read by `core`, then a code by
 * e-mail (`DossierCompteCode`, `DossierCompteCodeEtats`), then « En cours de contrôle »
 * (`DossierCompteEnvoye`). The other cards' buttons lead to INV-106 « Mise à jour » (lot 9); on a
 * file « À jour », the situation's opens the update first, the address and the country lead to
 * « Modifier vos coordonnées » (#920 lot 5).
 */
export function Dossier({
  head,
  entered,
  askOnArrival = false,
  returnTo = null,
  cards,
  canConfirm,
  bannerAction,
  updateHref,
  renew = null,
  edits = {},
  situation = null,
  tax = null,
  held = false,
  frozen = false,
  plannedDebitOn,
  preferences = null,
  texts,
  actions,
  locale,
}: {
  /** The section's heading, under the banner of an account entered for her. */
  head: ReactNode
  /** « Un nouveau compte bancaire attend votre confirmation » (D1 v233 `DossierCompteSaisi`). */
  entered: { title: string; body: string } | null
  /** Sent from INV-106 or INV-50 to confirm that account: its code is asked once, on arrival. */
  askOnArrival?: boolean
  /** Reached from INV-50 (`?ordre=`): the order to go back to once the account is confirmed. */
  returnTo?: string | null
  cards: DossierCard[]
  /** « Tout est exact » is offered: an approved file whose blocks are all up to date. */
  canConfirm: boolean
  /** A banner above the cards carries the page's main action (the piece that expires). */
  bannerAction: boolean
  /** INV-106 « Mise à jour », where every other change of the file is made (lot 9, #149). */
  updateHref: string
  /**
   * An identity piece that ends, with no update open (D1 v228 `MiseAJourRevue`): « Remplacer la
   * pièce » opens the update in `core` first, then leads to INV-106, where it is dropped.
   */
  renew?: { open: () => Promise<{ ok: boolean }>; failed: string } | null
  /**
   * Where a card's « Modifier » leads, by card id, when not INV-106 itself: a file « À jour »
   * changes its address or its country by « Modifier vos coordonnées » (#920 lot 5).
   */
  edits?: Record<string, string>
  /**
   * A file « À jour », no update open (the owner, 8 December 2026; #920 lot 5): « Modifier » on
   * the situation opens the update in `core` first, then INV-106 at its editor (`href`).
   */
  situation?: {
    open: () => Promise<{ ok: boolean; status?: number }>
    href: string
    failed: string
  } | null
  /**
   * The same for « Résidence fiscale et statut » (#954, D1 suite v12 `MiseAJourFiscalite`): the
   * update opened for the tax block, then INV-106 at its editor.
   */
  tax?: {
    open: () => Promise<{ ok: boolean; status?: number }>
    href: string
    failed: string
  } | null
  /**
   * The session does not send the update itself (a preparer, a viewer, an entity's signatory):
   * `core` would refuse it, so the cards but the bank's offer no « Modifier » (#920 lot 5).
   */
  held?: boolean
  /**
   * 1vest holds the file, sent, in review or not approved (D1 suite v11 `DossierEnRevue`,
   * #938): no card offers a button, the bank's included, nor an account entered for her its
   * code; the page's banner says why.
   */
  frozen?: boolean
  /** The debit a change suspends (`DossierCompteEnvoye`), and the order it pays. */
  plannedDebitOn: { date: string; subscriptionId: string } | null
  /**
   * #1110 (D1 (suite) v37 `DurabiliteSuite`): the dialog of « Modifier mes préférences » on the
   * ELTIF assessment's card, how it saves, and the toast once saved (B5).
   */
  preferences?: {
    texts: PreferencesTexts
    saved: string
    save: (
      a: PreferenceAnswers,
    ) => Promise<{ ok: true } | { ok: false; fields?: Record<string, string> }>
  } | null
  texts: DossierTexts
  actions: DossierActions
  locale: Locale
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  // #345: the entered account's code, asked from its card or from the banner.
  const [code, setCode] = useState<Code | null>(null)
  // Kept from the arrival: the address loses its query, and the page its `returnTo`, at once.
  const [back] = useState(returnTo)
  // After her code (D1 v235): back to the order, or the debit it suspended; else no banner.
  const [after, setAfter] = useState<
    { to: 'order'; href: string } | { to: 'debit'; subscriptionId: string } | null
  >(null)
  // « Saisir mon nouveau compte » after a refusal: her own change of account, in place.
  const [own, setOwn] = useState(false)
  const [askFailed, setAskFailed] = useState(false)
  const [changed, setChanged] = useState<Suspended[] | null>(null)
  const [confirmedNow, setConfirmedNow] = useState(false)
  const [barFailed, setBarFailed] = useState(false)
  // « Remplacer la pièce » or « Modifier » refused by `core`: why, in its words or by class.
  const [openFailed, setOpenFailed] = useState<string | null>(null)
  const [pending, start] = useTransition()
  // The update opening in `core`, apart: « Tout est exact » is not what is busy then.
  const [opening, startOpening] = useTransition()
  const [openingFor, setOpeningFor] = useState<string | null>(null)
  // #1110: « Modifier mes préférences » open, then « … sont enregistrées. » (B5).
  const [prefsOpen, setPrefsOpen] = useState(false)
  const [prefsSaved, setPrefsSaved] = useState(false)

  const confirmAll = () =>
    start(async () => {
      setBarFailed(false)
      const done = await actions.confirm().catch(() => ({ ok: false }))
      if (!done.ok) return setBarFailed(true)
      setConfirmedNow(true)
      router.refresh()
    })

  // « Remplacer la pièce »: the update opened, then INV-106, where the piece is dropped.
  const replacePiece = (open: () => Promise<{ ok: boolean }>, failed: string) =>
    startOpening(async () => {
      setOpenFailed(null)
      const done = await open().catch(() => ({ ok: false }))
      if (!done.ok) return setOpenFailed(failed)
      router.push(updateHref)
    })

  // « Modifier » on the situation of a file « À jour »: the update opened, then its editor.
  const changeSituation = (s: NonNullable<typeof situation>) =>
    startOpening(async () => {
      setOpenFailed(null)
      const done: { ok: boolean; status?: number } = await s.open().catch(() => ({ ok: false }))
      if (!done.ok) {
        setOpenFailed(failedText(done.status, s.failed, locale))
        // A file that moved (409): the page says how it stands now.
        if (done.status === 409) router.refresh()
        return
      }
      router.push(s.href)
    })

  const askEntered = () =>
    start(async () => {
      setAskFailed(false)
      const answer = await actions.ask().catch(() => ({ ok: false as const }))
      if (!answer.ok) return setAskFailed(true)
      setCode({ to: answer.to, wrong: 0 })
    })

  // 1vest asks something on the account entered for her (#934): its card leads there, and
  // no code is asked meanwhile.
  const enteredAsked = cards.some((c) => c.entered && c.ask)
  // Asked once: the address loses its query, so that coming back sends no other code.
  const arrival = useRef(askOnArrival)
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, on arrival
  useEffect(() => {
    if (!arrival.current) return
    arrival.current = false
    router.replace(window.location.pathname)
    if (entered && !frozen && !enteredAsked) askEntered()
  }, [])

  const suspendedDebit = changed && changed.length > 0 && plannedDebitOn
  const sentBanner = changed && (
    <StatusBanner tone="info" icon="bank" title={texts.done.title} locale={locale}>
      {suspendedDebit ? (
        <>
          {texts.done.body}{' '}
          <a className="iv-link" href={`/souscriptions/${plannedDebitOn.subscriptionId}/reglement`}>
            {texts.done.payment}
          </a>
        </>
      ) : (
        texts.done.plain
      )}
    </StatusBanner>
  )

  const enteredDone =
    after?.to === 'order' ? (
      <StatusBanner
        tone="success"
        title={texts.entered.confirmed.title}
        wide
        actions={
          <ButtonLink href={after.href} size="sm">
            {texts.entered.confirmed.resume}
          </ButtonLink>
        }
        locale={locale}
      >
        {texts.entered.confirmed.body}
      </StatusBanner>
    ) : after?.to === 'debit' ? (
      <StatusBanner tone="info" icon="bank" title={texts.done.title} locale={locale}>
        {texts.entered.debit}{' '}
        <a className="iv-link" href={`/souscriptions/${after.subscriptionId}/reglement`}>
          {texts.done.payment}
        </a>
      </StatusBanner>
    ) : null
  const banner = sentBanner || enteredDone

  // A card's « Modifier »: what 1vest asks, the bank in place, the piece, her situation, her
  // country, else INV-106; none while 1vest holds the file.
  const editOf = (card: DossierCard): (() => void) | undefined =>
    // What 1vest asks on the block: its answer page, whatever the file's state (v11).
    card.ask
      ? () => router.push((card.ask as NonNullable<typeof card.ask>).href)
      : frozen
        ? undefined
        : card.bank
          ? () => setOpen(true)
          : held
            ? undefined
            : renew && card.id === 'c-identity'
              ? () => {
                  if (opening) return
                  setOpeningFor(card.id)
                  replacePiece(renew.open, renew.failed)
                }
              : situation && SITUATION_CARDS.includes(card.id)
                ? () => {
                    if (opening) return
                    setOpeningFor(card.id)
                    changeSituation(situation)
                  }
                : tax && card.id === 'c-tax'
                  ? () => {
                      if (opening) return
                      setOpeningFor(card.id)
                      changeSituation(tax)
                    }
                  : () => router.push(edits[card.id] ?? updateHref)

  const list = cards.map((card) =>
    // Held by 1vest, an account awaiting her code waits with the rest: no code is asked, no
    // change of account offered (`core` takes a change on an approved file alone).
    card.entered && !own && !frozen && !card.ask ? (
      <EnteredCard
        key={card.id}
        card={card}
        blockId={card.entered.blockId}
        code={code}
        setCode={setCode}
        ask={askEntered}
        asking={pending}
        askFailed={askFailed}
        texts={texts}
        confirm={actions.confirmEntered}
        onConfirmed={() => {
          setCode(null)
          setAfter(
            back
              ? { to: 'order', href: back }
              : plannedDebitOn
                ? { to: 'debit', subscriptionId: plannedDebitOn.subscriptionId }
                : null,
          )
          router.refresh()
        }}
        onChangeInstead={() => {
          setCode(null)
          setOwn(true)
          setOpen(true)
        }}
        locale={locale}
      />
    ) : card.bank && open && !card.ask ? (
      <BankCard
        key={card.id}
        card={card}
        texts={texts}
        actions={actions}
        onClose={() => {
          setOpen(false)
          setOwn(false)
        }}
        onChanged={(suspended) => {
          setOpen(false)
          setOwn(false)
          setChanged(suspended)
          router.refresh()
        }}
        locale={locale}
      />
    ) : (
      <ConfirmCard
        key={card.id}
        id={card.id}
        title={card.title}
        status={card.status}
        items={card.items}
        keepFrom
        confirmedOn={card.confirmedOn}
        confirmedNow={confirmedNow && card.blockIds.length > 0}
        doneText={confirmedNow && card.blockIds.length > 0 ? undefined : card.doneText}
        // The bank card opens in place; the others lead to INV-106 (lot 9), as the frame draws.
        onEdit={
          card.preferences && !frozen && !held && !card.ask
            ? () => setPrefsOpen(true)
            : editOf(card)
        }
        footAction={
          card.preferences && !frozen && !held && !card.ask && editOf(card) ? (
            <Button
              variant="tertiary"
              size="sm"
              busy={opening && openingFor === card.id}
              onClick={editOf(card)}
            >
              {card.preferences.situation}
            </Button>
          ) : undefined
        }
        editLabel={card.ask?.label ?? card.edit?.label ?? texts.edit}
        editVariant={card.ask?.variant ?? card.edit?.variant ?? 'tertiary'}
        doneIcon={card.ask?.icon}
        // The update opening for this card (« Remplacer la pièce », her situation).
        editBusy={!card.preferences && opening && openingFor === card.id}
        locale={locale}
      />
    ),
  )

  const eltif = cards.find((c) => c.preferences)
  return (
    <>
      {preferences && eltif?.preferences && (
        <PreferencesDialog
          open={prefsOpen}
          current={eltif.preferences.current}
          texts={preferences.texts}
          save={preferences.save}
          onClose={() => setPrefsOpen(false)}
          onSaved={() => {
            setPrefsOpen(false)
            setPrefsSaved(true)
            router.refresh()
          }}
          locale={locale}
        />
      )}
      {/* The toast, without « Annuler » (B5): the card says what changed. */}
      <Toasts>
        {prefsSaved && preferences && (
          <Toast icon="check-circle" onClose={() => setPrefsSaved(false)} locale={locale}>
            {preferences.saved}
          </Toast>
        )}
      </Toasts>
      {/* Once the code is asked, the card holds it (D1 v233 `DossierCompteSaisiCode`: no banner). */}
      {entered && !code && !frozen && !enteredAsked && (
        <StatusBanner
          tone="warning"
          icon="bank"
          title={entered.title}
          wide
          actions={
            <Button size="sm" busy={pending} onClick={askEntered}>
              {texts.entered.action}
            </Button>
          }
          locale={locale}
        >
          {entered.body}
        </StatusBanner>
      )}
      {head}
      {canConfirm ? (
        <ConfirmPage
          pairs
          banner={banner || undefined}
          summary={{ title: texts.barTitle, text: texts.bar }}
          onConfirm={confirmAll}
          busy={pending}
          done={confirmedNow}
          // The bar stays while the bank card is open, second to the card's own button (v223).
          bannerAction={bannerAction || open}
          locale={locale}
        >
          {list}
        </ConfirmPage>
      ) : (
        <div className="iv-confirmpage iv-confirmpage--pairs">
          {banner}
          {list}
        </div>
      )}
      {(barFailed || openFailed || pending) && (
        <div aria-live="polite">
          {barFailed && (
            <StatusBanner tone="error" wide locale={locale}>
              {texts.barFailed}
            </StatusBanner>
          )}
          {openFailed && (
            <StatusBanner tone="error" wide locale={locale}>
              {openFailed}
            </StatusBanner>
          )}
        </div>
      )}
    </>
  )
}

/**
 * The bank card open (D1 `DossierCompte`, `DossierCompteCode`): the warning of a debit planned
 * on the current account, the RIB read, the fields to check, then the code.
 */
function BankCard({
  card,
  texts,
  actions,
  onClose,
  onChanged,
  locale,
}: {
  card: DossierCard
  texts: DossierTexts
  actions: DossierActions
  onClose: () => void
  onChanged: (suspended: Suspended[]) => void
  locale: Locale
}) {
  const [piece, setPiece] = useState<Piece | null>(null)
  const [reading, setReading] = useState<BankReading | 'reading' | null>(null)
  const [iban, setIban] = useState('')
  const [bic, setBic] = useState('')
  const [holder, setHolder] = useState('')
  const [left, setLeft] = useState(false)
  const [code, setCode] = useState<Code | null>(null)
  const [typed, setTyped] = useState('')
  const [refusedCode, setRefusedCode] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [pending, start] = useTransition()

  // The card opened is brought into view, its first control focused (D1 v223 `MDossierCompte`).
  useEffect(() => {
    const el = document.getElementById(card.id)?.closest<HTMLElement>('.iv-confirm')
    el?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
    el?.querySelector<HTMLElement>('button, input')?.focus({ preventScroll: true })
  }, [card.id])

  const ibanOk = ibanValid(iban)
  const bicOk = BIC.test(bic.replace(/\s+/g, '').toUpperCase())
  const holderOk = holder.trim() !== ''
  const ready = piece !== null && reading !== 'reading' && ibanOk && bicOk && holderOk

  const filed = (received: Piece) => {
    setPiece(received)
    setReading('reading')
    start(async () => {
      const answer = await actions.read(received.id).catch(() => ({ ok: false as const }))
      const read = answer.ok
        ? answer.reading
        : { iban: null, bic: null, accountHolder: null, read: 0 }
      setReading(read)
      if (read.iban) setIban(groupIban(read.iban))
      if (read.bic) setBic(read.bic)
      if (read.accountHolder) setHolder(read.accountHolder)
    })
  }

  const ask = () =>
    start(async () => {
      setFailed(null)
      const answer = await actions.ask().catch(() => ({ ok: false as const }))
      if (!answer.ok) return setFailed(texts.askFailed)
      setTyped('')
      setRefusedCode(null)
      setCode({ to: answer.to, wrong: 0 })
    })

  const confirm = () =>
    start(async () => {
      if (!piece || !code) return
      setFailed(null)
      const answer = await actions
        .change({ iban, bic, accountHolder: holder, documentId: piece.id, code: typed })
        .catch(() => ({ ok: false as const, code: undefined }))
      if (answer.ok) return onChanged(answer.suspended)
      if (answer.code === 'invalid') {
        setRefusedCode(typed)
        return setCode((now) => now && { ...now, wrong: now.wrong + 1 })
      }
      if (answer.code === 'attempts' || answer.code === 'expired') {
        const refused = answer.code
        return setCode((now) => now && { ...now, refused })
      }
      setFailed(texts.failed)
    })

  const fileRow = piece && (
    <FileRow
      name={piece.name}
      state={reading === 'reading' ? 'reading' : 'ok'}
      message={
        reading === 'reading'
          ? texts.reading
          : reading?.iban && reading.accountHolder
            ? texts.read
            : texts.readPartly
      }
      onRemove={
        code
          ? undefined
          : () => {
              setPiece(null)
              setReading(null)
            }
      }
      locale={locale}
    />
  )

  const body = code ? (
    <>
      <dl className="iv-kv iv-kv--stacked inv-dossier__kv">
        <dt>{isDemoIban(iban) ? texts.ibanShown : texts.ibanShownPlain}</dt>
        <dd>
          {groupIban(iban)}
          {texts.replaces && <span className="iv-mark">{texts.replaces}</span>}
        </dd>
        <dt>{texts.holder}</dt>
        <dd>{holder}</dd>
      </dl>
      <CodeField
        code={code}
        typed={typed}
        onType={setTyped}
        resend={ask}
        pending={pending}
        texts={texts}
        locale={locale}
      />
      <Note icon="lock">{texts.lock}</Note>
      {failed && (
        <StatusBanner tone="error" wide locale={locale}>
          {failed}
        </StatusBanner>
      )}
    </>
  ) : (
    <>
      {texts.debit && (
        <StatusBanner tone="warning" icon="bank" title={texts.debit.title} wide locale={locale}>
          {texts.debit.body}
        </StatusBanner>
      )}
      <div className="iv-confirm__form">
        <div className="iv-confirm__wide">
          {fileRow ?? (
            <PieceDrop
              piece={null}
              send={actions.send}
              onFiled={filed}
              onRemove={() => undefined}
              texts={texts.piece}
              kept={false}
              handover={false}
              locale={locale}
            />
          )}
        </div>
        {piece && reading !== 'reading' && (
          <>
            <TextField
              id="inv-dossier-iban"
              className="iv-confirm__wide"
              label={texts.iban}
              value={iban}
              onChange={(event) => setIban(event.currentTarget.value)}
              onBlur={() => setLeft(true)}
              help={
                texts.ibanHelp ? (
                  // The bank's mark before the sentence, as the frame draws it (v223 `DossierCompte`).
                  <>
                    <Icon name="bank" size="sm" />
                    {iban.trim() === '' || isDemoIban(iban) ? texts.ibanHelp : texts.ibanHelpPlain}
                  </>
                ) : undefined
              }
              error={left && !ibanOk ? texts.ibanError : undefined}
              autoComplete="off"
              spellCheck={false}
              locale={locale}
            />
            <TextField
              id="inv-dossier-bic"
              label={texts.bic}
              value={bic}
              // Read-only once `core` read a well-formed one; a misread BIC stays hers to type.
              readOnly={Boolean(reading?.bic && BIC.test(reading.bic))}
              onChange={(event) => setBic(event.currentTarget.value)}
              error={left && bic !== '' && !bicOk ? texts.bicError : undefined}
              autoComplete="off"
              spellCheck={false}
              locale={locale}
            />
            <TextField
              id="inv-dossier-holder"
              label={texts.holder}
              value={holder}
              onChange={(event) => setHolder(event.currentTarget.value)}
              error={left && !holderOk ? texts.holderError : undefined}
              autoComplete="off"
              locale={locale}
            />
          </>
        )}
      </div>
      <Note icon="lock">{texts.lock}</Note>
      {failed && (
        <StatusBanner tone="error" wide locale={locale}>
          {failed}
        </StatusBanner>
      )}
    </>
  )

  const footer = code ? (
    <>
      <Button
        busy={pending}
        disabled={typed.length < 6 || typed === refusedCode || code.refused !== undefined}
        onClick={confirm}
      >
        {texts.confirm}
      </Button>
      <Button variant="secondary" disabled={pending} onClick={() => setCode(null)}>
        {texts.back}
      </Button>
    </>
  ) : (
    <>
      <Button busy={pending} disabled={!ready} onClick={ask}>
        {texts.ask}
      </Button>
      <Button variant="secondary" disabled={pending} onClick={onClose}>
        {texts.cancel}
      </Button>
    </>
  )

  return (
    <ConfirmCard
      id={card.id}
      title={card.title}
      status={card.status}
      items={card.items}
      editing
      editBody={body}
      editActions={footer}
      locale={locale}
    />
  )
}

/**
 * The code of a change of account (D1 v223 `DossierCompteCode`, `DossierCompteCodeEtats`): the six
 * digits, where it was sent and « Renvoyer le code »; a refused code says why.
 */
function CodeField({
  code,
  typed,
  onType,
  resend,
  pending,
  texts,
  locale,
}: {
  code: Code
  typed: string
  onType: (value: string) => void
  resend: () => void
  pending: boolean
  texts: DossierTexts
  locale: Locale
}) {
  const remaining = Math.max(0, 3 - code.wrong)
  const ask = resend
  const setTyped = onType
  return (
    <div className="iv-sign__code">
      {code.refused && <span className="iv-field__label">{texts.codeLabel}</span>}
      {code.refused === 'attempts' ? (
        <StatusBanner tone="warning" title={texts.attempts.title} wide locale={locale}>
          {texts.attempts.body}
        </StatusBanner>
      ) : code.refused === 'expired' ? (
        <StatusBanner icon="clock" title={texts.expired.title} wide locale={locale}>
          {texts.expired.body}{' '}
          <TextButton onClick={ask} disabled={pending}>
            {texts.resend}
          </TextButton>
        </StatusBanner>
      ) : (
        <>
          <OtpField
            label={texts.codeLabel}
            value={typed}
            onChange={setTyped}
            error={
              code.wrong > 0
                ? (remaining === 1 ? texts.wrong.one : texts.wrong.other).replace(
                    '{{n}}',
                    String(remaining),
                  )
                : undefined
            }
            locale={locale}
          />
          <p className="iv-sign__hint">
            {texts.sent.replace('{{to}}', code.to)}{' '}
            <TextButton onClick={ask} disabled={pending}>
              {texts.resend}
            </TextButton>
          </p>
        </>
      )}
    </div>
  )
}

/**
 * #345 (D1 v233): an account the back office entered on her approved file. `DossierCompteSaisi`:
 * its values marked « Saisi par 1vest … », the note, « Confirmer avec un code »;
 * `DossierCompteSaisiCode`: the code of INV-101, « Confirmer le nouveau compte » and « Retour ».
 * Confirmed, `core` reads it « En cours de contrôle » (`DossierCompteSaisiConfirme`).
 */
function EnteredCard({
  card,
  blockId,
  code,
  setCode,
  ask,
  asking,
  askFailed,
  texts,
  confirm,
  onConfirmed,
  onChangeInstead,
  locale,
}: {
  card: DossierCard
  blockId: string
  code: Code | null
  setCode: (next: Code | null | ((now: Code | null) => Code | null)) => void
  ask: () => void
  asking: boolean
  askFailed: boolean
  texts: DossierTexts
  confirm: DossierActions['confirmEntered']
  onConfirmed: () => void
  /** « Saisir mon nouveau compte » after a refusal: INV-101's change of account (`DossierCompte`). */
  onChangeInstead: () => void
  locale: Locale
}) {
  const [typed, setTyped] = useState('')
  const [refusedCode, setRefusedCode] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  // D1 v235 `DossierCompteSaisiRefus`: `core` refused the account on its blocking points.
  const [refused, setRefused] = useState(false)
  const [pending, start] = useTransition()

  // The code asked, the card is brought into view and its field focused (as `DossierCompteCode`).
  // Opened or closed (« Retour »), the field starts empty: a new code is not the one refused.
  const opened = code !== null
  useEffect(() => {
    setTyped('')
    setRefusedCode(null)
    setFailed(false)
    if (!opened) return
    const el = document.getElementById(card.id)?.closest<HTMLElement>('.iv-confirm')
    el?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
    el?.querySelector<HTMLElement>('input')?.focus({ preventScroll: true })
  }, [opened, card.id])

  const send = () =>
    start(async () => {
      setFailed(false)
      const answer = await confirm(blockId, typed).catch(() => ({
        ok: false as const,
        code: undefined,
      }))
      if (answer.ok) return onConfirmed()
      if ('refused' in answer && answer.refused) return setRefused(true)
      if (answer.code === 'invalid') {
        setRefusedCode(typed)
        return setCode((now) => now && { ...now, wrong: now.wrong + 1 })
      }
      if (answer.code === 'attempts' || answer.code === 'expired') {
        const refused = answer.code
        return setCode((now) => now && { ...now, refused })
      }
      setFailed(true)
    })
  const resend = () => {
    setTyped('')
    setRefusedCode(null)
    ask()
  }

  const values = (
    <KeyValue
      items={card.items.map((item) => ({
        label: item.label,
        value: (
          <>
            {item.value}
            {item.from && <Mark icon={item.from.icon} text={item.from.text} />}
          </>
        ),
      }))}
    />
  )
  const errors = (
    <>
      {askFailed && (
        <StatusBanner tone="error" wide locale={locale}>
          {texts.askFailed}
        </StatusBanner>
      )}
      {failed && (
        <StatusBanner tone="error" wide locale={locale}>
          {texts.failed}
        </StatusBanner>
      )}
    </>
  )

  return (
    <section className="iv-box iv-confirm" aria-labelledby={card.id}>
      <div className="iv-box__head">
        <h3 className="iv-box__title" id={card.id}>
          {card.title}
        </h3>
        {refused ? (
          <Badge tone="error">{texts.entered.refused.badge}</Badge>
        ) : (
          <Badge tone={card.status.tone}>{card.status.label}</Badge>
        )}
      </div>
      {values}
      {refused && (
        <StatusBanner tone="error" title={texts.entered.refused.title} wide locale={locale}>
          {texts.entered.refused.body}
        </StatusBanner>
      )}
      {code && !refused && (
        <CodeField
          code={code}
          typed={typed}
          onType={setTyped}
          resend={resend}
          pending={asking || pending}
          texts={texts}
          locale={locale}
        />
      )}
      {!refused && <Note icon="lock">{texts.entered.note}</Note>}
      {errors}
      <div className="iv-box__foot">
        {refused ? (
          <Button onClick={onChangeInstead}>{texts.entered.refused.action}</Button>
        ) : code ? (
          <>
            <Button
              busy={pending}
              disabled={typed.length < 6 || typed === refusedCode || code.refused !== undefined}
              onClick={send}
            >
              {texts.entered.confirm}
            </Button>
            <Button variant="secondary" disabled={pending} onClick={() => setCode(null)}>
              {texts.back}
            </Button>
          </>
        ) : (
          <Button busy={asking} onClick={ask}>
            {texts.entered.action}
          </Button>
        )}
      </div>
    </section>
  )
}
