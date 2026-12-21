import '../parameters.css'
import { COUNTRIES as PLACES } from '@1vest/places'
import { ButtonLink, Check, ChoiceGroup, Icon, PageColumns } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  COUNTRIES,
  complianceHeld,
  countriesOf,
  EFFECTS,
  EU_COUNTRIES,
  effectKey,
  euSection,
  factorChange,
  factorKey,
  type GridFactor,
  gridRows,
  isEuList,
  isFactor,
  LEVELS,
  listChange,
  RISK_GRID,
  SECTORS,
  sectorGroups,
  sectorsOf,
} from '../../../../../lib/compliance-params'
import { bo } from '../../../../../lib/core'
import type { HistoryLine } from '../../../../../lib/delays'
import {
  isTexted,
  isValidityRow,
  PROOF_MONTHS,
  REFUSAL_TEXTS,
  refusalsHeld,
  SHAREABLE,
  VALIDITY,
} from '../../../../../lib/refusal-params'
import { type Words, words } from '../../../../../lib/say'
import { RecordTabs } from '../../../_parts/client'
import { EnterDone } from '../../../_parts/enter'
import { Outcome, one, Page, type Query } from '../../../_parts/frame'
import { UrlPanel } from '../../../_parts/overlay'
import { adminParameters, adminTabs } from '../../tabs'
import { familyLinks } from '../families'
import { saveFactor, saveSectors } from './actions'
import { CountriesForm } from './countries'
import { DurationsForm } from './durations'
import { AUDIT, Changed, HERE, Traced } from './parts'
import {
  ReasonPanel,
  ReasonsTable,
  RemoveDialog,
  ShareableBox,
  ShareablePanel,
  ValidityPanel,
  ValidityTable,
} from './refusals'

export const dynamic = 'force-dynamic'

/** The outcomes that close a panel with a message (D3 v189 states 1 and 6). */
const DONE = [
  'factor.saved',
  'durations.saved',
  'countries.saved',
  'sectors.saved',
  'reason.saved',
  'validity.saved',
  'shareable.added',
  'shareable.saved',
  'shareable.removed',
]

/**
 * BO-94 « Paramètres », family « Conformité » (D3 v172 `BO-94-parametres`, v189 its edits, #574):
 * the risk grid BO-41 reads, each factor's « Modifier » in a panel; the review periods by
 * vigilance level and the days before an approved file is screened again; the lists of countries
 * and of sectors at risk, each edited in its panel; the text of each reason a piece is refused
 * for, how long each kind of piece stays valid, and the reasons a refused file may share (v190
 * states 2 to 4). Every change goes through `core`, which checks it and logs it with its author.
 */
export default async function Compliance({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  if (!w.me?.staffRoles.includes('admin')) notFound()
  const all = await adminParameters()
  const value = (key: string) => all.find((p) => p.key === key)?.value
  const held = complianceHeld(value)
  if (!held) notFound()
  const { grid, durations, countries, sectors } = held
  // The second part's sections (#574), each shown when `core` holds a value it can read.
  const refusals = refusalsHeld(value)
  const [history, countriesHistory, sectorsHistory, ...refusalHistories] = await Promise.all([
    bo.parameterHistory(RISK_GRID),
    bo.parameterHistory(COUNTRIES),
    bo.parameterHistory(SECTORS),
    bo.parameterHistory(REFUSAL_TEXTS),
    bo.parameterHistory(PROOF_MONTHS),
    bo.parameterHistory(VALIDITY),
    bo.parameterHistory(SHAREABLE),
  ])
  const [textsHistory, proofHistory, validityHistory, shareableHistory] = refusalHistories.map(
    (h) => h ?? [],
  ) as [HistoryLine[], HistoryLine[], HistoryLine[], HistoryLine[]]
  const countriesChange = listChange(countriesHistory ?? [])
  const sectorsChange = listChange(sectorsHistory ?? [])
  const countriesText = (codes: string[]) =>
    codes.length === 0
      ? say('bo.params.co.countries.none')
      : isEuList(codes)
        ? say('bo.params.co.countries.eu', { n: codes.length })
        : say('bo.params.co.countries.n', { n: codes.length })
  const sectorsText = (atRisk: string[]) =>
    atRisk.length === 0
      ? say('bo.params.co.sectors.none')
      : atRisk.length === 1
        ? say('bo.params.co.sectors.one')
        : say('bo.params.co.sectors.n', { n: atRisk.length })
  // « Était « Liste de l'Union européenne, 26 pays » »: the summary of the value before, its
  // period left to the sentence.
  const before = (text: string) => text.replace(/\.$/, '')
  const wasCountries = countriesOf(countriesChange?.was)
  const wasSectors = sectorsOf(sectorsChange?.was)
  const rows = gridRows(grid)
  const done = one(query.fait)
  const { fait: _done, ...shown } = query
  const factor = one(query.facteur)
  const list = one(query.liste)
  const reason = one(query.motif)
  const row = one(query.validite)
  const shareable = one(query.partageable)
  const removing = refusals.shareable?.find((r) => r.label === one(query.retirer)) ?? null
  const changing = refusals.shareable?.find((r) => r.label === shareable) ?? null
  const effectText = (effect: string) => say(effectKey(effect))
  const panel = (code: string) => `${HERE}?facteur=${encodeURIComponent(code)}`
  return (
    <Page>
      <Outcome query={done && DONE.includes(done) ? shown : query} w={w} />
      <RecordTabs
        label={say('bo.admin.tabs')}
        locale={locale}
        tabs={await adminTabs(w, 'params')}
      />
      <PageColumns
        sections={{ label: say('bo.params.families'), links: familyLinks(w, 'compliance', all) }}
        main={
          <div className="bo-stack bo-stack--lg">
            {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
            {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus */}
            <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby="bo94c-g">
              <table className="iv-datatable iv-datatable--compact iv-datatable--stack bo94c-stack1">
                <caption id="bo94c-g">
                  {say('bo.params.co.grid')}
                  <small>{say('bo.params.co.grid.sub')}</small>
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{say('bo.params.co.factor')}</th>
                    <th scope="col" style={{ width: '32%' }}>
                      {say('bo.params.co.effect')}
                    </th>
                    <th scope="col" style={{ width: 96 }}>
                      <span className="iv-sr">{say('bo.params.co.actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const change = factorChange(history ?? [], r.code)
                    return (
                      <tr key={r.code}>
                        <td data-label={say('bo.params.co.factor')}>{say(factorKey(r.code))}</td>
                        <td data-label={say('bo.params.co.effect')}>
                          {r.effect ? <Effect effect={r.effect} w={w} /> : say('bo.none.mark')}
                          {change && (
                            <Changed
                              change={change}
                              was={change.was ? effectText(change.was) : say('bo.none.mark')}
                              w={w}
                            />
                          )}
                        </td>
                        <td>
                          <ButtonLink
                            as={Link}
                            variant="tertiary"
                            size="sm"
                            href={panel(r.code)}
                            aria-label={`${say('bo.params.co.modify')}, ${say(factorKey(r.code))}`}
                          >
                            {say('bo.params.co.modify')}
                          </ButtonLink>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {refusals.texts && <ReasonsTable texts={refusals.texts} history={textsHistory} w={w} />}
            {refusals.validity && (
              <ValidityTable
                validity={refusals.validity}
                history={{ proof: proofHistory, validity: validityHistory }}
                w={w}
              />
            )}
            {refusals.shareable && (
              <ShareableBox list={refusals.shareable} history={shareableHistory} w={w} />
            )}
            <PageColumns
              halves
              main={
                <DurationsForm
                  locale={locale}
                  held={durations}
                  lines={[
                    ...LEVELS.map((l) => ({
                      name: l,
                      label: say(`bo.params.co.durations.${l}`),
                      unit: {
                        one: say('bo.params.co.year.one'),
                        many: say('bo.params.co.year'),
                      },
                    })),
                    {
                      name: 'rescreen' as const,
                      label: say('bo.params.co.rescreen'),
                      unit: { one: say('bo.params.co.day.one'), many: say('bo.params.co.days') },
                      help: say('bo.params.co.rescreen.help'),
                    },
                  ]}
                  words={{
                    title: say('bo.params.co.durations'),
                    save: say('bo.params.save'),
                    unchanged: say('bo.params.unchanged'),
                    one: say('bo.params.co.changes.one'),
                    many: say('bo.params.co.changes'),
                  }}
                  say={{
                    ...Object.fromEntries(
                      [
                        'years.range',
                        'years.one',
                        'years.whole',
                        'days.range',
                        'days.whole',
                        'after.enhanced',
                        'after.standard',
                      ].map((k) => [`bo.params.co.error.${k}`, say(`bo.params.co.error.${k}`)]),
                    ),
                    one: say('bo.params.co.years.one'),
                    many: say('bo.params.co.years'),
                  }}
                />
              }
              side={
                <div className="iv-box">
                  <div className="iv-box__head">
                    <h2 className="iv-box__title">{say('bo.params.co.lists')}</h2>
                  </div>
                  <dl className="iv-kv iv-kv--stacked">
                    <dt>{say('bo.params.co.countries')}</dt>
                    <dd>
                      {countriesText(countries)}{' '}
                      <Link className="iv-link" href={`${HERE}?liste=pays`} scroll={false}>
                        {say('bo.params.co.list.edit')}
                        <span className="iv-sr">{`, ${say('bo.params.co.countries')}`}</span>
                      </Link>
                      {countriesChange && (
                        <Changed
                          change={countriesChange}
                          was={
                            wasCountries ? before(countriesText(wasCountries)) : say('bo.none.mark')
                          }
                          w={w}
                        />
                      )}
                    </dd>
                    <dt>{say('bo.params.co.sectors')}</dt>
                    <dd>
                      {sectorsText(sectors.atRisk)}{' '}
                      <Link className="iv-link" href={`${HERE}?liste=secteurs`} scroll={false}>
                        {say('bo.params.co.list.edit')}
                        <span className="iv-sr">{`, ${say('bo.params.co.sectors')}`}</span>
                      </Link>
                      {sectorsChange && (
                        <Changed
                          change={sectorsChange}
                          was={
                            wasSectors
                              ? before(sectorsText(wasSectors.atRisk))
                              : say('bo.none.mark')
                          }
                          w={w}
                        />
                      )}
                    </dd>
                  </dl>
                </div>
              }
            />
            <p className="iv-note">
              <Icon name="info" />
              <span>
                {say('bo.params.audit.lead')}{' '}
                <Link className="iv-link" href={AUDIT}>
                  {say('bo.params.audit.link')}
                </Link>
                {say('bo.params.audit.end')}
              </span>
            </p>
          </div>
        }
      />
      {isFactor(factor) && (
        <FactorPanel
          code={factor}
          effect={rows.find((r) => r.code === factor)?.effect ?? null}
          w={w}
        />
      )}
      {list === 'pays' && <CountriesPanel held={countries} w={w} />}
      {isTexted(reason) && refusals.texts && (
        <ReasonPanel reason={reason} held={refusals.texts[reason]} w={w} />
      )}
      {isValidityRow(row) && refusals.validity && (
        <ValidityPanel row={row} validity={refusals.validity} w={w} />
      )}
      {refusals.shareable && (shareable === 'nouveau' || changing) && (
        <ShareablePanel list={refusals.shareable} was={changing} w={w} />
      )}
      {removing && <RemoveDialog reason={removing} w={w} />}
      {list === 'secteurs' && <SectorsPanel held={sectors} w={w} />}
      {done && DONE.includes(done) && (
        <EnterDone
          title={say(`bo.done.${done}`)}
          text={say(`bo.done.${done}.sub`)}
          close={HERE}
          locale={locale}
        />
      )}
    </Page>
  )
}

/** « Un niveau au-dessus » keeps its last two words together (D3 v172). */
function Effect({ effect, w }: { effect: string; w: Words }) {
  if (effect !== 'one_up') return <>{w.say(effectKey(effect))}</>
  return (
    <>
      {w.say('bo.grid.effect.one_up.lead')}{' '}
      <span className="iv-nowrap">{w.say('bo.grid.effect.one_up.end')}</span>
    </>
  )
}

/**
 * « Modifier un facteur » (D3 v189 `BO-94-facteur`): the factor and its effect today, the four
 * effects each with what it does, the note on when it applies (and, for the country and the
 * sector, where their list is edited).
 */
function FactorPanel({ code, effect, w }: { code: GridFactor; effect: string | null; w: Words }) {
  const { say, locale } = w
  const elsewhere =
    code === 'country'
      ? say('bo.params.co.factor.note.country')
      : code === 'sector'
        ? say('bo.params.co.factor.note.sector')
        : ''
  return (
    <UrlPanel
      close={HERE}
      quietCancel
      title={say('bo.params.co.factor.title')}
      sub={say('bo.params.co.grid')}
      form="bo94c-factor"
      submit={say('bo.params.save')}
      locale={locale}
    >
      <form id="bo94c-factor" action={saveFactor}>
        <input type="hidden" name="factor" value={code} />
        <section className="iv-sidepanel__sec">
          <dl className="iv-kv">
            <dt>{say('bo.params.co.factor')}</dt>
            <dd>{say(factorKey(code))}</dd>
            <dt>{say('bo.params.co.factor.now')}</dt>
            <dd>{effect ? <Effect effect={effect} w={w} /> : say('bo.none.mark')}</dd>
          </dl>
        </section>
        <section className="iv-sidepanel__sec">
          <fieldset className="iv-fieldset" aria-describedby="bo94c-effect-help">
            <legend className="iv-field__label">{say('bo.params.co.effect')}</legend>
            {EFFECTS.map((e) => (
              <Check
                key={e}
                type="radio"
                name="effect"
                value={e}
                defaultChecked={e === effect}
                required
                label={<Effect effect={e} w={w} />}
                description={say(`bo.params.co.effect.${e}.help`)}
              />
            ))}
            <span className="iv-field__help" id="bo94c-effect-help">
              {say('bo.params.co.grid.sub')}
            </span>
          </fieldset>
        </section>
        <section className="iv-sidepanel__sec">
          <Traced
            lead={[say('bo.params.co.factor.note.lead'), elsewhere].filter(Boolean).join(' ')}
            w={w}
          />
        </section>
      </form>
    </UrlPanel>
  )
}

/** « Pays à risque » (D3 v189 `BO-94-pays`): the list held, its table, « Ajouter un pays ». */
function CountriesPanel({ held, w }: { held: string[]; w: Words }) {
  const { say, locale } = w
  const region = new Intl.DisplayNames([locale], { type: 'region' })
  const codes = new Set([...PLACES.map((c) => c.iso2), ...EU_COUNTRIES.map((c) => c.iso2), ...held])
  // In French, the official geographic code's names, as the client's own lists say them; the
  // language's names otherwise, and for a territory it does not list (« Îles Vierges
  // britanniques »).
  const official = new Map(PLACES.map((c) => [c.iso2, c.name]))
  const names = Object.fromEntries(
    [...codes].map((c) => [c, (locale === 'fr' && official.get(c)) || region.of(c) || c]),
  )
  const sections = Object.fromEntries(
    [...codes].flatMap((c) => {
      const s = euSection(c)
      return s ? [[c, s]] : []
    }),
  )
  return (
    <UrlPanel
      close={HERE}
      quietCancel
      title={say('bo.params.co.countries')}
      sub={say('bo.params.co.list.sub')}
      form="bo94c-countries"
      submit={say('bo.params.save')}
      wide
      locale={locale}
    >
      <CountriesForm
        id="bo94c-countries"
        held={held}
        names={names}
        sections={sections}
        eu={EU_COUNTRIES.map((c) => c.iso2)}
        lead={<p className="bo-sub">{say('bo.params.co.countries.lead')}</p>}
        note={<Traced lead={say('bo.params.co.countries.note')} w={w} />}
        words={{
          add: say('bo.params.co.countries.add'),
          placeholder: say('bo.params.co.countries.placeholder'),
          caption: say('bo.params.co.countries.caption'),
          captionSub: say('bo.params.co.countries.caption.sub'),
          country: say('bo.params.co.country'),
          countryAll: say('bo.params.co.country.all'),
          codeSection: say('bo.params.co.country.sub'),
          code: say('bo.params.co.code'),
          section: say('bo.params.co.section'),
          actions: say('bo.params.co.actions'),
          remove: say('bo.params.co.remove'),
          removeSr: say('bo.params.co.remove.sr'),
          euBack: say('bo.params.co.countries.eu.back'),
          added: say('bo.params.co.countries.added'),
          addedSub: say('bo.params.co.countries.added.sub'),
          already: say('bo.params.co.countries.already'),
          empty: say('bo.params.co.countries.empty'),
          emptyText: say('bo.params.co.countries.empty.text'),
          option: say('bo.params.co.countries.option'),
          none: say('bo.none.mark'),
        }}
        locale={locale}
      />
    </UrlPanel>
  )
}

/**
 * « Secteurs à risque » (D3 v189 `BO-94-secteurs`): the sectors the client chooses in their file,
 * « Secteurs à part » then « Sections de la NAF », those at risk ticked.
 */
function SectorsPanel({ held, w }: { held: { codes: string[]; atRisk: string[] }; w: Words }) {
  const { say, locale } = w
  const groups = sectorGroups(held.codes)
  const box = (code: string) => (
    <Check
      key={code}
      name="risk"
      value={code}
      defaultChecked={held.atRisk.includes(code)}
      label={say(`inv.file.sector.${code}`) || code}
    />
  )
  return (
    <UrlPanel
      close={HERE}
      quietCancel
      title={say('bo.params.co.sectors')}
      sub={say('bo.params.co.list.sub')}
      form="bo94c-sectors"
      submit={say('bo.params.save')}
      wide
      locale={locale}
    >
      <form id="bo94c-sectors" action={saveSectors}>
        {/* What the panel showed: only what it changed is applied over what `core` holds then. */}
        <input type="hidden" name="shown" value={JSON.stringify(held.atRisk)} />
        <section className="iv-sidepanel__sec">
          <p className="bo-sub">{say('bo.params.co.sectors.lead')}</p>
        </section>
        {groups.apart.length > 0 && (
          <section className="iv-sidepanel__sec">
            <ChoiceGroup legend={say('bo.params.co.sectors.apart')}>
              {groups.apart.map(box)}
            </ChoiceGroup>
          </section>
        )}
        {groups.naf.length > 0 && (
          <section className="iv-sidepanel__sec">
            <ChoiceGroup legend={say('bo.params.co.sectors.naf')}>
              <div className="bo-radiogrid">{groups.naf.map(box)}</div>
            </ChoiceGroup>
          </section>
        )}
        <section className="iv-sidepanel__sec">
          <Traced lead={say('bo.params.co.sectors.note')} w={w} />
        </section>
      </form>
    </UrlPanel>
  )
}
