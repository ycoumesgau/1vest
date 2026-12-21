'use client'

import { type Locale, t } from '@1vest/i18n'
import {
  amountOf,
  parseScaled,
  type Rounding,
  unitsForAmount,
} from '@1vest/portal/redemptions/figures'
import { failedText, refusalOf } from '@1vest/portal/refusal'
import {
  Badge,
  JourneyShell,
  type JourneyStep,
  PageColumns,
  parseEuros,
  RadioCard,
  RadioCards,
  SaveState,
  SegmentedControl,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import {
  saveRedemptionDraft,
  sendRedemptionDraft,
} from '../app/(parcours)/clients/[id]/rachat/actions'
import { clock, day, money, say } from '../lib/format'
import { navText, unitsText } from '../lib/redemption'

/**
 * PAR-21 « Préparer un rachat », step 1 « Montant du rachat » (D2 v153 `PAR-21-rachat`, states
 * 2 to 4 of `PAR-21-rachat-etats`): the request in euros or in units, its estimate at the last
 * NAV computed as `core` does, saved as one types, then « Envoyer à la cliente ». `core` decides
 * what the firm may ask (its units only) and computes the figures again.
 */

type Choice = 'all' | 'part'
type Unit = 'amount' | 'units'
export type DraftAsk = { kind: 'all' | 'units' | 'amount'; unitsScaled?: number; amount?: number }

export type DraftTerms = {
  holderId: string
  shareClassId: string
  unitDecimals: number
  rounding: Rounding | null
  /** The firm's units she may still ask back, and their value at the last NAV. */
  availableScaled: number
  availableValue: number | null
  nav: { date: string; value: string }
  /**
   * D2 v166 8 bis: « 50 parts sont déjà dans une demande en cours (RACH-2026-00007) », written
   * on the server from `core`'s `inRequests`; null when no other request holds units.
   */
  inRequestsNote: string | null
}

export function RedemptionDraft({
  terms,
  draft,
  female,
  steps,
  railTitle,
  classLine,
  recent,
  side,
  backHref,
  locale,
}: {
  terms: DraftTerms
  /** The firm's draft on this class, when it made one: its id and what it holds. */
  draft: { id: string; ask: DraftAsk; savedAt: string } | null
  female: boolean
  steps: JourneyStep[]
  railTitle: string
  /** « 1vest Capital Europe 3 · part A · FR1V63091634 ». */
  classLine: string
  /** Units bought less than five years ago are among hers (the tax warning). */
  recent: boolean
  side: ReactNode
  /** PAR-25, where « Reprendre plus tard » leads. */
  backHref: string
  locale: Locale
}) {
  const router = useRouter()
  const f = female ? '.f' : ''
  const d = terms.unitDecimals
  const inRequestsNote = terms.inRequestsNote ? (
    <p className="iv-note">{terms.inRequestsNote}</p>
  ) : null
  const byAmount = terms.rounding != null
  const units = (scaled: number) => unitsText(scaled, d, locale)
  const date = (iso: string) => day(iso, locale)

  const start = draft?.ask
  const [choice, setChoice] = useState<Choice>(start?.kind === 'all' ? 'all' : 'part')
  // In euros first, as clients think in euros, where the fund's rules allow it (D2 v153).
  const [unit, setUnit] = useState<Unit>(start?.kind === 'units' || !byAmount ? 'units' : 'amount')
  const [typed, setTyped] = useState(() =>
    start?.kind === 'units' && start.unitsScaled != null
      ? units(start.unitsScaled)
      : start?.kind === 'amount' && start.amount != null
        ? (start.amount / 100).toLocaleString(locale === 'en' ? 'en-GB' : 'fr-FR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })
        : '',
  )
  // A draft taken up again shows when it was last saved (D2 `PAR-21-rachat`).
  const [save, setSave] = useState<'saving' | 'saved' | 'error' | null>(draft ? 'saved' : null)
  const [savedAt, setSavedAt] = useState<string | undefined>(
    draft ? clock(draft.savedAt, locale) : undefined,
  )
  const [trouble, setTrouble] = useState<number | 'changed' | null>(null)
  const [sending, setSending] = useState(false)
  const id = useRef<string | null>(draft?.id ?? null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  // What the adviser asks, and its estimate at the last NAV.
  let ask: DraftAsk | null = null
  let error: string | undefined
  let shown = 0
  if (choice === 'all') {
    ask = { kind: 'all' }
    shown = terms.availableScaled
  } else if (unit === 'units' && typed.trim()) {
    const scaled = parseScaled(typed, d)
    if (scaled == null || scaled <= 0 || scaled > terms.availableScaled)
      error = say('partner.rach.units.error', locale, { units: units(terms.availableScaled) })
    else {
      ask = { kind: 'units', unitsScaled: scaled }
      shown = scaled
    }
  } else if (unit === 'amount' && typed.trim() && terms.rounding) {
    const cents = parseEuros(typed)
    if (cents == null || Number.isNaN(cents) || cents <= 0 || cents > (terms.availableValue ?? 0))
      error = say('partner.rach.amount.error', locale, {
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
      if (scaled === 0) error = t('partner.rach.amount.small', locale)
      else {
        ask = { kind: 'amount', amount: cents }
        shown = scaled
      }
    }
  }
  const estimate = ask ? amountOf(shown, d, terms.nav.value) : null
  const asked = ask ? { shareClassId: terms.shareClassId, ...ask } : null
  const key = asked ? JSON.stringify(asked) : null

  // Saved as one types (partner PRD, as every journey): the draft is made at the first answer.
  const savedKey = useRef<string | null>(
    draft ? JSON.stringify({ shareClassId: terms.shareClassId, ...draft.ask }) : null,
  )
  const persist = (body: string) => {
    queue.current = queue.current.then(async () => {
      if (savedKey.current === body) return
      setSave('saving')
      try {
        const done = await saveRedemptionDraft(terms.holderId, id.current, JSON.parse(body))
        if (done.ok) {
          id.current = done.id
          savedKey.current = body
          setSave('saved')
          setSavedAt(clock(new Date().toISOString(), locale))
          return
        }
        setSave('error')
        if (done.status === 400 || done.status === 409) {
          setTrouble('changed')
          router.refresh()
        } else if (refusalOf(done.status)) setTrouble(done.status)
      } catch {
        setSave('error')
      }
    })
    return queue.current
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: saved when the request itself changes
  useEffect(() => {
    if (!key) return
    const timer = setTimeout(() => void persist(key), 600)
    return () => clearTimeout(timer)
  }, [key])

  const send = async () => {
    if (!asked) return
    setSending(true)
    setTrouble(null)
    await queue.current
    try {
      const done = await sendRedemptionDraft(terms.holderId, id.current, asked)
      if (done.ok) {
        router.push(`/clients/${encodeURIComponent(terms.holderId)}`)
        return
      }
      if (done.status === 400 || done.status === 409) {
        setTrouble('changed')
        router.refresh()
      } else setTrouble(done.status)
    } catch {
      setTrouble(0)
    }
    setSending(false)
  }

  const estimateBlock = estimate != null && (
    <div className="iv-vstack par-rach-est">
      <span className="iv-t-footnote iv-muted">
        {t(
          ask?.kind === 'amount' ? 'partner.rach.estimate.nearest' : 'partner.rach.estimate',
          locale,
        )}
      </span>
      <p className="iv-hstack par-rach-row">
        <span className="iv-t-title-2 iv-tnum">{money(estimate, locale)}</span>
        <Badge tone="plain">{t('partner.rach.estimate.badge', locale)}</Badge>
      </p>
      {ask?.kind === 'amount' ? (
        <p className="iv-t-subhead">
          {t(`partner.rach.fraction.${Math.min(d, 3)}` as 'partner.rach.fraction.0', locale)}
          <b>{say('partner.rach.fraction.units', locale, { units: units(shown) })}</b>
          {say('partner.rach.fraction.at', locale, {
            nav: navText(terms.nav.value, locale),
            date: date(terms.nav.date),
          })}
        </p>
      ) : (
        <p className="iv-t-subhead">
          {ask?.kind === 'all'
            ? say('partner.rach.estimate.all', locale, {
                units: units(shown),
                date: date(terms.nav.date),
              })
            : say('partner.rach.estimate.units', locale, { date: date(terms.nav.date) })}
        </p>
      )}
      {ask?.kind === 'amount' && (
        <p className="iv-t-footnote iv-muted">{t('partner.rach.estimate.later', locale)}</p>
      )}
    </div>
  )

  return (
    <JourneyShell
      railTitle={railTitle}
      railLabel={t('partner.rach.rail', locale)}
      steps={steps}
      title={t('partner.rach.step.amount', locale)}
      fields="required"
      heading="h1"
      linkAs={NextLink}
      save={save ? <SaveState state={save} time={savedAt} locale={locale} /> : undefined}
      later={{
        label: t('partner.journey.later', locale),
        // What is typed is saved before leaving: nothing typed is lost.
        onClick: () => {
          void (key ? persist(key) : queue.current).then(() => router.push(backHref))
        },
      }}
      next={{
        label: t(`partner.rach.send${f}` as 'partner.rach.send', locale),
        icon: 'send',
        type: 'button',
        busy: sending,
        disabled: !asked,
        onClick: () => void send(),
      }}
      locale={locale}
    >
      {trouble !== null && (
        <StatusBanner tone={trouble === 'changed' ? 'warning' : 'error'} wide>
          {trouble === 'changed'
            ? t('partner.rach.changed', locale)
            : failedText(trouble, t('partner.rach.error', locale), locale)}
        </StatusBanner>
      )}
      <PageColumns
        sideWidth="340px"
        stay
        side={side}
        main={
          <>
            <p className="iv-t-subhead iv-muted">{classLine}</p>
            <section className="iv-box iv-vstack par-rach-box" aria-labelledby="h-dem">
              <h2 className="iv-box__title" id="h-dem">
                {t('partner.rach.ask', locale)}
              </h2>
              <RadioCards
                legend={t(`partner.rach.ask.legend${f}` as 'partner.rach.ask.legend', locale)}
                row
                className="par-rach-cards"
                more={
                  choice === 'part' && (
                    <>
                      {/* D2 v166 8 bis: the note under the choices, before the figure asked. */}
                      {inRequestsNote}
                      {byAmount && (
                        <div className="iv-vstack par-rach-unit">
                          <span className="iv-field__label" aria-hidden="true">
                            {t('partner.rach.unit', locale)}
                          </span>
                          <SegmentedControl<Unit>
                            label={t('partner.rach.unit', locale)}
                            options={[
                              { value: 'amount', label: t('partner.rach.unit.amount', locale) },
                              { value: 'units', label: t('partner.rach.unit.units', locale) },
                            ]}
                            value={unit}
                            onChange={(next) => {
                              setUnit(next)
                              setTyped('')
                            }}
                          />
                        </div>
                      )}
                      <div className="par-rach-field">
                        {unit === 'amount' ? (
                          <TextField
                            label={t('partner.rach.amount', locale)}
                            inputMode="decimal"
                            suffix="€"
                            value={typed}
                            onChange={(event) => setTyped(event.target.value)}
                            help={say('partner.rach.amount.help', locale, {
                              amount: money(terms.availableValue ?? 0, locale),
                              date: date(terms.nav.date),
                            })}
                            error={error}
                            locale={locale}
                          />
                        ) : (
                          <TextField
                            label={t('partner.rach.units', locale)}
                            inputMode="decimal"
                            suffix={t('partner.rach.units.affix', locale)}
                            value={typed}
                            onChange={(event) => setTyped(event.target.value)}
                            help={say(
                              `partner.rach.units.help.${Math.min(d, 3)}` as 'partner.rach.units.help.0',
                              locale,
                              { units: units(terms.availableScaled) },
                            )}
                            error={error}
                            locale={locale}
                          />
                        )}
                      </div>
                    </>
                  )
                }
              >
                <RadioCard
                  name="rachat"
                  value="all"
                  label={t('partner.rach.all', locale)}
                  description={say(
                    terms.inRequestsNote
                      ? 'partner.rach.all.desc.available'
                      : 'partner.rach.all.desc',
                    locale,
                    { units: units(terms.availableScaled) },
                  )}
                  checked={choice === 'all'}
                  onChange={() => setChoice('all')}
                />
                <RadioCard
                  name="rachat"
                  value="part"
                  label={t('partner.rach.part', locale)}
                  description={t(
                    byAmount ? 'partner.rach.part.desc' : 'partner.rach.part.desc.units',
                    locale,
                  )}
                  checked={choice === 'part'}
                  onChange={() => setChoice('part')}
                />
              </RadioCards>
              {choice !== 'part' && inRequestsNote}
              {estimateBlock}
              {recent && (
                <StatusBanner tone="warning" title={t('partner.rach.recent.title', locale)} wide>
                  {t('partner.rach.recent.body', locale)}
                </StatusBanner>
              )}
              <p className="iv-t-footnote iv-muted">
                {t(`partner.rach.how${f}` as 'partner.rach.how', locale)}
              </p>
            </section>
          </>
        }
      />
    </JourneyShell>
  )
}
