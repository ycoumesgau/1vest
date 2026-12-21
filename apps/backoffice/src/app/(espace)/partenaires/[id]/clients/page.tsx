import { Badge, EmptyState, Icon, Select } from '@1vest/ui'
import Link from 'next/link'
import { firms } from '../../../../../lib/core'
import {
  CLIENT_FILES,
  captionLines,
  captionTotal,
  clientMatches,
  clientsIn,
  type FirmClient,
  type FirmClients,
  keptText,
} from '../../../../../lib/firms'
import { FILE_TONE } from '../../../../../lib/holders'
import { type Words, words } from '../../../../../lib/say'
import { FilterForm } from '../../../_parts/client'
import { one, type Query } from '../../../_parts/frame'
import { FirmRecord, refused, tabHref } from '../record'

export const dynamic = 'force-dynamic'

/** « 14 clients en 13 foyers, et les 2 sociétés du Foyer Santerre : 16 titulaires. » */
function holdersText(list: FirmClient[], w: Words) {
  const persons = list.filter((c) => c.type === 'person')
  const companies = list.filter((c) => c.type !== 'person')
  const clients = clientsIn(
    persons.length,
    new Set(persons.map((c) => c.household?.id ?? c.id)).size,
    w,
  )
  if (companies.length === 0) return w.say('bo.firm.clients.persons', { clients })
  const homes = [...new Set(companies.map((c) => c.household?.name ?? null))]
  const household = homes.length === 1 ? homes[0] : null
  const n = companies.length
  const key = household
    ? n === 1
      ? 'bo.firm.clients.companies.of.one'
      : 'bo.firm.clients.companies.of.many'
    : n === 1
      ? 'bo.firm.clients.companies.one'
      : 'bo.firm.clients.companies.many'
  return w.say(key, { clients, n, household: household ?? '', holders: list.length })
}

function Row({
  c,
  files,
  labels,
  w,
}: {
  c: FirmClient
  files: boolean
  labels: string[]
  w: Words
}) {
  const { say } = w
  // A status the screen has no word for reads as no file, never as an empty badge.
  const status = c.fileStatus && c.fileStatus in FILE_TONE ? c.fileStatus : null
  const alone = !c.household || (c.household.holders === 1 && !c.household.name)
  return (
    <tr>
      <td data-label={labels[0]}>
        {c.type === 'person' ? (
          <Link className="iv-link" href={`/investisseurs/${c.id}`}>
            <b>{c.name}</b>
          </Link>
        ) : (
          <b>{c.name}</b>
        )}
        {c.type !== 'person' && <span className="bo-sub">{say('bo.firm.clients.entity')}</span>}
        {c.direct && (
          <span className="bo-sub">
            <Badge tone="plain">{say('bo.firm.clients.direct.badge')}</Badge>
          </span>
        )}
      </td>
      <td data-label={labels[1]}>
        {alone || !c.household?.name ? (
          <span className="iv-muted">{say('bo.firm.clients.alone')}</span>
        ) : (
          c.household.name
        )}
      </td>
      <td data-label={labels[2]}>
        {c.referent ? (
          c.referent.name
        ) : (
          <span className="iv-muted">{say('bo.firm.clients.referent.none')}</span>
        )}
      </td>
      {files && (
        <td data-label={labels[3]}>
          {status ? (
            <Badge tone={FILE_TONE[status] ?? 'plain'}>{say(`bo.inv.file.${status}`)}</Badge>
          ) : (
            <Badge tone="plain">{say('bo.inv.file.none')}</Badge>
          )}
        </td>
      )}
      <td className="is-num" data-label={labels[4]}>
        {c.assets ? (
          w.money(c.assets.amount, c.assets.currency, 0)
        ) : (
          <span className="iv-muted">
            {say(
              c.held
                ? 'bo.firms.assets.none'
                : c.type === 'person' && !alone && !c.direct
                  ? 'bo.firm.clients.position.none.own'
                  : 'bo.firm.clients.position.none',
            )}
          </span>
        )}
        {!c.assets && c.held && (
          <span className="bo-sub">{say('bo.firm.clients.assets.unpublished.sub')}</span>
        )}
        {c.direct && (
          <span className="bo-sub">
            {say('bo.firm.clients.direct', {
              amount: w.money(c.direct.amount, c.direct.currency, 0),
            })}
          </span>
        )}
      </td>
      <td className="is-num" data-label={labels[5]}>
        {c.inProgress > 0 ? (
          c.inProgress
        ) : (
          <span className="iv-muted">{say('bo.firm.clients.orders.none')}</span>
        )}
      </td>
    </tr>
  )
}

function Clients({
  id,
  read,
  query,
  w,
}: {
  id: string
  read: FirmClients
  query: Awaited<Query>
  w: Words
}) {
  const { say, locale } = w
  const list = read.clients
  if (list.length === 0)
    return (
      <EmptyState icon="group" title={say('bo.firm.clients.empty.title')} box>
        {say('bo.firm.clients.empty.text')}
      </EmptyState>
    )
  const advisers = [
    ...new Map(
      list.flatMap((c) => (c.referent ? [[c.referent.id, c.referent.name] as const] : [])),
    ).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], 'fr'))
  const f = {
    q: (one(query.q) ?? '').trim(),
    adviser: advisers.some(([value]) => value === one(query.conseiller))
      ? (one(query.conseiller) ?? '')
      : '',
    file:
      read.readsFiles && (CLIENT_FILES as readonly string[]).includes(one(query.dossier) ?? '')
        ? (one(query.dossier) ?? '')
        : '',
  }
  const kept = list.filter((c) => clientMatches(c, f))
  const filtered = Boolean(f.q || f.adviser || f.file)
  const total = captionTotal(captionLines(filtered, list, kept))
  const labels = [
    say('bo.firm.clients.col.client'),
    say('bo.firm.clients.col.household'),
    say('bo.firm.clients.col.adviser'),
    say('bo.firm.clients.col.file'),
    say('bo.firm.clients.col.assets'),
    say('bo.firm.clients.col.orders'),
  ]
  const fileWord = (s: string) => say(s === 'none' ? 'bo.inv.file.none' : `bo.inv.file.${s}`)
  const filterWords = [
    f.adviser
      ? say('bo.firm.clients.nomatch.of', {
          adviser: advisers.find(([v]) => v === f.adviser)?.[1] ?? '',
        })
      : '',
    f.file ? say('bo.firm.clients.nomatch.file', { status: fileWord(f.file) }) : '',
    f.q ? say('bo.firm.clients.nomatch.q', { q: f.q }) : '',
  ].join('')
  const none = say('bo.firm.clients.nomatch.none') + filterWords
  return (
    <>
      <div className="bo-head">
        <FilterForm className="bo-filters bo-filters--dense">
          <div className="iv-field bo51k-q">
            <label className="iv-field__label" htmlFor="bo51k-q">
              {say('bo.firm.clients.filter.q')}
            </label>
            <div className="iv-input iv-input--search">
              <Icon name="search" size="sm" />
              <input
                id="bo51k-q"
                type="search"
                name="q"
                defaultValue={f.q}
                placeholder={say('bo.firm.clients.filter.q.placeholder')}
              />
            </div>
          </div>
          <Select
            className="bo51k-f-adviser"
            name="conseiller"
            label={say('bo.firm.clients.filter.adviser')}
            defaultValue={f.adviser}
            options={[
              { value: '', label: say('bo.firm.clients.filter.adviser.all') },
              ...advisers.map(([value, label]) => ({ value, label })),
            ]}
            locale={locale}
          />
          {read.readsFiles && (
            <Select
              className="bo51k-f-file"
              name="dossier"
              label={say('bo.firm.clients.filter.file')}
              defaultValue={f.file}
              options={[
                { value: '', label: say('bo.firm.clients.filter.file.all') },
                ...CLIENT_FILES.map((value) => ({ value, label: fileWord(value) })),
              ]}
              locale={locale}
            />
          )}
          {filtered && (
            <Link className="iv-button iv-button--tertiary" href={tabHref(id, 'clients')}>
              {say('bo.firm.clients.nomatch.clear')}
            </Link>
          )}
        </FilterForm>
      </div>
      {kept.length === 0 ? (
        <EmptyState
          icon="search"
          title={say('bo.firm.clients.nomatch.title')}
          box
          action={
            <Link className="iv-button iv-button--secondary" href={tabHref(id, 'clients')}>
              {say('bo.firm.clients.nomatch.clear')}
            </Link>
          }
        >
          {say('bo.firm.clients.nomatch.text', { text: none })}
        </EmptyState>
      ) : (
        // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
        <div
          className="iv-datatable-wrap"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
          tabIndex={0}
          role="region"
          aria-labelledby="bo51k"
        >
          <table className="iv-datatable iv-datatable--compact iv-datatable--dense iv-datatable--stack bo51-stack">
            <caption id="bo51k">
              {say('bo.firm.clients.caption')}
              <small>
                {filtered ? keptText(kept, list, filterWords, w) : holdersText(list, w)}{' '}
                {total.unpublished
                  ? say('bo.firm.clients.assets.unpublished')
                  : total.any
                    ? say(filtered ? 'bo.firm.clients.kept.assets' : 'bo.firm.clients.assets', {
                        amount: w.money(total.amount, 'EUR', 0),
                      })
                    : say('bo.firm.clients.assets.none')}
              </small>
            </caption>
            <thead>
              <tr>
                <th scope="col">{labels[0]}</th>
                <th scope="col" className="bo51k-household">
                  {labels[1]}
                </th>
                <th scope="col" className="bo51k-adviser">
                  {labels[2]}
                </th>
                {read.readsFiles && (
                  <th scope="col" className="bo51k-file">
                    {labels[3]}
                  </th>
                )}
                <th scope="col" className="is-num bo51k-assets">
                  {labels[4]}
                </th>
                <th scope="col" className="is-num bo51k-orders">
                  {labels[5]}
                </th>
              </tr>
            </thead>
            <tbody>
              {kept.map((c) => (
                <Row key={c.id} c={c} files={read.readsFiles} labels={labels} w={w} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="iv-note">
        <Icon name="info" />
        <span>{say('bo.firm.clients.note')}</span>
      </p>
    </>
  )
}

/**
 * BO-51 « Clients » (D3 v176 `BO-51-clients`): the firm's holders by name, with their household,
 * referent, file, assets and orders in progress. The filters « Client », « Conseiller » and
 * « Dossier » are kept in the address. « Doublon possible » is not shown: the duplicate check is
 * #215's, item 5, not served by `core` yet.
 */
export default async function FirmClientsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const [read, tab] = await Promise.all([firms.one(id), firms.clients(id)])
  refused(read.status)
  refused(tab.status)
  const ok = read.status === 200 && tab.status === 200
  return (
    <FirmRecord
      id={id}
      firm={read.status === 200 ? read.body : null}
      tab="clients"
      readable={ok}
      down={w.say('bo.firm.clients.unavailable')}
      query={query}
      w={w}
    >
      {ok && <Clients id={id} read={tab.body} query={query} w={w} />}
    </FirmRecord>
  )
}
