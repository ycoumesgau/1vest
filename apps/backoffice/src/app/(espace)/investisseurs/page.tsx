import { Age, Badge, Icon, Select } from '@1vest/ui'
import Link from 'next/link'
import { type GroupLine, groupLines } from '../../../lib/groups'
import { FILE_TONE, REVIEWED, reviewIs } from '../../../lib/holders'
import { allHolders, type HolderLine } from '../../../lib/records'
import { type Words, words } from '../../../lib/say'
import { FilterForm, Pager } from '../_parts/client'
import { Outcome, one, Page, type Query } from '../_parts/frame'

export const dynamic = 'force-dynamic'

const PER_PAGE = 25

/** The type of a line, as BO-30's filter names it. */
const TYPES = { person: 'personne', legal_entity: 'entite' } as const

/** A line of the list: a holder, or a client group above its entities (D3 v226 `BO-32-groupe-etats` 7). */
type Item = { kind: 'holder'; l: HolderLine } | { kind: 'group'; g: GroupLine }
/** Without case or accent, as BO-11 searches. */
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

function channelOf(line: HolderLine) {
  const c = line.channel
  return c === 'direct' || c === 'advised' || c === 'institutional' ? c : null
}

/** « Prochaine revue »: the date, late in red, or why there is none yet. */
function Review({ line, w }: { line: HolderLine; w: Words }) {
  const { say, locale } = w
  const file = line.file
  if (!file) return <span className="iv-muted">{say('bo.inv.review.none')}</span>
  if (!REVIEWED.includes(file.status) || !file.nextReviewAt)
    return <span className="iv-muted">{say('bo.inv.review.at_approval')}</span>
  if (file.overdue)
    return (
      <Age level="red" locale={locale}>
        {w.date(file.nextReviewAt)}
      </Age>
    )
  return <>{w.date(file.nextReviewAt)}</>
}

/**
 * BO-30, the investors and entities (D3 v92, `BO-30-investisseurs`): every holder the session
 * reads, entities first then people, with the file's status, the next review, the channel and the
 * firm. Filters are read by the server from the address, so a link keeps them. A person opens
 * their record (BO-31).
 */
export default async function Investors({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const f = {
    type: one(query.type) ?? '',
    dossier: one(query.dossier) ?? '',
    revue: one(query.revue) ?? '',
    canal: one(query.canal) ?? '',
    cabinet: one(query.cabinet) ?? '',
    // From BO-11 « Recherche », the link's alone (no field draws them): a holder's name, and
    // a client group's name.
    q: fold((one(query.q) ?? '').trim()),
    groupe: fold((one(query.groupe) ?? '').trim()),
    /** The text as the link carries it, for the banner that says it (D3 v208, #914 state 4). */
    said: one(query.groupe)?.trim() || one(query.q)?.trim() || '',
  }
  const [read, groups] = await Promise.all([allHolders(), groupLines()])
  const lines = read ?? []
  const firms = [
    ...new Map(lines.flatMap((l) => (l.firm ? [[l.firm.id, l.firm.name] as const] : []))),
  ].sort((a, b) => a[1].localeCompare(b[1], locale))
  const kept = lines.filter((l) => {
    if (f.type && TYPES[l.type] !== f.type) return false
    // « En revue » holds a file just submitted too: D3 v94 lists no « Déposé » of its own.
    const status = l.file?.status === 'submitted' ? 'in_review' : l.file?.status
    if (f.dossier && status !== f.dossier) return false
    if (!reviewIs(l, f.revue)) return false
    if (f.canal && channelOf(l) !== f.canal) return false
    if (f.cabinet && l.firm?.id !== f.cabinet) return false
    if (f.q && !fold(l.name).includes(f.q)) return false
    if (f.groupe && !fold(l.clientGroup?.name ?? '').includes(f.groupe)) return false
    return true
  })
  // A client group has no file, review nor firm: its line is kept by the type, the channel and
  // the search's texts only (D3 v226 7, « Type » gains « Groupes clients »).
  const groupKept = (g: GroupLine) =>
    (!f.type || f.type === 'groupe') &&
    !f.dossier &&
    !f.revue &&
    !f.cabinet &&
    (!f.canal || f.canal === 'institutional') &&
    (!f.q || fold(g.name).includes(f.q)) &&
    (!f.groupe || fold(g.name).includes(f.groupe))
  const shownGroups = (groups ?? []).filter(groupKept)
  const holders = f.type === 'groupe' ? [] : kept
  // Each group above its entities, then the entities of no group, then people, each in
  // `core`'s order (by name).
  const inGroup = (l: HolderLine) => l.type === 'legal_entity' && l.clientGroup
  const sorted: Item[] = [
    ...shownGroups.flatMap((g) => [
      { kind: 'group' as const, g },
      ...holders
        .filter((l) => inGroup(l) && l.clientGroup?.id === g.id)
        .map((l) => ({ kind: 'holder' as const, l })),
    ]),
    ...holders
      .filter(
        (l) =>
          l.type === 'legal_entity' &&
          !shownGroups.some((g) => inGroup(l) && l.clientGroup?.id === g.id),
      )
      .map((l) => ({ kind: 'holder' as const, l })),
    ...holders
      .filter((l) => l.type !== 'legal_entity')
      .map((l) => ({ kind: 'holder' as const, l })),
  ]
  const pages = Math.max(1, Math.ceil(sorted.length / PER_PAGE))
  const current = Math.min(pages, Math.max(1, Number(one(query.page)) || 1))
  const page = sorted.slice((current - 1) * PER_PAGE, current * PER_PAGE)
  const entities = page.filter((i) => i.kind === 'group' || i.l.type === 'legal_entity')
  const people = page.filter((i) => i.kind === 'holder' && i.l.type !== 'legal_entity')
  const kept_query = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    const value = one(v)
    if (value && !['page', 'fait', 'erreur'].includes(k)) kept_query.set(k, value)
  }
  // « Retirer le filtre »: the same list without the search's text.
  const unfiltered = new URLSearchParams(kept_query)
  unfiltered.delete('q')
  unfiltered.delete('groupe')
  const all = { value: '', label: say('bo.inv.filter.all') }
  const allF = { value: '', label: say('bo.inv.filter.all.f') }
  const count = (n: number, one: string, many: string) => say(n === 1 ? one : many, { n })
  const row = (item: Item) => {
    if (item.kind === 'group') {
      const { g } = item
      return (
        <tr key={`g-${g.id}`}>
          <td>
            <Link className="iv-link" href={`/investisseurs/groupes/${g.id}`}>
              {g.name}
            </Link>
            <small>
              {say('bo.inv.group.line', {
                entities: count(
                  g.entities,
                  'bo.inv.group.entities.one',
                  'bo.inv.group.entities.many',
                ),
                people: count(g.people, 'bo.inv.group.people.one', 'bo.inv.group.people.many'),
              })}
            </small>
          </td>
          <td className="iv-nowrap">
            <Badge tone="plain">{say('bo.inv.type.groupe')}</Badge>
          </td>
          <td>
            <span className="iv-muted">{say('bo.inv.group.noFile')}</span>
          </td>
          <td />
          <td>{say('bo.channel.institutional')}</td>
          <td />
        </tr>
      )
    }
    const { l } = item
    const channel = channelOf(l)
    const status = l.file?.status
    return (
      <tr key={l.id}>
        <td>
          {l.type === 'person' ? (
            <Link className="iv-link" href={`/investisseurs/${l.id}`}>
              {l.name}
            </Link>
          ) : (
            l.name
          )}
          {l.clientGroup && <small>{l.clientGroup.name}</small>}
        </td>
        <td className="iv-nowrap">{say(`bo.inv.type.${TYPES[l.type] ?? 'personne'}`)}</td>
        <td>
          {status ? (
            <Badge tone={FILE_TONE[status] ?? 'neutral'}>{say(`bo.inv.file.${status}`)}</Badge>
          ) : (
            <span className="iv-muted">{say('bo.inv.file.none')}</span>
          )}
        </td>
        <td>
          <Review line={l} w={w} />
        </td>
        <td>{channel ? say(`bo.channel.${channel}`) : ''}</td>
        <td>
          {l.firm ? (
            l.firm.name
          ) : l.firm === null ? (
            <span className="iv-muted">{say('bo.inv.firm.none')}</span>
          ) : null}
        </td>
      </tr>
    )
  }
  return (
    <Page title={say('bo.inv.title')}>
      <Outcome query={query} w={w} />
      <div className="bo-head">
        <FilterForm className="bo-filters bo-filters--dense">
          <Select
            name="type"
            label={say('bo.inv.filter.type')}
            defaultValue={f.type}
            options={[
              all,
              { value: 'personne', label: say('bo.inv.type.personne') },
              { value: 'entite', label: say('bo.inv.type.entite') },
              { value: 'groupe', label: say('bo.inv.filter.groups') },
            ]}
            locale={locale}
          />
          <Select
            name="dossier"
            label={say('bo.inv.filter.file')}
            defaultValue={f.dossier}
            options={[
              all,
              ...['approved', 'in_review', 'info_requested', 'update_due', 'restricted'].map(
                (value) => ({ value, label: say(`bo.inv.file.${value}`) }),
              ),
            ]}
            locale={locale}
          />
          <Select
            name="revue"
            label={say('bo.inv.filter.review')}
            defaultValue={f.revue}
            options={[
              allF,
              { value: '90', label: say('bo.inv.filter.review.90') },
              { value: 'retard', label: say('bo.inv.filter.review.late') },
            ]}
            locale={locale}
          />
          <Select
            name="canal"
            label={say('bo.inv.filter.channel')}
            defaultValue={f.canal}
            options={[
              all,
              ...['direct', 'advised', 'institutional'].map((value) => ({
                value,
                label: say(`bo.channel.${value}`),
              })),
            ]}
            locale={locale}
          />
          <Select
            name="cabinet"
            label={say('bo.inv.filter.firm')}
            defaultValue={f.cabinet}
            options={[all, ...firms.map(([value, label]) => ({ value, label }))]}
            locale={locale}
          />
          {/* The search's text stays while the other filters change: the banner removes it. */}
          {f.q && <input type="hidden" name="q" value={one(query.q) ?? ''} />}
          {f.groupe && <input type="hidden" name="groupe" value={one(query.groupe) ?? ''} />}
        </FilterForm>
      </div>
      {f.said && (
        <div className="iv-banner iv-wide" role="status">
          <Icon name="filter" />
          <div className="iv-banner__body">
            <b>{say('bo.inv.searched', { q: f.said })}</b>
            {say(f.groupe ? 'bo.inv.searched.group' : 'bo.inv.searched.name')}{' '}
            <Link
              className="iv-button iv-button--tertiary iv-button--sm"
              href={`/investisseurs${unfiltered.size ? `?${unfiltered}` : ''}`}
            >
              {say('bo.inv.searched.remove')}
            </Link>
          </div>
        </div>
      )}
      {read === null && <p className="iv-note">{say('bo.inv.unavailable')}</p>}
      {
        // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
        <div
          className="iv-datatable-wrap"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
          tabIndex={0}
          role="region"
          aria-labelledby="bo30-titre"
        >
          <table className="iv-datatable">
            <caption id="bo30-titre">
              {say('bo.inv.title')}
              <small>
                {say(lines.length === 1 ? 'bo.inv.caption.one' : 'bo.inv.caption', {
                  n: lines.length,
                  date: w.date(new Date().toISOString()),
                })}
              </small>
            </caption>
            <thead>
              <tr>
                <th scope="col">{say('bo.inv.col.name')}</th>
                <th scope="col" style={{ width: 124 }}>
                  {say('bo.inv.col.type')}
                </th>
                <th scope="col" style={{ width: 200 }}>
                  {say('bo.inv.col.file')}
                </th>
                <th scope="col" style={{ width: 186 }}>
                  {say('bo.inv.col.review')}
                </th>
                <th scope="col" style={{ width: 122 }}>
                  {say('bo.inv.col.channel')}
                </th>
                <th scope="col" style={{ width: 196 }}>
                  {say('bo.inv.col.firm')}
                </th>
              </tr>
            </thead>
            <tbody>
              {page.length === 0 && (
                <tr>
                  <td colSpan={6}>{say('bo.inv.empty')}</td>
                </tr>
              )}
              {entities.length > 0 && (
                <tr>
                  <th scope="colgroup" colSpan={6}>
                    {say('bo.inv.group.entities')}
                  </th>
                </tr>
              )}
              {entities.map(row)}
              {people.length > 0 && (
                <tr>
                  <th scope="colgroup" colSpan={6}>
                    {say('bo.inv.group.people')}
                  </th>
                </tr>
              )}
              {people.map(row)}
            </tbody>
          </table>
        </div>
      }
      {pages > 1 && (
        <Pager
          label={say('bo.inv.pages')}
          current={current}
          total={pages}
          query={kept_query.toString()}
          locale={locale}
        />
      )}
    </Page>
  )
}
