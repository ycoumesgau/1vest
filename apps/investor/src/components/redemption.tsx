'use client'

import type { Locale } from '@1vest/i18n'
import { useShellPlatform } from '@1vest/portal/native'
import { useFaceIdSignature } from '@1vest/portal/native/face-id'
import {
  amountOf,
  parseScaled,
  type Rounding,
  unitsForAmount,
} from '@1vest/portal/redemptions/figures'
import { failedText } from '@1vest/portal/refusal'
import {
  Badge,
  Button,
  ButtonLink,
  Dialog,
  FieldsNote,
  fill,
  formatAmount,
  OtpField,
  parseEuros,
  RadioCard,
  RadioCards,
  SegmentedControl,
  StatusBanner,
  TextButton,
  TextField,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useRef, useState, useTransition } from 'react'
import {
  askRedemption,
  askRedemptionCode,
  askRedemptionWithFaceId,
  cancelRedemption,
  confirmRedemption,
  confirmRedemptionWithFaceId,
  redemptionChallenge,
} from '@/lib/redemption-actions'
import {
  FaceIdButton,
  type RedemptionFaceId,
  type Row,
  redemptionSigning,
  SheetCode,
} from './redemption-face-id'

/**
 * INV-26 « Demande de rachat » (D1 v236 `Rachat`, `RachatMontant`, `RachatMontantEntier`,
 * `RachatConfirmer`, `RachatAnnuler`) and INV-21's « Demander un rachat » for a client her
 * adviser serves (`PositionRachat`). The figures shown while she types are `core`'s, computed
 * the same way (`@1vest/portal/redemptions/figures`); `core` computes them again. In the
 * app, with `faceId`, « Confirmer avec Face ID » opens the kit's sign sheet, its code by e-mail
 * in the same sheet (D1 v256 #641).
 */

/** The page's texts, as templates: `{{name}}` is filled here. */
export type RedemptionTexts = Record<string, string>

const say = (texts: RedemptionTexts, key: string, values?: Record<string, string | number>) => {
  const text = texts[key] ?? ''
  return values ? fill(text, values) : text
}

const unitsText = (scaled: number, decimals: number, locale: Locale) =>
  (scaled / 10 ** decimals).toLocaleString(locale === 'en' ? 'en-GB' : 'fr-FR', {
    maximumFractionDigits: decimals,
  })
const money = (cents: number, locale: Locale) => formatAmount(cents / 100, { locale })

type Refusal = { ok: false; status: number; error?: string; fields?: Record<string, string> }

/** What the code's answer means on the screen. */
type CodeState = {
  to: string
  wrong: number
  refused?: 'attempts' | 'expired'
}

function CodeBox({
  texts,
  locale,
  state,
  code,
  setCode,
  resend,
  pending,
  inSheet,
}: {
  texts: RedemptionTexts
  locale: Locale
  state: CodeState
  code: string
  setCode: (code: string) => void
  resend: () => void
  pending: boolean
  /** In the app's sheet (D1 v256 `MRachatFaceIdEtats`): the kit's code block and its hint. */
  inSheet?: boolean
}) {
  // D1 v250 `RachatCodeEtats`: a banner in place of the field, « Recevoir un nouveau code ».
  if (state.refused) {
    const attempts = state.refused === 'attempts'
    return (
      <div className={inSheet ? 'iv-sign__code' : 'inv-rach-code'}>
        <span className="iv-field__label">{say(texts, 'inv.rach.code.label')}</span>
        <StatusBanner
          tone={attempts ? 'warning' : 'info'}
          icon={attempts ? undefined : 'clock'}
          title={say(
            texts,
            attempts ? 'inv.rach.code.attempts.title' : 'inv.rach.code.expired.title',
          )}
          actions={
            <Button variant="secondary" size="sm" onClick={resend} disabled={pending}>
              {say(texts, 'inv.rach.code.again')}
            </Button>
          }
          wide
          locale={locale}
        >
          {say(texts, attempts ? 'inv.rach.code.attempts' : 'inv.rach.code.expired')}
        </StatusBanner>
      </div>
    )
  }
  const remaining = 3 - state.wrong
  return (
    <div className={inSheet ? 'iv-sign__code' : 'inv-rach-code'}>
      <OtpField
        label={say(texts, 'inv.rach.code.label')}
        value={code}
        onChange={setCode}
        error={
          state.wrong > 0
            ? remaining === 1
              ? say(texts, 'inv.rach.code.wrong.one')
              : say(texts, 'inv.rach.code.wrong.other', { n: remaining })
            : undefined
        }
        locale={locale}
      />
      <p className={inSheet ? 'iv-sign__hint' : 'iv-t-footnote iv-muted'}>
        {say(texts, 'inv.rach.code.sent', { to: state.to })}{' '}
        <TextButton onClick={resend} disabled={pending}>
          {say(texts, 'inv.rach.code.resend')}
        </TextButton>
      </p>
    </div>
  )
}

/** A refusal of the code or of the request, as the screen states it. */
function codeRefusal(done: Refusal, state: CodeState): CodeState | 'changed' | 'failed' {
  const field = done.fields?.code
  if (done.status === 400 && field === 'attempts') return { ...state, refused: 'attempts' }
  if (done.status === 400 && field === 'expired') return { ...state, refused: 'expired' }
  if (done.status === 400 && field === 'invalid') {
    const wrong = state.wrong + 1
    return wrong >= 3 ? { ...state, wrong, refused: 'attempts' } : { ...state, wrong }
  }
  // Her position or the request moved under her (a request elsewhere, a centralisation).
  if (done.status === 400 || done.status === 409 || done.status === 404) return 'changed'
  return 'failed'
}

export type FormTerms = {
  holderId: string
  shareClassId: string
  unitDecimals: number
  rounding: Rounding | null
  availableScaled: number
  availableValue: number | null
  /** « 50 parts sur 126,175 » in the app's sheet: the units she holds. */
  heldScaled: number
  nav: { date: string; value: string }
  /** « Vendredi 31/12/2027 », written by the page. */
  cancelUntil: string
  navDate: string
  navText: string
}

type Choice = 'all' | 'part'
type Unit = 'amount' | 'units'

/** D1 `Rachat` (in units), `RachatMontant` and `RachatMontantEntier` (by amount). */
export function RedemptionForm({
  terms,
  texts,
  locale,
  know,
  faceId,
}: {
  terms: FormTerms
  texts: RedemptionTexts
  locale: Locale
  /** « À savoir avant de confirmer », written by the page. */
  know: ReactNode
  /** In the app, when the session's phone confirms with Face ID (D1 v256 `MRachatFaceId`). */
  faceId?: RedemptionFaceId
}) {
  const router = useRouter()
  const byAmount = terms.rounding != null
  const [choice, setChoice] = useState<Choice>('part')
  // The amount first, as she thinks in euros (D1, 27/11), where the fund's rules allow one.
  const [unit, setUnit] = useState<Unit>(byAmount ? 'amount' : 'units')
  const [typed, setTyped] = useState('')
  const [step, setStep] = useState<CodeState | null>(null)
  const [code, setCode] = useState('')
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const [pending, start] = useTransition()

  const d = terms.unitDecimals
  const units = (scaled: number) => unitsText(scaled, d, locale)
  const decimals = say(texts, `inv.rach.units.dec.${Math.min(d, 3)}`)

  // What she asks, and its estimate at the last NAV.
  let ask: { kind: 'all' | 'units' | 'amount'; unitsScaled?: number; amount?: number } | null = null
  let error: string | undefined
  let shownUnits = 0
  if (choice === 'all') {
    ask = { kind: 'all' }
    shownUnits = terms.availableScaled
  } else if (unit === 'units' && typed.trim()) {
    const scaled = parseScaled(typed, d)
    if (scaled == null || scaled <= 0 || scaled > terms.availableScaled)
      error = say(texts, 'inv.rach.units.error', { units: units(terms.availableScaled), decimals })
    else {
      ask = { kind: 'units', unitsScaled: scaled }
      shownUnits = scaled
    }
  } else if (unit === 'amount' && typed.trim() && terms.rounding) {
    const cents = parseEuros(typed)
    if (cents == null || Number.isNaN(cents) || cents <= 0 || cents > (terms.availableValue ?? 0))
      error = say(texts, 'inv.rach.amount.error', {
        amount: money(terms.availableValue ?? 0, locale),
      })
    else {
      const scaled = unitsForAmount(
        cents,
        d,
        terms.nav.value,
        terms.rounding,
        terms.availableScaled,
      )
      if (scaled === 0) error = say(texts, 'inv.rach.amount.small')
      else {
        ask = { kind: 'amount', amount: cents }
        shownUnits = scaled
      }
    }
  }
  const estimate = ask ? amountOf(shownUnits, d, terms.nav.value) : null
  const asked = ask ? { shareClassId: terms.shareClassId, ...ask } : null

  // The code is sealed for this very request: a change asks for a new one.
  const changed = () => {
    setStep(null)
    setCode('')
    setTrouble(null)
  }

  const sendCode = () =>
    start(async () => {
      if (!asked) return
      setTrouble(null)
      const done = await askRedemptionCode(terms.holderId, { ask: asked })
      if (done.ok) {
        setStep({ to: done.value.to, wrong: 0 })
        setCode('')
      } else if (done.status === 429) {
        // D1 v250 `RachatCodeEtats`: the hour's banner in place of the code, nothing to type.
        setStep(null)
        setTrouble('hour')
      } else if (done.status === 400 || done.status === 409) {
        setTrouble('changed')
        router.refresh()
      } else setTrouble('failed')
    })

  const confirm = () =>
    start(async () => {
      if (!asked || !step || code.length !== 6) return
      const done = await askRedemption(terms.holderId, asked, code)
      if (done.ok) {
        router.push(`/portefeuille/rachats/${done.id}`)
        return
      }
      const next = codeRefusal(done, step)
      if (next === 'changed' || next === 'failed') {
        setTrouble(next)
        if (next === 'changed') router.refresh()
      } else setStep(next)
      setCode('')
    })

  // In the app: the request's figures in the sheet (D1 v256 `MRachatFaceId`), « 50 parts sur
  // 126,175 » and its estimate, or for an amount the amount asked and the units it takes.
  const badge = <Badge tone="plain">{say(texts, 'inv.rach.estimate.badge')}</Badge>
  const estimated = (value: string) => (
    <span className="iv-hstack inv-rach-row">
      {value}
      {badge}
    </span>
  )
  const held = units(terms.heldScaled)
  const figures: Row[] =
    ask?.kind === 'amount'
      ? [
          {
            label: say(texts, 'inv.rach.prepared.amount'),
            value: <span className="iv-tnum">{money(ask.amount ?? 0, locale)}</span>,
          },
          {
            label: say(texts, 'inv.rach.units.estimated'),
            value: estimated(
              say(texts, 'inv.rach.units.about', { units: units(shownUnits), held }),
            ),
          },
        ]
      : [
          {
            label: say(texts, 'inv.rach.prepared.units'),
            value: say(texts, 'inv.rach.prepared.units.value', { units: units(shownUnits), held }),
          },
          ...(estimate != null
            ? [
                {
                  label: say(texts, 'inv.rach.prepared.estimate'),
                  value: estimated(money(estimate, locale)),
                },
              ]
            : []),
        ]
  const biometric = useShellPlatform() === 'android' ? 'android' : 'faceid'
  // The request `core` received, for « Voir ma demande ».
  const received = useRef<string | null>(null)
  const face = useFaceIdSignature({
    signing:
      // Given before her figures, so that the gesture shows, held until she asks something.
      faceId
        ? redemptionSigning(
            faceId,
            figures,
            biometric,
            async () => (asked ? redemptionChallenge(terms.holderId, { ask: asked }) : null),
            async (message, proof) => {
              if (!asked) return { ok: false }
              const done = await askRedemptionWithFaceId(terms.holderId, asked, message, proof)
              if (done.ok) received.current = done.id
              return { ok: done.ok }
            },
          )
        : undefined,
    next: '/portefeuille',
    onCode: sendCode,
    // A request `core` says is no longer open (404, 409 on the challenge): it moved; a 403, her
    // profile does not confirm it, by Face ID or by code (#897).
    onRefused: (status) => setTrouble(refusedTrouble(status, router)),
    // « Voir ma demande »: the request just made; without its id, the page read again.
    onDone: () =>
      received.current
        ? router.push(`/portefeuille/rachats/${encodeURIComponent(received.current)}`)
        : router.refresh(),
    code: faceId ? (
      <SheetCode
        codeBox={
          step && (
            <CodeBox
              texts={texts}
              locale={locale}
              state={step}
              code={code}
              setCode={setCode}
              resend={sendCode}
              pending={pending}
              inSheet
            />
          )
        }
        sent={step !== null}
        sending={pending && step === null}
        failed={trouble === 'failed'}
        hour={trouble === 'hour'}
        banner={troubleBanner(trouble, texts, locale)}
        confirm={{
          label: say(texts, 'inv.rach.code.send'),
          busy: pending,
          disabled: !!step?.refused || code.length !== 6,
          onClick: confirm,
        }}
        resend={{ label: say(texts, 'inv.rach.code.resend'), onClick: sendCode }}
        retry={{ label: faceId.texts.face[biometric], onClick: () => face.retry() }}
        faceOff={() => face.capped}
        texts={faceId.texts}
      />
    ) : undefined,
    busy: pending,
    locale,
  })
  // In the app, the code is in the sheet; closed with a code sent, the box takes it again.
  const inApp = face.active && faceId && !(step && !face.expanded)

  const roundedWay = terms.rounding ? say(texts, `inv.rach.way.${terms.rounding}`) : ''
  return (
    <>
      <section className="iv-box inv-rach-box inv-rach-box--20" aria-labelledby="h-dem">
        <h2 className="iv-t-headline" id="h-dem">
          {say(texts, 'inv.rach.ask.title')}
        </h2>
        <FieldsNote locale={locale} />
        <RadioCards
          legend={say(texts, 'inv.rach.ask.legend')}
          row
          more={
            choice === 'part' && (
              <>
                {byAmount && (
                  <div className="inv-rach-unit">
                    <span className="iv-field__label" aria-hidden="true">
                      {say(texts, 'inv.rach.unit.label')}
                    </span>
                    <SegmentedControl<Unit>
                      label={say(texts, 'inv.rach.unit.label')}
                      options={[
                        { value: 'amount', label: say(texts, 'inv.rach.unit.amount') },
                        { value: 'units', label: say(texts, 'inv.rach.unit.units') },
                      ]}
                      value={unit}
                      onChange={(next) => {
                        setUnit(next)
                        setTyped('')
                        changed()
                      }}
                    />
                  </div>
                )}
                {unit === 'units' ? (
                  <TextField
                    label={say(texts, 'inv.rach.units.label')}
                    inputMode="decimal"
                    value={typed}
                    onChange={(e) => {
                      setTyped(e.target.value)
                      changed()
                    }}
                    suffix={say(texts, 'inv.rach.units.affix')}
                    help={say(texts, 'inv.rach.units.help', {
                      units: units(terms.availableScaled),
                      decimals,
                    })}
                    error={error}
                    className="inv-rach-field"
                    locale={locale}
                  />
                ) : (
                  <TextField
                    label={say(texts, 'inv.rach.amount.label')}
                    inputMode="decimal"
                    value={typed}
                    onChange={(e) => {
                      setTyped(e.target.value)
                      changed()
                    }}
                    suffix="€"
                    help={say(texts, 'inv.rach.amount.help', {
                      amount: money(terms.availableValue ?? 0, locale),
                    })}
                    error={error}
                    className="inv-rach-field"
                    locale={locale}
                  />
                )}
              </>
            )
          }
        >
          <RadioCard
            name="rachat"
            value="all"
            label={say(texts, 'inv.rach.all')}
            description={say(texts, 'inv.rach.all.desc', { units: units(terms.availableScaled) })}
            checked={choice === 'all'}
            onChange={() => {
              setChoice('all')
              changed()
            }}
          />
          <RadioCard
            name="rachat"
            value="part"
            label={say(texts, 'inv.rach.part')}
            description={say(texts, byAmount ? 'inv.rach.part.desc' : 'inv.rach.part.desc.units')}
            checked={choice === 'part'}
            onChange={() => {
              setChoice('part')
              changed()
            }}
          />
        </RadioCards>
        {estimate != null && (
          <div className="inv-rach-est" aria-live="polite">
            <span className="iv-t-footnote iv-muted">
              {say(texts, ask?.kind === 'amount' ? 'inv.rach.nearest' : 'inv.rach.estimate')}
            </span>
            <p className="iv-hstack inv-rach-row">
              <span className="iv-t-title-2 iv-tnum">{money(estimate, locale)}</span>
              <Badge tone="plain">{say(texts, 'inv.rach.estimate.badge')}</Badge>
            </p>
            {ask?.kind === 'amount' ? (
              <>
                <p className="iv-t-subhead">
                  {d > 0
                    ? say(texts, 'inv.rach.rounded.fraction', {
                        fraction: say(texts, `inv.rach.fraction.${Math.min(d, 3)}`),
                        one: say(texts, `inv.rach.one.${Math.min(d, 3)}`),
                        amount: money(ask.amount ?? 0, locale),
                        way: roundedWay,
                      })
                    : say(texts, 'inv.rach.rounded.whole', {
                        amount: money(ask.amount ?? 0, locale),
                        way: roundedWay,
                      })}
                  <b>{say(texts, 'inv.rach.rounded.units', { units: units(shownUnits) })}</b>
                  {say(texts, 'inv.rach.rounded.at', { nav: terms.navText, date: terms.navDate })}
                </p>
                <p className="iv-t-footnote iv-muted">{say(texts, 'inv.rach.estimate.later')}</p>
              </>
            ) : (
              <p className="iv-t-footnote iv-muted">
                {say(texts, 'inv.rach.estimate.units', {
                  units: units(shownUnits),
                  nav: terms.navText,
                  date: terms.navDate,
                })}{' '}
                {say(texts, 'inv.rach.estimate.later')}
              </p>
            )}
          </div>
        )}
      </section>
      {know}
      <section className="iv-box inv-rach-box" aria-labelledby="h-conf">
        <h2 className="iv-t-headline" id="h-conf">
          {say(texts, 'inv.rach.confirm.title')}
        </h2>
        {ask && (
          <p className="iv-t-subhead">
            {say(texts, 'inv.rach.confirm.ask')}
            <b>{say(texts, 'inv.rach.rounded.units', { units: units(shownUnits) })}</b>
            {ask.kind === 'amount' && estimate != null && (
              <>
                {say(texts, 'inv.rach.confirm.about')}
                <b>{money(estimate, locale)}</b>
              </>
            )}
            {inApp
              ? say(texts, 'inv.rach.app.ask.end')
              : say(texts, 'inv.rach.confirm.until', { date: terms.cancelUntil })}
          </p>
        )}
        {troubleBanner(trouble, texts, locale)}
        {inApp ? (
          // D1 v256 `MRachatFaceId`: the gesture in place of the code; the code in its sheet.
          <FaceIdButton
            label={faceId.texts.face[biometric]}
            expanded={face.expanded}
            disabled={!ask || pending || trouble === 'forbidden'}
            onClick={face.open}
          />
        ) : step ? (
          <>
            <CodeBox
              texts={texts}
              locale={locale}
              state={step}
              code={code}
              setCode={setCode}
              resend={sendCode}
              pending={pending}
            />
            <div className="iv-hstack inv-rach-go">
              <Button
                busy={pending}
                disabled={!!step.refused || code.length !== 6}
                onClick={confirm}
              >
                {say(texts, 'inv.rach.code.send')}
              </Button>
              <Button variant="secondary" onClick={changed} disabled={pending}>
                {say(texts, 'inv.rach.code.change')}
              </Button>
            </div>
          </>
        ) : (
          <div className="iv-hstack inv-rach-go">
            <Button
              busy={pending}
              disabled={!ask || trouble === 'hour' || trouble === 'forbidden'}
              onClick={sendCode}
            >
              {say(texts, 'inv.rach.code.ask')}
            </Button>
            {/* D1 v250 `Rachat`, `RachatCodeEtats`: the app's way, said in the browser. */}
            <span className="iv-t-footnote iv-muted">{say(texts, 'inv.rach.code.app')}</span>
          </div>
        )}
      </section>
      {face.sheet}
    </>
  )
}

type Trouble = 'changed' | 'failed' | 'hour' | 'forbidden'

/** `core` refusing Face ID's challenge or act, as the page's trouble (#897). */
function refusedTrouble(status: number | undefined, router: { refresh: () => void }): Trouble {
  if (status === 404 || status === 409) {
    router.refresh()
    return 'changed'
  }
  return status === 403 ? 'forbidden' : 'failed'
}

/** The code's or the request's trouble, as a banner (D1 v250 `RachatCodeEtats`). */
function troubleBanner(trouble: Trouble | null, texts: RedemptionTexts, locale: Locale) {
  if (trouble === 'hour')
    return (
      <StatusBanner
        tone="warning"
        title={say(texts, 'inv.rach.code.hour.title')}
        wide
        locale={locale}
      >
        {say(texts, 'inv.rach.code.hour')}
      </StatusBanner>
    )
  if (trouble === 'changed')
    return (
      <StatusBanner tone="warning" wide locale={locale}>
        {say(texts, 'inv.rach.changed')}
      </StatusBanner>
    )
  if (trouble === 'failed')
    return (
      <StatusBanner tone="error" wide locale={locale}>
        {say(texts, 'inv.rach.failed')}
      </StatusBanner>
    )
  // Her profile does not confirm this request: neither Face ID nor the code is offered (#897).
  if (trouble === 'forbidden')
    return (
      <StatusBanner tone="error" wide locale={locale}>
        {failedText(403, '', locale)}
      </StatusBanner>
    )
  return null
}

/**
 * D1 `RachatConfirmer`: the request her adviser prepared, confirmed with a code; in the app, with
 * `faceId`, with Face ID in the kit's sign sheet (D1 v256 `MRachatConfirmerFaceId`).
 */
export function ConfirmPrepared({
  requestId,
  holderId,
  texts,
  locale,
  deadline,
  writeHref,
  adviser,
  mask,
  faceId,
}: {
  requestId: string
  holderId: string
  texts: RedemptionTexts
  locale: Locale
  /** « Pour la centralisation du jeudi 31/12/2026, confirmez avant … », written by the page. */
  deadline: string
  writeHref: string
  adviser: string
  /** « c•••••@exemple.fr », where the code will go; empty when unknown. */
  mask: string
  /** The sheet's rows and words, when the session's phone confirms with Face ID. */
  faceId?: RedemptionFaceId
}) {
  const router = useRouter()
  const [step, setStep] = useState<CodeState | null>(null)
  const [code, setCode] = useState('')
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const [pending, start] = useTransition()

  const sendCode = () =>
    start(async () => {
      setTrouble(null)
      const done = await askRedemptionCode(holderId, { requestId })
      if (done.ok) {
        setStep({ to: done.value.to, wrong: 0 })
        setCode('')
      } else if (done.status === 429) {
        // D1 v250 `RachatCodeEtats`: the hour's banner in place of the code, nothing to type.
        setStep(null)
        setTrouble('hour')
      } else if (done.status === 409 || done.status === 404) {
        setTrouble('changed')
        router.refresh()
      } else setTrouble('failed')
    })

  const confirm = () =>
    start(async () => {
      if (!step || code.length !== 6) return
      const done = await confirmRedemption(requestId, code)
      if (done.ok) {
        router.refresh()
        return
      }
      const next = codeRefusal(done, step)
      if (next === 'changed' || next === 'failed') {
        setTrouble(next)
        if (next === 'changed') router.refresh()
      } else setStep(next)
      setCode('')
    })

  const biometric = useShellPlatform() === 'android' ? 'android' : 'faceid'
  const face = useFaceIdSignature({
    signing: faceId
      ? redemptionSigning(
          faceId,
          [],
          biometric,
          () => redemptionChallenge(holderId, { requestId }),
          (message, proof) => confirmRedemptionWithFaceId(holderId, requestId, message, proof),
        )
      : undefined,
    next: '/portefeuille',
    onCode: sendCode,
    // A request `core` says is no longer open (404, 409 on the challenge): it moved; a 403, her
    // profile does not confirm it, by Face ID or by code (#897).
    onRefused: (status) => setTrouble(refusedTrouble(status, router)),
    // « Voir ma demande »: this page, now received (D1 v256 → `RachatRecue`).
    onDone: () => router.refresh(),
    code: faceId ? (
      <SheetCode
        codeBox={
          step && (
            <CodeBox
              texts={texts}
              locale={locale}
              state={step}
              code={code}
              setCode={setCode}
              resend={sendCode}
              pending={pending}
              inSheet
            />
          )
        }
        sent={step !== null}
        sending={pending && step === null}
        failed={trouble === 'failed'}
        hour={trouble === 'hour'}
        banner={troubleBanner(trouble, texts, locale)}
        confirm={{
          label: say(texts, 'inv.rach.code.send'),
          busy: pending,
          disabled: !!step?.refused || code.length !== 6,
          onClick: confirm,
        }}
        resend={{ label: say(texts, 'inv.rach.code.resend'), onClick: sendCode }}
        retry={{ label: faceId.texts.face[biometric], onClick: () => face.retry() }}
        faceOff={() => face.capped}
        texts={faceId.texts}
      />
    ) : undefined,
    busy: pending,
    locale,
  })
  // In the app, the code is in the sheet; closed with a code sent, the box takes it again.
  if (face.active && faceId && !(step && !face.expanded))
    return (
      // D1 v256 `MRachatConfirmerFaceId`: who prepared it, and the gesture that opens the sheet.
      <section className="iv-box inv-rach-box inv-rach-box--16" aria-labelledby="h-conf">
        <h2 className="iv-t-headline" id="h-conf">
          {say(texts, 'inv.rach.confirm.title')}
        </h2>
        <p className="iv-t-subhead">{say(texts, 'inv.rach.app.prepared', { name: adviser })}</p>
        {troubleBanner(trouble, texts, locale)}
        <FaceIdButton
          label={faceId.texts.face[biometric]}
          expanded={face.expanded}
          disabled={pending || trouble === 'forbidden'}
          onClick={face.open}
        />
        {face.sheet}
      </section>
    )

  return (
    <section className="iv-box inv-rach-box inv-rach-box--16" aria-labelledby="h-conf">
      <h2 className="iv-t-headline" id="h-conf">
        {say(texts, 'inv.rach.confirm.title')}
      </h2>
      <p className="iv-t-subhead">{deadline}</p>
      {troubleBanner(trouble, texts, locale)}
      {step ? (
        <>
          <CodeBox
            texts={texts}
            locale={locale}
            state={step}
            code={code}
            setCode={setCode}
            resend={sendCode}
            pending={pending}
          />
          <p>
            <Button busy={pending} disabled={!!step.refused || code.length !== 6} onClick={confirm}>
              {say(texts, 'inv.rach.code.send')}
            </Button>
          </p>
        </>
      ) : (
        <>
          <div className="iv-hstack inv-rach-go">
            <Button
              busy={pending}
              disabled={trouble === 'hour' || trouble === 'forbidden'}
              onClick={sendCode}
            >
              {say(texts, 'inv.rach.code.ask')}
            </Button>
            {/* D1 v250 `RachatConfirmerAvantCode`: the app's way, said in the browser. */}
            <span className="iv-t-footnote iv-muted">{say(texts, 'inv.rach.code.app')}</span>
          </div>
          {/* D1 v250 `RachatConfirmerAvantCode`: opening the page never sends an e-mail. */}
          {mask && trouble !== 'hour' && (
            <p className="iv-t-footnote iv-muted">
              {say(texts, 'inv.rach.code.before', { to: mask })}
            </p>
          )}
        </>
      )}
      <p className="iv-t-footnote iv-muted">
        {say(texts, 'inv.rach.prepared.not')}
        <a className="iv-link" href={writeHref}>
          {say(texts, 'inv.rach.prepared.write', { name: adviser })}
        </a>
        {say(texts, 'inv.rach.prepared.nothing')}
      </p>
      {face.sheet}
    </section>
  )
}

/** D1 `RachatRecue`'s « Annuler ma demande » and its window (`RachatAnnuler`). */
export function CancelRedemption({
  requestId,
  texts,
  locale,
  body,
  until,
  positionHref,
}: {
  requestId: string
  texts: RedemptionTexts
  locale: Locale
  /** « Vos 50 parts restent dans votre portefeuille. … », written by the page. */
  body: string
  until: string
  positionHref: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState<number | false>(false)
  const [pending, start] = useTransition()
  const cancel = () =>
    start(async () => {
      setFailed(false)
      const done = await cancelRedemption(requestId)
      if (done.ok) {
        setOpen(false)
        router.push(positionHref)
        return
      }
      // Past its time or already moved: the page reads it again.
      if (done.status === 409) {
        setOpen(false)
        router.refresh()
        return
      }
      setFailed(done.status ?? 0)
    })
  return (
    <section className="iv-box inv-rach-box" aria-labelledby="h-ann">
      <h2 className="iv-t-headline" id="h-ann">
        {say(texts, 'inv.rach.cancel.title')}
      </h2>
      <p className="iv-t-subhead">{until}</p>
      <p>
        <Button variant="secondary" onClick={() => setOpen(true)}>
          {say(texts, 'inv.rach.cancel.button')}
        </Button>
      </p>
      <Dialog
        open={open}
        onClose={() => !pending && setOpen(false)}
        title={say(texts, 'inv.rach.cancel.dialog')}
        wide
        stack
        locale={locale}
        actions={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
              {say(texts, 'inv.rach.cancel.keep')}
            </Button>
            <Button variant="danger" busy={pending} onClick={cancel}>
              {say(texts, 'inv.rach.cancel.button')}
            </Button>
          </>
        }
      >
        <p>{body}</p>
        <p className="iv-t-footnote iv-muted">{say(texts, 'inv.rach.cancel.note')}</p>
        {failed !== false && (
          <StatusBanner tone="error" wide locale={locale}>
            {failedText(failed, say(texts, 'inv.rach.cancel.failed'), locale)}
          </StatusBanner>
        )}
      </Dialog>
    </section>
  )
}

/**
 * INV-21's « Demander un rachat » for a client her adviser serves (D1 `PositionRachat`): the
 * window says her adviser prepares it with her, and opens a message to them.
 */
export function RedeemThroughAdviser({
  label,
  title,
  body,
  note,
  close,
  write,
  writeHref,
  locale,
}: {
  label: string
  title: string
  body: string
  note: string
  close: string
  write: string
  writeHref: string
  locale: Locale
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        wide
        stack
        locale={locale}
        actions={
          <>
            <Button variant="tertiary" onClick={() => setOpen(false)}>
              {close}
            </Button>
            <ButtonLink href={writeHref}>{write}</ButtonLink>
          </>
        }
      >
        <p className="iv-t-subhead">{body}</p>
        <p className="iv-t-subhead iv-muted">{note}</p>
      </Dialog>
    </>
  )
}
