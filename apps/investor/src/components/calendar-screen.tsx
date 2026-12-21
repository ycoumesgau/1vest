import type { MessageKey } from '@1vest/i18n'
import { AgendaSent, AgendaWindow } from '@1vest/portal/agenda'
import { agendaPlace } from '@1vest/portal/agenda/server'
import {
  ButtonLink,
  DemoTag,
  EmptyState,
  EventGroup,
  EventList,
  EventRow,
  PageColumns,
  Select,
} from '@1vest/ui'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { CalendarMonth, CalendarViewSwitch } from '@/components/calendar'
import { CalendarContact } from '@/components/calendar-contact'
import { FilterForm } from '@/components/operations'
import { AGENDA } from '@/lib/agenda'
import {
  agendaPage,
  byMonth,
  type CalendarItem,
  calendarItems,
  calendarPending,
  monthTitle,
  rowOf,
  shortOf,
  split,
  todayOf,
} from '@/lib/calendar'
import { api, holderId } from '@/lib/core'
import { sayer } from '@/lib/text'

// D1 (suite) v48: « Prélèvement » comes after « Somme à payer ».
const KINDS = [
  'capital_call',
  'debit',
  'distribution',
  'assembly',
  'redemption',
  'file_update',
] as const
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')

/**
 * INV-27 « Calendrier » (D1 v236 `Calendrier`, `CalendrierMois`, `CalendrierMoisVide`,
 * `MCalendrier`, `CalendrierInstit`): what 1vest dated for her (`core`'s `GET calendar`), coming
 * then past, as a list by month or a month's grid. A tab of Portefeuille, of Engagements for an LP
 * team (`base`, `nav`; PRD 9.3). The filters and the view are in the address, the server draws
 * them. With several entities, the entity filter and each line's entity (`CalendrierInstit`).
 */
export async function CalendarScreen({
  params,
  base,
  nav,
}: {
  params: Record<string, string | string[] | undefined>
  base: string
  nav: ReactNode
}) {
  const x = await sayer()
  const today = todayOf()
  const fundId = one(params.fonds)
  const kindParam = one(params.type)
  const kind = (KINDS as readonly string[]).includes(kindParam) ? kindParam : ''
  const entity = one(params.entite)
  const view = params.vue === 'mois' ? 'month' : 'list'
  const asked = one(params.mois)

  const holder = await holderId()
  const place = await agendaPlace('investor')
  const [all, filtered, positions, owner, pending] = await Promise.all([
    calendarItems({}),
    calendarItems({ fundId, kind, holderId: entity }),
    holder ? api.positions(holder) : null,
    holder ? api.holder(holder) : null,
    calendarPending(),
  ])
  const items: CalendarItem[] = filtered ?? []
  const holders = [...new Map((all ?? []).map((i) => [i.holder.id, i.holder.name])).entries()]
  const several = !holder || holders.length > 1
  const set = Boolean(fundId || kind || entity)
  const { coming, past } = split(items, today)
  // The month view opens on the month of the next event (INV-27), else on this month.
  const month = MONTH.test(asked) ? asked : (coming[0]?.date.slice(0, 7) ?? today.slice(0, 7))

  // The funds she holds (D1 `Calendrier`: all six), then any other fund a line names.
  const funds = new Map<string, string>()
  for (const p of positions?.positions ?? []) funds.set(p.fund.id, p.fund.name)
  for (const i of all ?? []) if (i.fund) funds.set(i.fund.id, i.fund.name)
  // A team reads « Appel de fonds » and no redemption (D1 `CalendrierInstit`).
  // An LP team neither redeems nor pays by direct debit (foundations 9: a transfer only).
  const kinds = several ? KINDS.filter((k) => k !== 'redemption' && k !== 'debit') : KINDS

  const rows = (list: CalendarItem[]) => list.map((i) => rowOf(i, x, several, base))
  const example = (all ?? []).some((i) => i.example)

  const filters = (
    <div className="inv-cal__bar">
      <FilterForm className="inv-ops__filters inv-cal__filters">
        {view === 'month' && <input type="hidden" name="vue" value="mois" />}
        {view === 'month' && <input type="hidden" name="mois" value={month} />}
        {several && holders.length > 1 && (
          <Select
            name="entite"
            label={x.say('inv.cal.filter.entity')}
            defaultValue={entity}
            className="inv-cal__entity"
            options={[
              { value: '', label: x.say('inv.cal.filter.entity.all') },
              ...holders.map(([id, name]) => ({ value: id, label: name })),
            ]}
            locale={x.l}
          />
        )}
        <Select
          name="fonds"
          label={x.say('inv.cal.filter.fund')}
          defaultValue={fundId}
          className="inv-ops__fund"
          options={[
            {
              value: '',
              label: x.say(several ? 'inv.cal.filter.fund.all.group' : 'inv.cal.filter.fund.all'),
            },
            ...[...funds.entries()].map(([id, name]) => ({ value: id, label: name })),
          ]}
          locale={x.l}
        />
        <Select
          name="type"
          label={x.say('inv.cal.filter.kind')}
          defaultValue={kind}
          className="inv-cal__kind"
          options={[
            { value: '', label: x.say('inv.cal.filter.kind.all') },
            ...kinds.map((k) => ({
              value: k,
              label: x.say(
                (k === 'capital_call' && several
                  ? 'inv.cal.filter.kind.capital_call.group'
                  : `inv.cal.filter.kind.${k}`) as MessageKey,
              ),
            })),
          ]}
          locale={x.l}
        />
      </FilterForm>
      <div className="inv-cal__tools">
        <CalendarViewSwitch
          view={view}
          texts={{
            label: x.say('inv.cal.view'),
            list: x.say('inv.cal.view.list'),
            month: x.say('inv.cal.view.month'),
          }}
        />
        <AgendaWindow
          audience="investor"
          base={place.base}
          device={place.device}
          group={several}
          actions={AGENDA}
          page={agendaPage(base)}
          locale={x.l}
        />
      </div>
    </div>
  )

  const about = (
    <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-cal-about">
      <h2 className="iv-t-headline" id="h-cal-about">
        {x.say('inv.cal.about')}
      </h2>
      <ul className="inv-cal__about">
        <li>{x.say('inv.cal.about.announced')}</li>
        {!several && <li>{x.say('inv.cal.about.debit')}</li>}
        <li>{x.say('inv.cal.about.tbc')}</li>
        <li>{x.say('agenda.about')}</li>
        {several &&
          pending.map((p) => (
            <li key={`${p.holder.id}:${p.fund.id}`}>
              {x.say('inv.cal.about.pending', { holder: p.holder.name, fund: p.fund.name })}
            </li>
          ))}
      </ul>
      {example && (
        <div className="inv-cal__demo iv-t-footnote iv-muted">
          <DemoTag locale={x.l} />
          <p>{x.say(several ? 'inv.cal.demo.group' : 'inv.cal.demo')}</p>
        </div>
      )}
    </section>
  )
  // D1 `MCalendrier` draws no adviser card at 390 px.
  const contact = (
    <div className="inv-wide-only">
      <CalendarContact owner={owner} x={x} />
    </div>
  )
  // « Voir les fonds ouverts »: a retail investor's, at its width (D1 `Calendrier`,
  // `CalendrierMois`; neither `MCalendrier` nor `CalendrierInstit` draws it).
  const funded = !several && (
    <p className="inv-flush inv-wide-only">
      <NextLink className="iv-link" href="/souscrire">
        {x.say('inv.cal.funds')}
      </NextLink>
    </p>
  )
  const risk = (
    <p className="iv-t-caption iv-muted">
      {x.say('inv.risk')} {x.say('ui.line.r2')}
    </p>
  )
  const noMatch = set && items.length === 0 && (
    <EmptyState
      box
      icon="search"
      title={x.say('inv.cal.nomatch')}
      action={
        <ButtonLink
          href={view === 'month' ? `${base}?vue=mois&mois=${month}` : base}
          variant="secondary"
        >
          {x.say('inv.cal.nomatch.reset')}
        </ButtonLink>
      }
    />
  )

  if (view === 'month') {
    const events = items
      .filter((i) => i.date.slice(0, 7) === month)
      .map((i) => ({ ...rowOf(i, x, several, base), short: shortOf(i, x) }))
    const next = items.find((i) => i.date.slice(0, 7) > month)?.date
    return (
      <div className="inv-page inv-cal">
        {nav}
        <AgendaSent audience="investor" locale={x.l} />
        {filters}
        {noMatch || (
          <CalendarMonth month={month} today={today} events={events} next={next} locale={x.l} />
        )}
        <PageColumns halves main={about} side={contact} />
        {funded}
        {risk}
      </div>
    )
  }

  // Coming and past alike, grouped by month (INV-27 « a list by month »; D1 `CalendrierInstit`).
  const list = (label: string, lines: CalendarItem[]) => (
    <EventList label={label}>
      {byMonth(lines).flatMap((group) => [
        <EventGroup key={group.month} title={monthTitle(group.month, x)} />,
        ...rows(group.items).map(({ id, ...row }) => (
          <EventRow key={id} {...row} linkAs={NextLink} locale={x.l} />
        )),
      ])}
    </EventList>
  )
  const main = (
    <div className="inv-stack inv-gap24">
      {noMatch || (
        <>
          <section className="inv-stack" aria-labelledby="h-cal-coming">
            <h2 className="iv-t-title-3" id="h-cal-coming">
              {x.say('inv.cal.coming')}
            </h2>
            {coming.length > 0 ? (
              list(x.say('inv.cal.coming'), coming)
            ) : (
              <p className="iv-t-subhead iv-muted inv-flush">{x.say('inv.cal.coming.none')}</p>
            )}
          </section>
          <section className="inv-stack" aria-labelledby="h-cal-past">
            <h2 className="iv-t-title-3" id="h-cal-past">
              {x.say('inv.cal.past')}
            </h2>
            {past.length > 0 ? (
              list(x.say('inv.cal.past'), past)
            ) : (
              <p className="iv-t-subhead iv-muted inv-flush">{x.say('inv.cal.past.none')}</p>
            )}
          </section>
        </>
      )}
      {funded}
    </div>
  )

  return (
    <div className="inv-page inv-cal">
      {nav}
      <AgendaSent audience="investor" locale={x.l} />
      {filters}
      <PageColumns
        sideWidth="320px"
        main={main}
        side={
          <div className="inv-stack inv-gap24">
            {about}
            {contact}
          </div>
        }
      />
      {risk}
    </div>
  )
}
