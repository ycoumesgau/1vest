import { EmptyState, Icon, KeyValue, TextArea } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  type AttributionHistory,
  type AttributionsView,
  type ChangeRow,
  classLong,
  classShort,
  holdingKey,
  parseHoldingKey,
  rowKey,
  rowOf,
  type ToAttribute,
  unitsOf,
  withoutFirmFrom,
} from '../../../../lib/attributions'
import { attributions } from '../../../../lib/core'
import { quarterOf } from '../../../../lib/retro'
import { short as shortName, type Words, words } from '../../../../lib/say'
import { EnterDone } from '../../_parts/enter'
import { Outcome, Page, type Query } from '../../_parts/frame'
import { UrlDialog } from '../../_parts/overlay'
import { Down } from '../retrocessions/down'
import { PartnerTabs } from '../tabs'
import { keepWithoutFirmAction } from './actions'
import { ChangeDialog } from './change'
import { changeWords, givenBy } from './words'
import './attributions.css'

export const dynamic = 'force-dynamic'

const PAGE = '/partenaires/attributions'
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/**
 * BO-85 « Attributions » (D3 v145 `BO-85-attributions`; v172 `-etats`, `-attributions-390`):
 * which firm is entitled to which units, day after day. « À attribuer » holds what enters no
 * statement (a transfer whose new holder named no firm, a holding whose firm's agreement ended);
 * « Changements de cabinet » what moved a holding; the side, one holding's history and how its
 * quarter is shared. « Changer le cabinet d'une détention » (`?changer=1`, v172
 * `BO-85-changement`) and « Attribuer » (`?attribuer=`, v172 `BO-85-attribuer`) open the same
 * dialog; « Sans cabinet » (`?sans=`, v172 `BO-85-sans-cabinet`) asks its reason. `core` serves
 * it to the middle office only.
 */
export default async function AttributionsPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say } = w
  const answer = await attributions.view()
  if (answer.status === 404 || answer.status === 403) notFound()
  if (answer.status !== 200)
    return (
      <Page>
        <PartnerTabs current="attrib" w={w} />
        <Down title={say('bo.attrib.unavailable')} href={PAGE} w={w} />
      </Page>
    )
  const view = answer.body
  // The holding the side shows: the one asked, else the latest change's.
  const asked = parseHoldingKey(one(query.detention))
  const first = view.changes[0]
  const shown =
    asked ?? (first ? { holderId: first.holderId, shareClassId: first.class.shareClassId } : null)
  const history = shown ? await attributions.history(shown.holderId, shown.shareClassId) : null
  const attributing = rowOf(view, one(query.attribuer))
  const keeping = rowOf(view, one(query.sans))
  const changing = one(query.changer) === '1'
  return (
    <Page>
      <Done query={query} view={view} shown={shown} w={w} />
      <PartnerTabs current="attrib" w={w} />
      <div className="bo-head bo85-head">
        <p className="bo-lede">{say('bo.attrib.lede')}</p>
        <div className="bo-actions">
          <Link
            className="iv-button iv-button--secondary"
            href={`${PAGE}?changer=1`}
            scroll={false}
          >
            {say('bo.attrib.change')}
          </Link>
        </div>
      </div>
      <ToAttributeTable view={view} w={w} />
      <div className="iv-pagecols">
        <div className="iv-pagecols__main">
          <Changes view={view} shown={shown} w={w} />
          <p className="iv-note">
            <Icon name="info" />
            <span>{say('bo.attrib.note')}</span>
          </p>
        </div>
        <aside className="iv-pagecols__side" aria-label={say('bo.attrib.history')}>
          <History
            history={history?.status === 200 ? history.body : null}
            failed={!!history && history.status !== 200}
            w={w}
          />
        </aside>
      </div>
      {(changing || attributing) && (
        <ChangeDialog
          view={view}
          row={attributing}
          close={PAGE}
          words={changeWords(view, attributing, w)}
          locale={w.locale}
        />
      )}
      {keeping && <KeepWithoutFirm row={keeping} view={view} w={w} />}
    </Page>
  )
}

function ToAttributeTable({ view, w }: { view: AttributionsView; w: Words }) {
  const { say } = w
  const asOf = { date: w.date(view.asOf), time: w.time(view.asOf) }
  // D3 v172 `BO-85-etats` state 1: the table gives way to the empty state, under its title.
  if (view.toAttribute.length === 0)
    return (
      <section className="iv-box" aria-labelledby="bo85-sans">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="bo85-sans">
            {say('bo.attrib.todo')}
          </h2>
        </div>
        <EmptyState icon="check-circle" title={say('bo.attrib.todo.none')} headingLevel="h3">
          {say('bo.attrib.todo.none.text', asOf)}
        </EmptyState>
      </section>
    )
  const cols = {
    holding: say('bo.attrib.col.holding'),
    units: say('bo.attrib.col.units'),
    since: say('bo.attrib.col.since'),
    origin: say('bo.attrib.col.origin'),
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby="bo85-sans">
      <table className="iv-datatable iv-datatable--compact iv-datatable--stack bo85-stack1">
        <caption id="bo85-sans">
          {say('bo.attrib.todo')}
          <small>{say('bo.attrib.todo.sub', asOf)}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col">{cols.holding}</th>
            <th scope="col" className="is-num bo85-units">
              {cols.units}
            </th>
            <th scope="col" className="bo85-since">
              {cols.since}
            </th>
            <th scope="col" className="bo85-origin">
              {cols.origin}
            </th>
            <th scope="col" className="bo85-acts">
              <span className="iv-sr">{say('bo.attrib.col.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {view.toAttribute.map((x) => (
            <ToAttributeRow key={rowKey(x)} x={x} cols={cols} w={w} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ToAttributeRow({
  x,
  cols,
  w,
}: {
  x: ToAttribute
  cols: Record<'holding' | 'units' | 'since' | 'origin', string>
  w: Words
}) {
  const { say } = w
  const key = encodeURIComponent(rowKey(x))
  return (
    <tr>
      <td data-label={cols.holding}>
        <b>{x.holderName}</b>
        <span className="bo-sub">{classLong(x.class, w)}</span>
      </td>
      <td className="is-num" data-label={cols.units}>
        {unitsOf(x.unitsScaled, x.class.unitDecimals, w.locale)}
      </td>
      <td data-label={cols.since}>{w.date(x.since)}</td>
      <td data-label={cols.origin}>
        {say(x.kind === 'transfer' ? 'bo.attrib.origin.transfer' : 'bo.attrib.origin.ended')}
        <span className="bo-sub">
          {x.kind === 'transfer'
            ? givenBy(x, w)
              ? say('bo.attrib.origin.transfer.from.sub', { from: givenBy(x, w) ?? '' })
              : say('bo.attrib.origin.transfer.sub')
            : say('bo.attrib.origin.ended.sub', {
                firm: x.firm?.name ?? '',
                date: w.date(x.firm?.endedOn),
              })}
        </span>
      </td>
      <td>
        <span className="bo85-row">
          <Link
            className="iv-button iv-button--secondary iv-button--sm"
            href={`${PAGE}?attribuer=${key}`}
            scroll={false}
          >
            {say('bo.attrib.assign')}
            <span className="iv-sr">{say('bo.attrib.assign.sr', { name: x.holderName })}</span>
          </Link>{' '}
          <Link
            className="iv-button iv-button--tertiary iv-button--sm"
            href={`${PAGE}?sans=${key}`}
            scroll={false}
          >
            {say('bo.attrib.none')}
            <span className="iv-sr">{say('bo.attrib.none.sr', { name: x.holderName })}</span>
          </Link>
        </span>
      </td>
    </tr>
  )
}

/**
 * After « Attribuer », a change or « Sans cabinet » (D3 v172 `BO-85-etats` 11): the kit's toast,
 * whose parts, firm and day are the line it wrote; closing it drops `?fait=`. Any other outcome,
 * or a line not found, is the back office's banner.
 */
function Done({
  query,
  view,
  shown,
  w,
}: {
  query: Record<string, string | string[] | undefined>
  view: AttributionsView
  shown: { holderId: string; shareClassId: string } | null
  w: Words
}) {
  const done = one(query.fait)
  const kind =
    done === 'attrib.assigned' || done === 'attrib.changed' || done === 'attrib.kept' ? done : null
  const line =
    kind && shown
      ? view.changes.find(
          (c) => c.holderId === shown.holderId && c.class.shareClassId === shown.shareClassId,
        )
      : undefined
  if (!kind || !line || !shown) return <Outcome query={query} w={w} />
  const { say } = w
  const firm = line.firm?.name ?? say('bo.attrib.none')
  return (
    <EnterDone
      title={say(`bo.toast.${kind}`, { name: line.holderName, firm })}
      text={say(
        kind === 'attrib.changed' ? 'bo.toast.attrib.changed.text' : 'bo.toast.attrib.text',
        {
          date: w.date(line.effectiveOn),
        },
      )}
      close={`${PAGE}?detention=${holdingKey(shown.holderId, shown.shareClassId)}`}
      locale={w.locale}
    />
  )
}

/** « Avant : … »: the firm left, or how the units came without one (D3 v172 state 11). */
function beforeOf(c: ChangeRow, w: Words) {
  if (c.origin === 'transfer')
    return w.say(c.firm ? 'bo.attrib.before.transfer' : 'bo.attrib.before.transfer.kept')
  if (!c.before) return w.say('bo.attrib.before', { firm: w.say('bo.attrib.none').toLowerCase() })
  return w.say(c.origin === 'agreement_ended' ? 'bo.attrib.before.ended' : 'bo.attrib.before', {
    firm: c.before.name,
  })
}

function Changes({
  view,
  shown,
  w,
}: {
  view: AttributionsView
  shown: { holderId: string; shareClassId: string } | null
  w: Words
}) {
  const { say } = w
  // D3 v172 `BO-85-etats` state 2.
  if (view.changes.length === 0)
    return (
      <section className="iv-box" aria-labelledby="bo85-chg">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="bo85-chg">
            {say('bo.attrib.changes')}
          </h2>
        </div>
        <EmptyState icon="history" title={say('bo.attrib.changes.none')} headingLevel="h3">
          {say('bo.attrib.changes.none.text')}
        </EmptyState>
      </section>
    )
  const cols = {
    holding: say('bo.attrib.col.holding'),
    firm: say('bo.attrib.col.firm'),
    effective: say('bo.attrib.col.effective'),
    proof: say('bo.attrib.col.proof'),
  }
  const me = w.me?.user.id ?? null
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby="bo85-chg">
      <table className="iv-datatable iv-datatable--compact iv-datatable--stack bo85-stack1">
        <caption id="bo85-chg">
          {say('bo.attrib.changes')}
          <small>{say('bo.attrib.changes.sub')}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col" className="bo85-who">
              {cols.holding}
            </th>
            <th scope="col">{cols.firm}</th>
            <th scope="col" className="bo85-since">
              {cols.effective}
            </th>
            <th scope="col" className="bo85-proof">
              {cols.proof}
            </th>
          </tr>
        </thead>
        <tbody>
          {view.changes.map((c) => {
            const marked =
              shown?.holderId === c.holderId && shown.shareClassId === c.class.shareClassId
            return (
              <tr
                key={`${c.holderId}.${c.class.shareClassId}.${c.effectiveOn}.${c.firm?.id}`}
                aria-current={marked || undefined}
              >
                <td data-label={cols.holding}>
                  <Link
                    className="iv-link"
                    href={`${PAGE}?detention=${holdingKey(c.holderId, c.class.shareClassId)}`}
                    scroll={false}
                  >
                    <b>{c.holderName}</b>
                  </Link>
                  <span className="bo-sub">{classShort(c.class, w)}</span>
                </td>
                <td data-label={cols.firm}>
                  {c.firm?.name ?? say('bo.attrib.none')}
                  <span className="bo-sub">{beforeOf(c, w)}</span>
                </td>
                <td data-label={cols.effective}>
                  {w.date(c.effectiveOn)}
                  {c.by && (
                    <span className="bo-sub">
                      {say(c.byUserId && c.byUserId === me ? 'bo.attrib.by.me' : 'bo.attrib.by', {
                        name: shortName(c.by),
                      })}
                    </span>
                  )}
                </td>
                <td data-label={cols.proof}>
                  {c.documentId ? (
                    <>
                      <a
                        aria-haspopup="dialog"
                        className="iv-link"
                        href={`/piece/${encodeURIComponent(c.documentId)}`}
                        rel="noreferrer"
                      >
                        {say('bo.attrib.proof')}
                        <span className="iv-sr">
                          {say('bo.attrib.proof.sr', { name: c.holderName })}
                        </span>
                      </a>
                      {c.instructionOn && (
                        <span className="bo-sub">
                          {say('bo.attrib.proof.on', { date: w.date(c.instructionOn) })}
                        </span>
                      )}
                    </>
                  ) : (
                    // « Sans cabinet »: no instruction, its reason is read in the history.
                    <span className="iv-muted">{say('bo.attrib.proof.reason')}</span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

const REASON: Record<AttributionHistory['rows'][number]['reason'], string> = {
  subscription: 'bo.attrib.reason.subscription',
  adviser_change: 'bo.attrib.reason.adviser_change',
  transfer: 'bo.attrib.reason.transfer',
  conversion: 'bo.attrib.reason.conversion',
  manual: 'bo.attrib.reason.manual',
}

/** « Historique d'une détention »: its firms in order, and how its last quarter is shared. */
function History({
  history,
  failed,
  w,
}: {
  history: AttributionHistory | null
  /** A holding asked for that core does not give: said, not taken for « none chosen ». */
  failed: boolean
  w: Words
}) {
  const { say } = w
  const rows = history?.rows ?? []
  const kept = history?.withoutFirm ?? null
  // The reason the middle office gave, with its name (« avec votre nom »).
  const said = (note: string | null, by: string | null) =>
    note ? (
      <span className="iv-tl__meta">
        {by
          ? say('bo.attrib.tl.note.by', { note, name: shortName(by) })
          : say('bo.attrib.tl.note', { note })}
      </span>
    ) : null
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.attrib.history')}</h2>
      </div>
      {!history ? (
        // D3 v172 `BO-85-etats` state 3.
        <p className="bo-sub bo85-flat">
          {say(failed ? 'bo.attrib.history.failed' : 'bo.attrib.history.none')}
        </p>
      ) : (
        <div className="bo-stack">
          <p className="bo85-flat">
            <b>{history.holderName}</b>
            <span className="bo-sub">{classLong(history.class, w)}</span>
          </p>
          <ol className="iv-timeline">
            {rows.map((r, i) => {
              const current = r.endsOn === null && i === rows.length - 1 && !kept
              const reason =
                r.reason === 'adviser_change' && r.instructionOn
                  ? say('bo.attrib.reason.adviser_change.on', { date: w.date(r.instructionOn) })
                  : say(REASON[r.reason])
              return (
                <li
                  key={`${r.firm.id}.${r.startsOn}`}
                  className={`iv-tl ${current ? 'iv-tl--current' : 'iv-tl--done'}`}
                  aria-current={current ? 'step' : undefined}
                >
                  <span className="iv-tl__dot">{!current && <Icon name="check" />}</span>
                  <div className="iv-tl__body">
                    <span className="iv-tl__label">
                      <span className="iv-sr">
                        {say(current ? 'bo.attrib.tl.current' : 'bo.attrib.tl.done')}
                      </span>
                      {r.firm.name}
                    </span>
                    <span className="iv-tl__meta">
                      {r.endsOn
                        ? say('bo.attrib.tl.between', {
                            from: w.date(r.startsOn),
                            to: w.date(r.endsOn),
                            reason,
                          })
                        : say('bo.attrib.tl.since', { from: w.date(r.startsOn), reason })}
                    </span>
                    {said(r.note, r.by)}
                  </div>
                </li>
              )
            })}
            {kept && (
              <li className="iv-tl iv-tl--current" aria-current="step">
                <span className="iv-tl__dot" />
                <div className="iv-tl__body">
                  <span className="iv-tl__label">
                    <span className="iv-sr">{say('bo.attrib.tl.current')}</span>
                    {say('bo.attrib.none')}
                  </span>
                  <span className="iv-tl__meta">
                    {say('bo.attrib.tl.none', { from: w.date(kept.from) })}
                  </span>
                  {said(kept.note, kept.by)}
                </div>
              </li>
            )}
          </ol>
          {history.split && history.split.firms.length > 1 && (
            <KeyValue
              stacked
              items={[
                {
                  label: quarterOf(
                    `${history.split.year}-${String(history.split.q * 3 - 2).padStart(2, '0')}-01`,
                    w,
                  ),
                  value: say('bo.attrib.split', {
                    shares: history.split.firms
                      .map((f) => say('bo.attrib.split.firm', { days: f.days, firm: f.name }))
                      .join(', '),
                  }),
                },
              ]}
            />
          )}
        </div>
      )}
    </div>
  )
}

/**
 * « Sans cabinet » on a line of « À attribuer » (D3 v172 `BO-85-sans-cabinet`): the holding, its
 * origin and from when, a required reason, no instruction.
 */
function KeepWithoutFirm({ row, view, w }: { row: ToAttribute; view: AttributionsView; w: Words }) {
  const { say, locale } = w
  const from = withoutFirmFrom(row, view.earliestOn)
  const transfer = row.kind === 'transfer'
  return (
    <UrlDialog
      close={PAGE}
      title={say('bo.attrib.keep.title', { name: row.holderName })}
      form="bo85-sans-cabinet"
      submit={say('bo.attrib.keep.submit')}
      cancel={say('bo.attrib.keep.cancel')}
      needs={{ name: 'reason', missing: say('bo.attrib.keep.missing') }}
      wide
      locale={locale}
    >
      <form id="bo85-sans-cabinet" action={keepWithoutFirmAction} className="bo-stack">
        {row.operationId ? (
          <input type="hidden" name="operationId" value={row.operationId} />
        ) : (
          <>
            <input type="hidden" name="holderId" value={row.holderId} />
            <input type="hidden" name="shareClassId" value={row.class.shareClassId} />
            <input type="hidden" name="fromFirmId" value={row.firm?.id ?? ''} />
          </>
        )}
        <KeyValue
          items={[
            {
              label: say('bo.attrib.f.holding'),
              value: say('bo.attrib.f.holding.option', {
                name: row.holderName,
                class: classLong(row.class, w),
                units: unitsOf(row.unitsScaled, row.class.unitDecimals, locale),
              }),
            },
            {
              label: say('bo.attrib.col.origin'),
              value: transfer ? (
                <>
                  {say('bo.attrib.origin.transfer.on', { date: w.date(row.since) })}
                  {givenBy(row, w) && <span className="bo-sub">{givenBy(row, w)}</span>}
                </>
              ) : (
                <>
                  {say('bo.attrib.origin.ended')}
                  <span className="bo-sub">
                    {say('bo.attrib.keep.ended.sub', {
                      firm: row.firm?.name ?? '',
                      date: w.date(row.firm?.endedOn),
                    })}
                  </span>
                </>
              ),
            },
            {
              label: say('bo.attrib.none'),
              value: say(
                transfer
                  ? 'bo.attrib.keep.from.transfer'
                  : from.moved
                    ? 'bo.attrib.keep.from.open'
                    : 'bo.attrib.keep.from.ended',
                { date: w.date(from.day) },
              ),
            },
          ]}
        />
        <TextArea
          name="reason"
          label={say('bo.attrib.f.reason')}
          help={say('bo.attrib.keep.reason.help')}
          rows={2}
          maxLength={300}
          locale={locale}
        />
        <p className="iv-note">
          <Icon name="info" />
          <span>
            {say(transfer ? 'bo.attrib.keep.note.transfer' : 'bo.attrib.keep.note.ended', {
              date: w.date(from.day),
            })}
          </span>
        </p>
      </form>
    </UrlDialog>
  )
}
