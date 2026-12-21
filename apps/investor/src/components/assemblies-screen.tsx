import type { MessageKey } from '@1vest/i18n'
import {
  Badge,
  ButtonLink,
  ContactCard,
  DataTable,
  DemoTag,
  EmptyState,
  EventList,
  EventRow,
  PageColumns,
  Select,
} from '@1vest/ui'
import NextLink from 'next/link'
import { CommitmentsNav } from '@/components/commitments-nav'
import { FilterForm } from '@/components/operations'
import {
  type AssemblyItem,
  assembliesView,
  type ConsultationItem,
  type consultationRow,
  parisClock,
  type StateFilter,
  singularIn,
} from '@/lib/assemblies'
import { ASSEMBLIES, todayOf } from '@/lib/calendar'
import { api } from '@/lib/core'
import { clockOf } from '@/lib/dealing'
import { groupId, readGroup } from '@/lib/group'
import { INVESTOR_RELATIONS } from '@/lib/relations'
import type { Texts } from '@/lib/text'
import { sayer } from '@/lib/text'

const STATES = ['to_vote', 'coming', 'held'] as const

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')

const singular = (x: Texts, n: number) => singularIn(x.l, n)

/** « 3 résolutions », « 1 consultation », « 2 assemblées ». */
const count = (x: Texts, base: string, n: number) =>
  x.say(`${base}.${singular(x, n) ? 'one' : 'many'}` as MessageKey, { count: n })

/**
 * INV-29 « Assemblées et votes », a tab of Engagements for an LP team (D1 v269 `AssembleesVotes`,
 * (suite) v57 `AssembleesVotesEtats`, `MAssembleesVotes`): the consultations of the funds its
 * entities committed to, then the assemblies, under three filters in the address. Everything
 * shown is `core`'s (`GET assemblies`); the filters only choose among it.
 */
export async function AssembliesScreen({
  params,
}: {
  params: Record<string, string | string[] | undefined>
}) {
  const x = await sayer()
  const id = await groupId()
  const [data, group] = await Promise.all([api.assemblies(), id ? readGroup(id) : null])
  const entities = data?.entities ?? []
  const funds = data?.funds ?? []
  // A filter outside the lists is ignored, as on the other tabs.
  const entity = entities.some((e) => e.id === one(params.entite)) ? one(params.entite) : ''
  const fund = funds.some((f) => f.id === one(params.fonds)) ? one(params.fonds) : ''
  const stateParam = one(params.etat)
  const state = (
    (STATES as readonly string[]).includes(stateParam) ? stateParam : ''
  ) as StateFilter
  const today = todayOf()
  const view = data
    ? assembliesView(data, { fund, entity, state }, today)
    : { scope: 0, counts: null, consultations: [], assemblies: [] }
  const all = data ? assembliesView(data, { fund: '', entity: '', state: '' }, today).scope : 0
  const several = entities.length > 1
  const named = (holders: { id: string; name: string }[]) =>
    holders
      .filter((h) => !entity || h.id === entity)
      .map((h) => h.name)
      .join(', ')
  const example =
    view.consultations.some((c) => c.example) || view.assemblies.some((a) => a.example)

  const stateMeta = (s: (typeof STATES)[number]) => {
    const n = view.counts?.[s]
    if (!n) return undefined
    return [
      n.consultations > 0 ? count(x, 'inv.vote.count.consultation', n.consultations) : '',
      n.assemblies > 0 ? count(x, 'inv.vote.count.assembly', n.assemblies) : '',
    ]
      .filter(Boolean)
      .join(', ')
  }
  const filters = (
    <FilterForm className="inv-ops__filters inv-vote__filters">
      <Select
        name="fonds"
        label={x.say('inv.vote.filter.fund')}
        defaultValue={fund}
        className="inv-vote__fund"
        options={[
          { value: '', label: x.say('inv.vote.filter.fund.all') },
          ...funds.map((f) => ({ value: f.id, label: f.name })),
        ]}
        locale={x.l}
      />
      {several && (
        <Select
          name="entite"
          label={x.say('inv.vote.filter.entity')}
          defaultValue={entity}
          className="inv-vote__entity"
          options={[
            { value: '', label: x.say('inv.vote.filter.entity.all') },
            ...entities.map((e) => ({ value: e.id, label: e.name })),
          ]}
          locale={x.l}
        />
      )}
      <Select
        name="etat"
        label={x.say('inv.vote.filter.state')}
        defaultValue={state}
        className="inv-vote__state"
        options={[
          { value: '', label: x.say('inv.vote.filter.state.all') },
          ...STATES.map((s) => ({
            value: s,
            label: x.say(`inv.vote.filter.state.${s}` as MessageKey),
            meta: stateMeta(s),
          })),
        ]}
        locale={x.l}
      />
    </FilterForm>
  )

  const know = (
    <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-vote-know">
      <h2 className="iv-t-headline" id="h-vote-know">
        {x.say('inv.vote.know')}
      </h2>
      <ul className="iv-t-subhead inv-vote__know">
        <li>{x.say('inv.vote.know.scope')}</li>
        <li>{x.say('inv.vote.know.signer')}</li>
        <li>
          {x.say('inv.vote.know.docs.before')}
          <NextLink className="iv-link" href="/documents">
            {x.say('inv.vote.know.docs.link')}
          </NextLink>
          {x.say('inv.vote.know.docs.after')}
        </li>
      </ul>
    </section>
  )
  const contact = group?.contact
  const side = (
    <div className="inv-stack inv-gap24">
      {know}
      <div className="inv-wide-only">
        <ContactCard
          title={x.say('inv.vote.contact')}
          contact={
            contact
              ? {
                  name: contact.name,
                  role: contact.position || x.say('inv.group.contact.role'),
                  email: contact.email,
                  phone: contact.phone ?? '',
                  tel: contact.phone ? `+33${contact.phone.replace(/\D/g, '').slice(1)}` : '',
                }
              : {
                  name: x.say('inv.ir.name'),
                  role: x.say('inv.ir.role'),
                  email: INVESTOR_RELATIONS.email,
                  phone: INVESTOR_RELATIONS.phone,
                  tel: INVESTOR_RELATIONS.tel,
                }
          }
          locale={x.l}
        />
      </div>
    </div>
  )
  const risk = (
    <p className="iv-t-caption iv-muted">
      {x.say('inv.risk')} {x.say('ui.line.r2')}
    </p>
  )

  // 2 a: nothing in the scope, the whole group's or the entity's the filter chose.
  if (view.scope === 0) {
    const chosen = entities.find((e) => e.id === entity)
    const ongoing = chosen ? chosen.ongoing : entities.length === 1 ? entities[0]?.ongoing : []
    const name = chosen?.name ?? (entities.length === 1 ? entities[0]?.name : undefined)
    const body = [
      x.say(name ? 'inv.vote.empty.entity.body' : 'inv.vote.empty.group.body'),
      name && ongoing?.[0] ? x.say('inv.vote.empty.ongoing', { name, fund: ongoing[0] }) : '',
    ]
      .filter(Boolean)
      .join(' ')
    return (
      <div className="inv-page inv-vote">
        <CommitmentsNav current="votes" />
        {/* The filters stay when one of them chose the empty scope (D1 v57 2 a). */}
        {all > 0 && filters}
        <PageColumns
          sideWidth="320px"
          stay
          main={
            <EmptyState
              box
              icon="calendar"
              title={
                name
                  ? x.say('inv.vote.empty.entity', { name })
                  : x.say('inv.vote.empty.group', { name: group?.group.name ?? '' })
              }
            >
              {body}
            </EmptyState>
          }
          side={side}
        />
        {risk}
      </div>
    )
  }

  const rows = view.consultations
  const allToVote = rows.length > 0 && rows.every((c) => c.row.kind === 'to_vote')
  const main =
    rows.length === 0 && view.assemblies.length === 0 ? (
      // 2 b: the filters find nothing in a scope that has some.
      <EmptyState
        box
        icon="search"
        title={x.say('inv.vote.empty.filters')}
        action={
          <div className="iv-hstack">
            <ButtonLink href={ASSEMBLIES} variant="secondary">
              {x.say('inv.vote.empty.filters.clear')}
            </ButtonLink>
          </div>
        }
      >
        {x.say('inv.vote.empty.filters.body', { count: view.scope })}
      </EmptyState>
    ) : (
      <div className="inv-stack inv-gap24">
        {rows.length > 0 && (
          <section className="inv-vote__section" aria-labelledby="h-vote">
            <h2 className="iv-t-headline" id="h-vote">
              {x.say(allToVote ? 'inv.vote.h.to_vote' : 'inv.vote.h.consultations')}
            </h2>
            <EventList
              label={x.say(allToVote ? 'inv.vote.list.to_vote' : 'inv.vote.h.consultations')}
            >
              {rows.map((c) => (
                <ConsultationRow key={c.id} c={c} names={named(c.holders)} x={x} />
              ))}
            </EventList>
          </section>
        )}
        {view.assemblies.length > 0 && (
          <section className="inv-vote__section" aria-labelledby="h-asm">
            <h2 className="iv-t-headline" id="h-asm">
              {x.say('inv.vote.h.assemblies')}
            </h2>
            <AssemblyTable assemblies={view.assemblies} named={named} x={x} />
          </section>
        )}
        {example && (
          <p className="iv-t-footnote iv-muted inv-vote__demo">
            <DemoTag locale={x.l} />
            <span>{x.say('inv.vote.demo')}</span>
          </p>
        )}
      </div>
    )

  return (
    <div className="inv-page inv-vote">
      <CommitmentsNav current="votes" />
      {filters}
      <PageColumns sideWidth="320px" stay main={main} side={side} />
      {risk}
    </div>
  )
}

/**
 * A consultation's row (D1 v269, (suite) v57 3 a, 3 b, 7 b): to vote, voted (its result to come),
 * in progress for whom signs for none, or closed with its result in one line. Its date is the
 * close's.
 */
function ConsultationRow({
  c,
  names,
  x,
}: {
  c: ConsultationItem & { row: ReturnType<typeof consultationRow> }
  names: string
  x: Texts
}) {
  const closes = c.closesAt ?? ''
  const clock = closes ? parisClock(closes) : null
  const date = clock ? x.day(clock.day) : ''
  const long = clock ? longDate(clock.day, x) : ''
  const kind = c.row.kind
  const voted = c.row.holders
    .map((h) => h.voted?.at)
    .filter((at): at is string => Boolean(at))
    .sort()
    .at(-1)
  const reason =
    kind === 'to_vote'
      ? x.say('inv.vote.row.to_vote', {
          resolutions: count(x, 'inv.vote.resolutions', c.resolutions),
          date,
        })
      : kind === 'voted'
        ? x.say('inv.vote.row.voted', {
            voted: voted ? x.day(voted) : '',
            date,
            time: clock ? clockOf(clock.time, x) : '',
          })
        : kind === 'closed'
          ? x.say(
              singular(x, c.result?.adopted ?? 0)
                ? 'inv.vote.row.closed.one'
                : 'inv.vote.row.closed',
              {
                adopted: c.result?.adopted ?? 0,
                of: c.result?.of ?? c.resolutions,
                date,
              },
            )
          : x.say('inv.vote.row.ongoing', { date })
  const status = {
    to_vote: { tone: 'warning' as const, label: x.say('inv.vote.badge.to_vote') },
    voted: { tone: 'success' as const, label: x.say('inv.vote.badge.voted') },
    closed: { tone: 'neutral' as const, label: x.say('inv.vote.badge.closed') },
    ongoing: { tone: 'neutral' as const, label: x.say('inv.vote.badge.ongoing') },
  }[kind]
  return (
    <EventRow
      date={clock?.day ?? closes}
      kind={x.say('inv.vote.kind')}
      before={names}
      subject={c.fund.name}
      reason={reason}
      status={status}
      demo={c.example}
      href={`${ASSEMBLIES}/${c.id}`}
      linkAs={NextLink}
      sr={x.say(`inv.vote.sr.${kind}` as MessageKey, { entity: names, date: long })}
      locale={x.l}
    />
  )
}

/** « 14 décembre 2026 », as a link's name says a date. */
function longDate(day: string, x: Texts) {
  return new Intl.DateTimeFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`))
}

/**
 * The assemblies (D1 v269, (suite) v57 4 and 5): a coming one with its notice or « Convocation à
 * venir », a held one with its minutes or « Procès-verbal à venir », a cancelled one struck at its
 * date with its reason and its notice still readable.
 */
function AssemblyTable({
  assemblies,
  named,
  x,
}: {
  assemblies: AssemblyItem[]
  named: (holders: { id: string; name: string }[]) => string
  x: Texts
}) {
  const doc = (id: string, key: MessageKey) => (
    <NextLink key={key} className="iv-link iv-nowrap" href={`/documents/${id}`}>
      {x.say(key)}
      <span className="iv-sr">{x.say('inv.vote.doc.pdf')}</span>
    </NextLink>
  )
  const later = (key: MessageKey) => (
    <span key={key} className="iv-muted iv-nowrap">
      {x.say(key)}
    </span>
  )
  return (
    <DataTable
      id="asm"
      caption={x.say('inv.vote.table.caption')}
      hideCaption
      stack
      rowKey={(a) => a.id}
      rows={assemblies}
      columns={[
        {
          key: 'date',
          header: x.say('inv.vote.col.date'),
          cell: (a) => (a.status === 'cancelled' ? <s>{x.day(a.date)}</s> : x.day(a.date)),
        },
        {
          key: 'assembly',
          header: x.say('inv.vote.col.assembly'),
          cell: (a) => (
            <>
              {x.say(
                a.type === 'annual'
                  ? 'inv.vote.assembly.annual'
                  : a.type === 'extraordinary'
                    ? 'inv.vote.assembly.extraordinary'
                    : 'inv.vote.assembly.plain',
              )}
              <br />
              <span className="iv-t-caption iv-muted">
                {a.fund.name}
                <br />
                {named(a.holders)}
              </span>
              {a.cancelled && (
                <>
                  <br />
                  <span className="iv-t-caption">
                    {x.say('inv.vote.assembly.cancelled.why', {
                      date: x.day(a.cancelled.at),
                      reason: a.cancelled.reason,
                    })}
                  </span>
                </>
              )}
              {a.example && (
                <>
                  <br /> <DemoTag locale={x.l} />
                </>
              )}
            </>
          ),
        },
        {
          key: 'state',
          header: x.say('inv.vote.col.state'),
          cell: (a) =>
            a.status === 'cancelled' ? (
              <Badge tone="error">{x.say('inv.vote.assembly.cancelled')}</Badge>
            ) : (
              <Badge>
                {x.say(
                  a.status === 'held' ? 'inv.vote.assembly.held' : 'inv.vote.assembly.announced',
                )}
              </Badge>
            ),
        },
        {
          key: 'docs',
          header: x.say('inv.vote.col.documents'),
          cell: (a) => (
            <span className="inv-vote__docs">
              {/* A convocation is « à venir » only before the meeting: once held, its minutes. */}
              {a.convocation
                ? doc(a.convocation.id, 'inv.vote.doc.convocation')
                : a.status === 'announced' && later('inv.vote.doc.convocation.later')}
              {a.status === 'held' &&
                (a.minutes
                  ? doc(a.minutes.id, 'inv.vote.doc.minutes')
                  : later('inv.vote.doc.minutes.later'))}
            </span>
          ),
        },
      ]}
      locale={x.l}
    />
  )
}
