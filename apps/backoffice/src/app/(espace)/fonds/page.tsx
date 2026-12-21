import { Badge, ButtonLink, DemoTag, EmptyState, Icon, Select } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import './funds.css'
import {
  FUND_GROUPS,
  type FundGroup,
  type FundListItem,
  formOf,
  fundList,
  fundMatches,
  groupOf,
  hourText,
  type NextDate,
  windowOf,
} from '../../../lib/fund-list'
import { UNAVAILABLE } from '../../../lib/funds'
import { type Words, words } from '../../../lib/say'
import { FilterForm } from '../_parts/client'
import { one, Page, type Query } from '../_parts/frame'

export const dynamic = 'force-dynamic'

const TONE: Record<FundGroup, 'success' | 'neutral' | 'warning' | 'info'> = {
  open: 'success',
  closed: 'neutral',
  pre_liquidation: 'warning',
  liquidation: 'warning',
  liquidated: 'neutral',
  institutional: 'info',
}

/**
 * BO-60 « Fonds » (D3 v160 `BO-60-fonds`, `-etats`; at 390 px `-390`, a list of cards): every
 * fund, grouped by where it stands, with its window, its next date and its classes' ISIN codes.
 * The filters are read by the server from the address, so a link keeps them. A row opens BO-61
 * for who may open it; the head's links, for who may open them (#897).
 */
export default async function Funds({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const q = one(query.q) ?? ''
  const wanted = FUND_GROUPS.find((g) => g === one(query.statut)) ?? null
  const read = await fundList()
  if (read === null) notFound()
  if (read === UNAVAILABLE)
    return (
      <Page title={say('bo.funds.title')}>
        <p className="iv-note">{say('bo.funds.unavailable')}</p>
      </Page>
    )
  const now = new Date()
  const grouped = read.items.map((f) => ({ f, group: groupOf(f) }))
  const kept = grouped.filter((x) => (!wanted || x.group === wanted) && fundMatches(x.f, q))
  // BO-62 is a fund's page: its link opens the first fund open to subscription, else the first.
  const navFund = (grouped.find((x) => x.group === 'open') ?? grouped[0])?.f
  const n = kept.length
  const counted =
    wanted && !q
      ? say(n === 1 ? 'bo.funds.count.group.one' : 'bo.funds.count.group', {
          n,
          group: say(`bo.funds.in.${wanted}`),
        })
      : say(
          n === 1 || (n === 0 && locale === 'fr') ? 'bo.funds.count.one' : 'bo.funds.count.many',
          { n },
        )
  const stamp = { date: w.date(now.toISOString()), time: w.time(now.toISOString()) }
  const groups = FUND_GROUPS.map((group) => ({
    group,
    rows: kept.filter((x) => x.group === group).map((x) => x.f),
  })).filter((g) => g.rows.length > 0)
  const labels = [
    say('bo.funds.col.fund'),
    say('bo.funds.col.status'),
    say('bo.funds.col.window'),
    say('bo.funds.col.next'),
    say('bo.funds.col.classes'),
  ]
  return (
    <Page title={say('bo.funds.title')}>
      <div className="bo-head">
        <p className="bo-lede bo60-lede">
          {say(read.may.fund ? 'bo.funds.lede' : 'bo.funds.lede.read')}
        </p>
        <div className="bo-actions">
          {read.may.nav && navFund && (
            <Link
              className="iv-button iv-button--secondary"
              href={`/fonds/${navFund.id}/valeurs-liquidatives`}
            >
              {say('bo.funds.navs')}
            </Link>
          )}
          {read.may.events && (
            <Link className="iv-button iv-button--secondary" href="/operations/echeances">
              {say('bo.funds.events')}
            </Link>
          )}
        </div>
      </div>
      <div className="bo-head">
        <FilterForm className="bo-filters bo60-filters">
          <Select
            name="statut"
            label={say('bo.funds.filter.status')}
            defaultValue={wanted ?? ''}
            // A value a group, with the badge's word and its number; the field shows the word
            // alone (D3 v208, #909 state 1).
            options={[
              {
                value: '',
                label: say('bo.funds.filter.counted', {
                  word: say('bo.funds.filter.all'),
                  n: grouped.length,
                }),
                short: say('bo.funds.filter.all'),
              },
              ...FUND_GROUPS.map((value) => ({
                value,
                label: say('bo.funds.filter.counted', {
                  word: say(`bo.funds.status.${value}`),
                  n: grouped.filter((x) => x.group === value).length,
                }),
                short: say(`bo.funds.status.${value}`),
              })),
            ]}
            locale={locale}
          />
          <div className="iv-field bo60-q">
            <label className="iv-field__label" htmlFor="bo60-q">
              {say('bo.funds.filter.q')}
            </label>
            <div className="iv-input iv-input--search">
              <Icon name="search" size="sm" />
              <input id="bo60-q" type="search" name="q" defaultValue={q} />
            </div>
          </div>
        </FilterForm>
      </div>
      {n === 0 ? (
        <EmptyState
          icon="search"
          title={q ? say('bo.funds.empty', { q }) : say('bo.funds.empty.status')}
          action={
            <ButtonLink as={Link} variant="secondary" href="/fonds">
              {say('bo.funds.empty.clear')}
            </ButtonLink>
          }
        >
          {/* Without a text, the body says the status, not how a fund is found (#909 state 4). */}
          {q || !wanted
            ? say('bo.funds.empty.text')
            : say('bo.funds.empty.status.text', { word: say(`bo.funds.status.${wanted}`) })}
        </EmptyState>
      ) : (
        <>
          {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
          <div
            className="iv-datatable-wrap bo60-table"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
            tabIndex={0}
            role="region"
            aria-labelledby="bo60-cap"
          >
            <table
              className={`iv-datatable iv-datatable--compact${read.may.fund ? ' iv-datatable--rowlink' : ''}`}
            >
              <caption id="bo60-cap">
                {counted}
                <small>
                  {say(wanted ? 'bo.funds.caption.at' : 'bo.funds.caption.text', stamp)}
                </small>
              </caption>
              <thead>
                <tr>
                  {labels.map((l) => (
                    <th key={l} scope="col">
                      {l}
                    </th>
                  ))}
                </tr>
              </thead>
              {groups.map(({ group, rows }) => (
                <tbody key={group}>
                  <tr className="bo60-group">
                    <th scope="colgroup" colSpan={5}>
                      {say(`bo.funds.group.${group}`)}{' '}
                      <span className="iv-muted">{rows.length}</span>
                    </th>
                  </tr>
                  {rows.map((f) => (
                    <FundRow key={f.id} f={f} group={group} opens={read.may.fund} w={w} />
                  ))}
                </tbody>
              ))}
            </table>
          </div>
          <div className="bo60-phone">
            <p className="bo-sub">{say('bo.funds.phone.caption', { count: counted, ...stamp })}</p>
            {groups.map(({ group, rows }) => (
              <section key={group} className="bo60-phone__group">
                <h2 className="bo-fgroup">
                  {say('bo.funds.phone.group', {
                    group: say(`bo.funds.group.${group}`),
                    n: rows.length,
                  })}
                </h2>
                <ul className="bo-flist" aria-label={say(`bo.funds.group.${group}`)}>
                  {rows.map((f) => (
                    <FundCard
                      key={f.id}
                      f={f}
                      group={group}
                      opens={read.may.fund}
                      labels={labels}
                      w={w}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </Page>
  )
}

type Cell = { f: FundListItem; group: FundGroup; opens: boolean; w: Words }

/** The name and the line under it: its form, or the demonstration mark of an LP example. */
function NameCell({ f, group, opens, w }: Cell) {
  const { say, locale } = w
  const form = formOf(f)
  return (
    <>
      {opens ? (
        <Link className="iv-link iv-rowlink" href={`/fonds/${f.id}`}>
          <b>{f.name}</b>
        </Link>
      ) : (
        <b>{f.name}</b>
      )}
      <small>
        {group === 'institutional' ? (
          <DemoTag locale={locale} />
        ) : form.key === 'bo.funds.form.unpublished' ? (
          <span className="iv-muted">{say(form.key)}</span>
        ) : (
          say(form.key, { form: form.form ?? '' })
        )}
      </small>
    </>
  )
}

function WindowCell({ f, group, w }: Cell) {
  const { say } = w
  const win = windowOf(f, group)
  return (
    <>
      {say(win.key)}
      {win.sub && (
        <small>
          {say(win.sub.key, win.sub.date ? { date: w.date(`${win.sub.date}T12:00:00Z`) } : {})}
        </small>
      )}
    </>
  )
}

/** « Prochaine date »: « Aucune » is said to a screen reader only in the table (D3 v160). */
function NextCell({ f, group, w, phone }: Cell & { phone?: boolean }) {
  const { say, locale } = w
  const next: NextDate | null = f.nextDate ?? null
  if (next) {
    return (
      <>
        <span className="iv-nowrap">{w.date(`${next.day}T12:00:00Z`)}</span>
        <small>
          {next.kind === 'centralisation'
            ? say('bo.funds.next.centralisation', { time: hourText(next.time, locale) })
            : say(`bo.funds.next.${next.kind}`)}
          {next.kind !== 'centralisation' && next.example && (
            <>
              {' '}
              <DemoTag locale={locale} />
            </>
          )}
        </small>
      </>
    )
  }
  if (group === 'open') return <span className="iv-muted">{say('bo.funds.next.unpublished')}</span>
  if (phone) return <span className="iv-muted">{say('bo.funds.next.none')}</span>
  return (
    <>
      <span className="iv-muted" aria-hidden="true" />
      <span className="iv-sr">{say('bo.funds.next.none')}</span>
    </>
  )
}

function ClassesCell({ f, group, w }: Cell) {
  const { say } = w
  if (group === 'institutional' && !f.shareClasses.some((c) => c.isin)) {
    return (
      <>
        {say('bo.funds.classes.all')}
        <small className="iv-muted">{say('bo.funds.classes.isins_unpublished')}</small>
      </>
    )
  }
  return (
    <ul className="bo-isins">
      {f.shareClasses.map((c) => (
        <li key={c.id}>
          <b>{c.code}</b>{' '}
          {c.isin ?? <span className="iv-muted">{say('bo.funds.isin.unpublished')}</span>}
        </li>
      ))}
    </ul>
  )
}

function FundRow(cell: Cell) {
  const { say } = cell.w
  return (
    <tr>
      <td>
        <NameCell {...cell} />
      </td>
      <td>
        <Badge tone={TONE[cell.group]}>{say(`bo.funds.status.${cell.group}`)}</Badge>
      </td>
      <td>
        <WindowCell {...cell} />
      </td>
      <td>
        <NextCell {...cell} />
      </td>
      <td>
        <ClassesCell {...cell} />
      </td>
    </tr>
  )
}

/** A fund at 390 px (D3 v160 `BO-60-fonds-390`): no badge, its group says where it stands. */
function FundCard({ labels, ...cell }: Cell & { labels: string[] }) {
  return (
    <li>
      <NameCell {...cell} />
      <dl className="bo-flist__kv">
        <div>
          <dt>{labels[2]}</dt>
          <dd>
            <WindowCell {...cell} />
          </dd>
        </div>
        <div>
          <dt>{labels[3]}</dt>
          <dd>
            <NextCell {...cell} phone />
          </dd>
        </div>
      </dl>
      <ClassesCell {...cell} />
    </li>
  )
}
