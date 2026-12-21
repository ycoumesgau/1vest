import { t } from '@1vest/i18n'
import { PageHead } from '@1vest/portal/client'
import { Badge, ButtonLink, DocumentRow, EmptyState, formatNumber, List } from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { GroupEvents } from '@/components/group-events'
import { GroupExportBanner, SimulatedMention } from '@/components/group-figures'
import { type CalendarItem, calendarItems, todayOf } from '@/lib/calendar'
import { api, type FundDocument, ID } from '@/lib/core'
import { isFresh, titleOf, typeOf } from '@/lib/documents'
import { groupId, readGroup } from '@/lib/group'
import { sayer, type Texts } from '@/lib/text'
import '../../../portefeuille/calendrier/calendar.css'

/**
 * INV-21 for an LP team, one entity's line in one fund (D1 v257 `PositionInstit`, #647 point 2):
 * opened from a fund's name in « Chiffres du groupe » (`Engagements`). The line's figures as
 * « Chiffres du groupe » gives them (`core`'s `GET client-groups/{id}`, ADR
 * `2026-12-02-group-reads.md`) with « Exporter », the calls and distributions of that entity in
 * that fund, and the documents of the fund for the entity. A line the session's group does not
 * hold is a 404, as a retail position is.
 */
export default async function GroupPositionPage({
  params,
  searchParams,
}: {
  params: Promise<{ entite: string; fonds: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { entite, fonds } = await params
  const { export: exported } = await searchParams
  if (!ID.test(entite) || !ID.test(fonds)) notFound()
  const id = await groupId()
  const view = id ? await readGroup(id) : null
  const entity = view?.entities.find((e) => e.holderId === entite)
  const line = view?.lines.find((l) => l.holderId === entite && l.fund.id === fonds)
  if (!view || !entity || !line) notFound()
  const x = await sayer()

  const today = todayOf()
  const [fund, owned, subs, items] = await Promise.all([
    api.fund(fonds),
    api.documents(entite),
    api.subscriptions(),
    calendarItems({ holderId: entite, fundId: fonds }),
  ])
  const dated = (items ?? []).filter(
    (i) => (i.kind === 'capital_call' || i.kind === 'distribution') && i.status !== 'cancelled',
  )
  const several = view.entities.length > 1

  // The entity's own documents of its orders in this fund and its notices of this fund's events,
  // and the fund's own, of its classes (or of none); the three latest, as the frame lists them.
  // A notice says its call (« Tranche 4 · 300 000,00 € ») or its distribution's amount (#660).
  const orders = subs.filter((s) => s.holderId === entite && s.fundId === fonds)
  const ownIds = new Set(orders.map((s) => s.id))
  const classes = new Set(orders.map((s) => s.shareClassId).filter(Boolean))
  const events = new Map((items ?? []).map((i) => [i.subjectId, i]))
  const noticed = (d: FundDocument) => (d.fundEventId ? events.get(d.fundEventId) : undefined)
  const docs: (FundDocument & { meta: string })[] = [
    ...owned
      .filter((d) => (d.subscriptionId && ownIds.has(d.subscriptionId)) || noticed(d))
      .map((d) => ({ ...d, meta: noticeMeta(noticed(d), x) ?? typeOf(d) })),
    ...(fund?.documents ?? [])
      .filter((d) => !d.shareClassId || classes.has(d.shareClassId))
      .map((d) => ({ ...d, meta: line.fund.name })),
  ]
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
    .slice(0, 3)

  const exportQuery = new URLSearchParams({ depuis: 'position', entite, fonds })
  const exportHref = `/groupe/export?${exportQuery}`
  // One fund: a line has a value once each of its classes has one, else none (`core`); with
  // nothing called, its value is 0 and nothing waits (D1 v260 `PositionInstitEtats`).
  const valued = line.value !== null
  const nothing = line.called === 0
  const kind = fund?.assetClass ? x.say(`inv.cat.class.${fund.assetClass}`) : ''

  return (
    <div className="inv-page">
      <PageHead
        title={line.fund.name}
        back={{ href: '/engagements', label: x.say('portal.nav.investor.portfolio') }}
        overline={entity.name}
      />
      <div className="iv-hstack inv-pos-line">
        <span className="iv-t-subhead iv-muted">
          {nothing && line.confirmedAt
            ? x.say('inv.group.position.line.confirmed', {
                entity: entity.name,
                date: x.day(line.confirmedAt),
              })
            : kind
              ? x.say('inv.group.position.line', { kind, entity: entity.name })
              : x.say('inv.group.position.line.plain', { entity: entity.name })}
        </span>
        <Badge tone="success">{x.say('inv.group.position.confirmed')}</Badge>
      </div>

      <section className="iv-perf" aria-labelledby="h-line">
        <div className="iv-perf__head">
          <h2 id="h-line">{x.say('inv.group.position.figures')}</h2>
          <ButtonLink href={exportHref} variant="secondary" size="sm" icon="download">
            {t('ui.perf.export', x.l)}
            <span className="iv-sr">{t('ui.perf.export.sr', x.l)}</span>
          </ButtonLink>
        </div>
        {exported === 'failed' && <GroupExportBanner href={exportHref} x={x} />}
        <LineFigures line={line} valued={valued} nothing={nothing} x={x} />
        <div className="iv-perf__notes">
          <p>
            {!valued
              ? // Before the fund's first value: the day of the sums (D1 v260).
                x.say('inv.group.position.basis.none', { date: x.day(view.today) })
              : nothing
                ? x.say('inv.group.position.basis.nothing', { date: x.day(view.today) })
                : `${x.say('inv.group.position.basis', {
                    date: x.day(line.figuresAt ?? view.today),
                  })} ${x.say('inv.group.position.of', {
                    fund: line.fund.name,
                    entity: entity.name,
                  })}`}
          </p>
          {/* « à date » leans on a value: not said before the first one (D1 v257). */}
          {valued && !nothing && <p>{x.say('inv.group.position.to_date')}</p>}
          <p>{t('ui.perf.note.past', x.l)}</p>
          {/* Rule 9: the notes' last paragraph (D1 v261 `MentionSimuleInstit`). */}
          <SimulatedMention funds={line.simulated ? [line.fund.name] : []} x={x} />
        </div>
      </section>

      <GroupEvents
        id="h-line-events"
        items={dated}
        several={several}
        today={today}
        calendar={x.say('inv.group.position.calendar')}
        empty={{
          title: x.say('inv.group.position.events.none'),
          text: x.say('inv.group.position.events.none.text'),
        }}
        x={x}
      />

      <section className="inv-stack" aria-labelledby="h-line-docs">
        <div className="iv-hstack inv-between">
          <h2 className="iv-t-headline" id="h-line-docs">
            {x.say('inv.group.position.docs')}
          </h2>
          <NextLink className="iv-link iv-t-footnote" href="/documents">
            {x.say('inv.group.position.docs.all')}
          </NextLink>
        </div>
        {docs.length > 0 ? (
          <div className="iv-box">
            <List>
              {docs.map((doc) => (
                <DocumentRow
                  key={doc.id}
                  title={titleOf(doc, x)}
                  type={typeOf(doc)}
                  meta={doc.meta}
                  href={`/documents/${doc.id}?depuis=${encodeURIComponent(`/engagements/${entite}/${fonds}`)}`}
                  linkAs={NextLink}
                  fresh={isFresh(doc)}
                  locale={x.l}
                />
              ))}
            </List>
          </div>
        ) : (
          // With none, the block stays, empty (D1 v260 `PositionInstitEtats`).
          <EmptyState title={x.say('inv.group.position.docs.none')} headingLevel="h3" box>
            {x.say('inv.group.position.docs.none.text')}
          </EmptyState>
        )}
      </section>

      <p className="iv-t-caption iv-muted">
        {x.say('inv.risk')} {x.say('ui.line.r2')}
      </p>
    </div>
  )
}

/**
 * A notice's meta line (D1 v260 `MPositionInstit`): a call by its tranche and the entity's amount,
 * « Tranche 4 · 300 000,00 € »; a distribution by its amount, « 27 000,00 € ». Nothing to say
 * without its event or with it cancelled (no frame draws it: the document's type stays).
 */
function noticeMeta(item: CalendarItem | undefined, x: Texts): string | null {
  if (!item || item.status === 'cancelled') return null
  if (item.kind !== 'capital_call' && item.kind !== 'distribution') return null
  const amount = item.amount === null ? null : x.money(item.amount, item.currency)
  if (item.kind === 'distribution') return amount
  if (item.tranche === null) return amount
  const tranche = x.say('inv.group.position.doc.tranche', { n: item.tranche })
  return amount ? `${tranche} · ${amount}` : tranche
}

/**
 * « Chiffres de l'entité dans ce fonds » (D1 v257 `PositionInstit`), in the design system's
 * figure grid: Engagé, Appelé, Distribué, Valeur restante, TVPI with DPI and RVPI under it, TRI
 * net « à date ». A value not communicated is « Non communiquée », and what leans on it « — »
 * (`GroupeSansValeur`). Only the share of the commitment called is worked out here, from two of
 * `core`'s figures.
 */
function LineFigures({
  line,
  valued,
  nothing,
  x,
}: {
  line: NonNullable<Awaited<ReturnType<typeof readGroup>>>['lines'][number]
  valued: boolean
  nothing: boolean
  x: Texts
}) {
  // An amount to the cent, rounded to the euro on a phone, where the cents overflow a half
  // column (D1 v260 `MPositionInstit`); one of the two is shown, and read.
  const amount = (v: number) => (
    <>
      <span className="inv-wide-only">{x.money(v)}</span>
      <span className="inv-narrow-only">{x.euros(v)}</span>
    </>
  )
  const ratio = (value: number | null) => (value === null ? '—' : `${formatNumber(value, x.l, 2)}x`)
  const waits = (
    <>
      <span aria-hidden="true">{ratio(null)}</span>
      <span className="iv-sr">{x.say('inv.group.figures.uncomputed')}</span>
    </>
  )
  const counted = (n: number, key: 'called' | 'calls' | 'distributed', values = {}) =>
    n === 0
      ? x.say(`inv.group.position.${key}.none`)
      : n === 1
        ? x.say(`inv.group.position.${key}.one`, values)
        : x.say(`inv.group.position.${key}.many`, { n, ...values })
  const share =
    line.committed > 0 ? x.rate(Math.round((line.called * 10_000) / line.committed), 0) : ''
  const items: [string, ReactNode, ReactNode?][] = [
    [
      t('ui.perf.committed', x.l),
      amount(line.committed),
      nothing
        ? x.say('inv.group.position.nothing')
        : x.say('inv.group.position.uncalled', { amount: x.money(line.uncalled) }),
    ],
    [
      t('ui.perf.called', x.l),
      amount(line.called),
      // No commitment on the line (units held without one): its calls, no share of it.
      share ? counted(line.calls, 'called', { share }) : counted(line.calls, 'calls'),
    ],
    [
      t('ui.perf.distributed', x.l),
      amount(line.distributed),
      counted(line.distributions, 'distributed'),
    ],
    [
      t('ui.perf.residual', x.l),
      line.value !== null ? amount(line.value) : x.say('inv.group.figures.unvalued'),
      !valued
        ? x.say('inv.group.position.value.none')
        : nothing
          ? x.say('inv.group.position.nothing')
          : line.figuresAt
            ? x.say('inv.group.value.at', { date: x.day(line.figuresAt) })
            : undefined,
    ],
    [
      t('ui.perf.tvpi', x.l),
      valued && !nothing ? ratio(line.tvpi) : waits,
      // Before the first value, DPI stands and RVPI waits; before the first call, both (v260).
      !valued
        ? x.say('inv.group.position.ratios.none', { dpi: ratio(line.dpi) })
        : nothing
          ? x.say('inv.group.position.ratios.nothing')
          : x.say('inv.group.position.ratios', { dpi: ratio(line.dpi), rvpi: ratio(line.rvpi) }),
    ],
    [
      t('ui.perf.irr', x.l),
      !valued || nothing ? (
        waits
      ) : line.yearlyReturnBp === null ? (
        t('ui.perf.recent', x.l)
      ) : (
        <>
          {x.rate(line.yearlyReturnBp, 1)}
          <Badge tone="plain">{t('ui.perf.todate', x.l)}</Badge>
        </>
      ),
      !valued
        ? x.say('inv.group.position.irr.none')
        : nothing
          ? x.say('inv.group.position.irr.nothing')
          : undefined,
    ],
  ]
  return (
    <dl className="iv-perf__grid iv-perf__grid--3">
      {items.map(([label, value, sub]) => (
        <div key={label} className="iv-perf__item">
          <dt>{label}</dt>
          <dd>
            <span className="iv-perf__value">{value}</span>
            {sub && <span className="iv-perf__sub">{sub}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}
