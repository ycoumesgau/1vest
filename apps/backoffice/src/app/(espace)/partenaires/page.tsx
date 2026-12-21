import { Badge, Icon, Select } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import './firms.css'
import { firms } from '../../../lib/core'
import {
  AGREEMENT_FILTER,
  AGREEMENT_TONE,
  agreementSub,
  assetsText,
  type FirmLine,
  heldText,
  matches,
} from '../../../lib/firms'
import { words } from '../../../lib/say'
import { FilterForm } from '../_parts/client'
import { Outcome, one, Page, type Query } from '../_parts/frame'
import { Down } from './retrocessions/down'
import { PartnerTabs } from './tabs'

export const dynamic = 'force-dynamic'

/**
 * BO-50 « Cabinets » (D3 v145 `BO-50-partenaires`; at 390 px, D3 v176 `BO-50-partenaires-390`,
 * the kit's stacked table): the partner firms, by name, with their
 * clients, their assets at the latest NAV, their orders in progress and the state of their
 * distribution agreement. The filters are read by the server from the address, so a link keeps
 * them. A firm opens its record (BO-51). The statements on hold are counted on the tab for the
 * middle office only, the role `core` serves them to.
 */
export default async function Firms({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const f = { q: one(query.q) ?? '', convention: one(query.convention) ?? '' }
  const read = await firms.list()
  if (read.status === 404) notFound()
  if (read.status !== 200)
    return (
      <Page title={say('bo.part.tabs')}>
        <PartnerTabs current="firms" w={w} />
        <Down title={say('bo.firms.unavailable')} href="/partenaires" w={w} />
      </Page>
    )
  const lines = read.body
  const wanted = AGREEMENT_FILTER.find((s) => s === f.convention) ?? null
  const kept = lines.filter((l) => matches(l, f.q) && (!wanted || l.agreement.status === wanted))
  const counted = lines.filter((l) => l.held !== null)
  const held = counted.reduce((n, l) => n + (l.held ?? 0), 0)
  const now = new Date().toISOString()
  const labels = [
    say('bo.firms.col.firm'),
    say('bo.firms.col.clients'),
    say('bo.firms.col.assets'),
    say('bo.firms.col.orders'),
    say('bo.firms.col.agreement'),
  ]
  const row = (l: FirmLine) => (
    <tr key={l.id}>
      <td data-label={labels[0]}>
        <Link className="iv-link" href={`/partenaires/${l.id}`}>
          <b>{l.name}</b>
        </Link>
        {l.city && <span className="bo-sub">{l.city}</span>}
      </td>
      <td className="is-num" data-label={labels[1]}>
        {l.clients}
      </td>
      <td className="is-num" data-label={labels[2]}>
        {assetsText(l, w)}
      </td>
      <td className="is-num" data-label={labels[3]}>
        {l.inProgress}
      </td>
      <td data-label={labels[4]}>
        <Badge tone={AGREEMENT_TONE[l.agreement.status]}>
          {say(`bo.firms.agreement.${l.agreement.status}`)}
        </Badge>
        {agreementSub(l.agreement, w) && (
          <span className="bo-sub">{agreementSub(l.agreement, w)}</span>
        )}
      </td>
    </tr>
  )
  return (
    <Page title={say('bo.part.tabs')}>
      <Outcome query={query} w={w} />
      <PartnerTabs
        current="firms"
        w={w}
        held={
          counted.length > 0
            ? { count: held, said: say('bo.firms.held.sr', { count: heldText(held, w) }) }
            : null
        }
      />
      <div className="bo-head">
        <FilterForm className="bo-filters bo50-filters">
          <div className="iv-field bo50-q">
            <label className="iv-field__label" htmlFor="bo50-q">
              {say('bo.firms.filter.q')}
            </label>
            <div className="iv-input iv-input--search">
              <Icon name="search" size="sm" />
              <input
                id="bo50-q"
                type="search"
                name="q"
                defaultValue={f.q}
                placeholder={say('bo.firms.filter.q.placeholder')}
              />
            </div>
          </div>
          <Select
            name="convention"
            label={say('bo.firms.filter.agreement')}
            defaultValue={wanted ?? ''}
            options={[
              { value: '', label: say('bo.firms.filter.all') },
              ...AGREEMENT_FILTER.map((value) => ({
                value,
                label: say(`bo.firms.agreement.${value}`),
              })),
            ]}
            locale={locale}
          />
        </FilterForm>
      </div>
      {
        // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
        <div
          className="iv-datatable-wrap"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
          tabIndex={0}
          role="region"
          aria-labelledby="bo50-liste"
        >
          <table className="iv-datatable iv-datatable--dense iv-datatable--stack bo50-stack">
            <caption id="bo50-liste">
              {say('bo.firms.caption')}
              <small>
                {say('bo.firms.caption.text', {
                  count: say(
                    // French counts 0 in the singular (« 0 cabinet »), English in the plural.
                    kept.length === 1 || (kept.length === 0 && locale === 'fr')
                      ? 'bo.firms.count.one'
                      : 'bo.firms.count.many',
                    {
                      n: kept.length,
                    },
                  ),
                  date: w.date(now),
                  time: w.time(now),
                })}
              </small>
            </caption>
            <thead>
              <tr>
                <th scope="col">{say('bo.firms.col.firm')}</th>
                <th scope="col" className="is-num bo50-clients">
                  {say('bo.firms.col.clients')}
                </th>
                <th scope="col" className="is-num bo50-assets">
                  {say('bo.firms.col.assets')}
                </th>
                <th scope="col" className="is-num bo50-orders">
                  {say('bo.firms.col.orders')}
                </th>
                <th scope="col" className="bo50-agreement">
                  {say('bo.firms.col.agreement')}
                </th>
              </tr>
            </thead>
            <tbody>
              {kept.map(row)}
              {kept.length === 0 && (
                <tr>
                  <td colSpan={5} className="iv-muted">
                    {say('bo.firms.empty')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      }
    </Page>
  )
}
