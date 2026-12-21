import './reviews.css'
import { Check, EmptyState, Icon, StatusBanner, TextArea } from '@1vest/ui'
import Link from 'next/link'
import { bo } from '../../../../lib/core'
import { short } from '../../../../lib/formats'
import {
  actionOf,
  bucketCount,
  campaignOf,
  campaignSplit,
  campaignToast,
  channelOf,
  type FileReviews,
  idsOf,
  openHref,
  operationsOf,
  positionsOf,
  type ReviewFile,
  type ReviewView,
  rowsOf,
  stepOf,
  upToDatePct,
  VIEWS,
  viewCount,
  WAITING,
} from '../../../../lib/reviews'
import { type Words, words } from '../../../../lib/say'
import { staff } from '../../../../lib/subjects'
import { FilterForm, Pager, ViewSwitch } from '../../_parts/client'
import { EnterDone } from '../../_parts/enter'
import { Outcome, one, Page, type Query } from '../../_parts/frame'
import { UrlDialog, UrlRowPanel } from '../../_parts/overlay'
import { Region } from '../../_parts/region'
import { decideRestriction, launchCampaign } from './actions'
import { CampaignButton } from './selection'

export const dynamic = 'force-dynamic'

const HOME = '/conformite/revues'
const PER_PAGE = 25
const BLOCKS = [
  'identity',
  'contact',
  'wealth_and_source_of_funds',
  'suitability',
  'tax_residence',
  'bank_details',
  'beneficial_owners',
  'pep_status',
]
/**
 * The blocks D3 v172 `BO-45-revues` always lists, at 0 where no file has one; a company's
 * beneficial owners are added when a file has them.
 */
const ALWAYS = new Set(BLOCKS.filter((k) => k !== 'beneficial_owners'))

type Team = Map<string, { name: string }>

/**
 * BO-45 « Revues et mises à jour » (D3 v145 `BO-45-revues`, v172 `BO-45-etats`, `BO-45-lever`,
 * `BO-45-campagne`; back-office PRD BO-45; #574): the share of files up to date, by next review
 * and by block; the files overdue, due within 90 days or all, with their escalation step and
 * whether new operations are restricted. Compliance launches a campaign for the files it ticks,
 * after a confirmation; decides a restriction proposed, or lifts one decided.
 */
export default async function FileReviewsPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say } = w
  const page = await bo.fileReviews()
  const view: ReviewView = VIEWS.find((v) => v === one(query.afficher)) ?? 'retard'
  const search = view === 'tous' ? (one(query.q) ?? '').slice(0, 80) : ''
  const kept = new URLSearchParams()
  if (view !== 'retard') kept.set('afficher', view)
  if (search) kept.set('q', search)
  const all = page ? rowsOf(page, view, search) : []
  const pages = view === 'tous' ? Math.max(1, Math.ceil(all.length / PER_PAGE)) : 1
  const current = Math.min(Math.max(1, Number(one(query.page)) || 1), pages)
  if (current > 1) kept.set('page', String(current))
  const here = kept.size ? `${HOME}?${kept}` : HOME
  const decides = (w.me?.staffRoles as string[] | undefined)?.includes('compliance') ?? false
  // BO-45 is compliance's (screen inventory: « Compliance »; every D3 v172 frame is drawn for it).
  if (!page || !decides)
    return (
      <Page title={say('bo.reviews.title')}>
        <Back w={w} />
        <StatusBanner tone="error" wide locale={w.locale}>
          {/* Core refuses the page to a role that reads no file (an administrator): say so. */}
          {say(decides ? 'bo.error.unavailable' : 'bo.error.notfound')}
        </StatusBanner>
      </Page>
    )
  const rows = view === 'tous' ? all.slice((current - 1) * PER_PAGE, current * PER_PAGE) : all
  const names = new Map(page.files.map((f) => [f.fileId, f.holderName ?? '']))
  const team = await staff()
  const me = w.me?.user.id ?? null
  // The panel walks the files a decision is about, in the table's order.
  const deciding = rows.filter((f) => WAITING.includes(f.status))
  const openId = one(query.decider) ?? one(query.lever)
  const opened = deciding.findIndex((f) => f.fileId === openId)
  const chosen = one(query.campagne) === '1' ? idsOf(query.choix) : []
  return (
    <Page title={say('bo.reviews.title')}>
      <Answer query={query} names={names} here={here} w={w} />
      <Back w={w} />
      <Summary page={page} w={w} />
      <div className="bo-head">
        <ViewSwitch
          label={say('bo.reviews.view')}
          name="afficher"
          value={view}
          options={VIEWS.map((v) => ({
            value: v,
            label: say(`bo.reviews.view.${v}`, { n: viewCount(page, v) }),
          }))}
        />
        {decides && (
          <div className="bo-actions">
            <CampaignButton
              form="bo45-choose"
              label={say('bo.reviews.campaign')}
              short={say('bo.reviews.campaign.short')}
              empty={say('bo.reviews.campaign.empty')}
              help={say('bo.reviews.campaign.help')}
            />
          </div>
        )}
      </div>
      {view === 'tous' && (
        <FilterForm className="bo-filters bo-filters--dense bo45-filters">
          <input type="hidden" name="afficher" value="tous" />
          <div className="iv-field bo45-search">
            <label className="iv-field__label" htmlFor="bo45-q">
              {say('bo.reviews.search')}
            </label>
            <div className="iv-input iv-input--search">
              <Icon name="search" size="sm" />
              <input
                id="bo45-q"
                type="search"
                name="q"
                defaultValue={search}
                placeholder={say('bo.reviews.search.placeholder')}
              />
            </div>
          </div>
        </FilterForm>
      )}
      {all.length === 0 ? (
        <Empty page={page} view={view} search={search} w={w} />
      ) : (
        <form id="bo45-choose" method="get" action={HOME}>
          {[...kept].map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <input type="hidden" name="campagne" value="1" />
          <Region cls="iv-datatable-wrap" by="bo45-files">
            {/* The widths of D3 v172 `BO-45-etats`, fixed: the page's own (`BO-45-revues`, drawn at
                1440 px) leave « Étape » a few letters wide at 1280 px. */}
            <table className="iv-datatable iv-datatable--dense iv-datatable--fixed iv-datatable--stack">
              <caption id="bo45-files">
                {say(`bo.reviews.caption.${view}`)}
                <small>
                  {all.length === 1
                    ? say(`bo.reviews.note.${view}.one`)
                    : say(`bo.reviews.note.${view}`, { n: all.length })}
                </small>
              </caption>
              <thead>
                <tr>
                  {decides && (
                    <th scope="col" style={{ width: 56 }}>
                      <span className="iv-sr">{say('bo.reviews.col.choose')}</span>
                    </th>
                  )}
                  <th scope="col" style={{ width: 180 }}>
                    {say('bo.reviews.col.file')}
                  </th>
                  <th scope="col" style={{ width: 110 }}>
                    {say('bo.reviews.col.due')}
                  </th>
                  <th scope="col" style={{ width: 92 }}>
                    {say('bo.reviews.col.level')}
                  </th>
                  <th scope="col">{say('bo.reviews.col.step')}</th>
                  <th scope="col" style={{ width: 140 }}>
                    {say('bo.reviews.col.ops')}
                  </th>
                  <th scope="col" style={{ width: 206 }}>
                    <span className="iv-sr">{say('bo.reviews.col.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((file) => (
                  <Row
                    key={file.fileId}
                    file={file}
                    w={w}
                    team={team}
                    me={me}
                    decides={decides}
                    here={here}
                    current={file.fileId === openId}
                    ticked={chosen.includes(file.fileId)}
                  />
                ))}
              </tbody>
            </table>
          </Region>
        </form>
      )}
      {view === 'tous' && pages > 1 && (
        <Pager
          label={say('bo.reviews.pages')}
          current={current}
          total={pages}
          query={new URLSearchParams([...kept].filter(([k]) => k !== 'page')).toString()}
          locale={w.locale}
        />
      )}
      {decides && opened >= 0 && deciding[opened] && (
        <DecisionPanel
          file={deciding[opened]}
          index={opened}
          rows={deciding}
          here={here}
          w={w}
          team={team}
          me={me}
        />
      )}
      {decides && chosen.length > 0 && (
        <CampaignDialog page={page} chosen={chosen} here={here} w={w} />
      )}
    </Page>
  )
}

function Back({ w }: { w: Words }) {
  return (
    <div className="bo-head">
      <Link className="iv-link iv-link--back" href="/conformite">
        <Icon name="chevron-left" />
        {w.say('bo.reviews.back')}
      </Link>
    </div>
  )
}

/** The toast of a decision or a campaign (D3 v172 states 2 to 4), else the page's banner. */
function Answer({
  query,
  names,
  here,
  w,
}: {
  query: Awaited<Query>
  names: Map<string, string>
  here: string
  w: Words
}) {
  const { say } = w
  const done = one(query.fait)
  const campaign = campaignOf(query)
  // Closing the toast leaves the page as it is, its panel still open on the next file.
  const params = new URLSearchParams(here.split('?')[1] ?? '')
  for (const k of ['decider', 'lever'] as const) {
    const id = one(query[k])
    if (id) params.set(k, id)
  }
  const close = params.size ? `${HOME}?${params}` : HOME
  if (campaign) {
    const toast = campaignToast(campaign, names, say)
    return <EnterDone title={toast.title} text={toast.text} close={close} locale={w.locale} />
  }
  const name = names.get(one(query.pour) ?? '')
  if (name && (done === 'file.restrict' || done === 'file.lift_restriction')) {
    const lift = done === 'file.lift_restriction'
    return (
      <EnterDone
        title={say(lift ? 'bo.reviews.toast.lift' : 'bo.reviews.toast.restrict', { name })}
        text={say(lift ? 'bo.reviews.toast.lift.text' : 'bo.reviews.toast.restrict.text')}
        close={close}
        locale={w.locale}
      />
    )
  }
  return <Outcome query={query} w={w} />
}

/** « Dossiers à jour » and « Dossiers par statut de bloc », side by side. */
function Summary({ page, w }: { page: FileReviews; w: Words }) {
  const { say } = w
  const pct = upToDatePct(page)
  const blocks = BLOCKS.flatMap((kind) => {
    const line = page.byBlock.find((b) => b.kind === kind)
    if (line) return [line]
    return ALWAYS.has(kind) ? [{ kind, upToDate: 0, pendingValidation: 0, updateExpected: 0 }] : []
  })
  return (
    <div className="bo-cols bo-cols--2 bo-cols--stretch">
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.reviews.uptodate.title')}</h2>
        </div>
        <div className="bo-stack">
          <p>
            <span className="iv-t-title-1">{say('bo.reviews.uptodate.pct', { pct })}</span>{' '}
            <span className="iv-muted">
              {say('bo.reviews.uptodate.line', {
                count: page.upToDate.count,
                total: page.upToDate.total,
              })}
            </span>
          </p>
          <span
            className="iv-progress bo-fill"
            role="img"
            aria-label={say('bo.reviews.uptodate.bar', { pct })}
          >
            <span style={{ width: `${pct}%` }} />
          </span>
          <Region cls="iv-datatable-wrap iv-flat" by="bo45-dates">
            <table className="iv-datatable iv-datatable--compact">
              <caption id="bo45-dates">
                {say('bo.reviews.dates.caption')}
                <small>
                  {say('bo.reviews.dates.asof', {
                    date: w.date(page.asOf),
                    time: w.time(page.asOf),
                  })}
                </small>
              </caption>
              <thead>
                <tr>
                  <th scope="col">{say('bo.reviews.dates.when')}</th>
                  <th scope="col" className="is-num">
                    {say('bo.reviews.dates.count')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {(['overdue', 'within30Days', 'within90Days', 'later'] as const).map((b) => (
                  <tr key={b}>
                    <td>{say(`bo.reviews.bucket.${b}`)}</td>
                    <td className="is-num">{bucketCount(page, b)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Region>
        </div>
      </div>
      <Region cls="iv-datatable-wrap" by="bo45-blocks">
        <table className="iv-datatable iv-datatable--compact iv-datatable--stack">
          <caption id="bo45-blocks">
            {say('bo.reviews.blocks.caption')}
            <small>{say('bo.reviews.blocks.note')}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: '46%' }}>
                {say('bo.reviews.blocks.block')}
              </th>
              <th scope="col" className="is-num">
                {say('bo.reviews.blocks.upToDate')}
              </th>
              <th scope="col" className="is-num" style={{ whiteSpace: 'normal' }}>
                {say('bo.reviews.blocks.pendingValidation')}
              </th>
              <th scope="col" className="is-num" style={{ whiteSpace: 'normal' }}>
                {say('bo.reviews.blocks.updateExpected')}
              </th>
            </tr>
          </thead>
          <tbody>
            {blocks.map((b) => (
              <tr key={b.kind}>
                <td data-label={say('bo.reviews.blocks.block')}>
                  {say(`bo.reviews.block.${b.kind}`)}
                </td>
                <td className="is-num" data-label={say('bo.reviews.blocks.upToDate')}>
                  {b.upToDate}
                </td>
                <td className="is-num" data-label={say('bo.reviews.blocks.pendingValidation')}>
                  {b.pendingValidation}
                </td>
                <td className="is-num" data-label={say('bo.reviews.blocks.updateExpected')}>
                  {b.updateExpected}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Region>
    </div>
  )
}

/** An empty tab (D3 v172 state 7): the table gives its place to what is true. */
function Empty({
  page,
  view,
  search,
  w,
}: {
  page: FileReviews
  view: ReviewView
  search: string
  w: Words
}) {
  const { say } = w
  if (view === 'tous')
    return (
      <EmptyState box title={say(search ? 'bo.reviews.empty.search' : 'bo.reviews.empty.tous')} />
    )
  if (view === 'retard')
    return (
      <EmptyState box title={say('bo.reviews.empty.retard')}>
        {page.files.length === 1
          ? say('bo.reviews.empty.retard.text.one')
          : say('bo.reviews.empty.retard.text', { n: page.files.length })}
      </EmptyState>
    )
  const next = page.files
    .map((f) => f.dueOn)
    .filter((d): d is string => !!d)
    .sort()
    .find((d) => d >= page.asOf.slice(0, 10))
  return (
    <EmptyState box title={say('bo.reviews.empty.bientot')}>
      {next ? say('bo.reviews.empty.bientot.text', { date: w.date(next) }) : null}
    </EmptyState>
  )
}

function Row({
  file,
  w,
  team,
  me,
  decides,
  here,
  current,
  ticked,
}: {
  file: ReviewFile
  w: Words
  team: Team
  me: string | null
  decides: boolean
  here: string
  current: boolean
  ticked: boolean
}) {
  const { say } = w
  const name = file.holderName ?? ''
  const step = stepOf(file, w, team, me)
  const ops = operationsOf(file, w)
  const action = actionOf(file, decides)
  const join = here.includes('?') ? '&' : '?'
  return (
    <tr aria-current={current ? 'true' : undefined}>
      {decides && (
        <td>
          <Check
            name="choix"
            value={file.fileId}
            defaultChecked={ticked}
            label={<span className="iv-sr">{say('bo.reviews.col.choose.row', { name })}</span>}
          />
        </td>
      )}
      <td data-label={say('bo.reviews.col.file')}>
        <b>{name}</b>
        <span className="bo-sub">{channelOf(file, say)}</span>
      </td>
      <td className="iv-nowrap" data-label={say('bo.reviews.col.due')}>
        {w.date(file.dueOn)}
      </td>
      <td data-label={say('bo.reviews.col.level')}>
        {file.vigilanceLevel ? say(`bo.rec.level.${file.vigilanceLevel}`) : ''}
      </td>
      <td data-label={say('bo.reviews.col.step')}>
        {step.muted ? <span className="iv-muted">{step.label}</span> : step.label}
        {step.sub && <span className="bo-sub">{step.sub}</span>}
      </td>
      <td data-label={say('bo.reviews.col.ops')}>
        {ops.restricted ? (
          <span className="iv-badge iv-badge--warning">{ops.label}</span>
        ) : (
          ops.label
        )}
        {ops.sub && <span className="bo-sub">{ops.sub}</span>}
      </td>
      <td>
        {action === 'open' || action === 'review' ? (
          <Link className="iv-button iv-button--tertiary iv-button--sm" href={openHref(file)}>
            {say(action === 'review' ? 'bo.reviews.review' : 'bo.reviews.open')}
          </Link>
        ) : (
          <Link
            className={`iv-button iv-button--sm ${action === 'decide' ? 'iv-button--secondary' : 'iv-button--tertiary'}`}
            href={`${here}${join}${action === 'decide' ? 'decider' : 'lever'}=${file.fileId}`}
            scroll={false}
            aria-expanded={current}
            aria-controls={current ? 'bo45-panel' : undefined}
          >
            {say(action === 'decide' ? 'bo.reviews.decide' : 'bo.reviews.lift')}
          </Link>
        )}
      </td>
    </tr>
  )
}

/** The panel's address for a file: « Lever » a restriction decided, else « Décider ». */
const panelParam = (f: ReviewFile) =>
  `${f.status === 'restricted' ? 'lever' : 'decider'}=${f.fileId}`

/**
 * « Décider une restriction » (D3 v145) and « Lever la restriction » (D3 v172 `BO-45-lever`), a
 * side panel over the table: the file's facts, the reason required, the note. Previous and next
 * walk the table's files a decision is about.
 */
function DecisionPanel({
  file,
  index,
  rows,
  here,
  w,
  team,
  me,
}: {
  file: ReviewFile
  index: number
  rows: ReviewFile[]
  here: string
  w: Words
  team: Team
  me: string | null
}) {
  const { say } = w
  const lift = file.status === 'restricted'
  const join = here.includes('?') ? '&' : '?'
  const hrefOf = (f: ReviewFile | undefined) => (f ? `${here}${join}${panelParam(f)}` : null)
  const name = file.holderName ?? ''
  const when =
    lift && file.restriction
      ? say('bo.reviews.panel.restricted', { date: w.date(file.restriction.at) })
      : file.bucket === 'overdue' && file.dueOn
        ? say('bo.reviews.panel.late', { date: w.date(file.dueOn) })
        : say('bo.reviews.panel.due', { date: w.date(file.dueOn) })
  const positions = positionsOf(file, w)
  const decision = file.restriction ?? file.restrictionLifted
  const by = (id: string | null) =>
    id && id === me ? say('bo.reviews.sub.by.me') : id ? short(team.get(id)?.name) : ''
  const next = rows[index + 1]
  return (
    <UrlRowPanel
      id="bo45-panel"
      row={file.fileId}
      close={here}
      title={say(lift ? 'bo.reviews.lift' : 'bo.reviews.decide')}
      sub={
        file.firm?.name
          ? say('bo.reviews.panel.sub.firm', { name, firm: file.firm.name, when })
          : say('bo.reviews.panel.sub.direct', { name, when })
      }
      position={say('bo.reviews.panel.position', { n: index + 1, total: rows.length })}
      previous={{ label: say('bo.reviews.panel.previous'), href: hrefOf(rows[index - 1]) }}
      next={{ label: say('bo.reviews.panel.next'), href: hrefOf(next) }}
      keysLabel={say('bo.reviews.panel.keys')}
      form="bo45-decide"
      wide
      locale={w.locale}
      actions={
        <>
          <Link className="iv-button iv-button--tertiary" href={here} scroll={false}>
            {say('bo.reviews.cancel')}
          </Link>
          <button type="submit" form="bo45-decide" className="iv-button iv-button--primary">
            {say(lift ? 'bo.reviews.lift.submit' : 'bo.reviews.restrict.submit')}
          </button>
        </>
      }
    >
      <section className="iv-sidepanel__sec">
        <dl className="iv-kv">
          <dt>{say('bo.reviews.kv.due')}</dt>
          <dd>
            {file.vigilanceLevel
              ? say('bo.reviews.kv.due.value', {
                  date: w.date(file.dueOn),
                  level: say(`bo.vigilance.${file.vigilanceLevel}`),
                })
              : w.date(file.dueOn)}
          </dd>
          <dt>{say('bo.reviews.kv.reminder')}</dt>
          <dd>
            {file.reminders.lastAt
              ? say('bo.reviews.kv.reminder.sent', { date: w.date(file.reminders.lastAt) })
              : say('bo.reviews.kv.reminder.none')}
          </dd>
          <dt>{say('bo.reviews.kv.adviser')}</dt>
          <dd>
            {file.firm?.name ?? (
              <span className="iv-muted">{say('bo.reviews.kv.adviser.none')}</span>
            )}
          </dd>
          <dt>{say('bo.reviews.kv.restriction')}</dt>
          <dd>
            {decision ? (
              <>
                {say(
                  file.restriction
                    ? 'bo.reviews.kv.restriction.decided'
                    : 'bo.reviews.kv.restriction.lifted',
                  { date: w.date(decision.at), name: by(decision.byUserId) },
                )}
                {decision.reason && (
                  <span className="bo-sub">
                    {say('bo.reviews.kv.restriction.reason', { reason: decision.reason })}
                  </span>
                )}
              </>
            ) : file.restrictionProposedAt ? (
              say('bo.reviews.kv.restriction.proposed', {
                date: w.date(file.restrictionProposedAt),
              })
            ) : (
              say('bo.reviews.kv.restriction.none')
            )}
          </dd>
          <dt>{say('bo.reviews.kv.positions')}</dt>
          <dd>
            {positions.length
              ? positions.map((p, i) => (
                  <span key={p}>
                    {i > 0 && <br />}
                    {p}
                  </span>
                ))
              : say('bo.reviews.kv.positions.none')}
          </dd>
        </dl>
      </section>
      <section className="iv-sidepanel__sec">
        <form id="bo45-decide" action={decideRestriction} className="bo-stack">
          <input type="hidden" name="file" value={file.fileId} />
          <input type="hidden" name="decision" value={lift ? 'lift' : 'restrict'} />
          <input type="hidden" name="back" value={here} />
          {next && <input type="hidden" name="next" value={panelParam(next)} />}
          <TextArea
            name="reason"
            label={say('bo.reviews.reason')}
            help={say('bo.reviews.reason.help')}
            required
            rows={3}
            className="bo-fill"
            locale={w.locale}
          />
          <p className="iv-note">
            <Icon name="info" />
            <span>{say(lift ? 'bo.reviews.note.lift' : 'bo.reviews.note')}</span>
          </p>
        </form>
      </section>
    </UrlRowPanel>
  )
}

/**
 * « Lancer une campagne pour n dossiers » (D3 v172 `BO-45-campagne`, state 5): the files chosen
 * that will receive the request, the ones reminded less than 48 hours ago named and left out,
 * and what each investor receives. « Envoyer » is held when none can receive it.
 */
function CampaignDialog({
  page,
  chosen,
  here,
  w,
}: {
  page: FileReviews
  chosen: string[]
  here: string
  w: Words
}) {
  const { say } = w
  const now = new Date(page.asOf)
  const files = chosen
    .map((id) => page.files.find((f) => f.fileId === id))
    .filter((f): f is ReviewFile => !!f)
  const { sent, recent, aside } = campaignSplit(files, now)
  const n = sent.length
  return (
    <UrlDialog
      close={here}
      title={
        n === 0
          ? say('bo.reviews.dialog.title.none')
          : n === 1
            ? say('bo.reviews.dialog.title.one')
            : say('bo.reviews.dialog.title', { n })
      }
      form="bo45-send"
      submit={
        n === 0
          ? say('bo.reviews.dialog.send.none')
          : n === 1
            ? say('bo.reviews.dialog.send.one')
            : say('bo.reviews.dialog.send', { n })
      }
      cancel={say('bo.reviews.cancel')}
      // Each file chosen was reminded within 48 hours: known here, so the send is held from the
      // start (a hidden field never tells the dialog it changed).
      needs={n ? undefined : { name: 'file', missing: say('bo.reviews.dialog.none') }}
      wide
      locale={w.locale}
    >
      <form id="bo45-send" action={launchCampaign} className="bo-stack">
        <input type="hidden" name="back" value={here} />
        {sent.map((f) => (
          <input key={f.fileId} type="hidden" name="file" value={f.fileId} />
        ))}
        {recent.map((f) => {
          const next = f.nextReminderAt ?? ''
          const last = new Date(Date.parse(next) - 48 * 3_600_000).toISOString()
          const fem = f.civility === 'Mme'
          return (
            <StatusBanner
              key={f.fileId}
              tone="warning"
              title={say(fem ? 'bo.reviews.dialog.recent.f' : 'bo.reviews.dialog.recent', {
                name: f.holderName ?? '',
              })}
              locale={w.locale}
            >
              {say(fem ? 'bo.reviews.dialog.recent.text.f' : 'bo.reviews.dialog.recent.text', {
                date: w.date(last),
                time: w.time(last),
                next: w.date(next),
                nextTime: w.time(next),
              })}
            </StatusBanner>
          )
        })}
        {aside.map((f) => (
          <StatusBanner
            key={f.fileId}
            tone="info"
            title={say('bo.reviews.dialog.aside', { name: f.holderName ?? '' })}
            locale={w.locale}
          >
            {say('bo.reviews.dialog.aside.text')}
          </StatusBanner>
        ))}
        {sent.length > 0 && (
          <ul className="iv-list">
            {sent.map((f) => {
              const step = f.adviserToldAt
                ? say('bo.reviews.dialog.step.told')
                : f.reminders.lastAt
                  ? say('bo.reviews.dialog.step.reminded', { date: w.date(f.reminders.lastAt) })
                  : ''
              const values = { channel: channelOf(f, say), date: w.date(f.dueOn) }
              return (
                <li key={f.fileId}>
                  <div className="iv-listitem">
                    <span className="iv-listitem__lead">
                      <Icon name="person" />
                    </span>
                    <span className="iv-listitem__text">
                      <span className="iv-listitem__title">{f.holderName}</span>
                      <span className="iv-listitem__meta">
                        {step
                          ? say('bo.reviews.dialog.meta.step', { ...values, step })
                          : say('bo.reviews.dialog.meta', values)}
                      </span>
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        <h3 className="bo-subcard__title">{say('bo.reviews.dialog.receives')}</h3>
        <dl className="iv-kv">
          <dt>{say('bo.reviews.dialog.email')}</dt>
          <dd>{say('bo.reviews.dialog.email.text')}</dd>
          <dt>{say('bo.reviews.dialog.card')}</dt>
          <dd>{say('bo.reviews.dialog.card.text')}</dd>
          <dt>{say('bo.reviews.dialog.file')}</dt>
          <dd>{say('bo.reviews.dialog.file.text', { date: w.date(page.asOf) })}</dd>
        </dl>
      </form>
    </UrlDialog>
  )
}
