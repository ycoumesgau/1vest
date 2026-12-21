'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { saidFor } from '@1vest/portal/refusal'
import {
  fill,
  type JourneyStep,
  KeyValue,
  Mark,
  PageColumns,
  RadioCard,
  RadioCards,
  SearchField,
  Select,
  StatusBanner,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useActionState, useEffect, useId, useRef, useState, useTransition } from 'react'
import {
  type AddState,
  addCompany,
  type SearchState,
  searchCompanies,
} from '../app/(parcours)/clients/[id]/societe/actions'
import type { FirmCompanies, FirmCompany } from '../lib/company-core'
import { followedLine } from '../lib/company-edit'
import { companyStepHref } from '../lib/company-file'
import { companyLine, officerText } from '../lib/company-lines'
import { ENTITY_KINDS, type EntityKind } from '../lib/company-terms'
import { CompanyNextAside } from './company-next'
import { CompanyShell } from './company-shell'

const say = (key: MessageKey, locale: Locale, values: Record<string, string | number> = {}) =>
  fill(t(key, locale), Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v)])))

/** Searched as one types, once the text could find something (`core`'s `MIN_QUERY`). */
const SEARCH_DELAY = 350

/**
 * PAR-22 step 1 « Identité de la société » (D2 v198 `PAR-22-societe`): find the company in the
 * register, choose its nature, see who represents and signs for it. « Continuer » adds it.
 */
export function CompanyFind({
  clientId,
  clientName,
  female,
  initial,
  steps,
  railTitle,
  locale,
}: {
  clientId: string
  clientName: string
  female: boolean
  /** The demo register's companies of this client, before any search. */
  initial: FirmCompanies
  steps: JourneyStep[]
  railTitle: string
  locale: Locale
}) {
  const [state, add, adding] = useActionState<AddState, FormData>(addCompany, null)
  const [q, setQ] = useState('')
  const [found, setFound] = useState<SearchState>({ ok: true, found: initial, q: '' })
  const [searching, startSearch] = useTransition()
  const firstPick = initial.companies.find((c) => c.selectable)
  const [picked, setPicked] = useState<string | null>(
    initial.companies.filter((c) => c.selectable).length === 1
      ? (firstPick?.registration ?? null)
      : null,
  )
  const list = found.ok ? found.found.companies : []
  const chosen = list.find((c) => c.registration === picked && c.selectable) ?? null
  const [kind, setKind] = useState<EntityKind | ''>(chosen?.proposed.kind ?? '')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const errorId = useId()
  const holdId = useId()
  const run = (text: string) => {
    startSearch(async () => {
      const answer = await searchCompanies(clientId, text)
      setFound(answer)
      const selectable = answer.ok ? answer.found.companies.filter((c) => c.selectable) : []
      const only = selectable.length === 1 ? selectable[0] : null
      setPicked((p) =>
        p && selectable.some((c) => c.registration === p) ? p : (only?.registration ?? null),
      )
    })
  }
  useEffect(() => () => (timer.current ? clearTimeout(timer.current) : undefined), [])
  // The nature proposed by the register when another company is chosen; the adviser confirms
  // it, and a search that finds the same company again keeps what the adviser chose.
  const kindFor = useRef(chosen?.registration ?? null)
  useEffect(() => {
    if (!chosen || kindFor.current === chosen.registration) return
    kindFor.current = chosen.registration
    setKind(chosen.proposed.kind)
  }, [chosen])
  const onType = (value: string) => {
    setQ(value)
    if (timer.current) clearTimeout(timer.current)
    const trimmed = value.trim()
    if (trimmed.length === 0 || trimmed.length >= 3 || /^\d{9}$/.test(trimmed.replace(/\s/g, ''))) {
      timer.current = setTimeout(() => run(trimmed), SEARCH_DELAY)
    }
  }
  const count = list.length
  // With no query, the list is the client's companies in the register, not a search's answer.
  const asked = found.q.trim() !== ''
  const legend =
    count === 0
      ? t('partner.company.find.none', locale)
      : say(
          asked
            ? count === 1
              ? 'partner.company.find.found.one'
              : 'partner.company.find.found.many'
            : count === 1
              ? 'partner.company.find.client.one'
              : 'partner.company.find.client.many',
          locale,
          { count, name: clientName },
        )
  const president = chosen?.president?.name ?? clientName
  const errorText = state?.error
    ? state.error === 'kind' || state.error === 'pick'
      ? t(
          state.error === 'kind' ? 'partner.company.error.kind' : 'partner.company.find.pick',
          locale,
        )
      : state.error === 'other_firm'
        ? t('partner.company.find.refused.other_firm', locale)
        : state.error === 'not_client_officer' ||
            state.error === 'in_firm' ||
            state.error === 'real_company' ||
            state.error === 'not_opened'
          ? t(`partner.company.error.${state.error}`, locale)
          : saidFor(state.error, t('partner.company.error.failed', locale), locale)
    : null
  const side = (
    <CompanyNextAside
      clientName={clientName}
      female={female}
      company={chosen?.name ?? null}
      locale={locale}
    />
  )
  return (
    <form action={add} className="par-company">
      <input type="hidden" name="clientId" value={clientId} />
      <input type="hidden" name="company" value={chosen?.registration ?? ''} />
      <CompanyShell
        steps={steps}
        railTitle={railTitle}
        title={t('partner.company.step.identity', locale)}
        back={{ label: t('partner.company.later', locale), href: `/clients/${clientId}` }}
        next={{
          label: t('partner.company.continue', locale),
          type: 'submit',
          busy: adding,
          // Held with its reason until a company and its nature are chosen: never a refusal.
          disabled: !chosen || !kind,
          describedBy: !chosen || !kind ? holdId : undefined,
        }}
        locale={locale}
      >
        {errorText && (
          <StatusBanner tone="error" wide>
            <span id={errorId}>{errorText}</span>
            {state?.error === 'in_firm' && state.holderId && (
              <>
                {' '}
                <NextLink
                  className="iv-link"
                  href={companyStepHref(clientId, state.holderId, 'identity')}
                >
                  {t('partner.company.find.refused.in_firm.open', locale)}
                </NextLink>
              </>
            )}
          </StatusBanner>
        )}
        {(!chosen || !kind) && (
          <p className="iv-t-footnote iv-muted" id={holdId}>
            {t(!chosen ? 'partner.company.find.pick' : 'partner.company.error.kind', locale)}
          </p>
        )}
        <PageColumns
          sideWidth="340px"
          sideLabel={t('partner.company.next.title', locale)}
          side={side}
          main={
            <div className="iv-vstack par-company__main">
              <section className="iv-box iv-vstack" aria-labelledby="company-find">
                <h2 className="iv-box__title" id="company-find">
                  {t('partner.company.find.title', locale)}
                </h2>
                <SearchField
                  label={t('partner.company.find.label', locale)}
                  showLabel
                  value={q}
                  busy={searching}
                  onChange={onType}
                  onClear={() => onType('')}
                  onKeyDown={(event) => {
                    // Enter searches; it never adds the company the list holds.
                    if (event.key !== 'Enter') return
                    event.preventDefault()
                    if (timer.current) clearTimeout(timer.current)
                    run(q.trim())
                  }}
                  aria-describedby="company-find-help"
                  locale={locale}
                />
                <p className="iv-field__help" id="company-find-help">
                  {t('partner.company.find.help', locale)}
                </p>
                {!found.ok && (
                  <StatusBanner tone={found.error === 'failed' ? 'error' : 'warning'} wide>
                    {found.error === 'too_short' || found.error === 'too_long'
                      ? t(`partner.company.find.${found.error}`, locale)
                      : saidFor(found.error, t('partner.company.error.failed', locale), locale)}
                  </StatusBanner>
                )}
                {found.ok && found.found.registerUnavailable && (
                  <StatusBanner tone="warning" wide>
                    {t('partner.company.find.register_down', locale)}
                  </StatusBanner>
                )}
                {found.ok && (
                  <RadioCards legend={<span aria-live="polite">{legend}</span>}>
                    {list.map((c) => (
                      <RadioCard
                        key={`${c.origin}-${c.registration ?? c.name}`}
                        name="found"
                        value={c.registration ?? ''}
                        checked={c.selectable && picked === c.registration}
                        disabled={!c.selectable}
                        onChange={() => setPicked(c.registration)}
                        label={c.name}
                        description={companyLine(c, locale)}
                        meta={
                          c.reason === 'in_firm' && c.followed ? (
                            <FollowedBy followed={c.followed} locale={locale} />
                          ) : c.reason ? (
                            <>
                              {t(`partner.company.find.refused.${c.reason}`, locale)}
                              {c.reason === 'in_firm' && c.holderId && (
                                <>
                                  {' '}
                                  <NextLink
                                    className="iv-link"
                                    href={companyStepHref(clientId, c.holderId, 'identity')}
                                  >
                                    {t('partner.company.find.refused.in_firm.open', locale)}
                                  </NextLink>
                                </>
                              )}
                            </>
                          ) : undefined
                        }
                      />
                    ))}
                  </RadioCards>
                )}
              </section>
              <section className="iv-box iv-vstack" aria-labelledby="company-client">
                <h2 className="iv-box__title" id="company-client">
                  {t('partner.company.client.title', locale)}
                </h2>
                <Select
                  label={t('partner.company.kind', locale)}
                  name="entityKind"
                  required
                  placeholder={t('partner.company.kind.pick', locale)}
                  value={kind}
                  onChange={(event) => setKind(event.target.value as EntityKind)}
                  options={ENTITY_KINDS.map((k) => ({
                    value: k,
                    label: t(`partner.company.kind.${k}`, locale),
                  }))}
                  help={
                    <>
                      {chosen && (
                        <Mark
                          icon="document"
                          text={t(
                            chosen.proposed.from
                              ? `partner.company.kind.proposed.${chosen.proposed.from}`
                              : 'partner.company.kind.proposed.none',
                            locale,
                          )}
                        />
                      )}{' '}
                      {t('partner.company.kind.confirm', locale)}
                    </>
                  }
                  locale={locale}
                />
                <KeyValue
                  items={[
                    {
                      label: t('partner.company.rep', locale),
                      value: officerText(president, 'president', female, locale),
                    },
                    {
                      label: t('partner.company.signer', locale),
                      value: say(
                        female ? 'partner.company.signer.value.f' : 'partner.company.signer.value',
                        locale,
                        { name: clientName },
                      ),
                    },
                    {
                      label: t('partner.company.category', locale),
                      value: t('partner.company.category.value', locale),
                    },
                    {
                      label: t('partner.company.household', locale),
                      value: say('partner.company.household.value', locale, { name: clientName }),
                    },
                  ]}
                />
              </section>
            </div>
          }
        />
      </CompanyShell>
    </form>
  )
}

/** « Ouvrir la fiche d’Étienne Rouvière »: the French article elides before a vowel. */
const VOWEL = /^[aeiouyhàâäéèêëîïôöûüœ]/i

/**
 * A company the firm already follows (D2 v215 12): the household and the adviser who follow it,
 * and the way to its client's record; « Ouvrir sa fiche » alone when it is the reader.
 */
function FollowedBy({
  followed,
  locale,
}: {
  followed: NonNullable<FirmCompany['followed']>
  locale: Locale
}) {
  const you = followed.adviser?.you ?? false
  const client = followed.client
  const line = followedLine(followed, locale)
  return (
    <>
      {line}
      {client && (
        <>
          {' '}
          <NextLink className="iv-link" href={`/clients/${client.holderId}`}>
            {you
              ? t('partner.company.find.followed.own', locale)
              : fill(
                  t(
                    VOWEL.test(client.name)
                      ? 'partner.company.find.followed.open.vowel'
                      : 'partner.company.find.followed.open',
                    locale,
                  ),
                  { name: client.name },
                )}
          </NextLink>
        </>
      )}
    </>
  )
}
