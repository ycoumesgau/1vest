import { Check, type Deal, Icon, OwnerBadge, Select } from '@1vest/ui'
import Link from 'next/link'
import { allSubscriptions } from '../../../lib/core'
import { parisToday } from '../../../lib/events'
import { type Words, words } from '../../../lib/say'
import {
  actsAs,
  awaitsOnevest,
  BOARD,
  changedWithin,
  matchesStatus,
  OWNERS,
  ownerOf,
  STATUSES,
} from '../../../lib/states'
import { Board, FilterForm, Pager, ViewSwitch } from '../_parts/client'
import { Outcome, one, Page, type Query } from '../_parts/frame'
import { bareLineOf, type Line, SubscriptionRow, withFile, withGate } from './rows'

export const dynamic = 'force-dynamic'

const PER_PAGE = 25

function channelLine(line: Line, w: Words) {
  if (line.s.channel === 'advised')
    return line.firm
      ? w.say('bo.channel.advised.firm', { firm: line.firm })
      : w.say('bo.channel.advised')
  return w.say(`bo.channel.${line.s.channel}`)
}

/**
 * BO-20, the subscriptions (D3 v92, `BO-20-liste` and `BO-20-tableau`): the orders in progress,
 * as a list with its filters or as a board by status. Filters are read by the server from the
 * address, so a link keeps them.
 */
export default async function Subscriptions({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const view = one(query.vue) === 'kanban' ? 'kanban' : 'liste'
  const who = one(query.pour) === 'moi' ? 'moi' : 'tous'
  const f = {
    statut: one(query.statut) ?? 'cours',
    action: one(query.action) ?? '',
    fonds: one(query.fonds) ?? '',
    // A class's orders, from BO-61's « Voir les N ordres ouverts » (#656, D3 v165): the link's
    // alone, dropped by the next filter chosen.
    part: one(query.part) ?? '',
    // The orders whose reference starts with it, from BO-11's « Voir les n souscriptions »: the
    // link's alone, as `part`.
    reference: (one(query.reference) ?? '').trim().toUpperCase(),
    canal: one(query.canal) ?? '',
    // BO-12's ended orders of a period (« Terminée », « Refusée ou annulée »): the day their
    // status changed, from its link alone (`YYYY-MM-DD`, Paris).
    du: /^\d{4}-\d{2}-\d{2}$/.test(one(query.du) ?? '') ? (one(query.du) as string) : '',
    au: /^\d{4}-\d{2}-\d{2}$/.test(one(query.au) ?? '') ? (one(query.au) as string) : '',
    cabinet: one(query.cabinet) ?? '',
    onevest: one(query.onevest) === '1',
    tri: one(query.tri) ?? 'age',
  }
  const read = await allSubscriptions()
  const lines = await Promise.all((read ?? []).map(bareLineOf))
  const fundOptions = [...new Map(lines.map((l) => [l.s.fundId, l.fundName])).entries()]
  const firms = [...new Set(lines.map((l) => l.firm).filter(Boolean))]
  const kept = lines.filter(({ s, firm }) => {
    if (view === 'kanban' ? !BOARD.includes(s.status) || s.channel === 'institutional' : false)
      return false
    if (view === 'liste') {
      if (!matchesStatus(s, f.statut)) return false
    }
    if (!actsAs(s.ownerRole, f.action)) return false
    if (f.fonds && s.fundId !== f.fonds) return false
    if (f.part && s.shareClassId !== f.part) return false
    if (f.reference && !s.reference.toUpperCase().startsWith(f.reference)) return false
    if (f.canal && s.channel !== f.canal) return false
    if (!changedWithin(parisToday(new Date(s.statusChangedAt)), f.du, f.au)) return false
    if (f.cabinet && firm !== f.cabinet) return false
    if (f.onevest && !awaitsOnevest(s)) return false
    if (who === 'moi' && ownerOf(s, w).owner !== 'me') return false
    return true
  })
  const sorted = kept.sort((a, b) =>
    f.tri === 'recent'
      ? b.s.createdAt.localeCompare(a.s.createdAt)
      : f.tri === 'montant'
        ? (b.s.amount ?? 0) - (a.s.amount ?? 0)
        : a.s.statusChangedAt.localeCompare(b.s.statusChangedAt),
  )
  const pages = Math.max(1, Math.ceil(sorted.length / PER_PAGE))
  const current = Math.min(pages, Math.max(1, Number(one(query.page)) || 1))
  // The table alone draws the file's gate, for the lines of the page shown; the board does not.
  const page = sorted.slice((current - 1) * PER_PAGE, current * PER_PAGE)
  const shown =
    view === 'liste' ? await Promise.all(page.map(async (l) => withGate(await withFile(l)))) : page
  const kept_query = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    const value = one(v)
    if (value && !['page', 'fait', 'erreur'].includes(k)) kept_query.set(k, value)
  }
  const now = new Date().toISOString()
  const all = (label: string) => [{ value: '', label }]
  const filters = (
    <FilterForm className="bo-filters bo-filters--dense">
      {view === 'kanban' && <input type="hidden" name="vue" value="kanban" />}
      {who === 'moi' && <input type="hidden" name="pour" value="moi" />}
      {view === 'liste' && (
        <Select
          name="statut"
          label={say('bo.subs.filter.status')}
          defaultValue={f.statut}
          options={[
            { value: 'cours', label: say('bo.subs.filter.status.open') },
            { value: 'tous', label: say('bo.subs.filter.all') },
            ...STATUSES.map((value) => ({ value, label: say(`status.backoffice.${value}`) })),
          ]}
          locale={locale}
        />
      )}
      <Select
        name="action"
        label={say('bo.subs.filter.owner')}
        defaultValue={f.action}
        options={[
          ...all(say('bo.subs.filter.all')),
          ...OWNERS.map((value) => ({ value, label: say(`bo.owner.${value}`) })),
        ]}
        locale={locale}
      />
      <Select
        name="fonds"
        label={say('bo.subs.filter.fund')}
        defaultValue={f.fonds}
        options={[
          ...all(say('bo.subs.filter.all')),
          ...fundOptions.map(([value, label]) => ({ value, label })),
        ]}
        locale={locale}
      />
      <Select
        name="canal"
        label={say('bo.subs.filter.channel')}
        defaultValue={f.canal}
        options={[
          ...all(say('bo.subs.filter.all')),
          ...['advised', 'direct', 'institutional'].map((value) => ({
            value,
            label: say(`bo.channel.${value}`),
          })),
        ]}
        locale={locale}
      />
      <Select
        name="cabinet"
        label={say('bo.subs.filter.firm')}
        defaultValue={f.cabinet}
        options={[
          ...all(say('bo.subs.filter.all')),
          ...firms.map((value) => ({ value, label: value })),
        ]}
        locale={locale}
      />
      {view === 'liste' && (
        <Check
          name="onevest"
          value="1"
          defaultChecked={f.onevest}
          label={say('bo.subs.filter.onevest')}
        />
      )}
    </FilterForm>
  )
  return (
    <Page>
      <Outcome query={query} w={w} />
      <div className="bo-head">
        <div className="bo-row">
          <ViewSwitch
            label={say('bo.subs.view')}
            name="vue"
            value={view}
            options={[
              { value: 'liste', label: say('bo.subs.view.list') },
              { value: 'kanban', label: say('bo.subs.view.board') },
            ]}
          />
          {view === 'liste' && (
            <div className="bo-mine">
              <span className="bo-mine__label">{say('bo.compliance.who')}</span>
              <ViewSwitch
                label={say('bo.compliance.who')}
                name="pour"
                value={who}
                options={[
                  { value: 'moi', label: say('bo.compliance.who.moi') },
                  { value: 'tous', label: say('bo.compliance.who.tous') },
                ]}
              />
            </div>
          )}
        </div>
        {/* BO-23 (D3 v226 frame 1): the sales side alone invites an institutional investor. */}
        {w.me?.staffRoles.includes('sales') && (
          <div className="bo-actions">
            <Link className="iv-button iv-button--primary" href="/souscriptions/inviter">
              <Icon name="add" size="sm" />
              {say('bo.lpi.title')}
            </Link>
          </div>
        )}
      </div>
      {filters}
      {read === null && <p className="iv-note">{say('bo.subs.unavailable')}</p>}
      {view === 'kanban' ? (
        <>
          <div className="iv-board__tools">
            <div className="bo-row">
              <ViewSwitch
                label={say('bo.subs.board.who')}
                name="pour"
                value={who}
                options={[
                  { value: 'moi', label: say('bo.compliance.who.moi') },
                  { value: 'tous', label: say('bo.compliance.who.tous') },
                ]}
              />
            </div>
            <FilterForm>
              <input type="hidden" name="vue" value="kanban" />
              <Select
                name="tri"
                label={say('bo.subs.sort')}
                defaultValue={f.tri}
                options={['age', 'recent', 'montant'].map((value) => ({
                  value,
                  label: say(`bo.subs.sort.${value}`),
                }))}
                locale={locale}
              />
            </FilterForm>
          </div>
          <Board
            label={say('bo.subs.board')}
            empty={say('bo.subs.board.empty')}
            locale={locale}
            columns={BOARD.map((status) => ({
              status: say(`status.backoffice.${status}`),
              deals: sorted
                .filter((l) => l.s.status === status)
                .map((l): Deal => {
                  const owner = ownerOf(l.s, w)
                  return {
                    id: l.s.id,
                    name: l.name,
                    fund: [
                      l.classCode
                        ? say('bo.fund.class', { fund: l.fundShort, class: l.classCode })
                        : l.fundShort,
                      l.s.channel === 'advised'
                        ? l.firm || say('bo.channel.advised')
                        : say(`bo.channel.${l.s.channel}`),
                    ].join(' · '),
                    amount: w.money(l.s.amount, l.s.currency, 0),
                    href: `/souscriptions/${l.s.id}`,
                    owner: (
                      <OwnerBadge
                        owner={owner.owner}
                        label={owner.label}
                        icon={owner.icon}
                        locale={locale}
                      />
                    ),
                    age: (
                      <span className="iv-age">
                        <Icon name="clock" />
                        {say('bo.age.days', { n: l.days })}
                        <span className="iv-sr">{say('bo.subs.age.sr')}</span>
                      </span>
                    ),
                    assignee: null,
                  }
                }),
            }))}
          />
        </>
      ) : (
        <>
          {
            // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
            <div
              className="iv-datatable-wrap"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
              tabIndex={0}
              role="region"
              aria-labelledby="bo20-titre"
            >
              <table className="iv-datatable iv-datatable--compact iv-datatable--tight iv-datatable--rowlink">
                <caption id="bo20-titre">
                  {say(
                    `${f.statut === 'cours' ? 'bo.subs.caption.open' : 'bo.subs.caption.all'}${sorted.length === 1 ? '.one' : ''}`,
                    { n: sorted.length },
                  )}
                  <small>
                    {[
                      f.statut === 'cours' ? say('bo.subs.caption.hidden') : '',
                      f.canal ? '' : say('bo.subs.caption.channels'),
                      say('bo.subs.caption.age'),
                      say('bo.subs.caption.at', { date: w.date(now), time: w.time(now) }),
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  </small>
                </caption>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: 232 }}>
                      {say('bo.subs.col.holder')}
                    </th>
                    <th scope="col">{say('bo.subs.col.fund')}</th>
                    <th scope="col" className="is-num">
                      {say('bo.subs.col.amount')}
                    </th>
                    <th scope="col">{say('bo.subs.col.status')}</th>
                    <th scope="col">{say('bo.subs.col.owner')}</th>
                    <th scope="col">{say('bo.subs.col.gates')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.length === 0 && (
                    <tr>
                      <td colSpan={6}>{say('bo.subs.empty')}</td>
                    </tr>
                  )}
                  {shown.map((l) => (
                    <SubscriptionRow key={l.s.id} l={l} who={channelLine(l, w)} w={w} />
                  ))}
                </tbody>
              </table>
            </div>
          }
          {pages > 1 && (
            <Pager
              label={say('bo.subs.pages')}
              current={current}
              total={pages}
              query={kept_query.toString()}
              locale={locale}
            />
          )}
        </>
      )}
    </Page>
  )
}
