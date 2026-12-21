import { t } from '@1vest/i18n'
import { PageHead } from '@1vest/portal/client'
import { EmptyState, type FlowPeriod, Select } from '@1vest/ui'
import { notFound, redirect } from 'next/navigation'
import { CommitmentsNav } from '@/components/commitments-nav'
import { GroupEvents } from '@/components/group-events'
import { ELIDES, GroupFigureTable } from '@/components/group-figures'
import { GroupFlows } from '@/components/group-flows'
import { GroupLine } from '@/components/group-line'
import { FilterForm } from '@/components/operations'
import { type CalendarItem, calendarItems, institutional, todayOf } from '@/lib/calendar'
import { groupId, readGroup } from '@/lib/group'
import type { Texts } from '@/lib/text'
import { sayer } from '@/lib/text'
import '../portefeuille/calendrier/calendar.css'

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')

/**
 * INV-24 « Engagements », its « Vue d'ensemble » (D1 v236 `Engagements`; investor PRD INV-24,
 * foundations 4.4): the group's figures by entity and fund with « Exporter », the calls and
 * distributions by quarter, and those announced, coming then past by year. The filters (entity,
 * fund) are in the address and apply to all three. The figures are `core`'s (`GET
 * client-groups/{id}`), the dates its calendar's (`GET calendar`). A retail investor has no
 * Engagements: sent to Portefeuille.
 */
export default async function CommitmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  if (!(await institutional())) redirect('/portefeuille')
  const x = await sayer()
  const id = await groupId()
  const all = id ? await readGroup(id) : null
  if (!id || !all) notFound()
  // A filter the group does not hold is ignored, as the calendar does.
  const holders = all.entities.map((e) => [e.holderId, e.name] as const)
  const funds = new Map<string, string>()
  for (const l of all.lines) funds.set(l.fund.id, l.fund.name)
  for (const e of all.entities) for (const p of e.pending) funds.set(p.fund.id, p.fund.name)
  const entity = holders.some(([h]) => h === one(params.entite)) ? one(params.entite) : ''
  const fund = funds.has(one(params.fonds)) ? one(params.fonds) : ''
  const view =
    entity || fund
      ? await readGroup(id, { holder: entity || undefined, fund: fund || undefined })
      : all
  if (!view) notFound()

  const today = todayOf()
  const dated = (
    (await calendarItems({ holderId: entity || undefined, fundId: fund || undefined })) ?? []
  ).filter(
    (i) => (i.kind === 'capital_call' || i.kind === 'distribution') && i.status !== 'cancelled',
  )
  const several = holders.length > 1
  // A group the session reads as one entity (D1 v261 `EngagementsUneEntite`).
  const single = holders.length === 1
  // That entity with nothing at all, confirmed or to come: neither filter nor table (D1 v262).
  const alone = single ? all.entities[0] : undefined
  const empty =
    alone && all.lines.length === 0 && alone.pending.length === 0 ? alone.name : undefined
  const exportQuery = new URLSearchParams({ depuis: 'engagements' })
  if (entity) exportQuery.set('entite', entity)
  if (fund) exportQuery.set('fonds', fund)
  const unconfirmed = dated.find(
    (i) => i.kind === 'distribution' && i.amount === null && i.date >= today,
  )

  // « Valeur des parts et montants payés » (D1 v286), in euros, from `core`'s history.
  const line = (view.history ?? []).map((h) => ({
    date: h.date,
    value: h.value / 100,
    paid: h.paidNet / 100,
  }))
  const lastPoint = line.at(-1)
  const thousands = (euros: number) =>
    (euros / 1000).toLocaleString(x.l === 'en' ? 'en-GB' : 'fr-FR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })

  return (
    <div className="inv-page">
      {/* The perimeter over the title (D1 v257 `Engagements`, v261 `EngagementsUneEntite`). */}
      <PageHead
        title={t('portal.nav.investor.portfolio', x.l)}
        overline={
          single
            ? (all.entities[0]?.name ?? '')
            : x.say('inv.scope.group', { group: all.group.name })
        }
      />
      <CommitmentsNav current="overview" />
      {empty !== undefined ? (
        <EmptyState
          box
          icon="portfolio"
          title={x.say(
            ELIDES.test(empty) ? 'inv.group.empty.entity.vowel' : 'inv.group.empty.entity',
            { entity: empty },
          )}
        >
          {x.say('inv.group.empty.entity.body')}
        </EmptyState>
      ) : (
        <>
          <FilterForm className="inv-ops__filters inv-cal__filters">
            {several && (
              <Select
                name="entite"
                label={x.say('inv.cal.filter.entity')}
                defaultValue={entity}
                className="inv-cal__entity"
                options={[
                  { value: '', label: x.say('inv.cal.filter.entity.all') },
                  ...holders.map(([value, label]) => ({ value, label })),
                ]}
                locale={x.l}
              />
            )}
            <Select
              name="fonds"
              label={x.say('inv.cal.filter.fund')}
              defaultValue={fund}
              // Wide enough for « 1vest Climate Transition » (D1 v262).
              className={single ? 'inv-ops__fund inv-eng__fund--wide' : 'inv-ops__fund'}
              options={[
                { value: '', label: x.say('inv.cal.filter.fund.all.group') },
                ...[...funds.entries()].map(([value, label]) => ({ value, label })),
              ]}
              locale={x.l}
            />
          </FilterForm>

          <GroupFigureTable
            view={view}
            funds
            level={2}
            exportHref={`/groupe/export?${exportQuery}`}
            lineHref={(holder, fundId) => `/engagements/${holder}/${fundId}`}
            filter={{ holder: entity || undefined, fund: fund || undefined }}
            failed={params.export === 'failed'}
            single={single}
            x={x}
          />
        </>
      )}

      {/* No line while no fund has communicated a value: a value of 0 would read as a loss
          (« Non communiquée » above; no frame draws a line then). */}
      {line.length > 1 && lastPoint && view.total.value !== null && (
        <GroupLine
          points={line}
          texts={{
            title: x.say('inv.group.line.title'),
            note: [
              x.say('inv.group.line.unit'),
              // Whose units: the entity filtered or the group's only one, else the whole group
              // (D1 v286 `EngagementsUneEntite`: « SC Montclar Patrimoine. »).
              entity || single
                ? x.say('inv.group.line.entity', {
                    entity:
                      (entity ? holders.find(([h]) => h === entity)?.[1] : all.entities[0]?.name) ??
                      '',
                  })
                : x.say('inv.group.flow.all'),
              x.say('inv.group.line.paid'),
            ]
              .filter(Boolean)
              .join(' '),
            value: x.say('inv.group.line.value'),
            paid: x.say('inv.group.line.net'),
            summary: x.say('inv.group.line.summary', {
              date: x.day(lastPoint.date),
              value: thousands(lastPoint.value),
              paid: thousands(lastPoint.paid),
            }),
            footnote: x.say('inv.group.line.note'),
            k: x.say('inv.pf.k', { n: '{{n}}' }),
            headers: [
              x.say('ui.line.date'),
              x.say('inv.group.line.value'),
              x.say('inv.group.line.net'),
            ],
            asOf: x.say('inv.group.line.asof', { date: x.day(lastPoint.date) }),
            periods: {
              y1: x.say('inv.group.line.period.y1'),
              all: x.say('inv.group.line.period.all'),
            },
          }}
          locale={x.l}
        />
      )}

      <GroupFlows
        id="group-flows"
        // On a phone the bars give way to their open table (suite v9 `MPortefeuilleInstit`, pt 24).
        compactTable
        title={x.say('inv.group.flow.title')}
        // « Tout le groupe. » only where there is a group to speak of (D1 v261).
        note={[x.say('inv.group.flow.unit'), entity || single ? '' : x.say('inv.group.flow.all')]
          .filter(Boolean)
          .join(' ')}
        periods={quarters(dated, today, x)}
        asOf={x.say('inv.group.flow.asof', { date: x.day(today) })}
        headers={[
          x.say('inv.group.flow.period'),
          x.say('inv.group.flow.calls'),
          x.say('inv.group.flow.dists'),
        ]}
        legend={{
          calls: x.say('inv.group.flow.legend.calls'),
          dists: x.say('inv.group.flow.legend.dists'),
          planned: x.say('inv.group.flow.legend.planned'),
        }}
        footnote={[
          x.say('inv.group.flow.note'),
          unconfirmed ? x.say('inv.group.flow.unconfirmed', { date: x.day(unconfirmed.date) }) : '',
        ]
          .filter(Boolean)
          .join(' ')}
        spread
        locale={x.l}
      />

      <GroupEvents
        id="h-group-events"
        items={dated}
        several={several}
        today={today}
        calendar={x.say('ui.event.calendar')}
        x={x}
      />

      <p className="iv-t-caption iv-muted">
        {x.say('inv.risk')} {x.say('ui.line.r2')}
      </p>
    </div>
  )
}

/**
 * The calls paid and the distributions received by quarter, and a call still to pay (dashed), in
 * thousands of euros (D1 `Engagements`), from the first dated quarter to the one after the last;
 * an amount not confirmed yet is not drawn.
 */
function quarters(items: CalendarItem[], today: string, x: Texts): FlowPeriod[] {
  const quarterOf = (day: string) => {
    const [y, m] = day.split('-').map(Number) as [number, number]
    return y * 4 + Math.floor((m - 1) / 3)
  }
  const drawn = items.filter(
    (i) =>
      i.amount !== null &&
      ((i.kind === 'capital_call' && (i.status === 'paid' || i.status === 'to_pay')) ||
        (i.kind === 'distribution' && i.status === 'received')),
  )
  if (drawn.length === 0) return []
  const indexes = drawn.map((i) => quarterOf(i.date))
  const first = Math.min(...indexes)
  const last = Math.max(...indexes, quarterOf(today)) + 1
  const periods: FlowPeriod[] = []
  for (let q = first; q <= last; q++) {
    const here = drawn.filter((i) => quarterOf(i.date) === q)
    const sum = (pick: (i: CalendarItem) => boolean) =>
      here.filter(pick).reduce((n, i) => n + (i.amount ?? 0), 0) / 100_000
    const paid = sum((i) => i.kind === 'capital_call' && i.status === 'paid')
    const toPay = sum((i) => i.kind === 'capital_call' && i.status === 'to_pay')
    periods.push({
      label: x.say('inv.group.flow.quarter', { q: (q % 4) + 1, year: Math.floor(q / 4) }),
      call: paid + toPay,
      dist: sum((i) => i.kind === 'distribution'),
      ...(toPay > 0 && paid === 0 ? { planned: true } : {}),
    })
  }
  return periods
}
