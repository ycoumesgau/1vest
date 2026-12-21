import { Icon, PageColumns, Select, TextArea, TextField } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { short } from '../../../../../lib/formats'
import {
  classNavs,
  fundOffice,
  fundRows,
  fundSheet,
  type NavLine,
  opens,
  type SheetClass,
  UNAVAILABLE,
} from '../../../../../lib/funds'
import { type Words, words } from '../../../../../lib/say'
import { ViewSwitch } from '../../../_parts/client'
import { Outcome, one, Page, type Query } from '../../../_parts/frame'
import { Region } from '../../../_parts/region'
import { addNavAction } from '../actions'
import { FundJump, NavChart } from '../fields'
import { AddWhenFilled } from './add-when-filled'
import { NavAttach } from './attach'
import '../fund.css'

export const dynamic = 'force-dynamic'

/**
 * BO-62 « Valeurs liquidatives » (#572; D3 v145 `BO-62-vl`): a fund chosen in the catalogue, a
 * class by the address (`?part=A`), its curve and its history, newest first, each value with its
 * source, who entered it and whether a centralisation used it. The middle office adds a value
 * (`nav.manage`), the only one to see the page (screen inventory). A value is added, never
 * changed here: once used, `core` refuses to change it.
 */
export default async function Page62({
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
  const [fund, office, rows] = await Promise.all([fundSheet(id), fundOffice(id), fundRows()])
  if (fund === UNAVAILABLE || office === UNAVAILABLE) {
    return (
      <Page title={say('bo.navs.title')}>
        <p className="iv-note">{say('bo.fs.unavailable')}</p>
      </Page>
    )
  }
  // BO-62 is the middle office's (screen inventory, `nav.manage`): others, nothing.
  if (!fund || !opens(office, 'nav')) notFound()
  const classes = fund.shareClasses
  const cls = classes.find((c) => c.code === one(query.part)) ?? classes[0]
  const cursor = one(query.apres)
  const navs = cls ? await classNavs(cls.id, cursor) : null
  const page = `/fonds/${fund.id}/valeurs-liquidatives`
  const may = office.may.nav
  // The fund is in the list even when the catalogue's pages stopped before it.
  const funds = rows.some((r) => r.id === fund.id)
    ? rows
    : [{ id: fund.id, name: fund.name }, ...rows]
  return (
    <Page title={say('bo.navs.title')}>
      <Outcome query={query} w={w} />
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href={`/fonds/${fund.id}`}>
          <Icon name="chevron-left" />
          {fund.name}
        </Link>
      </div>
      <div className="bo-head">
        <div className="bo-filters">
          <div className="bo62-fund">
            <FundJump
              label={say('bo.navs.fund')}
              value={fund.id}
              options={funds.map((f) => ({ value: f.id, label: f.name }))}
              locale={locale}
            />
          </div>
        </div>
        {cls && (
          <div className="bo62-classes">
            <ViewSwitch
              label={say('bo.fs.classPicker')}
              name="part"
              value={cls.code}
              options={classes.map((c) => ({
                value: c.code,
                label: say(c.status === 'draft' ? 'bo.fs.classLabel.draft' : 'bo.fs.classLabel', {
                  code: c.code,
                }),
              }))}
            />
          </div>
        )}
      </div>
      {cls && (
        <PageColumns
          sideLabel={say('bo.navs.add')}
          main={
            <div className="bo-stack bo-stack--lg">
              <Curve cls={cls} w={w} />
              {navs === UNAVAILABLE ? (
                <p className="iv-note">{say('bo.navs.unavailable')}</p>
              ) : (
                <History
                  cls={cls}
                  items={navs?.items ?? []}
                  next={
                    navs?.next
                      ? `${page}?part=${encodeURIComponent(cls.code)}&apres=${encodeURIComponent(navs.next)}`
                      : null
                  }
                  w={w}
                />
              )}
            </div>
          }
          side={
            may ? (
              <form
                id="bo62-ajout"
                className="iv-box"
                aria-labelledby="bo62-ajout-titre"
                action={addNavAction}
              >
                <input type="hidden" name="fund" value={fund.id} />
                <input type="hidden" name="code" value={cls.code} />
                <div className="iv-box__head">
                  <h2 className="iv-box__title" id="bo62-ajout-titre">
                    {say('bo.navs.add')}
                  </h2>
                </div>
                <div className="bo-stack">
                  <Select
                    className="bo-fill"
                    label={say('bo.navs.add.class')}
                    name="shareClassId"
                    defaultValue={cls.id}
                    options={classes.map((c) => ({
                      value: c.id,
                      label: say('bo.fs.classLabel', { code: c.code }),
                    }))}
                    locale={locale}
                  />
                  <TextField
                    className="bo-fill"
                    label={say('bo.navs.add.date')}
                    name="date"
                    inputMode="numeric"
                    icon="calendar"
                    help={say('bo.navs.add.date.help')}
                    required
                    locale={locale}
                  />
                  <TextField
                    className="bo-fill"
                    label={say('bo.navs.add.value')}
                    name="value"
                    inputMode="decimal"
                    suffix="€"
                    required
                    locale={locale}
                  />
                  <TextArea
                    className="bo-fill"
                    label={say('bo.navs.add.source')}
                    name="source"
                    help={say('bo.navs.add.source.help')}
                    rows={2}
                    maxLength={200}
                    locale={locale}
                  />
                  <NavAttach
                    fundId={fund.id}
                    words={{
                      attach: say('bo.navs.add.attach'),
                      see: say('bo.navs.add.attach.see'),
                      failed: say('bo.fs.add.kid.failed'),
                      cap: say('bo.fs.add.kid.cap'),
                      meta: {
                        one: say('bo.fs.add.kid.meta.one'),
                        many: say('bo.fs.add.kid.meta.many'),
                        none: say('bo.fs.add.kid.meta.none'),
                      },
                    }}
                    locale={locale}
                  />
                </div>
                <div className="iv-box__foot">
                  <AddWhenFilled label={say('bo.navs.add.submit')} />
                  <p className="iv-note bo61-note">
                    <Icon name="info" />
                    <span>{say('bo.navs.add.required')}</span>
                  </p>
                </div>
              </form>
            ) : null
          }
        />
      )}
    </Page>
  )
}

/** « Valeur liquidative, part A, en euros »: the kit's curve, oldest first. */
function Curve({ cls, w }: { cls: SheetClass; w: Words }) {
  const { say } = w
  const points = cls.navHistory.map((n) => ({ date: n.date, value: Number(n.value) }))
  const first = points[0]
  const last = points.at(-1)
  return (
    <NavChart
      title={say('bo.navs.chart')}
      note={say('bo.navs.chart.note', { code: cls.code })}
      points={points}
      summary={
        first && last
          ? say('bo.navs.chart.summary', {
              code: cls.code,
              n: String(points.length),
              from: w.date(first.date),
              to: w.date(last.date),
            })
          : say('bo.navs.history.none')
      }
      asOf={last ? say('bo.navs.chart.asOf', { date: w.date(last.date) }) : ''}
      currency={cls.currency}
      locale={w.locale}
    />
  )
}

/** « 158,51 € » from `core`'s « 158.510000 »: two decimals at least, the ones it holds after. */
const navAmount = (value: string, currency: string, locale: 'fr' | 'en') =>
  new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  })
    .format(Number(value))
    .replace(/ /g, ' ')

/** « Historique, part A »: the class's values, newest first, a hundred a page. */
function History({
  cls,
  items,
  next,
  w,
}: {
  cls: SheetClass
  items: NavLine[]
  next: string | null
  w: Words
}) {
  const { say, locale } = w
  return (
    <div className="bo-stack">
      <Region cls="iv-datatable-wrap" by="bo62-hist">
        <table className="iv-datatable iv-datatable--dense">
          <caption id="bo62-hist">
            {say('bo.navs.history', { code: cls.code })}
            <small>
              {items.length === 0
                ? say('bo.navs.history.none')
                : next
                  ? say('bo.navs.history.recent', { n: String(items.length) })
                  : items.length === 1
                    ? say('bo.navs.history.one')
                    : say('bo.navs.history.count', { n: String(items.length) })}
            </small>
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: 132 }}>
                {say('bo.navs.col.date')}
              </th>
              <th scope="col" className="is-num" style={{ width: 84 }}>
                {say('bo.navs.col.value')}
              </th>
              <th scope="col">{say('bo.navs.col.source')}</th>
              <th scope="col" style={{ width: 112 }}>
                {say('bo.navs.col.entered')}
              </th>
              <th scope="col" style={{ width: 196 }}>
                {say('bo.navs.col.state')}
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((n) => (
              <tr key={n.id}>
                <td className="iv-nowrap">{w.date(n.date)}</td>
                <td className="is-num iv-nowrap">{navAmount(n.value, cls.currency, locale)}</td>
                <td className="bo62-source">
                  {n.sourceDocumentId ? (
                    <a
                      aria-haspopup="dialog"
                      className="iv-link"
                      href={`/piece/${encodeURIComponent(n.sourceDocumentId)}`}
                    >
                      {n.source}
                    </a>
                  ) : (
                    n.source
                  )}
                </td>
                <td>
                  {n.enteredBy ? short(n.enteredBy.name ?? '') : say('bo.navs.entered.seed')}
                  <small>{say('bo.navs.entered.on', { date: w.date(n.enteredAt) })}</small>
                </td>
                <td>
                  {n.usedBy && (
                    <span className="bo62-state">
                      <Icon name="lock" size="sm" />
                      <span>
                        {say('bo.navs.locked')}
                        <small>
                          {say('bo.navs.locked.by', { date: w.date(n.usedBy.cutOffDate) })}
                        </small>
                      </span>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Region>
      {next && (
        <Link className="iv-link bo-start" href={next} scroll={false}>
          {say('bo.navs.more')}
        </Link>
      )}
    </div>
  )
}
