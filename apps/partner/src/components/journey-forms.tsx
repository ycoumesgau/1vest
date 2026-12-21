'use client'

import './journey-banner.css'
import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { saidFor } from '@1vest/portal/refusal'
import {
  Badge,
  ButtonLink,
  Check,
  Combobox,
  fill,
  formatAmount,
  formatDate,
  formatNumber,
  formatPercent,
  Icon,
  type IconName,
  IllustrationSlot,
  JourneyShell,
  type JourneyStep,
  KeyValue,
  Mark,
  Note,
  OwnerBadge,
  RadioCard,
  RadioCards,
  Select,
  type SelectOption,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import './fees-told.css'
import NextLink from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { type ReactNode, useActionState, useEffect, useRef, useState } from 'react'
import type { StepState } from '../app/(parcours)/souscriptions/actions'
import { type AmountLimits, amountSay } from '../lib/amount'
import type { ShareClass } from '../lib/core'
import { parseEuros, parsePercent } from '../lib/journey'
import { classError } from '../lib/refusal'
import { closedTo, MANY_CLIENTS, NEW_CLIENT, OWN } from '../lib/start'
import { AidSentToast } from './aid-toast'

type Action = (state: StepState, form: FormData) => Promise<StepState>
type RetroRule = NonNullable<ShareClass['retrocessionRule']>

/** A rule whose base is the amounts subscribed (QFC, VFO 3), not the units' value (D2 v203). */
const SUBSCRIBED_BASES: readonly string[] = ['subscriptions_net', 'min_subscriptions_nav']
const retroOnInvested = (rule: RetroRule | null) => !!rule && SUBSCRIBED_BASES.includes(rule.base)

/**
 * PAR-31's note under « Rémunération de votre cabinet » (D2 PAR-31, v203 a to d), by the class's
 * rule: the share of the management fee (or of the units' value), the most the rules allow, the
 * reduced one of a pure registered holding, or the rate they set (never « au plus »), its last day
 * when given; then the base of the amount, and that the client sees the two lines. With no rule
 * read, the last sentence alone.
 */
export function retroNote(
  retro: { bp: number; rule: RetroRule | null },
  code: string,
  female: boolean,
  locale: Locale,
) {
  const seen = t(
    female ? 'partner.journey.pay.retro.seen.f' : 'partner.journey.pay.retro.seen',
    locale,
  )
  const rule = retro.rule
  if (!rule) return seen
  const pct = (bp: number, decimals: number) => formatPercent(bp / 100, { locale, decimals })
  const onFee = rule.unit === 'pct_of_fee'
  const invested = retroOnInvested(rule)
  const lead = onFee
    ? say(
        invested ? 'partner.journey.pay.retro.lead.subscribed' : 'partner.journey.pay.retro.lead',
        locale,
        {
          share: pct((retro.bp * 10_000) / rule.feeBp, 0),
          code,
          fee: pct(rule.feeBp, 2),
        },
      )
    : say('partner.journey.pay.retro.lead.nav', locale, { rate: pct(retro.bp, 2) })
  const until = rule.validUntil
    ? say('partner.journey.pay.retro.until', locale, { date: formatDate(rule.validUntil, locale) })
    : ''
  const pure = rule.pureRegisteredBp != null
  const most = pure ? (rule.pureRegisteredBp as number) : rule.maxBp
  const clause = rule.isMaximum
    ? say(pure ? 'partner.journey.pay.retro.max.pure' : 'partner.journey.pay.retro.max', locale, {
        lead,
        max: pct(most, onFee ? 0 : 2),
        until,
      })
    : say(
        pure
          ? 'partner.journey.pay.retro.fixed.pure'
          : onFee
            ? 'partner.journey.pay.retro.fixed'
            : 'partner.journey.pay.retro.fixed.nav',
        locale,
        { lead, until },
      )
  const base = t(
    invested ? 'partner.journey.pay.retro.base.subscribed' : 'partner.journey.pay.retro.base.nav',
    locale,
  )
  return `${clause} ${base} ${seen}`
}

const say = (key: MessageKey, locale: Locale, values: Record<string, string> = {}) =>
  fill(t(key, locale), values)

/** « 45 % des frais de gestion, tant que le client garde ses parts » (D2 v211), or the rate. */
function retroMeta(retro: { bp: number; rule: RetroRule | null }, female: boolean, locale: Locale) {
  const rule = retro.rule
  if (rule?.unit === 'pct_of_fee' && rule.feeBp > 0)
    return say(female ? 'partner.fees.firm.retro.meta.f' : 'partner.fees.firm.retro.meta', locale, {
      share: formatPercent((retro.bp * 100) / rule.feeBp, { locale, decimals: 0 }),
    })
  return say(
    retroOnInvested(rule)
      ? 'partner.journey.pay.retro.meta.invested'
      : 'partner.journey.pay.retro.meta',
    locale,
    { rate: formatPercent(retro.bp / 100, { locale, decimals: 2 }) },
  )
}

/**
 * The note under « Ce que perçoit votre cabinet » (D2 v211 state 6): for a share of the
 * management fee, that it costs the client nothing more, then what the rules allow or set, the
 * base of the amount and that the client reads it; otherwise PAR-31's note as before.
 */
export function firmNote(
  retro: { bp: number; rule: RetroRule | null },
  code: string,
  female: boolean,
  locale: Locale,
) {
  const rule = retro.rule
  if (rule?.unit !== 'pct_of_fee') return retroNote(retro, code, female, locale)
  const until = rule.validUntil
    ? say('partner.journey.pay.retro.until', locale, { date: formatDate(rule.validUntil, locale) })
    : ''
  const pure = rule.pureRegisteredBp != null
  const most = pure ? (rule.pureRegisteredBp as number) : rule.maxBp
  const clause = rule.isMaximum
    ? say(pure ? 'partner.fees.rule.max.pure' : 'partner.fees.rule.max', locale, {
        max: formatPercent(most / 100, { locale, decimals: 0 }),
        until,
      })
    : say(pure ? 'partner.fees.rule.fixed.pure' : 'partner.fees.rule.fixed', locale, { until })
  return [
    t(female ? 'partner.fees.free.f' : 'partner.fees.free', locale),
    clause,
    t(
      retroOnInvested(rule)
        ? 'partner.journey.pay.retro.base.subscribed'
        : 'partner.journey.pay.retro.base.nav',
      locale,
    ),
    t(female ? 'partner.journey.pay.retro.seen.f' : 'partner.journey.pay.retro.seen', locale),
  ].join(' ')
}

/** « Jeudi 03/12/2026, 12 h »: the centralisation aimed at, in Paris. */
export function cutOffText(at: string, locale: Locale) {
  const tag = locale === 'en' ? 'en-GB' : 'fr-FR'
  const parts = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(tag, { timeZone: 'Europe/Paris', ...options }).format(new Date(at))
  const weekday = parts({ weekday: 'long' })
  const [hour, minute] = parts({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).split(':')
  const time =
    locale === 'en'
      ? `${hour}:${minute}`
      : `${Number(hour)} h${minute === '00' ? '' : ` ${minute}`}`
  return say('partner.fees.cutoff.value', locale, {
    day: `${weekday.charAt(0).toLocaleUpperCase(tag)}${weekday.slice(1)} ${formatDate(at, locale)}`,
    time,
  })
}

/** A field's error from `core`'s code, in the screen's words, or nothing. */
function fieldError(
  state: StepState,
  name: string,
  prefix: string,
  locale: Locale,
): string | undefined {
  const code = state?.fields?.[name]
  if (!code) return undefined
  const text = t(`${prefix}.${code}` as MessageKey, locale) as string | undefined
  return text ?? t(`${prefix}.invalid` as MessageKey, locale)
}

function Shell({
  steps,
  title,
  railTitle,
  next,
  later,
  laterLabel = 'partner.journey.later',
  state,
  fields,
  children,
  locale,
}: {
  steps: JourneyStep[]
  title: string
  /** A step to fill: the mention of its required fields under the title (D0 v156, RGAA 11.10). */
  fields?: 'required' | 'optional'
  railTitle: string
  next: { label: string; busy: boolean; disabled?: boolean; describedBy?: string }
  later?: string
  /** The label of `later`: « Reprendre plus tard » unless the step names it otherwise. */
  laterLabel?: MessageKey
  state: StepState
  children: ReactNode
  locale: Locale
}) {
  const router = useRouter()
  return (
    <JourneyShell
      railTitle={railTitle}
      railLabel={t('partner.journey.rail', locale)}
      steps={steps}
      title={title}
      fields={fields}
      linkAs={NextLink}
      later={
        later ? { label: t(laterLabel, locale), onClick: () => router.push(later) } : undefined
      }
      next={{ ...next, type: 'submit' }}
      locale={locale}
    >
      {state?.error && (
        <StatusBanner tone="error">
          {saidFor(state.error, t('partner.journey.error', locale), locale)}
        </StatusBanner>
      )}
      {children}
    </JourneyShell>
  )
}

/**
 * Step 1 just written (`?suite=1`): the address without the mark, in place, then step 2. Back
 * from step 2, the step is shown again and sends on no more.
 */
function JourneyOnward({ to, here }: { to: string; here: string }) {
  const router = useRouter()
  const suite = useSearchParams().get('suite') === '1'
  useEffect(() => {
    if (!suite) return
    window.history.replaceState(window.history.state, '', here)
    router.push(to)
  }, [suite, to, here, router])
  return null
}

/** A card's line, and its short form on a phone when it has one (D2 v215 17). */
function lineOf(meta: string, short?: string) {
  if (!short || short === meta) return meta
  return (
    <>
      <span className="par-subscriber__wide">{meta}</span>
      <span className="par-subscriber__short">{short}</span>
    </>
  )
}

/** PAR-31 step 1 « Client et fonds »: the client, who subscribes, the fund and its class. */
export function StartForm({
  action,
  steps,
  railTitle,
  clients,
  clientId,
  subscriber,
  fileDraft,
  classes,
  classId = null,
  refused = null,
  fromFund = null,
  subscriberName = '',
  added = null,
  order = null,
  fixed = null,
  addCompany = null,
  companies = [],
  subscriberId = null,
  companyNote = null,
  locale,
}: {
  action: Action
  /** « Ajouter une société de la cliente » under the subscribers (D2 v211 PAR-31-etats): PAR-22. */
  addCompany?: { label: string; href: string } | null
  /**
   * The client's companies after their own card (D2 v211 `PAR-31-etats`), one that cannot
   * subscribe now greyed with why (`disabled`).
   */
  companies?: {
    value: string
    label: string
    meta: string
    /** Its line on a phone (D2 v215 `PAR-22-societe-cas` 17). */
    short?: string
    disabled: boolean
    /** A company with no signatory: « Compléter le dossier de … », step 3 of its file. */
    complete?: { label: string; href: string } | null
  }[]
  /** The company chosen to subscribe (`souscripteur`); null for the client in their own name. */
  subscriberId?: string | null
  /** « Anne Santerre signe pour Alcyon Invest SAS : … », under the cards, for the chosen company. */
  companyNote?: string | null
  /**
   * From a fund's page with no client yet (D2 v211 PAR-31-revue 2): « [fonds], part [X] », said
   * under the step's title; the part's field shows before the client.
   */
  fromFund?: string | null
  /** The subscriber, by name, in « Cette part n'est pas ouverte à [souscripteur] » (state 3). */
  subscriberName?: string
  /** Back from PAR-22 (state 4): « [Client] est ajouté(e) à vos clients. », then « Continuer ». */
  added?: string | null
  /** A draft's step 1 again (« Modifier le client ou le fonds »): its id; null for a new order. */
  order?: string | null
  /**
   * A company's draft opened by an adviser who does not follow its signatory (D2 v215
   * `PAR-22-societe-cas` 16): the client is the company alone, read only, « Fixé par le
   * brouillon », and who subscribes is said beside it; no list of clients, no other subscriber.
   */
  fixed?: { client: string; subscriber: string } | null
  steps: JourneyStep[]
  railTitle: string
  /**
   * Why the client asked for by URL cannot subscribe, as `core` answers it (restricted, or refused
   * by 1vest; D2 v202 1 c, #897, #1009): the field stays empty, this line under it, and
   * « Continuer » stays inactive with it.
   */
  refused?: string | null
  /** Step 1's clients, a restricted one greyed with since when (#897, D2 v197 1 b). */
  clients: SelectOption[]
  clientId: string | null
  /** `short`: its line on a phone (D2 v215 `PAR-22-societe-cas` 17), when it differs. */
  subscriber: { label: string; meta: string; short?: string } | null
  fileDraft: string | null
  /** The classes, one this subscriber cannot take greyed with its reason (#897, D2 v197 4). */
  classes: (SelectOption & { fundId: string })[]
  /** The class chosen before the step (PAR-41's « Nouvelle souscription »); the first otherwise. */
  classId?: string | null
  locale: Locale
}) {
  const router = useRouter()
  const open = classes.filter((c) => !c.disabled)
  // The part given (a fund's page, the draft's) stays, even greyed for this subscriber: it is
  // never replaced in silence (D2 v211 PAR-31-revue 3).
  const [chosen, choose] = useState(
    classes.some((c) => c.value === classId) ? classId : (open[0]?.value ?? null),
  )
  const picked = classes.find((c) => c.value === chosen)
  const fundId = picked?.fundId ?? null
  const closed = clientId ? closedTo(picked, subscriberName, locale) : null
  const keep = chosen ? `&part=${encodeURIComponent(chosen)}` : ''
  const here = order ? `/souscriptions/${order}/client` : '/souscriptions/nouvelle'
  const goTo = (value: string) =>
    value === NEW_CLIENT
      ? // PAR-22 in the same tab, the part kept for the way back (D2 v211 state 1).
        router.push(`/clients/nouveau?souscription=1${keep}`)
      : router.replace(`${here}?client=${value}${keep}`)
  // Another subscriber of the same client: its classes and its banner (D2 v211 `PAR-31-etats`).
  const subscribe = (value: string) =>
    router.replace(
      `${here}?client=${clientId}${value === OWN ? '' : `&souscripteur=${encodeURIComponent(value)}`}${keep}`,
      { scroll: false },
    )
  const by = subscriberId ? `&souscripteur=${encodeURIComponent(subscriberId)}` : ''
  const known = clients.filter((option) => option.value !== NEW_CLIENT)
  const create = clients.find((option) => option.value === NEW_CLIENT)
  // A client whose file is refused or restricted is listed with why: chosen, the step says it
  // and « Continuer » waits, as in the short list (#897).
  const entries = known.map((option) => ({
    value: option.value,
    label: String(option.label),
    ...(option.reason ? { meta: option.reason } : {}),
  }))
  const [state, submit, busy] = useActionState(action, null)
  const form = useRef<HTMLFormElement>(null)
  // Back with the client just created: the focus on « Continuer » (state 4).
  useEffect(() => {
    if (added) form.current?.querySelector<HTMLElement>('button[type="submit"]')?.focus()
  }, [added])
  const waiting = fromFund !== null && !clientId
  const clientError = state?.fields?.client
    ? t('partner.journey.client.required', locale)
    : undefined
  const clientHelp = refused ? (
    <span className="par-start__refused" role="status">
      <Icon name="info" size="sm" />
      {refused}
    </span>
  ) : waiting ? (
    t('partner.journey.client.for_part', locale)
  ) : undefined
  return (
    <form action={submit} ref={form}>
      {added && <AidSentToast text={added} param="ajout" locale={locale} />}
      {order && <input type="hidden" name="order" value={order} />}
      {order && <JourneyOnward to={`/souscriptions/${order}/montant`} here={here} />}
      <Shell
        steps={steps}
        railTitle={railTitle}
        title={t('partner.journey.step.client', locale)}
        fields="required"
        next={
          refused || closed
            ? {
                label: t('partner.journey.continue', locale),
                busy,
                disabled: true,
                describedBy: refused ? 'start-client-help' : 'start-class-error',
              }
            : // From a fund's page, nothing is saved before a client is chosen (state 2).
              { label: t('partner.journey.continue', locale), busy, disabled: waiting }
        }
        later={order ? `/souscriptions/${order}` : '/souscriptions'}
        state={state}
        locale={locale}
      >
        {fromFund && (
          <p className="iv-t-body iv-muted par-start__from">
            {t('partner.journey.from_fund.before', locale)}
            <b>{fromFund}</b>
            {t('partner.journey.from_fund.after', locale)}
          </p>
        )}
        <section className="iv-box iv-vstack par-form">
          {fixed ? (
            <>
              <input type="hidden" name="client" value={clientId ?? ''} />
              <KeyValue
                items={[
                  {
                    label: t('partner.journey.client', locale),
                    value: (
                      <>
                        <b>{fixed.client}</b>{' '}
                        <Mark icon="lock" text={t('partner.journey.company.fixed', locale)} />
                      </>
                    ),
                  },
                  { label: t('partner.journey.subscriber', locale), value: fixed.subscriber },
                ]}
              />
            </>
          ) : known.length > MANY_CLIENTS ? (
            // Above 15 clients, a field to type in; « Créer un nouveau client » stays last (D2
            // v211 PAR-31-revue 1).
            <Combobox
              id="start-client"
              label={t('partner.journey.client', locale)}
              name="client"
              value={clientId}
              entries={entries}
              onChange={(value) => value && goTo(value)}
              last={
                create
                  ? {
                      label: create.label,
                      meta: create.reason,
                      icon: create.action ?? 'add',
                      none: t('partner.journey.client.none', locale),
                      onChoose: () => goTo(NEW_CLIENT),
                    }
                  : undefined
              }
              error={clientError}
              help={clientHelp}
              locale={locale}
            />
          ) : (
            <Select
              id="start-client"
              label={t('partner.journey.client', locale)}
              name="client"
              value={clientId ?? ''}
              placeholder={t('partner.journey.client.pick', locale)}
              options={clients}
              onChange={(event) => goTo(event.target.value)}
              error={clientError}
              help={clientHelp}
              locale={locale}
            />
          )}
          {subscriber && !fixed && (
            <RadioCards
              legend={t('partner.journey.subscriber', locale)}
              more={
                addCompany ? (
                  <NextLink className="iv-link iv-t-footnote" href={addCompany.href}>
                    {addCompany.label}
                  </NextLink>
                ) : undefined
              }
            >
              <RadioCard
                name="subscriber"
                value={OWN}
                checked={!subscriberId}
                onChange={() => subscribe(OWN)}
                label={subscriber.label}
                description={lineOf(subscriber.meta, subscriber.short)}
              />
              {companies.map((c) => (
                <RadioCard
                  key={c.value}
                  name="subscriber"
                  value={c.value}
                  checked={subscriberId === c.value}
                  disabled={c.disabled}
                  onChange={() => subscribe(c.value)}
                  label={c.label}
                  description={lineOf(c.meta, c.short)}
                />
              ))}
            </RadioCards>
          )}
          {subscriber &&
            companies.map(
              (c) =>
                c.complete && (
                  <NextLink key={c.value} className="iv-link iv-t-footnote" href={c.complete.href}>
                    {c.complete.label}
                  </NextLink>
                ),
            )}
          {companyNote ? <Note>{companyNote}</Note> : fileDraft && <Note>{fileDraft}</Note>}
          {(clientId || waiting) &&
            (classes.length === 0 ? (
              <p className="iv-t-body iv-muted">{t('partner.journey.fund.none', locale)}</p>
            ) : (
              <Select
                id="start-class"
                label={t('partner.journey.fund', locale)}
                name="shareClass"
                value={chosen ?? ''}
                options={classes}
                onChange={(event) => choose(event.target.value)}
                error={
                  closed ? (
                    // Said politely, as the subscriber or the part changes (state 3).
                    <span role="status">{closed}</span>
                  ) : (
                    classError(state?.fields?.shareClass, locale)
                  )
                }
                help={
                  <>
                    {waiting && chosen === classId && (
                      <>{t('partner.journey.class.from_fund', locale)} </>
                    )}
                    {t('partner.journey.class.help', locale)}{' '}
                    {fundId && (
                      // PAR-41 in the wide panel over the step (D2 v211 PAR-volets 1).
                      <NextLink
                        className="iv-link iv-nowrap"
                        href={`${here}?${clientId ? `client=${clientId}${by}&` : ''}part=${encodeURIComponent(chosen ?? '')}&fiche=1`}
                        replace
                        scroll={false}
                      >
                        {t('partner.journey.class.fund', locale)}
                      </NextLink>
                    )}
                  </>
                }
                locale={locale}
              />
            ))}
        </section>
      </Shell>
    </form>
  )
}

/** PAR-31 step 2 « Montant et règlement », with its summary kept beside it. */
export function AmountForm({
  action,
  steps,
  railTitle,
  id,
  initial,
  threshold,
  classLine,
  subscriber,
  cap,
  code,
  unitsWithoutNav,
  limits = null,
  fund = '',
  female = false,
  retro = null,
  edit = false,
  taxed = true,
  managementFeeBp = null,
  cutOff = null,
  locale,
}: {
  action: Action
  steps: JourneyStep[]
  railTitle: string
  id: string
  /** Still a draft: « Modifier le client ou le fonds » over the summary (D2 PAR-31). */
  edit?: boolean
  /**
   * The fund may carry a tax regime of favour (`taxRegimeOf`): « Fiscalité » and its « À discuter
   * avec le client » only then; elsewhere the client has no choice to discuss (the owner, 15
   * December 2026).
   */
  taxed?: boolean
  initial: { amount: string; fee: string; method: 'direct_debit' | 'transfer'; tax: boolean }
  /** Cents: the direct debit is offered up to this total. */
  threshold: number
  classLine: string
  subscriber: string
  /** The class's cap in basis points, when `core` gives one (#162). */
  cap: number | null
  code: string
  /**
   * The class's minimum in units, when it has no NAV yet to read it at (#617): the order cannot
   * be taken, and the field and « Continuer » are disabled from the start (D2 v170
   * `PAR-31-minimum`, state 3 g).
   */
  unitsWithoutNav?: number | null
  /** The order's least and most amounts and a class without fee, before the entry (#897). */
  limits?: AmountLimits | null
  /** The fund's name, in « le règlement de VFO 3 » (D2 v186 5 c). */
  fund?: string
  female?: boolean
  /**
   * The firm's yearly retrocession on the class, of the units' value, in basis points, and the
   * class's rule (D2 PAR-31, « Rémunération de votre cabinet »); null when the agreement sets none.
   */
  retro?: { bp: number; rule: RetroRule | null } | null
  /** The fund's yearly management fee of the class, as published, in basis points (D2 v211). */
  managementFeeBp?: number | null
  /** The next centralisation the order aims at, « Centralisation visée » (D2 v211). */
  cutOff?: string | null
  locale: Locale
}) {
  const [state, submit, busy] = useActionState(action, null)
  const [amountText, setAmount] = useState(initial.amount)
  const said = amountSay(limits, { code, fund, female }, locale)
  // Disabled from the start, for the reason under the field: a minimum in units with no NAV
  // (D2 v170 3 g) or the class's maximum reached (D2 v186 5 d). Not an error.
  const unknown = unitsWithoutNav != null || said.reached
  // A class without distribution fee (D2 v186 6): 0 %, read only, its reason under it; a draft
  // that carried fees says it was set back to 0 % until « Continuer ».
  const feeReset = said.noFee !== null && (parsePercent(initial.fee) ?? 0) > 0
  const [feeText, setFee] = useState(said.noFee !== null ? '0' : initial.fee)
  const [method, setMethod] = useState(initial.method)
  const euros = (cents: number) => formatAmount(cents / 100, { locale })
  // No amount reaches the minimum yet (D2 v170, 3 g): the summary has none to count either.
  const amount = unknown ? null : parseEuros(amountText)
  const feeBp = parsePercent(feeText)
  const valid = amount !== null && !Number.isNaN(amount)
  const feeValid = feeBp !== null && !Number.isNaN(feeBp)
  const fees = valid && feeValid ? Math.round((amount * feeBp) / 10_000) : 0
  const total = valid ? amount + fees : 0
  const transferOnly = total > threshold
  const chosen = transferOnly ? 'transfer' : method
  const rate = feeValid ? formatPercent(feeBp / 100, { locale, decimals: 2 }) : null
  return (
    <form action={submit}>
      <input type="hidden" name="id" value={id} />
      <Shell
        steps={steps}
        railTitle={railTitle}
        title={t('partner.journey.step.amount', locale)}
        fields="required"
        next={{
          label: t('partner.journey.continue', locale),
          busy,
          disabled: unknown,
          // Disabled for the reason under the field (D2 v170, 3 g).
          describedBy: unknown ? 'par-amount-help' : undefined,
        }}
        later={`/souscriptions/${id}`}
        state={state}
        locale={locale}
      >
        <div className="par-cols">
          <div className="iv-vstack par-cols__main">
            <section className="iv-box iv-vstack par-form" aria-labelledby="montant">
              <h3 id="montant" className="iv-box__title">
                {t('partner.journey.amounts', locale)}
              </h3>
              <div className="par-fieldgrid">
                <TextField
                  label={t('partner.journey.amount', locale)}
                  id="par-amount"
                  name="amount"
                  inputMode="decimal"
                  suffix="€"
                  value={unknown ? '' : amountText}
                  disabled={unknown}
                  help={
                    unitsWithoutNav != null
                      ? unitsWithoutNav === 1
                        ? t('partner.journey.amount.minimumUnknown.one', locale)
                        : say('partner.journey.amount.minimumUnknown', locale, {
                            units: formatNumber(unitsWithoutNav, locale, 0),
                          })
                      : (said.help ?? undefined)
                  }
                  onChange={(event) => setAmount(event.target.value)}
                  error={
                    state?.fields?.amount === 'missing'
                      ? t('partner.journey.amount.missing', locale)
                      : (said.errors[state?.fields?.amount as keyof typeof said.errors] ??
                        fieldError(state, 'amount', 'partner.journey.amount.error', locale))
                  }
                  locale={locale}
                />
                <TextField
                  label={t('partner.fees.field', locale)}
                  name="entryFee"
                  inputMode="decimal"
                  suffix="%"
                  value={feeText}
                  readOnly={said.noFee !== null}
                  onChange={(event) => setFee(event.target.value)}
                  help={
                    said.noFee !== null
                      ? feeReset && !state
                        ? undefined
                        : said.noFee
                      : // D2 v211 state 6: the fees in euros as typed, who pays them and who
                        // receives them, then the class's cap.
                        [
                          valid && feeValid
                            ? say('partner.fees.help.amount', locale, { amount: euros(fees) })
                            : null,
                          t(female ? 'partner.fees.help.who.f' : 'partner.fees.help.who', locale),
                          cap !== null
                            ? say('partner.fees.help.cap', locale, {
                                cap: formatPercent(cap / 100, { locale, decimals: 0 }),
                                code,
                              })
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' ')
                  }
                  error={
                    said.noFee !== null && feeReset && !state
                      ? say('partner.amount.no_fee.reset', locale, { code })
                      : state?.fields?.entryFeeBp === 'no_distribution_fee' && said.noFee
                        ? said.noFee
                        : fieldError(state, 'entryFeeBp', 'partner.journey.fee.error', locale)
                  }
                  locale={locale}
                />
              </div>
              {said.noFee !== null && (
                // D2 v186 state 6: the firm's retrocession on a class without distribution fee.
                <dl className="iv-kv">
                  <dt>{t('partner.amount.no_fee.retro', locale)}</dt>
                  <dd>{say('partner.amount.no_fee.retro.none', locale, { code })}</dd>
                </dl>
              )}
              <fieldset className="par-fieldset">
                <legend className="iv-field__label">{t('partner.journey.method', locale)}</legend>
                <div className="par-choices">
                  <Check
                    type="radio"
                    name="paymentMethod"
                    value="direct_debit"
                    checked={chosen === 'direct_debit'}
                    disabled={transferOnly}
                    onChange={() => setMethod('direct_debit')}
                    label={t('partner.journey.method.direct_debit', locale)}
                    description={say('partner.journey.method.direct_debit.meta', locale, {
                      threshold: formatAmount(threshold / 100, { locale, decimals: 0 }),
                    })}
                  />
                  <Check
                    type="radio"
                    name="paymentMethod"
                    value="transfer"
                    checked={chosen === 'transfer'}
                    onChange={() => setMethod('transfer')}
                    label={t('partner.journey.method.transfer', locale)}
                    description={t('partner.journey.method.transfer.meta', locale)}
                  />
                </div>
                {transferOnly ? (
                  <StatusBanner tone="info">
                    {say('partner.journey.method.transfer_only', locale, {
                      total: euros(total),
                      threshold: euros(threshold),
                    })}
                  </StatusBanner>
                ) : (
                  <p className="iv-field__help">{t('partner.journey.method.help', locale)}</p>
                )}
              </fieldset>
            </section>
            {taxed && (
              <section className="iv-box iv-vstack par-form" aria-labelledby="fiscalite">
                <h3 id="fiscalite" className="iv-box__title">
                  {t('partner.journey.tax', locale)}
                </h3>
                <p className="iv-t-footnote iv-muted">{t('partner.journey.tax.note', locale)}</p>
                <Check
                  name="taxToDiscuss"
                  defaultChecked={initial.tax}
                  label={t('partner.journey.tax.discuss', locale)}
                  aria-describedby="fiscalite-aide"
                />
                {/* What the client reads at her choice (D2 v211 PAR-31-revue state 6, #1243). */}
                <p id="fiscalite-aide" className="iv-field__help">
                  {t(
                    female
                      ? 'partner.journey.tax.discuss.help.f'
                      : 'partner.journey.tax.discuss.help',
                    locale,
                  )}
                </p>
              </section>
            )}
          </div>
          <aside
            className="iv-vstack par-cols__side par-sticky"
            aria-label={t('partner.journey.summary', locale)}
          >
            <section className="iv-box" aria-labelledby="recap">
              <div className="iv-box__head">
                <h3 id="recap" className="iv-box__title">
                  {t('partner.fees.client', locale)}
                </h3>
                {edit && (
                  <NextLink className="iv-link iv-t-footnote" href={`/souscriptions/${id}/client`}>
                    {t('partner.journey.summary.edit', locale)}
                  </NextLink>
                )}
              </div>
              <KeyValue
                stacked
                items={[
                  { key: 'who', label: t('partner.journey.subscriber', locale), value: subscriber },
                  { key: 'fund', label: t('partner.journey.fund', locale), value: classLine },
                  {
                    key: 'amount',
                    label: t('partner.journey.amount', locale),
                    value: valid ? euros(amount) : t('partner.dash', locale),
                  },
                  {
                    key: 'fee',
                    label: rate
                      ? say('partner.journey.summary.fee', locale, { rate })
                      : t('partner.journey.fee', locale),
                    value:
                      said.noFee !== null ? (
                        t('partner.fees.none', locale)
                      ) : valid && feeValid ? (
                        <>
                          {euros(fees)}
                          <br />
                          <span className="iv-muted">
                            {t('partner.fees.client.fee.meta', locale)}
                          </span>
                        </>
                      ) : (
                        t('partner.dash', locale)
                      ),
                  },
                  {
                    key: 'total',
                    label: <b>{t('partner.journey.summary.total', locale)}</b>,
                    value: <b>{valid ? euros(total) : t('partner.dash', locale)}</b>,
                  },
                  // The management fee on the client's side, taken from the fund: the
                  // retrocession reads as a share of it, not a cost on top (D2 v211 state 6).
                  ...(managementFeeBp !== null
                    ? [
                        {
                          key: 'management',
                          label: t('partner.fees.management', locale),
                          value: (
                            <>
                              {say('partner.fees.management.value', locale, {
                                rate: formatPercent(managementFeeBp / 100, { locale, decimals: 2 }),
                              })}
                              <br />
                              <span className="iv-muted">
                                {t('partner.fees.management.meta', locale)}
                              </span>
                            </>
                          ),
                        },
                      ]
                    : []),
                  {
                    key: 'method',
                    label: t('partner.journey.summary.method', locale),
                    value: t(`partner.journey.method.${chosen}`, locale),
                  },
                  ...(cutOff
                    ? [
                        {
                          key: 'cutoff',
                          label: t('partner.fees.cutoff', locale),
                          value: cutOffText(cutOff, locale),
                        },
                      ]
                    : []),
                ]}
              />
              <Note>{t('partner.journey.summary.risk', locale)}</Note>
            </section>
            <section className="iv-box par-fees-firm" aria-labelledby="remuneration">
              <div className="iv-box__head">
                <h3 id="remuneration" className="iv-box__title">
                  {t('partner.fees.firm', locale)}
                </h3>
              </div>
              <KeyValue
                stacked
                items={[
                  {
                    key: 'fee',
                    label: t('partner.journey.fee', locale),
                    value:
                      said.noFee !== null ? (
                        t('partner.fees.none', locale)
                      ) : valid && feeValid && rate ? (
                        <>
                          {say('partner.journey.pay.fee', locale, { amount: euros(fees) })}
                          <br />
                          <span className="iv-muted">
                            {t(
                              female
                                ? 'partner.fees.firm.fee.meta.f'
                                : 'partner.fees.firm.fee.meta',
                              locale,
                            )}
                          </span>
                        </>
                      ) : (
                        t('partner.dash', locale)
                      ),
                  },
                  ...(retro && said.noFee === null
                    ? [
                        {
                          key: 'retro',
                          label: t('partner.journey.pay.retro', locale),
                          value: valid ? (
                            <>
                              {say('partner.journey.pay.retro.value', locale, {
                                amount: euros(Math.round((amount * retro.bp) / 10_000)),
                              })}
                              <br />
                              <span className="iv-muted">{retroMeta(retro, female, locale)}</span>
                            </>
                          ) : (
                            t('partner.dash', locale)
                          ),
                        },
                      ]
                    : []),
                ]}
              />
              {retro && said.noFee === null && (
                // D2 v211 state 6: what the retrocession costs the client (nothing more), what the
                // rules allow or set, the base of the amount, and that the client reads the same
                // two lines (D1 suite v36).
                <p className="iv-t-footnote iv-muted">{firmNote(retro, code, female, locale)}</p>
              )}
            </section>
          </aside>
        </div>
      </Shell>
    </form>
  )
}

/** PAR-31 step 3 « Envoi à la cliente »: what is left, and for whom; then send. */
export function SendForm({
  action,
  steps,
  railTitle,
  id,
  summary,
  attested,
  female,
  company = null,
  locale,
}: {
  action: Action
  steps: JourneyStep[]
  railTitle: string
  id: string
  summary: string
  attested: boolean
  female: boolean
  /**
   * A company of the client subscribes (D2 v211 `PAR-31-etats` 7): its file to confirm and sign,
   * 1vest's check of the signatory's powers, each row for the signatory by name, and the form
   * addressed to them.
   */
  company?: {
    name: string
    signer: string
    /** « président »; null for an authorised signatory. */
    office: string | null
    /** « Envoyé le 28/11/2026 · en attente de … », once its file was sent. */
    sent: string | null
    addressed: string
    /**
     * Why it cannot be sent yet, said before the click: core opens the order to the signatory
     * only once 1vest has validated the company's file (#1245); null when it can.
     */
    held?: string | null
    /** Its file validated: its two lines « Fait », dated (D2 v215 `PAR-22-societe-cas` 15). */
    done?: { confirmed: string | null; validated: string | null } | null
    /** Its file never sent: the adviser's line first, « Reprendre le dossier » (15). */
    unsent?: { meta: string; href: string } | null
  } | null
  locale: Locale
}) {
  const [state, submit, busy] = useActionState(action, null)
  const f = female ? '.f' : ''
  if (company) {
    return (
      <CompanySend
        submit={submit}
        busy={busy}
        state={state}
        steps={steps}
        railTitle={railTitle}
        id={id}
        summary={summary}
        attested={attested}
        female={female}
        company={company}
        locale={locale}
      />
    )
  }
  // As drawn (PAR-31 state 6): the adviser's row carries its button and no state; the client's
  // rows say only whose turn it is. No state chip beside a button (D2 v89).
  const req = (icon: IconName, title: string, meta?: ReactNode, side?: ReactNode) => (
    <li className="iv-req" key={title}>
      <span className="iv-req__icon">
        <Icon name={icon} />
      </span>
      <div>
        <p className="iv-req__title">{title}</p>
        {meta && <p className="iv-req__meta">{meta}</p>}
      </div>
      {side && <div className="iv-req__side">{side}</div>}
    </li>
  )
  const client = (extra?: string) => (
    <>
      <OwnerBadge owner="other" label={t('partner.client.owner.client', locale)} locale={locale} />
      {extra && ` ${extra}`}
    </>
  )
  return (
    <form action={submit}>
      <input type="hidden" name="id" value={id} />
      <Shell
        steps={steps}
        railTitle={railTitle}
        title={t(`partner.journey.step.send${f}` as MessageKey, locale)}
        next={{ label: t(`partner.journey.send${f}` as MessageKey, locale), busy }}
        later={`/souscriptions/${id}`}
        laterLabel="partner.journey.tracking"
        state={state}
        locale={locale}
      >
        <section className="iv-box iv-vstack par-saved">
          <div className="iv-illuhead">
            <IllustrationSlot state="resolved" size="md" />
            <h2 className="iv-t-title-2">{t('partner.journey.saved_order', locale)}</h2>
            <p className="iv-t-body iv-muted">{summary}</p>
          </div>
          <ul className="iv-reqs iv-flat">
            {req(
              'shield-check',
              t(
                attested ? 'partner.journey.todo.attest.done' : 'partner.journey.todo.attest',
                locale,
              ),
              undefined,
              attested ? undefined : (
                <NextLink
                  className="iv-button iv-button--primary iv-button--sm"
                  href={`/souscriptions/${id}/attestation`}
                >
                  {t('partner.journey.todo.attest.action', locale)}
                </NextLink>
              ),
            )}
            {req(
              'person',
              t('partner.journey.todo.file', locale),
              client(t(`partner.journey.todo.file.meta${f}` as MessageKey, locale)),
            )}
            {req('document', t('partner.journey.todo.kid', locale), client())}
            {req('check', t('partner.journey.todo.declarations', locale), client())}
            {req('signature', t('partner.journey.todo.sign', locale), client())}
          </ul>
        </section>
      </Shell>
    </form>
  )
}

/** PAR-31 step 3 for a company of the client (D2 v211 `PAR-31-etats` 7). */
function CompanySend({
  submit,
  busy,
  state,
  steps,
  railTitle,
  id,
  summary,
  attested,
  female,
  company,
  locale,
}: {
  submit: (form: FormData) => void
  busy: boolean
  state: StepState
  steps: JourneyStep[]
  railTitle: string
  id: string
  summary: string
  attested: boolean
  female: boolean
  company: NonNullable<Parameters<typeof SendForm>[0]['company']>
  locale: Locale
}) {
  const f = female ? '.f' : ''
  const req = (icon: IconName, title: string, meta?: ReactNode, side?: ReactNode) => (
    <li className="iv-req" key={title}>
      <span className="iv-req__icon">
        <Icon name={icon} />
      </span>
      <div>
        <p className="iv-req__title">{title}</p>
        {meta && <p className="iv-req__meta">{meta}</p>}
      </div>
      {side && <div className="iv-req__side">{side}</div>}
    </li>
  )
  const signer = (extra?: string | null) => (
    <>
      <OwnerBadge owner="other" label={company.signer} locale={locale} />
      {extra && ` ${extra}`}
    </>
  )
  return (
    <form action={submit}>
      <input type="hidden" name="id" value={id} />
      <Shell
        steps={steps}
        railTitle={railTitle}
        title={t(`partner.journey.step.send${f}` as MessageKey, locale)}
        next={{
          label: say('partner.journey.company.send', locale, { name: company.signer }),
          busy,
          disabled: Boolean(company.held),
          describedBy: company.held ? 'par-company-held' : undefined,
        }}
        later={`/souscriptions/${id}`}
        laterLabel="partner.journey.tracking"
        state={state}
        locale={locale}
      >
        <section className="iv-box iv-vstack par-saved">
          <div className="iv-illuhead">
            <IllustrationSlot state="resolved" size="md" />
            <h2 className="iv-t-title-2">{t('partner.journey.saved_order', locale)}</h2>
            <p className="iv-t-body iv-muted">{summary}</p>
          </div>
          <ul className="iv-reqs iv-flat">
            {/* Its file never sent: the adviser's line goes first (D2 v215 15). */}
            {company.unsent &&
              req(
                'entity',
                t('partner.journey.company.todo.finish', locale),
                company.unsent.meta,
                <>
                  <OwnerBadge
                    owner="me"
                    label={t('partner.company.edit.send.you', locale)}
                    locale={locale}
                  />
                  <ButtonLink
                    as={NextLink}
                    variant="secondary"
                    size="sm"
                    href={company.unsent.href}
                  >
                    {t('partner.journey.company.todo.finish.action', locale)}
                  </ButtonLink>
                </>,
              )}
            {req(
              'shield-check',
              t(
                attested ? 'partner.journey.todo.attest.done' : 'partner.journey.todo.attest',
                locale,
              ),
              undefined,
              attested ? undefined : (
                <NextLink
                  className="iv-button iv-button--primary iv-button--sm"
                  href={`/souscriptions/${id}/attestation`}
                >
                  {t('partner.journey.todo.attest.action', locale)}
                </NextLink>
              ),
            )}
            {company.done
              ? [
                  req(
                    'check-circle',
                    t('partner.journey.company.todo.file', locale),
                    company.done.confirmed ?? undefined,
                    <Badge tone="success">{t('partner.journey.company.todo.done', locale)}</Badge>,
                  ),
                  req(
                    'check-circle',
                    t('partner.journey.company.todo.review', locale),
                    company.done.validated ?? undefined,
                    <Badge tone="success">{t('partner.journey.company.todo.done', locale)}</Badge>,
                  ),
                ]
              : [
                  req(
                    'entity',
                    t('partner.journey.company.todo.file', locale),
                    signer(
                      company.unsent
                        ? t('partner.journey.company.todo.after', locale)
                        : company.sent,
                    ),
                  ),
                  req(
                    'shield-check',
                    t('partner.journey.company.todo.review', locale),
                    <OwnerBadge
                      owner="other"
                      label={t('partner.client.owner.onevest', locale)}
                      icon="entity"
                      locale={locale}
                    />,
                  ),
                ]}
            {req('document', t('partner.journey.todo.kid', locale), signer())}
            {req('check', t('partner.journey.company.todo.declarations', locale), signer())}
            {req(
              'signature',
              company.office
                ? say('partner.journey.company.todo.sign', locale, { office: company.office })
                : t('partner.journey.company.todo.sign.signatory', locale),
              signer(),
            )}
          </ul>
          <p className="iv-t-footnote iv-muted">{company.addressed}</p>
          {company.held && (
            <p className="iv-t-footnote" id="par-company-held">
              {company.held}
            </p>
          )}
        </section>
      </Shell>
    </form>
  )
}
