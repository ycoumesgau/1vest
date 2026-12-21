import { PageHead } from '@1vest/portal/client'
import {
  AdviserCard,
  Badge,
  BarChart,
  Button,
  ButtonLink,
  DataTable,
  DocumentRow,
  EmptyState,
  FeeTable,
  KeyFacts,
  KeyValue,
  List,
  Note,
  PageColumns,
  PageHero,
  RiskIndicator,
  StatusBanner,
  VideoBlock,
} from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { IntroductionButton } from '@/components/adviser'
import { FundHistory, type HistoryPeriod, StartButton } from '@/components/fund-page'
import { Term } from '@/components/lexicon'
import { cardOf } from '@/lib/catalogue'
import { api, holderId, starter } from '@/lib/core'
import { typeOf } from '@/lib/documents'
import { draftOn } from '@/lib/drafts'
import { refusedOf } from '@/lib/file-refused'
import {
  accessOf,
  type ClassRow,
  classRowsOf,
  closedEssentialsOf,
  closedRowsOf,
  closedYearOf,
  docLinesOf,
  essentialsOf,
  type Fact,
  type FeeRow,
  feeNoteOf,
  feeRowsOf,
  firstClass,
  headLineOf,
  historyOf,
  keyFactsOf,
  keyRowsOf,
  local,
  maximumReached,
  nextDealing,
  type Period,
  pointsOf,
  reservedFactsOf,
  reservedLine,
  simulatedNoteOf,
  videoOf,
  weightOf,
} from '@/lib/fund-page'
import { navCents, navText } from '@/lib/positions'
import { sayer, type Texts } from '@/lib/text'
import { askIntroduction } from '../../../profil/conseiller/actions'
import { startInstitutional, startSubscription } from './actions'

const PERIODS: Period[] = ['1y', '3y', 'all']

/**
 * INV-31 « Fiche fonds » (D1 `Fonds`, `MFonds`, `FondsDefile`): a fund the session may
 * subscribe, with its lead, four essentials, strategy, key information, the classes open to it,
 * their fees, documents, risks, the unit value through time, examples of companies and sectors,
 * and the box « Souscrire à ce fonds » that stays in view (under the essentials on a phone). A
 * fund it cannot start alone says why at the top, in read only: through an adviser only
 * (`FondsConseiller`, `FondsConseillerDirect`), its period ended (`FondsFerme`), or reserved to
 * professional investors (`FondsReserve`). Only what `core` publishes is shown. A fund `core`
 * does not show the session is a 404.
 */
export default async function FundPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const x = await sayer()
  const holder = await holderId()
  const [fund, owner, file, subs] = await Promise.all([
    api.fund(id),
    holder ? api.holder(holder) : null,
    holder ? api.file(holder) : null,
    api.subscriptions(),
  ])
  if (!fund) notFound()
  const start = await starter(owner?.type)
  // Her own draft on this fund, the newest (D1 v236 `FondsBrouillonExistant`): said above
  // « Souscrire », which still opens a new one.
  const draft = draftOn(subs, fund.id, holder)
  const adviser = owner?.referent?.name
  const firm = owner?.adviserFirm?.name
  const city = owner?.adviserFirm?.city
  const female = owner?.person?.civility === 'Mme'
  // A restricted file (D1 v229 `FondsRestreinte`): the sheet stays readable, its box does not
  // subscribe until the update is sent.
  const restricted = file?.status === 'restricted'
  // A file 1vest refused (D1 suite v23 `FondsRefuse`, #1009): « Souscrire » and a draft's
  // « Reprendre » give way to the decision and who explains it; `core` refuses the order (409).
  const refused = refusedOf(file, owner, x)
  const dueBy = file?.update?.answerBy ?? file?.update?.since ?? null
  const card = cardOf(fund, x, Boolean(adviser))
  const access = accessOf(fund)
  const cls = firstClass(fund)
  const strategy = local(fund.texts?.strategy, x) || (x.l === 'fr' ? (fund.strategy ?? '') : '')
  const lead = local(fund.texts?.lead, x)
  // The fund's video behind our poster (D1 `Fonds`, `FondsFerme`): none without one.
  const shown = videoOf(fund)
  const video = shown && (
    <VideoBlock title={fund.name} demo locale={x.l} className="inv-fp-video" {...shown} />
  )

  const head = (
    <div className="iv-hstack inv-pos-line">
      <span className="iv-t-subhead iv-muted">{headLineOf(fund, x)}</span>
      <Badge tone={card.badge.tone}>{card.badge.label}</Badge>
    </div>
  )

  const strategySection = strategy && (
    <section className="inv-stack inv-gap8" aria-labelledby="h-strat">
      <h2 className="iv-t-title-3" id="h-strat">
        {x.say('inv.fp.strategy')}
      </h2>
      <p className="iv-t-body">{strategy}</p>
      <p className="iv-t-caption iv-muted">{x.say('inv.risk')}</p>
    </section>
  )

  const docs = docLinesOf(fund, x)
  const docsSection = docs.length > 0 && (
    <section className="inv-stack inv-gap12" aria-labelledby="h-docs">
      <h2 className="iv-t-title-3" id="h-docs">
        {x.say('inv.fp.docs')}
      </h2>
      <List className="inv-fp-docs">
        {docs.map((doc) => (
          <DocumentRow
            key={doc.id}
            title={doc.title}
            type={typeOf(fund.documents?.find((d) => d.id === doc.id) ?? { mimeType: '' })}
            meta={doc.meta}
            href={`/documents/${doc.id}?depuis=${encodeURIComponent(`/souscrire/fonds/${id}`)}`}
            linkAs={NextLink}
            locale={x.l}
          />
        ))}
      </List>
    </section>
  )

  const risks = (scale: boolean) => (
    <section className="iv-box inv-stack inv-gap16" aria-labelledby="h-risques">
      <h2 className="iv-t-headline" id="h-risques">
        {x.say('inv.fp.risks')}
      </h2>
      {scale && fund.riskIndicator != null && (
        <RiskIndicator level={fund.riskIndicator} locale={x.l} />
      )}
      <p className="iv-t-subhead">
        <b>{x.say('inv.fp.risk.capital.title')}</b> {x.say('inv.fp.risk.capital')}
      </p>
      <p className="iv-t-subhead">
        <b>{x.say('inv.fp.risk.liquidity.title')}</b> {x.say('inv.fp.risk.liquidity')}
      </p>
    </section>
  )

  const history = cls?.navHistory ?? []
  const curve = historyOf(cls)
  const historyBlock = (named: boolean) =>
    cls && curve.kind === 'curve' ? (
      <FundHistory
        title={named ? x.say('inv.fp.history.part', { code: cls.code }) : x.say('inv.fp.history')}
        note={x.say('inv.fp.nav.note', { code: cls.code })}
        periods={periodsOf(history, cls.currency, x)}
        first="3y"
        currency={cls.currency}
        asOf={
          cls.nav
            ? x.say('inv.pos.nav.asof', {
                value: navText(cls.nav, cls.currency, x),
                date: x.day(cls.nav.date),
              })
            : ''
        }
        locale={x.l}
      />
    ) : cls && curve.kind === 'one' ? (
      // One value published (D1 v204): that value, its date, and the curve to come with the next.
      <section className="inv-stack inv-gap12" aria-labelledby="h-hist">
        <h2 className="iv-t-title-3" id="h-hist">
          {named ? x.say('inv.fp.history.part', { code: cls.code }) : x.say('inv.fp.history')}
        </h2>
        <KeyFacts
          facts={[
            {
              label: x.say('inv.fp.nav.part', { code: cls.code }),
              value: navText(curve.nav, cls.currency, x),
            },
          ]}
        />
        <p className="iv-t-caption iv-muted inv-flat">
          {x.say('inv.fp.nav.one.date', { date: x.day(curve.nav.date) })}
        </p>
        <Note>{x.say('inv.fp.nav.one')}</Note>
      </section>
    ) : (
      <section className="inv-stack inv-gap12" aria-labelledby="h-hist">
        <h2 className="iv-t-title-3" id="h-hist">
          {x.say('inv.fp.history')}
        </h2>
        <EmptyState box icon="clock" title={x.say('inv.fp.history.none')} headingLevel="h3">
          {x.say('inv.fp.history.none.body')}
        </EmptyState>
      </section>
    )

  const adviserCard = adviser && firm && (
    <AdviserCard
      name={adviser}
      title={city ? x.say('inv.adviser.title.city', { city }) : x.say('inv.adviser.title')}
      firm={firm}
      color={
        firm === owner?.adviserFirm?.name ? (owner?.adviserFirm?.color ?? undefined) : undefined
      }
      actions={
        // « Écrire », as on INV-102; « Appeler » waits for an adviser's number (#176).
        owner?.referent?.email ? (
          <ButtonLink
            href={`mailto:${owner.referent.email}`}
            variant="secondary"
            size="sm"
            icon="mail"
          >
            {x.say('inv.adv.write')}
          </ButtonLink>
        ) : undefined
      }
      locale={x.l}
    />
  )

  const feeTable = (fees: FeeRow[]) =>
    cls &&
    fees.length > 0 && (
      <FeeTable
        id="cap-frais"
        caption={x.say('inv.fp.fees', { code: cls.code })}
        note={feeNoteOf(fund, cls, x)}
        fees={fees}
        footnote={x.say('inv.fp.fees.foot')}
        locale={x.l}
      />
    )

  const holdings = fund.holdings
  const examplesSection = holdings && holdings.items.length > 0 && (
    <section className="inv-stack inv-gap12" aria-labelledby="h-ex">
      <h2 className="iv-t-title-3" id="h-ex">
        {x.say('inv.fp.examples')}
      </h2>
      <ul className="iv-list">
        {holdings.items.map((item) => (
          <li key={item.name}>
            <div className="iv-listitem">
              <span className="iv-listitem__text">
                <span className="iv-listitem__title">{item.name}</span>
                <span className="iv-listitem__meta">
                  {[local(item.sector, x), local(item.country, x)].filter(Boolean).join(' · ')}
                </span>
                <span className="iv-t-subhead">{local(item.activity, x)}</span>
              </span>
            </div>
          </li>
        ))}
      </ul>
      <p className="iv-t-caption iv-muted">
        {x.say('inv.fp.examples.source', { date: x.day(holdings.asOf) })}
      </p>
      <p className="iv-t-caption iv-muted">{x.say('inv.fp.examples.r6')}</p>
    </section>
  )
  const sectors = fund.sectors
  const sectorsChart = sectors && sectors.items.length > 0 && (
    <BarChart
      id="fp-sectors"
      title={x.say('inv.fp.sectors')}
      note={x.say('inv.fp.sectors.note')}
      bars={sectors.items.map((item) => ({
        label: item.label[x.l],
        value: item.weightBp,
        display: weightOf(item.weightBp, x),
      }))}
      labelHeader={x.say('inv.fp.sectors.col.label')}
      valueHeader={x.say('inv.fp.sectors.col.value')}
      asOf={x.say('inv.fp.sectors.asof', { date: x.day(sectors.asOf) })}
      single
      locale={x.l}
    />
  )

  const simulated = simulatedNoteOf(fund, x)
  // One `inv-page` child of the shell's body (an auto-fit grid): the hero and the columns never
  // fall into its 260 px tracks (structure test `hero-pages`).
  const page = (main: ReactNode, side: ReactNode) => (
    <div className="inv-page">
      <PageHead
        title={fund.name}
        back={{ href: '/souscrire', label: x.say('inv.cat.subscribe') }}
      />
      {fund.assetClass && (
        // The class and status line stays under the hero, with its badge (as D2 v205's PAR-41).
        <PageHero
          className="inv-wide"
          ownsTitle
          title={fund.name}
          name={fund.name}
          assetClass={fund.assetClass}
          locale={x.l}
        />
      )}
      <PageColumns
        main={
          <>
            {main}
            {simulated && <Note>{simulated}</Note>}
          </>
        }
        side={side}
        sideWidth="300px"
        stay
      />
    </div>
  )

  // D1 `FondsFerme`, `FondsReserve`: the open funds are elsewhere, then the adviser.
  const otherFunds = (
    <>
      <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-autres">
        <h2 className="iv-t-headline" id="h-autres">
          {x.say('inv.fp.other')}
        </h2>
        <p className="iv-t-subhead iv-muted">{x.say('inv.fp.other.body')}</p>
        <ButtonLink href="/souscrire" variant="secondary" block as={NextLink}>
          {x.say('inv.fp.other.see')}
        </ButtonLink>
      </section>
      {adviserCard}
    </>
  )

  if (access === 'reserved') {
    // D1 `FondsReserve`: only what the register publishes; no figure, fee or document.
    const main = (
      <>
        {head}
        <StatusBanner icon="lock" wide title={x.say('inv.fp.reserved.title')} locale={x.l}>
          {x.say('inv.fp.reserved.body')}
        </StatusBanner>
        <section className="inv-stack inv-gap12" aria-labelledby="h-cles">
          <h2 className="iv-t-title-3" id="h-cles">
            {x.say('inv.fp.keys')}
          </h2>
          <div className="inv-fp-two">
            <KeyFacts facts={reservedFactsOf(fund, x).map((f) => factOf(f, x))} />
          </div>
        </section>
        <p className="iv-t-caption iv-muted">{x.say('inv.risk')}</p>
      </>
    )
    return page(main, otherFunds)
  }

  if (access === 'closed') {
    // D1 `FondsFerme`: read only, what is published; no order, so no minimum or liquidity.
    const year = closedYearOf(fund)
    const position =
      holder && (await api.positions(holder))?.positions.find((p) => p.fund.id === fund.id)
    const [before, after] = x.say('inv.fp.closed.held').split('{{link}}')
    const essentials = closedEssentialsOf(fund, x)
    const rows = closedRowsOf(fund, x)
    const main = (
      <>
        {head}
        <StatusBanner icon="clock" wide title={x.say('inv.fp.closed.title')} locale={x.l}>
          {year ? x.say('inv.fp.closed.since', { year }) : x.say('inv.fp.closed.now')}{' '}
          {x.say('inv.fp.closed.body')}
          {position && (
            <>
              {' '}
              {before}
              <NextLink className="iv-link" href={`/portefeuille/${position.id}`}>
                {x.say('inv.fp.closed.position')}
              </NextLink>
              {after}
            </>
          )}
        </StatusBanner>
        {video}
        {lead && <p className="iv-lead">{lead}</p>}
        {essentials.length > 0 && (
          <div className="inv-fp-two">
            <KeyFacts facts={essentials.map((f) => factOf(f, x))} />
          </div>
        )}
        {strategySection}
        {rows.length > 0 && (
          <section className="inv-stack inv-gap12" aria-labelledby="h-cles">
            <h2 className="iv-t-title-3" id="h-cles">
              {x.say('inv.fp.keys')}
            </h2>
            <KeyFacts facts={rows.map((f) => factOf(f, x))} rows />
          </section>
        )}
        {/* A closed fund's fees only as published, never the entry fee alone. */}
        {feeTable(cls?.fees?.length ? feeRowsOf(cls, x) : [])}
        {docsSection}
        {risks(true)}
        {history.length > 1 && historyBlock(true)}
        {examplesSection}
        {sectorsChart}
      </>
    )
    return page(main, otherFunds)
  }

  if (access === 'adviser') {
    // D1 `FondsConseiller` (an adviser of one's own) and `FondsConseillerDirect` (none yet).
    const facts = keyFactsOf(fund, x)
    const main = (
      <>
        {head}
        <StatusBanner icon="person" wide title={x.say('inv.fp.adviser.title')} locale={x.l}>
          {adviser
            ? x.say(female ? 'inv.fp.adviser.f' : 'inv.fp.adviser', { name: adviser })
            : x.say('inv.fp.adviser.direct')}
        </StatusBanner>
        {strategySection}
        {facts.length > 0 && (
          <section className="inv-stack inv-gap12" aria-labelledby="h-cles">
            <h2 className="iv-t-title-3" id="h-cles">
              {x.say('inv.fp.keys')}
            </h2>
            <KeyFacts facts={facts.map((f) => factOf(f, x))} />
          </section>
        )}
        {docsSection}
        {risks(false)}
        {historyBlock(false)}
      </>
    )
    // An advised client sees their adviser's card, or nothing when the firm is unknown. A direct
    // client gets the box and « Être mis en relation » (D1 v186 `FondsConseillerDirect`, v187
    // approved): a task for 1vest's sales team, with the fund she was looking at.
    const side = adviser ? (
      adviserCard
    ) : (
      <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-cgp">
        <h2 className="iv-t-headline" id="h-cgp">
          {x.say('inv.fp.cgp')}
        </h2>
        <p className="iv-t-subhead">
          <b>{x.say('inv.fp.cgp.have')}</b> {x.say('inv.fp.cgp.have.body')}
        </p>
        <p className="iv-t-subhead">
          <b>{x.say('inv.fp.cgp.not')}</b> {x.say('inv.fp.cgp.not.body')}
        </p>
        <IntroductionButton
          texts={{
            ask: x.say('inv.relation.ask'),
            sent: x.say('inv.relation.sent'),
            body: x.say('inv.relation.sent.body'),
            failed: x.say('inv.relation.failed'),
          }}
          ask={askIntroduction.bind(null, fund.id)}
          side
          locale={x.l}
        />
      </section>
    )
    return page(main, side)
  }

  const essentials = essentialsOf(fund, x)
  const rows = keyRowsOf(fund, x)
  const reserved = reservedLine(fund, x)
  const next = nextDealing(fund, x)

  // A class with a maximum on what is subscribed in all in the fund (D1 v278, #1272).
  const total = cls?.minimumBasis === 'cumulated' && cls.maximumAmount != null
  const full = cls ? maximumReached(cls, fund.subscribedInFund) : false
  // Drawn twice (D1 `MFonds`): under the essentials on a phone, in the column elsewhere.
  const subscribeBox = (where: 'wide' | 'narrow') =>
    cls && (
      <section
        className={`iv-box inv-stack inv-gap12 inv-${where}-only`}
        aria-labelledby={`h-sous-${where}`}
      >
        <h2
          className={where === 'narrow' ? 'iv-t-title-3' : 'iv-t-headline'}
          id={`h-sous-${where}`}
        >
          {x.say('inv.fp.box')}
        </h2>
        <KeyValue
          stacked
          items={[
            {
              label: x.say('inv.fp.box.part'),
              value: x.say('inv.order.class', { code: cls.code }),
            },
            ...(cls.minimumAmount != null
              ? [
                  {
                    label: x.say('inv.fp.box.min'),
                    value: total ? (
                      <>
                        {x.euros(cls.minimumAmount, cls.currency)}
                        <span className="iv-mark">{x.say('inv.fp.box.total')}</span>
                      </>
                    ) : (
                      x.euros(cls.minimumAmount, cls.currency)
                    ),
                  },
                ]
              : []),
            // D1 v278 `MinimumBaseEtats`: the maximum only for a class that has one (#1272).
            ...(total && cls.maximumAmount != null
              ? [
                  {
                    label: x.say('inv.fp.box.max'),
                    value: (
                      <>
                        {x.euros(cls.maximumAmount, cls.currency)}
                        <span className="iv-mark">
                          {x.say(full ? 'inv.fp.box.max.reached' : 'inv.fp.box.max.total')}
                        </span>
                      </>
                    ),
                  },
                ]
              : []),
            ...(next && !restricted && !refused
              ? [{ label: x.say('inv.fp.box.next'), value: next }]
              : []),
          ]}
        />
        {refused ? (
          <StatusBanner
            tone="error"
            icon="info"
            role="status"
            title={refused.title}
            actions={
              // Full width on a phone (D1 suite v23 `MFondsRefuse`).
              <>
                <ButtonLink
                  variant="secondary"
                  size="sm"
                  block={where === 'narrow'}
                  href={refused.act.href}
                  as={NextLink}
                >
                  {refused.act.label}
                </ButtonLink>
                {/* D1 suite v66 3 b `FondsRefuse` (#1258): tertiary, beside « Voir mon dossier ». */}
                {refused.write && (
                  <ButtonLink
                    variant="tertiary"
                    size="sm"
                    block={where === 'narrow'}
                    href={refused.write.href}
                    as={NextLink}
                  >
                    {refused.write.label}
                  </ButtonLink>
                )}
              </>
            }
            locale={x.l}
          >
            {refused.fund}
          </StatusBanner>
        ) : restricted ? (
          <>
            <StatusBanner tone="warning" title={x.say('inv.fp.restricted.title')} locale={x.l}>
              {x.say('inv.fp.restricted.body', { date: dueBy ? x.day(dueBy) : '' })}
            </StatusBanner>
            <ButtonLink href="/profil/dossier/mise-a-jour" block as={NextLink}>
              {x.say('inv.fp.restricted.go')}
            </ButtonLink>
            <p className="iv-t-caption iv-muted">{x.say('inv.fp.restricted.caption')}</p>
          </>
        ) : (
          <>
            {draft && (
              <Note icon="history">
                {x.say('inv.fund.draft.note', { date: x.day(draft.createdAt) })}{' '}
                <NextLink className="iv-link" href={`/souscriptions/${draft.id}`}>
                  {x.say('inv.fund.draft.resume')}
                </NextLink>
              </Note>
            )}
            {start.kind === 'none' ? (
              <Note>{x.say('inv.fp.start.no_right')}</Note>
            ) : full ? (
              // Disabled with its reason (D1 v278): no order the core would refuse.
              <>
                <Button block disabled aria-describedby={`mx-${where}`}>
                  {x.say('inv.fp.subscribe')}
                </Button>
                <p className="iv-t-footnote iv-muted" id={`mx-${where}`} style={{ margin: 0 }}>
                  {x.say('inv.fp.box.max.why', {
                    amount: x.euros(fund.subscribedInFund ?? 0, cls.currency),
                  })}
                </p>
              </>
            ) : (
              <StartButton
                action={
                  start.kind === 'institutional'
                    ? startInstitutional.bind(null, start.groupId, fund.id, cls.id)
                    : startSubscription.bind(null, cls.id)
                }
                label={x.say('inv.fp.subscribe')}
                failed={x.say('inv.fp.start.failed')}
                locale={x.l}
              />
            )}
          </>
        )}
        {adviser && !restricted && !refused && (
          <p className="iv-t-caption iv-muted">{x.say('inv.fp.box.advised', { name: adviser })}</p>
        )}
      </section>
    )

  const main = (
    <>
      {head}
      {video}
      {lead && <p className="iv-lead">{lead}</p>}
      {essentials.length > 0 && (
        <div className="inv-fp-two">
          <KeyFacts facts={essentials.map((f) => factOf(f, x))} />
        </div>
      )}
      {subscribeBox('narrow')}
      {strategySection}
      {rows.length > 0 && (
        <section className="inv-stack inv-gap12" aria-labelledby="h-cles">
          <h2 className="iv-t-title-3" id="h-cles">
            {x.say('inv.fp.keys')}
          </h2>
          <KeyFacts facts={rows.map((f) => factOf(f, x))} rows />
        </section>
      )}
      <DataTable<ClassRow>
        id="cap-parts"
        caption={x.say('inv.fp.classes')}
        note={reserved}
        rows={classRowsOf(fund, x)}
        rowKey={(row) => row.id}
        stack
        columns={[
          {
            key: 'part',
            header: x.say('inv.fp.col.part'),
            cell: (row) => <b>{row.part}</b>,
          },
          { key: 'isin', header: x.say('inv.fp.col.isin'), cell: (row) => row.isin },
          {
            key: 'min',
            header: x.say('inv.fp.col.min'),
            cell: (row) => row.min,
            numeric: true,
          },
          {
            key: 'entry',
            header: x.say('inv.fp.col.entry'),
            cell: (row) => row.entry,
            numeric: true,
          },
          {
            key: 'you',
            header: x.say('inv.fp.col.you'),
            cell: (row) =>
              row.full ? (
                <Badge>{x.say('inv.fp.class.max')}</Badge>
              ) : (
                <Badge tone="success">{x.say('inv.fp.class.open')}</Badge>
              ),
          },
        ]}
        locale={x.l}
      />
      {feeTable(cls ? feeRowsOf(cls, x) : [])}

      {docsSection}
      {risks(true)}
      {historyBlock(true)}
      {examplesSection}
      {sectorsChart}
    </>
  )

  return page(
    main,
    <>
      {subscribeBox('wide')}
      {adviserCard}
    </>,
  )
}

/** A fact as KeyFacts takes it: the risk drawn as its seven bars, a technical word marked. */
const factOf = (f: Fact, x: Texts) => ({
  id: f.term ?? f.label,
  label: f.term ? (
    <Term slug={f.term} locale={x.l}>
      {f.label}
    </Term>
  ) : (
    f.label
  ),
  value: f.risk != null ? <RiskIndicator level={f.risk} compact locale={x.l} /> : f.value,
  sub: f.sub,
})

/** The periods of the curve that have two values at least: « 1 an », « 3 ans », « Depuis l'origine ». */
function periodsOf(
  history: { value: string; date: string }[],
  currency: string,
  x: Texts,
): HistoryPeriod[] {
  const out: HistoryPeriod[] = []
  for (const period of PERIODS) {
    const navs = pointsOf(history, period)
    if (navs.length < 2) continue
    const first = navs[0]
    const last = navs.at(-1)
    out.push({
      value: period,
      label: x.say(`inv.fp.period.${period}`),
      points: navs.map((n) => ({ date: n.date, value: navCents(n) / 100 })),
      summary:
        first && last
          ? x.say('inv.pos.nav.summary', {
              first: navText(first, currency, x),
              from: x.day(first.date),
              last: navText(last, currency, x),
              to: x.day(last.date),
            })
          : '',
    })
  }
  return out
}
