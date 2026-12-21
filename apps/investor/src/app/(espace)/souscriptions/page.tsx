import { Badge, ButtonLink, DataTable, EmptyState, OwnerBadge, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import { HolderFilter } from '@/components/holder-filter'
import { entityOf } from '@/components/team-subscriptions'
import {
  companyOfOrder,
  holderChoice,
  holderOptions,
  powersAccepted,
  shownFor,
} from '@/lib/company-file'
import { readMyCompanies } from '@/lib/company-file-read'
import { api, holderId } from '@/lib/core'
import { deletedOf } from '@/lib/drafts'
import { groupId, readGroup } from '@/lib/group'
import { fundOf, IN_PROGRESS } from '@/lib/orders'
import { stepsOf } from '@/lib/steps'
import {
  FINISHED,
  type FinishedRow,
  finishedRows,
  LP_NOT_ONGOING,
  lpRow,
  type OngoingRow,
  ongoingRow,
} from '@/lib/subscriptions-list'
import { sayer } from '@/lib/text'
import { readTunnel } from '@/lib/tunnel'

/**
 * INV-33 « Mes souscriptions » (D1 v175 and v176 `Souscriptions`, `MSouscriptions`), reached
 * from « Voir toutes » on the home page, with no menu entry: « En cours », the newest first, each
 * row to its tracking, which leads to the journey where the client acts; then « Terminées »,
 * from the operations of the portfolio (the amount paid with its entry fee) and the orders
 * refused or cancelled. An LP team's orders in progress join « En cours » from their tunnels
 * (D1 (suite) v11 `EntiteAChoisir`), each row to the tunnel where it stands.
 */
export default async function SubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<{ supprime?: string; le?: string; titulaire?: string }>
}) {
  const x = await sayer()
  const { supprime, le, titulaire } = await searchParams
  const holder = await holderId()
  // His companies (D1 (suite) v64 4 c): their orders and units join his, each « Au nom de … ».
  const companies = await readMyCompanies()
  const [all, catalogue, book, me, theirBooks] = await Promise.all([
    api.subscriptions(),
    api.catalogue(),
    holder ? api.positions(holder) : null,
    api.me(),
    Promise.all(
      companies.map(async (c) => ({
        company: c,
        positions: powersAccepted(c) ? ((await api.positions(c.holderId))?.positions ?? []) : [],
      })),
    ),
  ])
  const choice = holderChoice(titulaire, companies)
  const subs = all.filter((s) => shownFor(choice, s.holderId, companies))
  // « Titulaire » appears once a line is in a company's name.
  const filtered =
    all.some((s) => companyOfOrder(s, companies)) || theirBooks.some((b) => b.positions.length)
  const positions = [
    ...(choice === 'all' || choice === 'mine' ? (book?.positions ?? []) : []),
    ...theirBooks
      .filter((b) => choice === 'all' || choice === b.company.holderId)
      .flatMap((b) => b.positions),
  ]
  // « Au nom de … » under a line in a company's name, by order and by operation.
  const named = new Map<string, string>([
    ...all.flatMap((s) => {
      const c = companyOfOrder(s, companies)
      return c ? [[s.id, c.name] as [string, string]] : []
    }),
    ...theirBooks.flatMap((b) =>
      b.positions.flatMap((p) =>
        p.operations.map((o) => [o.id, b.company.name] as [string, string]),
      ),
    ),
  ])
  const inName = <R extends { line: string }>(row: R, key: string): R => {
    const name = named.get(key)
    return name
      ? {
          ...row,
          line: [row.line, x.say('inv.cf.holder.for', { company: name })]
            .filter(Boolean)
            .join(' · '),
        }
      : row
  }
  const ongoing = subs
    .filter((s) => IN_PROGRESS.includes(s.status))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  // The timelines name who acts on an order in progress; the reason and the refund of one that
  // ended without units come from its timeline and its payments.
  const closed = subs.filter((s) => s.status === 'rejected' || s.status === 'cancelled')
  const [ongoingLines, closedLines, closedPayments] = await Promise.all([
    Promise.all(ongoing.map((s) => api.timeline(s.id))),
    Promise.all(closed.map((s) => api.timeline(s.id))),
    Promise.all(closed.map((s) => api.payments(s.id))),
  ])
  const ended = new Map(
    closed.map((s, i) => [
      s.id,
      { timeline: closedLines[i] ?? [], payments: closedPayments[i] ?? [] },
    ]),
  )

  const retail: OngoingRow[] = ongoing.map((sub, i) => {
    const { fund, shareClass } = fundOf(sub, catalogue)
    return inName(
      ongoingRow(
        sub,
        sub.fund?.name ?? fund?.name ?? '',
        sub.shareClass?.code ?? shareClass?.code ?? null,
        stepsOf(sub, ongoingLines[i] ?? [], x),
        x,
        me?.user.id,
      ),
      sub.id,
    )
  })
  // An LP team's orders still on their way (D1 (suite) v11 `EntiteAChoisir`): each read from its
  // tunnel, never through the retail steps; one whose tunnel the session cannot read is left out.
  // Neither one the sales contact has not sent yet (`initiated`: « Nothing yet », foundations 7.2)
  // nor a confirmed commitment, terminal in `core`, which INV-70 « Engagements » shows.
  const lp = subs.filter((s) => s.channel === 'institutional' && !LP_NOT_ONGOING.has(s.status))
  const group =
    lp.length > 0
      ? await groupId()
          .then((id) => (id ? readGroup(id) : null))
          .catch(() => null)
      : null
  const holders = group
    ? { name: group.group.name, holders: group.entities.map((e) => e.holderId) }
    : null
  const lpRows = (
    await Promise.all(
      lp.map(async (sub) => {
        const t = await readTunnel(sub.id).catch(() => null)
        if (!t) return null
        const { entity } = await entityOf(t, holders, x)
        return lpRow(sub, t, entity, x, me?.user.id)
      }),
    )
  ).filter((r) => r !== null)
  const now: OngoingRow[] = [...retail, ...lpRows].sort((a, b) => b.on.localeCompare(a.on))
  const done: FinishedRow[] = finishedRows(
    subs.filter((s) => FINISHED.includes(s.status)),
    positions,
    catalogue,
    ended,
    x,
    me?.user.id,
  ).map((row) => inName(row, row.key))
  const filter = filtered && (
    <HolderFilter
      label={x.say('inv.cf.holder.label')}
      options={holderOptions(companies, x)}
      value={choice}
    />
  )
  // A draft she just deleted (D1 v236 `SouscriptionsBrouillonSupprime`): its fund and the day she
  // started it, from the tracking she left; nothing is said of a fund the catalogue does not hold.
  const gone = deletedOf({ supprime, le }, catalogue)
  const deleted = gone && (
    <StatusBanner tone="success" wide title={x.say('inv.draft.deleted.title')} locale={x.l}>
      {x.say('inv.draft.deleted.body', { fund: gone.fund, date: x.day(gone.day) })}
    </StatusBanner>
  )
  const funds = (variant: 'primary' | 'secondary') => (
    <ButtonLink variant={variant} href="/souscrire" as={NextLink} className="inv-block-narrow">
      {x.say('inv.subs.funds')}
    </ButtonLink>
  )

  // A new account: one empty state for both lists (D1 v175 `SouscriptionsAucune`).
  if (now.length === 0 && done.length === 0) {
    return (
      <div className="inv-page inv-subs">
        {deleted}
        <section className="inv-stack" aria-label={x.say('inv.subs.none')}>
          <EmptyState
            box
            icon="portfolio"
            title={x.say('inv.subs.none')}
            headingLevel="h3"
            action={funds('primary')}
          >
            {x.say('inv.subs.none.body')}
          </EmptyState>
        </section>
        <p className="iv-t-caption iv-muted">{x.say('inv.risk')}</p>
      </div>
    )
  }
  return (
    <div className="inv-page inv-subs">
      {deleted}
      {filter}
      {now.length > 0 ? (
        <DataTable<OngoingRow>
          id="cap-cours"
          caption={x.say('inv.subs.ongoing')}
          note={x.say('inv.subs.ongoing.note')}
          stack
          rowLink
          rows={now}
          rowKey={(row) => row.id}
          columns={[
            {
              key: 'fund',
              header: x.say('inv.subs.col.fund'),
              cell: (row) => (
                <NextLink className="iv-link iv-rowlink" href={row.href}>
                  {row.name}
                </NextLink>
              ),
              sub: (row) => row.line,
            },
            { key: 'since', header: x.say('inv.subs.col.since'), cell: (row) => row.since },
            {
              key: 'amount',
              header: x.say('inv.subs.col.amount'),
              numeric: true,
              cell: (row) => row.amount,
            },
            {
              key: 'status',
              header: x.say('inv.subs.col.status'),
              cell: (row) => (
                <>
                  <Badge tone={row.status.tone}>{row.status.label}</Badge>
                  {row.status.reason && (
                    <span className="iv-t-caption iv-muted"> {row.status.reason}</span>
                  )}
                </>
              ),
            },
            {
              key: 'owner',
              header: x.say('inv.subs.col.owner'),
              cell: (row) => (
                <OwnerBadge
                  owner={row.owner.who}
                  label={row.owner.who === 'other' ? row.owner.label : undefined}
                  locale={x.l}
                />
              ),
            },
          ]}
          locale={x.l}
        />
      ) : (
        // Nothing in progress (D1 v175 `SouscriptionsFinies`).
        <section className="inv-stack" aria-labelledby="h-cours">
          <h2 className="iv-t-title-3" id="h-cours">
            {x.say('inv.subs.ongoing')}
          </h2>
          <EmptyState
            box
            icon="document"
            title={x.say('inv.subs.ongoing.none')}
            headingLevel="h3"
            action={funds('secondary')}
          >
            {x.say('inv.subs.ongoing.none.body')}
          </EmptyState>
        </section>
      )}
      {done.length > 0 ? (
        <DataTable<FinishedRow>
          id="cap-fini"
          caption={x.say('inv.subs.done')}
          note={x.say('inv.subs.done.note')}
          stack
          rows={done}
          rowKey={(row) => row.key}
          columns={[
            {
              key: 'fund',
              header: x.say('inv.subs.col.fund'),
              cell: (row) => (
                <>
                  {row.name}
                  <br />
                  <span className="iv-t-caption iv-muted">{row.line}</span>
                  {row.reason && (
                    <>
                      <br />
                      {/* One line on a wide screen, the reason cut inside its quotes. */}
                      <span
                        className={
                          row.reason.oneLine
                            ? 'iv-t-caption inv-reason inv-reason--cut'
                            : 'iv-t-caption'
                        }
                      >
                        <span className="inv-reason__lead">{row.reason.before}</span>
                        <span className="inv-reason__cut">{row.reason.quote}</span>
                        <span className="inv-reason__lead">{row.reason.after}</span>
                        {row.href && (
                          <>
                            {' '}
                            <NextLink className="iv-link" href={row.href}>
                              {x.say('inv.subs.see')}
                            </NextLink>
                          </>
                        )}
                      </span>
                    </>
                  )}
                </>
              ),
            },
            { key: 'ended', header: x.say('inv.subs.col.ended'), cell: (row) => row.endedOn },
            {
              key: 'paid',
              header: x.say('inv.subs.col.paid'),
              numeric: true,
              cell: (row) => (
                <>
                  {row.paid}
                  {row.refunded && (
                    <>
                      <br />
                      <span className="iv-t-caption iv-muted">{row.refunded}</span>
                    </>
                  )}
                </>
              ),
            },
            {
              key: 'units',
              header: x.say('inv.subs.col.units'),
              numeric: true,
              cell: (row) => row.units,
            },
            {
              key: 'status',
              header: x.say('inv.subs.col.status'),
              cell: (row) => <Badge tone={row.status.tone}>{row.status.label}</Badge>,
            },
          ]}
          locale={x.l}
        />
      ) : (
        // Nothing finished yet (D1 v175 `SouscriptionsPremiere`).
        <section className="inv-stack" aria-labelledby="h-fini">
          <h2 className="iv-t-title-3" id="h-fini">
            {x.say('inv.subs.done')}
          </h2>
          <EmptyState box icon="portfolio" title={x.say('inv.subs.done.none')} headingLevel="h3">
            {x.say('inv.subs.done.none.body')}
          </EmptyState>
        </section>
      )}
      {done.length > 0 && <p className="iv-t-caption iv-muted">{x.say('inv.subs.paid.note')}</p>}
      <p className="iv-t-caption iv-muted">{x.say('inv.risk')}</p>
    </div>
  )
}
