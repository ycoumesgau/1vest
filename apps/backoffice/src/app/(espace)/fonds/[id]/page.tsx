import {
  Badge,
  Check,
  ChoiceGroup,
  Icon,
  KeyValue,
  PageColumns,
  Select,
  TextField,
} from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { allSubscriptions } from '../../../../lib/core'
import { classNeverOffered, withoutPureRegistered } from '../../../../lib/eligibility'
import {
  asRead,
  clockOf,
  eurosField,
  fundOffice,
  fundSheet,
  HOLDING_ROUTES,
  insurersOnly,
  MINIMUM_BASES,
  neverOffered,
  type Office,
  opens,
  percentField,
  RETROCESSION_KINDS,
  type Sheet,
  type SheetClass,
  SUBSCRIBER_KINDS,
  UNAVAILABLE,
  weekdayName,
} from '../../../../lib/funds'
import { type Words, words } from '../../../../lib/say'
import { ENDED } from '../../../../lib/states'
import { ViewSwitch } from '../../_parts/client'
import { Outcome, one, Page, type Query } from '../../_parts/frame'
import { UrlPanel } from '../../_parts/overlay'
import { publishClassAction, saveClassAction } from './actions'
import { AddClassForm, type AddClassWords } from './add-class'
import { Facts } from './facts'
import { SegmentedField } from './fields'
import { SaveWhenChanged } from './participations/save'
import { WhoMaySubscribe, type WhoValue, type WhoWords } from './who'
import './fund.css'

export const dynamic = 'force-dynamic'

/**
 * BO-61 « Fiche fonds » (#572; D3 v152 `BO-61-fonds`, v145 `BO-61-part`): the fund's facts, a
 * class chosen by the address (`?part=A`) and what rules its journeys, the fund's documents and
 * classes beside. The middle office and the administrator change it (`fund.manage`), the only
 * ones to see it (screen inventory). « Ajouter une part » opens its panel (`?ajouter=1`).
 */
export default async function Page61({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const [fund, office] = await Promise.all([fundSheet(id), fundOffice(id)])
  if (fund === UNAVAILABLE || office === UNAVAILABLE) {
    return (
      <Page title={say('bo.fs.r.back')}>
        <p className="iv-note">{say('bo.fs.unavailable')}</p>
      </Page>
    )
  }
  // BO-61 is the middle office's and the administrator's (screen inventory): others, nothing.
  if (!fund || !opens(office, 'fund')) notFound()
  const may = office.may
  const page = `/fonds/${fund.id}`
  const classes = fund.shareClasses
  const asked = one(query.part)
  const cls = classes.find((c) => c.code === asked) ?? classes[0]
  const adding = may.fund && one(query.ajouter) === '1'
  const openOrders = cls ? await openOrdersOf(cls.id) : 0
  const roles = (w.me?.staffRoles ?? []) as string[]
  const runs = roles.includes('middle_office') || roles.includes('admin')
  return (
    <Page title={fund.name}>
      <Outcome query={query} w={w} />
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href="/fonds">
          <Icon name="chevron-left" />
          {say('bo.fs.back')}
        </Link>
        <div className="bo-actions">
          <Link className="iv-button iv-button--secondary" href={`${page}/rachats`}>
            {say('bo.fs.go.redemptions')}
          </Link>
          {may.nav && (
            <Link className="iv-button iv-button--secondary" href={`${page}/valeurs-liquidatives`}>
              {say('bo.fs.go.navs')}
            </Link>
          )}
          {may.fund && (
            <Link className="iv-button iv-button--secondary" href={`${page}/participations`}>
              {say('bo.fs.go.holdings')}
            </Link>
          )}
          {runs && (
            <Link
              className="iv-button iv-button--secondary"
              href={
                cls ? `/operations/centralisation?part=${cls.id}` : '/operations/centralisation'
              }
            >
              {say('bo.fs.go.centralisation')}
            </Link>
          )}
        </div>
      </div>
      <Facts fund={fund} w={w} />
      <div className="bo-head">
        {classes.length > 0 && cls ? (
          <ViewSwitch
            className="bo-segscroll"
            label={say('bo.fs.classPicker')}
            name="part"
            value={cls.code}
            options={classes.map((c) => ({
              value: c.code,
              label: say(
                c.status === 'draft'
                  ? 'bo.fs.classLabel.draft'
                  : classNeverOffered(c)
                    ? 'bo.fs.classLabel.never'
                    : 'bo.fs.classLabel',
                { code: c.code },
              ),
            }))}
          />
        ) : (
          <span />
        )}
        {may.fund && (
          <div className="bo-actions">
            <Link
              className="iv-button iv-button--secondary"
              href={`${page}?${new URLSearchParams({ ...(cls ? { part: cls.code } : {}), ajouter: '1' })}`}
              scroll={false}
              aria-expanded={adding}
              aria-controls={adding ? 'bo61-ajout' : undefined}
            >
              <Icon name="add" size="sm" />
              {say('bo.fs.addClass')}
            </Link>
          </div>
        )}
      </div>
      <PageColumns
        stay
        sideLabel={say('bo.fs.side')}
        main={
          cls ? (
            <ClassForm
              fund={fund}
              cls={cls}
              office={office}
              may={may.fund}
              openOrders={openOrders}
              w={w}
            />
          ) : null
        }
        side={<Side fund={fund} w={w} />}
      />
      {adding && (
        <UrlPanel
          close={cls ? `${page}?part=${encodeURIComponent(cls.code)}` : page}
          title={say('bo.fs.add.title')}
          sub={say('bo.fs.add.sub', {
            fund: fund.name,
            codes: classes.map((c) => c.code).join(', '),
          })}
          form="bo61-ajout"
          wide
          submit={say('bo.fs.add.submit')}
          // D3 v145 `BO-61-part`: « Créer la part en brouillon » waits for the KID, the name, the
          // nominal value and the divisibility, the fields the KID never holds.
          needs={['kidDocumentId', 'code', 'nominal', 'decimals']}
          locale={locale}
        >
          <AddClass fund={fund} w={w} />
        </UrlPanel>
      )}
    </Page>
  )
}

/** « Au millième », « Parts entières », or another count of decimals. */
const decimalsChoice = (n: number) => (n === 3 ? '3' : n === 0 ? '0' : 'other')

/**
 * « Part A : ce qui règle les parcours »: the class's fields, then the fund's terms, posted
 * together; only what changed is sent. A draft class adds « Publier la part ».
 */
function ClassForm({
  fund,
  cls,
  office,
  may,
  openOrders,
  w,
}: {
  fund: Sheet
  cls: SheetClass
  office: Office | null
  may: boolean
  /** The class's orders in progress, which line 2 blocks without the pure registered form. */
  openOrders: number
  w: Words
}) {
  const { say, locale } = w
  const shut = !may
  const rule = fund.dealingCalendar?.rule ?? null
  const calendar = rule
    ? say('bo.fs.calendar.rule', {
        weekday: weekdayName(rule.weekday, locale),
        time: clockOf(rule.time, locale),
      })
    : ''
  const count = office?.declarationCount ?? 0
  const draft = cls.status === 'draft'
  return (
    <form
      id="bo61-form"
      className="iv-box"
      aria-labelledby="bo61-part"
      action={saveClassAction}
      key={cls.id}
    >
      <input type="hidden" name="fund" value={fund.id} />
      <input type="hidden" name="class" value={cls.id} />
      <input type="hidden" name="code" value={cls.code} />
      <input type="hidden" name="calendarWas" value={calendar} />
      <input type="hidden" name="taxWas" value={office?.taxOption ?? ''} />
      <input type="hidden" name="was" value={JSON.stringify(asRead(fund, cls))} />
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo61-part">
          {say('bo.fs.who.class', { code: cls.code })}
          {classNeverOffered(cls) && (
            <>
              {' '}
              <Badge>{say('bo.fs.who.never')}</Badge>
            </>
          )}
        </h2>
        {cls.isin && <span className="iv-muted">{cls.isin}</span>}
        {draft && <Badge>{say('bo.fs.draft')}</Badge>}
      </div>
      <section className="bo-formsec" aria-labelledby="bo61-qui">
        <h3 id="bo61-qui">{say('bo.fs.who.title')}</h3>
        <WhoMaySubscribe
          words={whoWords(w, fund, { code: cls.code, openOrders })}
          value={whoValue(cls, locale)}
          openOrders={`/souscriptions?${new URLSearchParams({ fonds: fund.id, part: cls.id })}`}
          notes={cls.eligibilityNotes ?? {}}
          documents={whoDocuments(fund, w)}
          disabled={shut}
          locale={locale}
        />
      </section>
      <section className="bo-formsec" aria-labelledby="bo61-parc">
        <h3 id="bo61-parc">{say('bo.fs.who.journeys')}</h3>
        <div className="bo-cols bo-cols--2">
          <div className="bo-stack">
            <TextField
              className="bo-fill"
              label={say('bo.fs.field.feeCap')}
              name="feeCap"
              inputMode="decimal"
              suffix="%"
              defaultValue={percentField(cls.entryFeeCapBp, locale)}
              disabled={shut}
              locale={locale}
            />
            <TextField
              className="bo-fill"
              label={say('bo.fs.field.feeDirect')}
              name="feeDirect"
              inputMode="decimal"
              suffix="%"
              defaultValue={percentField(cls.entryFeeDirectBp, locale)}
              disabled={shut}
              locale={locale}
            />
            <Select
              className="bo-fill"
              label={say('bo.fs.field.decimals')}
              name="decimals"
              help={say('bo.fs.decimals.help')}
              defaultValue={decimalsChoice(cls.unitDecimals)}
              options={['3', '0', 'other'].map((d) => ({
                value: d,
                label: say(`bo.fs.decimals.${d}`),
                // Another count is shown when the class holds one; choosing one has no field
                // drawn yet to type it in (#581).
                ...(d === 'other' && decimalsChoice(cls.unitDecimals) !== 'other'
                  ? { disabled: true, reason: say('bo.fs.decimals.otherReason') }
                  : {}),
              }))}
              disabled={shut}
              locale={locale}
            />
            <ChoiceGroup legend={say('bo.fs.field.channels')}>
              {(['advised', 'direct'] as const).map((c) => (
                <Check
                  key={c}
                  name="channel"
                  value={c}
                  label={say(`bo.fs.channel.${c}`)}
                  defaultChecked={cls.channels.includes(c)}
                  disabled={shut}
                />
              ))}
            </ChoiceGroup>
            <SegmentedField
              name="fundType"
              legend={say('bo.fs.field.liquidity')}
              value={fund.fundType}
              options={(['closed_ended', 'evergreen'] as const).map((v) => ({
                value: v,
                label: say(`bo.fs.liquidity.${v}`),
              }))}
              disabled={shut}
            />
            <SegmentedField
              name="isEltif"
              legend={say('bo.fs.field.regime')}
              value={String(fund.isEltif)}
              options={[
                { value: 'true', label: say('bo.fs.regime.eltif') },
                { value: 'false', label: say('bo.fs.regime.other') },
              ]}
              disabled={shut}
            />
          </div>
          <div className="bo-stack">
            <TextField
              className="bo-fill"
              label={say('bo.fs.field.lockUp')}
              name="lockUp"
              placeholder={say('bo.fs.unpublished')}
              defaultValue={
                fund.lockUpYears === null
                  ? // A lock-up in years is a closed-ended fund's fact; an evergreen fund's is the
                    // end of its lock-up period, on « Rachats ». Neither is a value invented.
                    fund.fundType === 'evergreen'
                    ? say('bo.fs.lockUp.none')
                    : ''
                  : fund.lockUpYears === 1
                    ? say('bo.fs.lockUp.year')
                    : say('bo.fs.lockUp.years', { n: String(fund.lockUpYears) })
              }
              disabled={shut}
              locale={locale}
            />
            <TextField
              className="bo-fill"
              label={say('bo.fs.field.calendar')}
              name="calendar"
              defaultValue={calendar}
              disabled={shut}
              locale={locale}
            />
            <TextField
              className="bo-fill"
              label={say('bo.fs.field.delivery')}
              name="delivery"
              inputMode="numeric"
              suffix={say('bo.fs.delivery.unit')}
              defaultValue={cls.deliveryDays === null ? '' : String(cls.deliveryDays)}
              disabled={shut}
              locale={locale}
            />
            <TextField
              className="bo-fill"
              label={say('bo.fs.field.withdrawal')}
              name="withdrawal"
              help={say('bo.fs.withdrawal.help')}
              placeholder={say('bo.fs.unpublished')}
              defaultValue={
                fund.withdrawalPeriodDays === null
                  ? // The two weeks are the ELTIF regime's (core's seed holds none for another fund).
                    fund.isEltif
                    ? ''
                    : say('bo.fs.withdrawal.none')
                  : say('bo.fs.withdrawal.days', { n: String(fund.withdrawalPeriodDays) })
              }
              disabled={shut}
              locale={locale}
            />
            <Select
              className="bo-fill"
              label={say('bo.fs.field.tax')}
              name="tax"
              {...(office?.taxOption
                ? { defaultValue: office.taxOption }
                : { placeholder: say('bo.fs.unpublished') })}
              options={(['proposed', 'not_proposed'] as const).map((t) => ({
                value: t,
                label: say(`bo.fs.tax.${t}`),
              }))}
              disabled={shut}
              locale={locale}
            />
            <ChoiceGroup legend={say('bo.fs.field.payment')}>
              <Check
                name="payment"
                value="direct_debit"
                label={say('bo.fs.payment.direct_debit')}
                description={say('bo.fs.payment.direct_debit.help')}
                defaultChecked={cls.paymentMethods.includes('direct_debit')}
                disabled={shut}
              />
              <Check
                name="payment"
                value="transfer"
                label={say('bo.fs.payment.transfer')}
                defaultChecked={cls.paymentMethods.includes('transfer')}
                disabled={shut}
              />
            </ChoiceGroup>
            <KeyValue
              stacked
              items={[
                {
                  label: say('bo.fs.declarations'),
                  value:
                    count === 0
                      ? say('bo.fs.declarations.none')
                      : count === 1
                        ? say('bo.fs.declarations.one')
                        : say('bo.fs.declarations.count', { n: String(count) }),
                },
              ]}
            />
          </div>
        </div>
      </section>
      {may && (
        <div className="iv-box__foot">
          <SaveWhenChanged form="bo61-form" label={say('bo.fs.save')} />
          {draft && (
            // Off with why before the click, as BO-84 « Approuver » (#897, proposed on #899, 9).
            <button
              type="submit"
              className="iv-button iv-button--secondary"
              formAction={publishClassAction}
              disabled={!!cls.publishGate}
              aria-describedby={cls.publishGate ? 'bo61-publish-why' : undefined}
            >
              {say('bo.fs.publish')}
            </button>
          )}
          {draft && cls.publishGate && (
            <p className="iv-field__help" id="bo61-publish-why">
              {say(`bo.fs.publish.why.${cls.publishGate}`)}
            </p>
          )}
          <p className="iv-note bo61-note">
            <Icon name="info" />
            <span>{say(draft ? 'bo.fs.publish.note' : 'bo.fs.save.note')}</span>
          </p>
        </div>
      )}
    </form>
  )
}

/**
 * A class's line in « Parts » (D3 v163): « Équipe de gestion, jamais proposée », the insurers'
 * « Assurance vie, hors de la démonstration », or its minimum with what it applies to.
 */
function classLine(c: SheetClass, w: Words) {
  const { say } = w
  if (!neverOffered(c.subscriberKinds) && withoutPureRegistered(c.holdingRoutes))
    return say('bo.fs.classes.noPureRegistered')
  if (neverOffered(c.subscriberKinds))
    return say(
      c.subscriberKinds.includes('management_team')
        ? 'bo.fs.classes.never'
        : 'bo.fs.classes.neverOffered',
    )
  if (insurersOnly(c.subscriberKinds)) return say('bo.fs.elig.insurers')
  if (c.minimumUnits !== null)
    return say('bo.fs.classes.minimum.units', {
      units: new Intl.NumberFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR').format(c.minimumUnits),
    })
  if (c.minimumAmount === null) return null
  const amount = w.money(c.minimumAmount, c.currency, 0)
  const waived = (c.conditionsWaivedFor ?? []).includes('aif')
  const max = c.maximumAmount ?? null
  if (max !== null || waived || c.noDistributionFee) {
    // D3 v186 BO-61 state 4: the maximum follows the minimum, then the waiver, then the fee.
    const basis =
      c.minimumBasis === 'initial' || c.minimumBasis === 'cumulated' ? `.${c.minimumBasis}` : ''
    const head =
      max !== null
        ? say(`bo.fs.classes.range${basis}`, {
            minimum: amount,
            maximum: w.money(max, c.currency, 0),
          })
        : say(`bo.fs.classes.least${basis}`, { minimum: amount })
    return [
      head,
      waived ? say('bo.fs.classes.waivedAif') : '',
      c.noDistributionFee ? say('bo.fs.classes.noFee') : '',
      c.noDistributionFee && c.retrocessionKind === 'none'
        ? say('bo.fs.classes.noRetrocession')
        : '',
    ].join('')
  }
  return c.minimumBasis === 'initial' || c.minimumBasis === 'cumulated'
    ? say(`bo.fs.classes.minimum.${c.minimumBasis}`, { amount })
    : say('bo.fs.classes.minimum', { amount })
}

/** « Qui peut souscrire »'s texts, the fund's rule among them (D3 v163). */
function whoWords(w: Words, fund: Sheet, cls?: { code: string; openOrders: number }): WhoWords {
  const { say } = w
  const of = <K extends string>(keys: readonly K[], prefix: string) =>
    Object.fromEntries(keys.map((k) => [k, say(`${prefix}.${k}`)])) as Record<K, string>
  const access = fund.investorAccess
  return {
    access: say('bo.fs.who.access'),
    accessValue: say(access ? `bo.fs.who.access.${access}` : 'bo.fs.who.access.none'),
    // Unread, « Non publiée » in grey and why (D3 v165 `BO-61-eligibilite-etats`, state 8).
    accessNote: access
      ? say('bo.fs.who.access.note', { form: fund.legalForm })
      : say('bo.fs.who.access.unread'),
    accessUnread: !access,
    kinds: say('bo.fs.who.kinds'),
    kindLabels: of(SUBSCRIBER_KINDS, 'bo.fs.who.kind'),
    never: { title: say('bo.fs.who.never'), text: say('bo.fs.who.never.text') },
    routesNever: {
      title: say('bo.fs.who.routes.never'),
      text: !cls
        ? say('bo.fs.who.routes.never.text.new')
        : say(
            cls.openOrders === 0
              ? 'bo.fs.who.routes.never.text'
              : cls.openOrders === 1
                ? 'bo.fs.who.routes.never.orders.one'
                : 'bo.fs.who.routes.never.orders',
            { code: cls.code, n: cls.openOrders },
          ),
      link:
        cls && cls.openOrders > 0
          ? say(
              cls.openOrders === 1
                ? 'bo.fs.who.routes.never.link.one'
                : 'bo.fs.who.routes.never.link',
              { n: cls.openOrders },
            )
          : undefined,
    },
    professional: say('bo.fs.who.professional'),
    professionalSmall: say('bo.fs.who.professional.small'),
    professionalHelp: say('bo.fs.who.professional.help'),
    minimumIn: say('bo.fs.who.minimumIn'),
    inAmount: say('bo.fs.who.inAmount'),
    inUnits: say('bo.fs.who.inUnits'),
    minimum: say('bo.fs.who.minimum'),
    minimumPlaceholder: say('bo.fs.who.minimum.placeholder'),
    unitsSuffix: say('bo.fs.who.minimum.units'),
    minimumHelp: say('bo.fs.who.minimum.help'),
    minimumUnitsHelp: say('bo.fs.who.minimum.unitsHelp'),
    minimumNone: say('bo.fs.who.minimum.none'),
    basis: say('bo.fs.who.basis'),
    basisChoose: say('bo.fs.who.basis.choose'),
    basisLabels: of(MINIMUM_BASES, 'bo.fs.who.basis'),
    basisHelp: {
      initial: say('bo.fs.who.basis.initial.help'),
      cumulated: say('bo.fs.who.basis.cumulated.help'),
    },
    maximum: say('bo.fs.who.maximum'),
    maximumNone: say('bo.fs.who.maximum.none'),
    maximumHelp: say('bo.fs.who.maximum.help'),
    waiver: say('bo.fs.who.waiver'),
    waiverAif: say('bo.fs.who.waiver.aif'),
    waiverAifSmall: say('bo.fs.who.waiver.aif.small'),
    waiverHelp: say('bo.fs.who.waiver.help'),
    noFee: say('bo.fs.who.nofee'),
    noFeeHelp: say('bo.fs.who.nofee.help'),
    retrocession: say('bo.fs.who.retrocession'),
    retrocessionLabels: of(RETROCESSION_KINDS, 'bo.fs.who.retrocession'),
    routes: say('bo.fs.who.routes'),
    routesLifeInsurance: say('bo.fs.who.routes.lifeInsurance'),
    routeLabels: of(HOLDING_ROUTES, 'bo.fs.who.route'),
    document: say('bo.fs.who.document'),
    documentChoose: say('bo.fs.who.document.choose'),
    article: say('bo.fs.who.article'),
    articlePlaceholder: say('bo.fs.who.article.placeholder'),
    add: {
      kinds: say('bo.fs.who.kinds.add'),
      retrocession: say('bo.fs.who.retrocession.add'),
      article: say('bo.fs.who.article.add'),
    },
  }
}

/** « Source : document »: the fund's rules and KIDs, as « Documents du fonds » names them. */
function whoDocuments(fund: Sheet, w: Words) {
  const { say, locale } = w
  const codeOf = (id: string | null) => fund.shareClasses.find((c) => c.id === id)?.code
  return fund.documents
    .filter((d) => d.category === 'regulation' || d.category === 'kid')
    .map((d) => {
      const code = d.category === 'kid' ? codeOf(d.shareClassId) : undefined
      const day = d.publishedAt ? dayOf(d.publishedAt, locale) : null
      const label =
        d.category === 'regulation'
          ? day
            ? say('bo.fs.who.document.regulation', { date: day })
            : d.title
          : code
            ? `${say('bo.fs.docs.kid', { code })}${day ? `, ${day}` : ''}`
            : d.title
      return { value: d.id, label }
    })
}

/** The class's « Qui peut souscrire » as the fields write it. */
function whoValue(cls: SheetClass, locale: 'fr' | 'en'): WhoValue {
  const inUnits = cls.minimumUnits !== null
  return {
    kinds: cls.subscriberKinds,
    professionalOnly: cls.professionalOnly,
    minimum: inUnits ? String(cls.minimumUnits) : eurosField(cls.minimumAmount, locale),
    inUnits,
    basis: cls.minimumBasis,
    maximum: eurosField(cls.maximumAmount ?? null, locale),
    waiveAif: (cls.conditionsWaivedFor ?? []).includes('aif'),
    noDistributionFee: cls.noDistributionFee ?? false,
    retrocession: cls.retrocessionKind,
    routes: cls.holdingRoutes,
    documentId: cls.eligibilityDocumentId,
    article: cls.eligibilitySource,
  }
}

/** « 20/10/2026 »: the day a document was published. */
const dayOf = (at: string, locale: 'fr' | 'en') =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(at))

/** « 02/2026 »: the month a document was published. */
const monthOf = (at: string, locale: 'fr' | 'en') =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(at))

/** The side column: « Documents du fonds », « Parts », and where the values come from. */
function Side({ fund, w }: { fund: Sheet; w: Words }) {
  const { say, locale } = w
  const docs = fund.documents.filter((d) => d.category === 'kid' || d.category === 'regulation')
  const codeOf = (id: string | null) => fund.shareClasses.find((c) => c.id === id)?.code
  return (
    <>
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.fs.docs')}</h2>
        </div>
        {docs.length === 0 ? (
          <p className="iv-muted">{say('bo.fs.docs.none')}</p>
        ) : (
          <KeyValue
            stacked
            items={docs.map((d) => {
              const code = d.category === 'kid' ? codeOf(d.shareClassId) : undefined
              return {
                key: d.id,
                label: code
                  ? say('bo.fs.docs.kid', { code })
                  : d.category === 'regulation'
                    ? say('bo.fs.docs.regulation')
                    : say(`inv.doc.cat.${d.category}`) || d.title,
                value: (
                  <a
                    aria-haspopup="dialog"
                    className="iv-link"
                    href={`/piece/${encodeURIComponent(d.id)}`}
                  >
                    {d.publishedAt ? monthOf(d.publishedAt, locale) : d.title}
                  </a>
                ),
              }
            })}
          />
        )}
      </div>
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.fs.classes')}</h2>
        </div>
        <KeyValue
          className="bo61-classes"
          items={fund.shareClasses.map((c) => ({
            key: c.id,
            label: c.code,
            value: [c.isin ?? say('bo.fs.unpublished'), classLine(c, w)].filter(Boolean).join('. '),
          }))}
        />
      </div>
      <p className="iv-note">
        <Icon name="info" />
        <span>{say('bo.fs.sources')}</span>
      </p>
    </>
  )
}

/**
 * « Ajouter une part » (D3 v145 `BO-61-part`, `BO-61-part-lue`): the KID first, read to fill
 * the fields (#584); the class is created a draft. The panel runs in the browser
 * (`AddClassForm`); its texts are said here.
 */
function AddClass({ fund, w }: { fund: Sheet; w: Words }) {
  const { say, locale } = w
  const words: AddClassWords = {
    kid: say('bo.fs.add.kid'),
    drop: say('bo.fs.add.kid.drop'),
    over: say('bo.fs.add.kid.over'),
    hint: say('bo.fs.add.kid.hint'),
    meta: {
      one: say('bo.fs.add.kid.meta.one'),
      many: say('bo.fs.add.kid.meta.many'),
      none: say('bo.fs.add.kid.meta.none'),
    },
    replace: say('bo.fs.add.kid.replace'),
    view: say('bo.fs.add.kid.view'),
    filing: say('bo.fs.add.kid.filing'),
    failed: say('bo.fs.add.kid.failed'),
    cap: say('bo.fs.add.kid.cap'),
    content: say('bo.fs.add.kid.content'),
    read: {
      title: { one: say('bo.fs.add.read.title.one'), many: say('bo.fs.add.read.title.many') },
      text: { one: say('bo.fs.add.read.text.one'), many: say('bo.fs.add.read.text') },
      src: say('bo.fs.add.read.src'),
    },
    readCode: say('bo.fs.add.read.code'),
    names: Object.fromEntries(
      [
        'code',
        'isin',
        'currency',
        'kinds',
        'professional',
        'minimum',
        'feeCap',
        'nominal',
        'basis',
        'routes',
        'retrocession',
        'source',
        'decimals',
        'channels',
      ].map((f) => [f, say(`bo.fs.add.read.name.${f}`)]),
    ) as AddClassWords['names'],
    readOn: say('bo.fs.add.read.on'),
    readKindsOn: say('bo.fs.add.read.kindsOn'),
    readAbsent: say('bo.fs.add.read.absent'),
    readSource: say('bo.fs.add.read.source'),
    readOnNoPage: say('bo.fs.add.read.onNoPage'),
    isinKey: say('bo.fs.add.read.isinKey'),
    notRead: say('bo.fs.add.read.notRead'),
    nominalMissing: say('bo.fs.add.read.nominal'),
    decimalsMissing: say('bo.fs.add.read.decimals'),
    empty: { title: say('bo.enter.read.empty'), text: say('bo.enter.read.empty.text') },
    unavailable: {
      title: say('bo.enter.read.unavailable'),
      text: say('bo.enter.read.unavailable.text'),
    },
    readCap: say('bo.fs.add.read.cap'),
    readCapTitle: say('bo.error.daily_cap.readings'),
    identity: say('bo.fs.add.identity'),
    name: say('bo.fs.add.name'),
    namePlaceholder: say('bo.fs.add.name.placeholder'),
    nameHelp: say('bo.fs.add.name.help'),
    isin: say('bo.fs.add.isin'),
    isinPlaceholder: say('bo.fs.add.isin.placeholder'),
    isinHelp: say('bo.fs.add.isin.help'),
    currency: say('bo.fs.add.currency'),
    currencies: [{ value: 'EUR', label: say('bo.fs.add.currency.EUR') }],
    nominal: say('bo.fs.add.nominal'),
    whoTitle: say('bo.fs.add.who'),
    who: whoWords(w, fund),
    documents: whoDocuments(fund, w),
    journeys: say('bo.fs.add.journeys'),
    feeCap: say('bo.fs.field.feeCap'),
    decimals: say('bo.fs.field.decimals'),
    decimalsChoose: say('bo.fs.add.decimals.choose'),
    decimalsHelp: say('bo.fs.add.decimals.help'),
    decimalsOptions: ['0', '3'].map((d) => ({ value: d, label: say(`bo.fs.decimals.${d}`) })),
    channels: say('bo.fs.field.channels'),
    advised: say('bo.fs.channel.advised'),
    direct: say('bo.fs.channel.direct'),
    note: say('bo.fs.add.note'),
  }
  return <AddClassForm fundId={fund.id} words={words} locale={locale} />
}

/**
 * The class's orders in progress that line 2 of their check blocks, from the back office's list
 * (BO-20's « En cours »): an institutional order has no such check (BO-23's).
 */
async function openOrdersOf(classId: string) {
  const all = await allSubscriptions()
  return (all ?? []).filter(
    (s) => s.shareClassId === classId && s.channel !== 'institutional' && !ENDED.includes(s.status),
  ).length
}
