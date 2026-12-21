'use client'

import type { Locale } from '@1vest/i18n'
import {
  Badge,
  type BadgeTone,
  Button,
  ButtonLink,
  type ComboEntry,
  ContactCard,
  Icon,
  KeyValue,
  Mark,
  Note,
  PageColumns,
  PhaseBar,
  type Phases,
  RadioCard,
  RadioCards,
  Select,
  StatusBanner,
  WhoActs,
  type WhoActsProps,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { Journey } from '@/components/journey'
import type { CompanyRow, SearchView } from '@/lib/vehicle'
import { add, type Chosen, choose, search } from './actions'
import {
  CompanySearch,
  type Foreign,
  ForeignEntity,
  foreignReady,
  type SearchFailure,
  type SearchTexts,
} from './company-search'
import { type FundOption, FundType } from './fund-type'
import '../../../tunnel.css'

export type VehicleChoice = {
  holderId: string
  name: string
  /** « SAS · SIREN (fictif) 900 000 017 · Lyon ». */
  line: string
  /** Null when the reader may not see the file's state (a viewer of the group). */
  badge: { tone: BadgeTone; label: string } | null
  meta: string | null
  /** A restricted or refused file: the card is shown, not chosen (D1 v271, v276 `VehiculeEtats`). */
  disabled: boolean
  /** What the public register holds of it, each « Repris du registre public ». */
  facts: { key: string; label: string; value: string }[]
  /** The kind the step starts on: the file's, else the register's proposal. */
  kind: string
  /** « Proposé à partir du registre : … », while the kind is not the file's. */
  proposed: string | null
  /**
   * The kind is asked, in the list: a file to put together (none, a draft, or one that declares
   * no kind yet), open to its preparer. Any other file keeps its own (« confirmée, pas
   * ressaisie »), on its line (D1 v271 `VehiculeEtats`: « La liste ne paraît que pour un dossier
   * à constituer »).
   */
  asked: boolean
  /** What is shown comes from the entity's file, not the register: its own note, no mark. */
  fromFile: boolean
  /** The kind the file declares, when the reader reads the file; else null. */
  declared: string | null
  /** « Confirmée au dossier validé le 12/06/2025 », for a file approved; else null. */
  confirmed: string | null
  /** « Quel type de fonds ? » as the file declares it, for an investment fund; else null. */
  fundType: string | null
  /**
   * The kind's words on its line when the file declares a fund's type (« Fonds d'investissement
   * alternatif (FIA) »), and « Déclarée par vous, à vérifier… » while 1vest has not (D1 v278).
   */
  fundLine: { label: string; mark: string | null } | null
}

type Texts = Record<
  | 'title'
  | 'legend'
  | 'legendHelp'
  | 'registry'
  | 'kind'
  | 'note'
  | 'specialTitle'
  | 'specialBody'
  | 'helpTitle'
  | 'helpBody'
  | 'failed'
  | 'read'
  | 'saved'
  | 'fromFile'
  | 'takenTitle'
  | 'takenSee'
  | 'lostTitle'
  | 'lostBody'
  | 'home'
  | 'risk'
  | 'later'
  | 'mobile'
  | 'next'
  | 'handoverTitle'
  | 'handoverBody'
  | 'close'
  | 'fundLegend'
  | 'fundHelp',
  string
>

/** The value of the card « Une autre société »: never an entity's id. */
const OTHER = 'other'
/** The kind that asks « Quel type de fonds ? », and where the answer is kept off the group's list. */
const FUND = 'investment_fund'
const COMPANY = ' company'
const FOREIGN = ' foreign'

const NO_FOREIGN: Foreign = { country: null, registration: '', name: '', legalForm: '', kind: null }

/**
 * INV-60's step (D1 v236 `Vehicule`, v271 `VehiculeEtats` and `VehiculeLecture`): the entities as
 * radio cards, then, for the one chosen, the register's facts (or its file's) and the kind of
 * entity, in the kit's own list (never the browser's). `choose`: « Continuer » writes the choice,
 * then goes on; refused, a banner above the action bar says why, the reader's choice still
 * checked. `chosen`: the choice as saved, nothing to change. `read`: a colleague chooses, the
 * reader follows. « Une autre société » (D1 v271 `Vehicule`, v270 `VehiculeRecherche`, D1 (suite)
 * v16 `VehiculeReelles`), for a reader who may add an entity to the group: the search in the
 * register opens under its card; a demonstration's company picked shows the register's facts and
 * the kind, as an entity of the group does; a foreign entity is typed in place of that block.
 * « Continuer » adds it to the group and chooses it, in one call.
 */
export function VehicleStep({
  id,
  mode,
  who,
  phases,
  at,
  entities,
  chosen,
  kinds,
  next,
  contact,
  texts,
  locale,
  adding = false,
  countries = [],
  searchTexts,
  other,
  funds = [],
}: {
  id: string
  mode: 'choose' | 'chosen' | 'read'
  /** The tunnel's « qui doit agir » line; null when nobody is expected. */
  who: Pick<WhoActsProps, 'who' | 'children'> | null
  phases: Phases
  at: number
  entities: VehicleChoice[]
  chosen: string | null
  kinds: { value: string; label: string }[]
  next: string
  contact?: Parameters<typeof ContactCard>[0]['contact']
  texts: Texts
  locale: Locale
  /** The reader may add « Une autre société » to the group (#721 point 27). */
  adding?: boolean
  /** The countries a foreign entity may be of, France left out (it is searched). */
  countries?: ComboEntry[]
  searchTexts?: SearchTexts
  /** The card « Une autre société »: its title and its line. */
  other?: { label: string; description: string }
  /** « Quel type de fonds ? »'s answers, asked of « Fonds d'investissement » (D1 v278). */
  funds?: FundOption[]
}) {
  const router = useRouter()
  const choosing = mode === 'choose'
  // The reader's pick while they choose; otherwise the choice as saved, or none (read-only).
  const [picked, setHolder] = useState<string | null>(
    chosen ?? entities.find((e) => !e.disabled)?.holderId ?? null,
  )
  const holder = choosing ? picked : chosen
  const [kinds_, setKinds] = useState<Record<string, string>>(() =>
    Object.fromEntries(entities.map((e) => [e.holderId, e.kind])),
  )
  // « Quel type de fonds ? », by what is chosen: an entity of the group, the company found, the
  // foreign entity typed.
  const [fundTypes, setFundTypes] = useState<Record<string, string>>(() =>
    Object.fromEntries(entities.flatMap((e) => (e.fundType ? [[e.holderId, e.fundType]] : []))),
  )
  const fundRef = useRef<HTMLDivElement>(null)
  const [failure, setFailure] = useState<Exclude<Chosen, { ok: true }> | null>(null)
  const [busy, start] = useTransition()
  // « Une autre société »: the query, its answer, the company picked and its kind, or a foreign
  // entity typed.
  const [q, setQ] = useState('')
  const [view, setView] = useState<SearchView | null>(null)
  const [searchFailure, setSearchFailure] = useState<SearchFailure>(null)
  const [searching, startSearch] = useTransition()
  const [company, setCompany] = useState<CompanyRow | null>(null)
  const [companyKind, setCompanyKind] = useState<string | null>(null)
  const [foreignOpen, setForeignOpen] = useState(false)
  const [foreign, setForeign] = useState<Foreign>(NO_FOREIGN)
  const otherChosen = choosing && adding && holder === OTHER
  const runSearch = (query: string) => {
    setSearchFailure(null)
    setQ(query)
    startSearch(async () => {
      const found = await search(id, query)
      if (found.ok) {
        setView(found.view)
        // A company picked stays picked only if the new answer still lists it.
        setCompany((c) => (c && found.view.demo.some((r) => r.key === c.key) ? c : null))
        return
      }
      if (found.why === 'lost') {
        setFailure({ ok: false, why: 'lost' })
        return
      }
      setView(null)
      setSearchFailure(found.why)
    })
  }
  const pick = (row: CompanyRow) => {
    // The group holds it already: the step selects that entity, as if chosen in the list.
    if (row.inGroup) {
      setHolder(row.inGroup)
      if (!entities.some((e) => e.holderId === row.inGroup)) router.refresh()
      return
    }
    setCompany(row)
    setCompanyKind(row.kind)
  }
  const banner = useRef<HTMLDivElement>(null)
  // The focus goes to the banner, as the frame asks (`VehiculeEtats`).
  useEffect(() => {
    if (failure) banner.current?.focus()
  }, [failure])
  const entity = entities.find((e) => e.holderId === holder) ?? null
  const kind = entity ? kinds_[entity.holderId] : undefined
  const changed = entity && kind !== entity.kind
  // What « Continuer » sends: the kind of what is chosen, and its fund type when it is a fund.
  const fundKey = otherChosen ? (foreignOpen ? FOREIGN : COMPANY) : (entity?.holderId ?? '')
  const kindNow = otherChosen ? (foreignOpen ? foreign.kind : companyKind) : (kind ?? null)
  const asksFund = kindNow === FUND && (otherChosen || Boolean(entity?.asked))
  const fundType = asksFund ? (fundTypes[fundKey] ?? null) : null
  const setFund = (value: string) => setFundTypes((all) => ({ ...all, [fundKey]: value }))
  const fundQuestion = (name: string) =>
    funds.length > 0 && (
      <FundType
        name={name}
        value={fundType}
        onChange={setFund}
        options={funds}
        legend={texts.fundLegend}
        help={texts.fundHelp}
        focus={fundRef}
      />
    )
  const submit = () => {
    // Unanswered, « Continuer » brings the reader back to the question (D1 v278).
    if (asksFund && !fundType) {
      fundRef.current?.querySelector<HTMLInputElement>('input')?.focus()
      return
    }
    if (otherChosen) {
      const added = foreignOpen
        ? foreignReady(foreign) && foreign.kind
          ? {
              entity: {
                foreign: {
                  country: foreign.country as string,
                  registration: foreign.registration.trim(),
                  name: foreign.name.trim(),
                  legalForm: foreign.legalForm.trim(),
                },
              },
              kind: foreign.kind,
            }
          : null
        : company?.registration && companyKind
          ? { entity: { company: { registration: company.registration } }, kind: companyKind }
          : null
      if (!added) return
      setFailure(null)
      start(async () => {
        const result = await add(id, added.entity, added.kind, fundType)
        if (result.ok) {
          router.push(next)
          return
        }
        if (result.why === 'in_group') {
          // Added by a colleague meanwhile: the step selects the group's entity instead.
          setHolder(result.holderId)
          router.refresh()
          return
        }
        setFailure(result)
      })
      return
    }
    if (!entity || !kind) return
    setFailure(null)
    start(async () => {
      const result = await choose(id, entity.holderId, kind, fundType)
      if (!result.ok) {
        setFailure(result)
        return
      }
      router.push(next)
    })
  }
  const registry = { icon: 'shield-check' as const, text: texts.registry }
  const failed = failure && (
    <div ref={banner} tabIndex={-1}>
      {failure.why === 'taken' ? (
        <StatusBanner
          tone="error"
          title={texts.takenTitle}
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setFailure(null)
                router.refresh()
              }}
            >
              {texts.takenSee}
            </Button>
          }
          wide
          locale={locale}
        >
          {failure.body}
        </StatusBanner>
      ) : failure.why === 'lost' ? (
        <StatusBanner
          tone="error"
          title={texts.lostTitle}
          actions={
            <ButtonLink href="/" as={NextLink} variant="secondary" size="sm">
              {texts.home}
            </ButtonLink>
          }
          wide
          locale={locale}
        >
          {texts.lostBody}
        </StatusBanner>
      ) : (
        <StatusBanner tone="error" wide locale={locale}>
          {texts.failed}
        </StatusBanner>
      )}
    </div>
  )
  const main = (
    <div className="inv-stack inv-gap24">
      <RadioCards
        legend={
          <>
            {texts.legend}
            <small>{texts.legendHelp}</small>
          </>
        }
        // « Une autre société »: the search opens under its card, its field focused (D0 v25).
        more={
          otherChosen && !foreignOpen && searchTexts ? (
            <CompanySearch
              q={q}
              onQuery={setQ}
              onSearch={runSearch}
              busy={searching}
              view={view}
              failure={searchFailure}
              picked={company?.key ?? null}
              onPick={pick}
              onForeign={() => setForeignOpen(true)}
              texts={searchTexts}
              locale={locale}
            />
          ) : undefined
        }
      >
        {entities.map((e) => (
          <RadioCard
            key={e.holderId}
            name="vehicle"
            value={e.holderId}
            checked={holder === e.holderId}
            onChange={() => setHolder(e.holderId)}
            disabled={!choosing || e.disabled}
            icon="entity"
            label={e.name}
            description={e.line}
            meta={
              <>
                {e.badge && <Badge tone={e.badge.tone}>{e.badge.label}</Badge>}
                {e.meta}
              </>
            }
          />
        ))}
        {choosing && adding && other && (
          <RadioCard
            name="vehicle"
            value={OTHER}
            checked={holder === OTHER}
            onChange={() => setHolder(OTHER)}
            icon="search"
            label={other.label}
            description={other.description}
          />
        )}
      </RadioCards>
      {otherChosen && foreignOpen && searchTexts && (
        <ForeignEntity
          value={foreign}
          onChange={setForeign}
          onBack={() => setForeignOpen(false)}
          countries={countries}
          kinds={kinds}
          texts={searchTexts}
          locale={locale}
        />
      )}
      {otherChosen && foreignOpen && asksFund && fundQuestion('fundType-foreign')}
      {otherChosen && !foreignOpen && company && (
        <section className="iv-box inv-stack inv-gap12" aria-labelledby="inv-vehicle-company">
          <h2 className="iv-t-headline" id="inv-vehicle-company">
            {company.name}
          </h2>
          {company.facts.length > 0 && (
            <KeyValue
              items={company.facts.map((f) => ({
                key: f.key,
                label: f.label,
                value: (
                  <>
                    {f.value}
                    <Mark {...registry} />
                  </>
                ),
              }))}
            />
          )}
          <div className="inv-vehicle-kind">
            <Select
              label={texts.kind}
              name="entityKind"
              className={
                company.proposed && companyKind === company.kind ? 'iv-proposed' : undefined
              }
              options={kinds}
              value={companyKind ?? company.kind}
              onChange={(event) => setCompanyKind(event.target.value)}
              locale={locale}
            />
            {company.proposed && companyKind === company.kind && (
              <p className="iv-proposed__tag">
                <span>
                  <Icon name="shield-check" />
                  {company.proposed}
                </span>
              </p>
            )}
          </div>
          {asksFund && fundQuestion('fundType-company')}
          <Note>{texts.note}</Note>
        </section>
      )}
      {entity && (
        <section className="iv-box inv-stack inv-gap12" aria-labelledby="inv-vehicle-entity">
          <h2 className="iv-t-headline" id="inv-vehicle-entity">
            {entity.name}
          </h2>
          {choosing && entity.asked ? (
            <>
              {entity.facts.length > 0 && (
                <KeyValue
                  items={entity.facts.map((f) => ({
                    key: f.key,
                    label: f.label,
                    value: (
                      <>
                        {f.value}
                        <Mark {...registry} />
                      </>
                    ),
                  }))}
                />
              )}
              <div className="inv-vehicle-kind">
                <Select
                  label={texts.kind}
                  name="entityKind"
                  className={entity.proposed && !changed ? 'iv-proposed' : undefined}
                  options={kinds}
                  value={kind}
                  onChange={(event) =>
                    setKinds((all) => ({ ...all, [entity.holderId]: event.target.value }))
                  }
                  locale={locale}
                />
                {entity.proposed && !changed && (
                  <p className="iv-proposed__tag">
                    <span>
                      <Icon name="shield-check" />
                      {entity.proposed}
                    </span>
                  </p>
                )}
              </div>
              {asksFund && fundQuestion(`fundType-${entity.holderId}`)}
              <Note>{texts.note}</Note>
            </>
          ) : (
            <>
              {/* The kind on its line, as the other facts (D1 v271 `VehiculeEtats`). */}
              {(entity.facts.length > 0 || entity.declared) && (
                <KeyValue
                  items={[
                    ...entity.facts.map((f) => ({
                      key: f.key,
                      label: f.label,
                      value: !entity.fromFile ? (
                        <>
                          {f.value}
                          <Mark {...registry} />
                        </>
                      ) : (
                        f.value
                      ),
                    })),
                    ...(entity.declared
                      ? [
                          {
                            key: 'kind',
                            label: texts.kind,
                            value: (
                              <>
                                {entity.fundLine?.label ??
                                  kinds.find((k) => k.value === entity.declared)?.label ??
                                  entity.declared}
                                {entity.confirmed ? (
                                  <Mark icon="check-circle" text={entity.confirmed} />
                                ) : (
                                  entity.fundLine?.mark && (
                                    <span className="iv-mark">{entity.fundLine.mark}</span>
                                  )
                                )}
                              </>
                            ),
                          },
                        ]
                      : []),
                  ]}
                />
              )}
              {entity.fromFile && <Note>{texts.fromFile}</Note>}
            </>
          )}
        </section>
      )}
    </div>
  )
  const side = (
    <>
      <section className="iv-box inv-stack inv-gap8" aria-labelledby="inv-vehicle-special">
        <h2 className="iv-t-headline" id="inv-vehicle-special">
          {texts.specialTitle}
        </h2>
        <p className="iv-t-footnote">{texts.specialBody}</p>
      </section>
      <section className="iv-box inv-stack inv-gap8" aria-labelledby="inv-vehicle-help">
        <h2 className="iv-t-headline" id="inv-vehicle-help">
          {texts.helpTitle}
        </h2>
        <p className="iv-t-footnote">{texts.helpBody}</p>
        <ContactCard contact={contact} plain locale={locale} />
      </section>
    </>
  )
  return (
    <Journey
      fields="required"
      phases={
        <>
          <PhaseBar phases={phases} at={at} linkAs={NextLink} locale={locale} />
          {/* Read-only, a named colleague with the person icon (v271 `VehiculeLecture`). */}
          {who && <WhoActs {...who} band plain={mode === 'read'} locale={locale} />}
        </>
      }
      title={texts.title}
      save={
        mode === 'read' ? (
          <Badge tone="plain">
            <Icon name="visibility" />
            {texts.read}
          </Badge>
        ) : texts.saved ? (
          <p className="iv-save iv-save--done" role="status">
            <Icon name="check" />
            {texts.saved}
          </p>
        ) : undefined
      }
      foot={mode === 'read' ? 'none' : 'all'}
      next={
        mode === 'read'
          ? { href: '/', label: texts.home, variant: 'secondary' }
          : mode === 'chosen'
            ? { href: next, blocked: !chosen }
            : {
                href: next,
                onClick: submit,
                busy,
                blocked:
                  (otherChosen
                    ? foreignOpen
                      ? !foreignReady(foreign)
                      : !company || !companyKind
                    : !entity || !kind || entity.disabled) ||
                  failure?.why === 'taken' ||
                  failure?.why === 'lost',
              }
      }
      texts={{
        railTitle: '',
        railLabel: '',
        later: texts.later,
        mobile: texts.mobile,
        next: texts.next,
        handoverTitle: texts.handoverTitle,
        handoverBody: texts.handoverBody,
        close: texts.close,
      }}
      locale={locale}
    >
      <div className="inv-tunnel">
        <PageColumns main={main} side={side} stay />
        {/* The risk warning, the width of both columns, above the action bar (D1 v236). */}
        <p className="iv-t-caption iv-muted inv-tunnel-risk">{texts.risk}</p>
        {/* A refused choice: the kit's banner, right above the action bar (D1 v271). */}
        {failed}
      </div>
    </Journey>
  )
}
