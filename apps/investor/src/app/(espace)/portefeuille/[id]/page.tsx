import type { MessageKey } from '@1vest/i18n'
import { PageHead } from '@1vest/portal/client'
import { redemptionCalls } from '@1vest/portal/redemptions/server'
import {
  Badge,
  DemoTag,
  EmptyState,
  Icon,
  KeyFacts,
  Note,
  RiskIndicator,
  StatusBanner,
} from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { Term } from '@/components/lexicon'
import { Figures } from '@/components/portfolio'
import {
  Distributions,
  NavChart,
  OperationEvents,
  type OperationRow,
  Operations,
} from '@/components/position'
import { PositionDocs } from '@/components/position-docs'
import { redeemAction } from '@/components/redeem-action'
import { api, holderId } from '@/lib/core'
import { clockOf, weekdayOf } from '@/lib/dealing'
import { isFresh, titleOf, typeOf } from '@/lib/documents'
import { fundOf, IN_PROGRESS } from '@/lib/orders'
import {
  figuresOf,
  formOf,
  fundStatusOf,
  heldEltifMarkOf,
  navCents,
  navText,
  partOf,
  receivedOf,
  unitsOf,
  unitsText,
} from '@/lib/positions'
import { parisToday } from '@/lib/redemption'
import { requestRows } from '@/lib/redemption-rows'
import { sayer } from '@/lib/text'
import '../rachats.css'

/**
 * INV-21 « Détail d'une position » (D1 `Position`): the fund's line and state, the figures of the
 * position, an order on its way in the same fund, the unit value through time and the fund's
 * facts, the operations, the distributions, the fund's documents. « Demander un rachat » (D1
 * `PositionRachat`, lot 7): her own request on her direct units, or, on units her adviser's firm
 * advised, a window that says her adviser prepares it; each request then a row of « Vos
 * opérations », five rows at most (D1 v272-v273, #739). « Transférer des parts » and « Voir la
 * fiche du fonds » lead to screens outside #137: not built.
 * A position the session does not hold is a 404.
 */
/** « Vos opérations » holds five rows at most (D1 v272 `PositionRachatsEtats`). */
const OPERATIONS_SHOWN = 5

export default async function PositionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const x = await sayer()
  const holder = await holderId()
  const [book, subs, catalogue, preferences, requests] = await Promise.all([
    holder ? api.positions(holder) : null,
    api.subscriptions(),
    api.catalogue(),
    api.preferences(),
    holder ? redemptionCalls('investor').list(holder) : [],
  ])
  const p = book?.positions.find((position) => position.id === id)
  if (!p) notFound()
  const fund = await api.fund(p.fund.id)
  const status = fundStatusOf(p.fund.status, x)
  const kind = [
    formOf(fund ?? { legalForm: '', fundType: p.fund.fundType }, x),
    partOf(p, x, fund),
    p.shareClass.isin,
  ]
    .filter(Boolean)
    .join(' · ')
  const units = unitsOf(p)
  const money = (cents: number) => x.money(cents, p.currency)
  const navDate = p.nav ? x.day(p.nav.date) : ''

  const ongoing = subs.filter((s) => s.fundId === p.fund.id && IN_PROGRESS.includes(s.status))
  const ongoingPart = (s: (typeof ongoing)[number]) => {
    const code = fundOf(s, catalogue).shareClass?.code
    return code ? partOf({ shareClass: { ...p.shareClass, code } }, x) : ''
  }

  const classPart = x.say('inv.order.class', { code: p.shareClass.code })
  const asks = requests.filter((r) => r.shareClass.id === p.shareClass.id)
  // An executed request's ledger line is the request's row, not a row of its own.
  const asked = new Set(asks.flatMap((r) => (r.operationId ? [r.operationId] : [])))
  const allOperations: OperationRow[] = [
    ...ongoing.map((s) => ({
      id: s.id,
      // Its Paris day, as INV-23 and the table's date say it.
      at: parisToday(new Date(s.signedAt ?? s.createdAt)),
      date: x.day(s.signedAt ?? s.createdAt),
      label: x.say('inv.op.subscription'),
      href: `/souscriptions/${s.id}`,
      meta: [classPart],
      state: {
        label: x.say(`status.investor.${s.status}` as MessageKey),
        tone: 'warning' as const,
      },
      units: x.say('inv.pos.units.later'),
      unitsLater: true,
      amount: s.amount != null ? money(s.amount) : '',
      phoneNote: x.say('inv.pos.units.later.m'),
    })),
    ...p.operations
      .filter((o) => !asked.has(o.id))
      .map((o) => {
        const scaled = o.unitsScaled ? o.unitsScaled / 10 ** p.shareClass.unitDecimals : 0
        return {
          id: o.id,
          at: o.valueDate,
          date: x.day(o.valueDate),
          label: x.say(`inv.op.${o.type}` as MessageKey),
          meta: [classPart],
          state: {
            label: x.say(`inv.op.done.${o.type}` as MessageKey),
            tone: 'success' as const,
          },
          units: scaled ? unitsText(scaled, x) : '',
          amount: money(o.amount),
          phoneNote: scaled
            ? x.say(scaled === 1 ? 'inv.pos.req.m.units.one' : 'inv.pos.req.m.units', {
                units: unitsText(scaled, x),
              })
            : undefined,
        }
      }),
    ...requestRows(asks, new Date(), x).map((r) => ({
      id: r.id,
      at: r.at,
      date: r.date,
      label: r.label,
      href: r.href,
      rowLink: true,
      lines: r.lines,
      meta: r.lines,
      state: r.state,
      units: r.units,
      unitsLater: r.unitsMuted,
      amount: r.amount,
      amountMuted: r.amountMuted,
      amountNote: r.amountNote,
      phoneAmount: r.phoneAmount,
      phoneNote: r.phoneNote,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  // Five rows at most, the most recent; beyond, the Opérations tab on this fund (D1 v272).
  const operations = allOperations.slice(0, OPERATIONS_SHOWN)
  // « Voir les N opérations de ce fonds »: N is what INV-23 lists on this fund, the page it opens.
  const onFund =
    holder && allOperations.length > OPERATIONS_SHOWN
      ? await api.operations(holder, { fund: p.fund.id })
      : null
  const fundCount = onFund?.items.length ?? allOperations.length
  const received = receivedOf(p, p.currency, x)

  const distributions = p.operations
    .filter((o) => o.type === 'distribution')
    .sort((a, b) => b.valueDate.localeCompare(a.valueDate))
    .map((o) => ({ id: o.id, date: x.day(o.valueDate), amount: money(o.amount) }))

  const history = [...p.navHistory].sort((a, b) => a.date.localeCompare(b.date))
  const firstNav = history[0]
  const lastNav = history.at(-1)
  const rule = fund?.dealingCalendar?.rule
  const docs = (fund?.documents ?? [])
    .filter((d) => !d.shareClassId || d.shareClassId === p.shareClass.id)
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
    .slice(0, 3)

  const facts = [
    {
      label: x.say('inv.pos.fact.status'),
      value: status.label,
      sub:
        p.fund.status === 'open' && p.fund.fundType === 'evergreen'
          ? x.say('inv.pos.fact.status.continuous')
          : undefined,
    },
    {
      label: x.say('inv.pos.fact.form'),
      value: formOf(fund, x) || p.fund.fundType,
      sub: heldEltifMarkOf(fund, x),
    },
    ...(p.nav
      ? [
          {
            id: 'nav',
            label: (
              <Term slug="valeur-liquidative" locale={x.l}>
                {x.say('inv.pos.fact.nav')}
              </Term>
            ),
            value: navText(p.nav, p.currency, x),
            sub: x.say('inv.pf.at', { date: navDate }),
          },
        ]
      : []),
    ...(rule
      ? [
          {
            id: 'dealing',
            label: (
              <Term slug="date-de-prise-en-compte" locale={x.l}>
                {x.say('inv.pos.fact.dealing')}
              </Term>
            ),
            value: x.say('inv.pos.fact.dealing.value', { weekday: weekdayOf(rule.weekday, x) }),
            sub: x.say(
              rule.timeZone === 'Europe/Paris'
                ? 'inv.pos.fact.dealing.sub.paris'
                : 'inv.pos.fact.dealing.sub',
              { time: clockOf(rule.time, x) },
            ),
          },
        ]
      : []),
    ...(p.shareClass.isin
      ? [
          {
            label: x.say('inv.pos.fact.isin'),
            value: p.shareClass.isin,
            sub: partOf(p, x, fund),
          },
        ]
      : []),
    {
      id: 'risk',
      label: (
        <Term slug="indicateur-de-risque" locale={x.l}>
          {x.say('inv.pos.fact.risk')}
        </Term>
      ),
      // The label already names it: an unpublished level reads « Non communiqué » alone.
      value:
        fund?.riskIndicator == null ? (
          x.say('inv.pos.fact.risk.none')
        ) : (
          <RiskIndicator level={fund.riskIndicator} compact locale={x.l} />
        ),
    },
  ]

  // #897, D1 suite v10 `PositionLecteur`: who reads without signing is told who asks, in place
  // of the actions that are not theirs.
  const offered = await redeemAction(holder, p, x, fund)
  const redeem = offered?.action ?? null
  const viewer = offered?.viewer ?? null

  return (
    <div className="inv-page">
      <PageHead title={p.fund.name} />
      <div className="iv-hstack inv-pos-line">
        <span className="iv-t-subhead iv-muted">{kind}</span>
        <Badge tone={status.tone}>{status.label}</Badge>
        {redeem && (
          <>
            <span className="inv-rach-spacer" />
            {redeem}
          </>
        )}
      </div>
      {viewer && (
        <p className="iv-t-footnote iv-muted inv-pos-viewer">
          <Icon name="visibility" size="sm" /> {x.say(viewer.key, { name: viewer.name })}
        </p>
      )}

      {/* Rule 9: a simulated fund's values are marked wherever they are shown (#573). */}
      {fund?.simulated && <Note>{x.say('inv.cat.simulated', { names: fund.name })}</Note>}

      <Figures
        perf={{
          title: x.say('inv.pf.figures'),
          navDate,
          // The view the account keeps (« In P1: the figures of the position in the view
          // chosen », INV-21), with no switch: D1 `Position` draws none, the switch is INV-20's.
          detailed: preferences?.detailedPortfolio ?? false,
          single: true,
          figures: figuresOf(p, p.fund.status === 'liquidated'),
          labels: { distributed: received.label },
          subs: {
            // A distribution paid after the NAV's date is taken off the units' value (4.4).
            value: !p.nav
              ? undefined
              : p.distributedSinceNav > 0
                ? x.say(units === 1 ? 'inv.pos.sub.value.since.one' : 'inv.pos.sub.value.since', {
                    units: unitsText(units, x),
                    nav: navText(p.nav, p.currency, x),
                    date: navDate,
                    amount: money(p.distributedSinceNav),
                  })
                : x.say(units === 1 ? 'inv.pos.sub.value.one' : 'inv.pos.sub.value', {
                    units: unitsText(units, x),
                    nav: navText(p.nav, p.currency, x),
                    date: navDate,
                  }),
            paid:
              p.entryFees > 0 ? x.say('inv.pos.sub.paid', { fees: money(p.entryFees) }) : undefined,
            distributed: received.sub,
            gain: received.gain,
          },
          notes: {
            nav: p.nav ? x.say('inv.pos.note.nav', { date: navDate }) : undefined,
            received: received.note,
          },
        }}
        locale={x.l}
      />

      {ongoing.map((s) => (
        <StatusBanner key={s.id} wide title={x.say('inv.pos.ongoing')} locale={x.l}>
          {`${
            // A draft whose amount is not entered yet says so, never « , part A ».
            s.amount != null
              ? ongoingPart(s)
                ? x.say('inv.pos.ongoing.body', { amount: money(s.amount), part: ongoingPart(s) })
                : x.say('inv.pos.ongoing.body.amount', { amount: money(s.amount) })
              : ongoingPart(s)
                ? x.say('inv.pos.ongoing.body.draft', { part: ongoingPart(s) })
                : x.say('inv.pos.ongoing.body.blank')
          } ${
            // Two orders on the same fund tell themselves apart by their reference.
            ongoing.length > 1 ? `${x.say('inv.pos.ongoing.ref', { ref: s.reference })} ` : ''
          }`}
          <NextLink className="iv-nowrap" href={`/souscriptions/${s.id}`}>
            {x.say('inv.pos.ongoing.go')}
          </NextLink>
        </StatusBanner>
      ))}

      <section className="inv-pf-charts inv-pf-charts--wide">
        <NavChart
          title={x.say('inv.pos.nav', { code: p.shareClass.code })}
          note={x.say('inv.pos.nav.note', { code: p.shareClass.code })}
          points={history.map((n) => ({ date: n.date, value: navCents(n) / 100 }))}
          currency={p.currency}
          summary={
            firstNav && lastNav
              ? x.say('inv.pos.nav.summary', {
                  first: navText(firstNav, p.currency, x),
                  from: x.day(firstNav.date),
                  last: navText(lastNav, p.currency, x),
                  to: x.day(lastNav.date),
                })
              : ''
          }
          asOf={
            lastNav
              ? x.say('inv.pos.nav.asof', {
                  value: navText(lastNav, p.currency, x),
                  date: x.day(lastNav.date),
                })
              : ''
          }
          locale={x.l}
        />
        <section className="iv-box inv-stack inv-gap16" aria-labelledby="h-faits">
          <h2 className="iv-box__title" id="h-faits">
            {x.say('inv.pos.fund')}
          </h2>
          <KeyFacts facts={facts} />
        </section>
      </section>

      <div className="inv-ops inv-stack inv-gap8">
        <div className="inv-wide-only">
          <Operations
            caption={x.say('inv.pos.ops')}
            note={x.say('inv.pos.ops.note')}
            rows={operations}
            headers={{
              date: x.say('inv.pos.col.date'),
              op: x.say('inv.pos.col.op'),
              state: x.say('inv.pos.col.state'),
              units: x.say('inv.pos.col.units'),
              amount: x.say('inv.pos.col.amount'),
            }}
            locale={x.l}
          />
        </div>
        <section className="inv-narrow-only inv-stack inv-gap8" aria-labelledby="h-ops-m">
          <h2 className="iv-t-headline" id="h-ops-m">
            {x.say('inv.pos.ops')}
          </h2>
          <p className="iv-t-footnote iv-muted">{x.say('inv.pos.ops.note')}</p>
          <OperationEvents rows={operations} fund={p.fund.name} labelledBy="h-ops-m" locale={x.l} />
        </section>
        {p.operations.some((o) => o.example) && (
          <p className="iv-t-footnote iv-muted inv-ops__demo">
            <DemoTag locale={x.l} />
            <span>{x.say('inv.pos.ops.demo')}</span>
          </p>
        )}
        {allOperations.length > OPERATIONS_SHOWN && (
          <p>
            <NextLink
              className="iv-link iv-t-subhead"
              href={`/portefeuille/operations?fonds=${encodeURIComponent(p.fund.id)}`}
            >
              {x.say('inv.pos.ops.more', { n: fundCount })}
            </NextLink>
          </p>
        )}
      </div>

      <section className="inv-pf-charts">
        <section className="inv-stack inv-gap12" aria-labelledby="h-distrib">
          <h2 className="iv-t-title-3" id="h-distrib">
            {x.say('inv.pos.dist')}
          </h2>
          {distributions.length > 0 ? (
            <div className="iv-box">
              <Distributions
                caption={x.say('inv.pos.dist.caption')}
                rows={distributions}
                headers={{ date: x.say('inv.pos.col.date'), amount: x.say('inv.pos.col.amount') }}
                locale={x.l}
              />
            </div>
          ) : (
            <EmptyState box icon="bank" title={x.say('inv.pos.dist.none')} headingLevel="h3">
              {x.say('inv.pos.dist.none.body')}
            </EmptyState>
          )}
          {p.operations.some((o) => o.type === 'distribution' && o.example) && (
            <p className="iv-t-footnote iv-muted inv-ops__demo">
              <DemoTag locale={x.l} />
              <span>{x.say('inv.pos.ops.demo')}</span>
            </p>
          )}
        </section>
        <section className="inv-stack inv-gap12" aria-labelledby="h-docs">
          <div className="iv-hstack inv-between">
            <h2 className="iv-t-title-3" id="h-docs">
              {x.say('inv.pos.docs')}
            </h2>
            <NextLink
              className="iv-link iv-t-footnote"
              href={`/documents?onglet=fonds&fonds=${p.fund.id}`}
            >
              {x.say('inv.pos.docs.all')}
            </NextLink>
          </div>
          {docs.length > 0 ? (
            <PositionDocs
              docs={docs.map((doc) => ({
                id: doc.id,
                title: titleOf(doc, x),
                type: typeOf(doc),
                meta: doc.publishedAt ? x.day(doc.publishedAt) : typeOf(doc),
                viewerMeta: [p.fund.name, typeOf(doc)].join(' · '),
                fresh: isFresh(doc),
              }))}
              locale={x.l}
            />
          ) : (
            <EmptyState box icon="folder" title={x.say('inv.pos.docs.none')} headingLevel="h3" />
          )}
        </section>
      </section>
    </div>
  )
}
