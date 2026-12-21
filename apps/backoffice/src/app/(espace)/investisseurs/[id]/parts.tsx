import { callCore, caller } from '@1vest/portal/server'
import { Badge, Gate, Icon } from '@1vest/ui'
import Link from 'next/link'
import { contactEventDetail } from '../../../../lib/contacts'
import type { InvestorFile, Risk, ScreeningLine } from '../../../../lib/core'
import {
  type HistorySubject,
  historyDetail,
  historyNotes,
  proposedRow,
  type RecordBlock,
} from '../../../../lib/holders'
import { shownInHistory } from '../../../../lib/lines'
import { oncePerPiece, receivedWords } from '../../../../lib/received-line'
import { short, type Words } from '../../../../lib/say'
import { fileGate } from '../../../../lib/states'
import { Region } from '../../_parts/region'

/**
 * The parts of BO-31, the investor record (D3 v92, `BO-31-middle-office`, `BO-31-conformite`,
 * `BO-31-historique`): the blocks of the file with their status, source and validity; the file's
 * gate as the middle office reads it; compliance's vigilance and screening; who follows the
 * client; the record's history.
 */

export const BLOCK_TONE: Record<string, 'success' | 'info' | 'warning' | 'error'> = {
  up_to_date: 'success',
  pending_validation: 'info',
  due_soon: 'warning',
  overdue: 'error',
}

/** « Saisi pour le compte du client par Benoît Lormel le 08/11/2026, confirmé par lui le … ». */
function sourceLine(b: RecordBlock, w: Words, she: boolean) {
  const { say } = w
  const parts: string[] = []
  if (b.source === 'adviser_on_behalf') {
    parts.push(
      b.enteredByName
        ? say(she ? 'bo.rec.source.behalf.by.f' : 'bo.rec.source.behalf.by', {
            name: b.enteredByName,
            date: w.date(b.createdAt),
          })
        : say(she ? 'bo.rec.source.behalf.f' : 'bo.rec.source.behalf', {
            date: w.date(b.createdAt),
          }),
    )
  }
  if (b.confirmedByHolderAt && b.source !== 'holder')
    parts.push(
      say(she ? 'bo.rec.source.confirmed.f' : 'bo.rec.source.confirmed', {
        date: w.date(b.confirmedByHolderAt),
      }),
    )
  return parts.join(', ')
}

/** « Blocs du dossier »: each block with its status, its source and its validity. */
export function Blocks({ blocks, w, she }: { blocks: RecordBlock[]; w: Words; she: boolean }) {
  const { say } = w
  return (
    <Region cls="iv-datatable-wrap" by="bo31-blocs">
      <table className="iv-datatable iv-datatable--dense">
        <caption id="bo31-blocs">
          {say('bo.rec.blocks')}
          <small>{say('bo.rec.blocks.lead')}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col" style={{ width: 186 }}>
              {say('bo.rec.col.block')}
            </th>
            <th scope="col" style={{ width: 206 }}>
              {say('bo.rec.col.status')}
            </th>
            <th scope="col">{say('bo.rec.col.source')}</th>
            <th scope="col" style={{ width: 104, whiteSpace: 'normal' }}>
              {say('bo.rec.col.valid')}
            </th>
          </tr>
        </thead>
        <tbody>
          {blocks.length === 0 && (
            <tr>
              <td colSpan={4}>{say('bo.rec.blocks.none')}</td>
            </tr>
          )}
          {blocks.map((b) => {
            const detail = sourceLine(b, w, she)
            return (
              <tr key={b.id}>
                <td>{say(`bo.rec.block.${b.kind}`) || b.kind}</td>
                <td>
                  <Badge tone={BLOCK_TONE[b.status] ?? 'neutral'}>
                    {say(`bo.rec.block.status.${b.status}`) || b.status}
                  </Badge>
                </td>
                <td>
                  {say(`bo.rec.source.${b.source}`) || b.source}
                  {detail && <small>{detail}</small>}
                </td>
                <td className="iv-nowrap">{b.validUntil ? w.date(b.validUntil) : ''}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Region>
  )
}

/** The words of who holds the file's gate. */
export function gateBy(
  file: InvestorFile,
  names: Map<string, { name: string; role: string }>,
  w: Words,
  extra?: string,
) {
  const { say } = w
  const meId = w.me?.user.id
  const who = (id: string | null) =>
    !id
      ? ''
      : id === meId
        ? say('bo.queue.you', { name: short(names.get(id)?.name) })
        : short(names.get(id)?.name)
  const base =
    fileGate(file) === 'ok' && file.approvedAt
      ? say('bo.gate.by.team.done', {
          team: say('bo.owner.compliance'),
          who: who(file.approvedBy),
          date: w.date(file.approvedAt),
        })
      : say('bo.gate.by.since', { team: say('bo.owner.compliance'), date: w.date(file.updatedAt) })
  return extra ? `${base}. ${extra}` : base
}

/** The side box of the middle office: the file's gate, and what only compliance reads. */
export function FileBox({
  file,
  names,
  w,
}: {
  file: InvestorFile | null
  names: Map<string, { name: string; role: string }>
  w: Words
}) {
  const { say, locale } = w
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.rec.file')}</h2>
      </div>
      {file ? (
        <div className="iv-gates bo-gates-1">
          <Gate
            name={say('bo.rec.file')}
            state={fileGate(file)}
            by={gateBy(file, names, w)}
            locale={locale}
          />
        </div>
      ) : (
        <p>{say('bo.rec.file.none')}</p>
      )}
      <p className="iv-note" style={{ marginTop: 12 }}>
        <Icon name="lock" />
        <span>{say('bo.rec.file.reserved')}</span>
      </p>
    </div>
  )
}

/** Whole years from one day to another, when they fall on the same day of the year. */
function yearsBetween(from: string | null, to: string | null): number | null {
  if (!from || !to) return null
  const a = from.slice(0, 10)
  const b = to.slice(0, 10)
  if (a.slice(4) !== b.slice(4)) return null
  const n = Number(b.slice(0, 4)) - Number(a.slice(0, 4))
  return n > 0 ? n : null
}

/** Compliance's side box: the level kept, by whom, the risk factors, the next review. */
export function VigilanceBox({
  file,
  risk,
  names,
  w,
}: {
  file: InvestorFile
  risk: Risk | null
  names: Map<string, { name: string; role: string }>
  w: Words
}) {
  const { say, locale } = w
  const meId = w.me?.user.id
  const by = file.approvedBy
    ? file.approvedBy === meId
      ? say('bo.queue.you', { name: short(names.get(file.approvedBy)?.name) })
      : short(names.get(file.approvedBy)?.name)
    : ''
  const raised = risk
    ? risk.factors
        .filter((f) => f.raised)
        .map((f) => say(`bo.grid.factor.${f.code}`) || say('bo.none.mark'))
    : (file.riskReasons as { code?: string }[]).map(
        (r) => say(`bo.risk.factor.${r.code}`) || r.code,
      )
  const years = yearsBetween(file.approvedAt, file.nextReviewAt)
  const pending = file.blocks.some((b) => b.status === 'pending_validation')
  const reviewing = ['submitted', 'in_review', 'info_requested'].includes(file.status)
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.rec.vigilance')}</h2>
        <Badge tone="plain">{say('bo.rec.reserved')}</Badge>
      </div>
      <dl className="iv-kv">
        <dt>{say('bo.rec.level')}</dt>
        <dd>
          {file.vigilanceLevel
            ? say(`bo.rec.level.${file.vigilanceLevel}`)
            : say('bo.rec.level.none')}
        </dd>
        {file.approvedBy && file.approvedAt && (
          <>
            <dt>{say('bo.rec.level.by')}</dt>
            <dd>{say('bo.gate.by.done', { who: by, date: w.date(file.approvedAt) })}</dd>
          </>
        )}
        <dt>{say('bo.rec.factors')}</dt>
        <dd>
          {raised.length > 0
            ? raised.join(', ')
            : say('bo.rec.factors.none', { date: w.date(file.updatedAt) })}
        </dd>
        <dt>{say('bo.rec.review')}</dt>
        <dd>
          {file.nextReviewAt
            ? years
              ? say(years === 1 ? 'bo.rec.review.year' : 'bo.rec.review.years', {
                  date: w.date(file.nextReviewAt),
                  n: years,
                })
              : w.date(file.nextReviewAt)
            : say('bo.inv.review.at_approval')}
        </dd>
      </dl>
      <div className="iv-gates bo-gates-1" style={{ marginTop: 16 }}>
        <Gate
          name={say('bo.rec.file')}
          state={fileGate(file)}
          by={gateBy(
            file,
            names,
            w,
            reviewing && pending ? say('bo.rec.file.block_pending') : undefined,
          )}
          locale={locale}
        />
      </div>
    </div>
  )
}

/** « Suivi par »: the firm and the referent adviser of a client of a firm. */
export function FollowedBy({
  firm,
  referent,
  w,
}: {
  firm: { id: string; name: string; city?: string | null } | null
  referent: { id: string; name: string | null } | null
  w: Words
}) {
  const { say } = w
  if (!firm && !referent) return null
  const initials = (name: string) =>
    name
      .split(/\s+/)
      .map((p) => p[0] ?? '')
      .join('')
      .slice(0, 2)
      .toUpperCase()
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.rec.followed')}</h2>
        <Badge tone="plain">{say('bo.rec.followed.advised')}</Badge>
      </div>
      <ul className="iv-list" aria-label={say('bo.rec.followed.label')}>
        {firm && (
          <li>
            <div className="iv-listitem">
              <span className="iv-listitem__lead">
                <Icon name="entity" />
              </span>
              <span className="iv-listitem__text">
                <span className="iv-listitem__title">{firm.name}</span>
                <span className="iv-listitem__meta">
                  {firm.city
                    ? say('bo.rec.followed.firm.city', { city: firm.city })
                    : say('bo.rec.followed.firm')}
                </span>
              </span>
            </div>
          </li>
        )}
        {referent?.name && (
          <li>
            <div className="iv-listitem">
              <span className="iv-listitem__lead">
                <span className="iv-avatar iv-avatar--sm" aria-hidden="true">
                  {initials(referent.name)}
                </span>
              </span>
              <span className="iv-listitem__text">
                <span className="iv-listitem__title">{referent.name}</span>
                <span className="iv-listitem__meta">{say('bo.rec.followed.referent')}</span>
              </span>
            </div>
          </li>
        )}
      </ul>
    </div>
  )
}

/** Compliance's « Criblage »: each run of the file, newest first, and what it found. */
export function Screening({ lines, w }: { lines: ScreeningLine[]; w: Words }) {
  const { say } = w
  const runs = new Map<string, ScreeningLine[]>()
  for (const l of lines) runs.set(l.runId, [...(runs.get(l.runId) ?? []), l])
  const ordered = [...runs.values()].sort((a, b) =>
    (b[0]?.ranAt ?? '').localeCompare(a[0]?.ranAt ?? ''),
  )
  const result = (hits: ScreeningLine[]) => {
    const found = hits.filter((h) => h.hitId)
    if (found.length === 0) return say('bo.rec.screening.none')
    const open = found.filter((h) => h.decision === 'pending').length
    if (open > 0)
      return say(open === 1 ? 'bo.rec.screening.open.one' : 'bo.rec.screening.open.many', {
        n: open,
      })
    if (found.some((h) => h.decision === 'confirmed')) return say('bo.rec.screening.confirmed')
    return say(
      found.length === 1 ? 'bo.rec.screening.cleared.one' : 'bo.rec.screening.cleared.many',
      {
        n: found.length,
      },
    )
  }
  return (
    <Region cls="iv-datatable-wrap" by="bo31-crib">
      <table className="iv-datatable iv-datatable--compact">
        <caption id="bo31-crib">
          {say('bo.rec.screening')}
          <small>{say('bo.rec.reserved')}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col">{say('bo.rec.screening.col.when')}</th>
            <th scope="col">{say('bo.rec.screening.col.result')}</th>
          </tr>
        </thead>
        <tbody>
          {ordered.length === 0 && (
            <tr>
              <td colSpan={2}>{say('bo.rec.screening.never')}</td>
            </tr>
          )}
          {ordered.map((hits) => {
            const first = hits[0] as ScreeningLine
            return (
              <tr key={first.runId}>
                <td>
                  {w.date(first.ranAt)}
                  <small>{say(`bo.rec.trigger.${first.trigger}`) || first.trigger}</small>
                </td>
                <td className="iv-nowrap">{result(hits)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Region>
  )
}

/** A line of the holder's history (`GET backoffice/holders/:id/timeline`). */
type HistoryLine = {
  id: string
  action: string
  actorUserId: string | null
  actorName: string | null
  source: string
  after: Record<string, unknown> | null
  reason: string | null
  occurredAt: string
  subject: HistorySubject
}

async function holderHistory(id: string): Promise<HistoryLine[] | null> {
  const who = await caller()
  const lines: HistoryLine[] = []
  let cursor: string | null = null
  for (let n = 0; n < 5; n++) {
    const query: Record<string, string> = { limit: '100' }
    if (cursor) query.cursor = cursor
    const response = await callCore(`backoffice/holders/${encodeURIComponent(id)}/timeline`, {
      ...who,
      query,
    })
    if (response.status !== 200) return n === 0 ? null : lines
    const page = (await response.json()) as { items: HistoryLine[]; next: string | null }
    lines.push(...page.items)
    cursor = page.next
    if (!cursor) break
  }
  return lines
}

/** « Historique » of the record: every line of its files and orders, newest first, read only. */
export async function RecordHistory({
  id,
  w,
  names,
  compliance,
  she,
  phone = false,
}: {
  id: string
  w: Words
  names: Map<string, { name: string; role: string }>
  compliance: boolean
  she: boolean
  /** BO-33 at 390 px (D3 v226 `BO-33-entite-onglets-390` 4): one line per event, latest first. */
  phone?: boolean
}) {
  const { say } = w
  // A read is in the register of reads, not in the record's story (D3 draws none).
  // A piece received is a line of her order and of her file: said once (#385).
  const lines = oncePerPiece(
    ((await holderHistory(id)) ?? []).filter((l) => shownInHistory(l.action)),
  )
  const meId = w.me?.user.id
  const sales = (w.me?.staffRoles as string[] | undefined)?.includes('sales') ?? false
  const notes = historyNotes(lines, she, compliance)
  const rowOf = (l: (typeof lines)[number]) => {
    const key = l.action.replace(/\./g, '_')
    const status = (l.after?.status as string | undefined) ?? null
    const proposed = proposedRow(l, say, sales)
    // D3 v136, answer 5: « Correspondance » in the detail of a piece received.
    const received = receivedWords(l, say, w.date, true)
    const event =
      received?.event ||
      proposed?.event ||
      say(`bo.event.${key}`) ||
      (status ? say('bo.event.status', { status: say(`status.backoffice.${status}`) }) : l.action)
    const by =
      l.actorUserId && l.actorUserId === meId
        ? say('bo.queue.you', { name: short(l.actorName) })
        : l.actorUserId && names.has(l.actorUserId)
          ? short(l.actorName)
          : (l.actorName ?? say('bo.history.auto'))
    const detail = proposed ? (
      <>
        {proposed.href ? (
          <Link className="iv-link" href={proposed.href}>
            {proposed.link}
          </Link>
        ) : (
          proposed.link
        )}
        {proposed.told}
      </>
    ) : (
      (received?.detail ?? contactEventDetail(l, say) ?? historyDetail(l.subject, say))
    )
    const source = received?.source ?? (say(`bo.source.${l.source}`) || l.source)
    return { event, detail, by, source }
  }
  return (
    <>
      <p className="bo-sub">{say('bo.history.lead')}</p>
      {phone && (
        <div className="bo33-phone">
          {lines.length === 0 && <p className="bo-sub">{say('bo.history.count', { n: 0 })}</p>}
          {lines.length > 0 && (
            <div className="iv-box">
              <ul className="iv-list" aria-label={say('bo.rec.history')}>
                {lines.map((l) => {
                  const { event, detail, by } = rowOf(l)
                  return (
                    <li key={l.id}>
                      <div className="iv-listitem">
                        <span className="iv-listitem__lead">
                          <Icon name="history" />
                        </span>
                        <span className="iv-listitem__text">
                          <span className="iv-listitem__title">{event}</span>
                          {detail && <span className="iv-listitem__meta">{detail}</span>}
                          <span className="iv-listitem__meta">
                            {say('bo.er.history.at', {
                              date: w.date(l.occurredAt),
                              time: w.time(l.occurredAt),
                              by,
                            })}
                          </span>
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
      )}
      <Region cls={`iv-datatable-wrap${phone ? ' bo33-wide' : ''}`} by="bo31h-titre">
        <table className="iv-datatable iv-datatable--compact iv-datatable--dense">
          <caption id="bo31h-titre">
            {say('bo.rec.history')}
            <small>{say('bo.history.count', { n: lines.length })}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: 112 }}>
                {say('bo.history.col.at')}
              </th>
              <th scope="col">{say('bo.history.col.event')}</th>
              <th scope="col" style={{ width: 248 }}>
                {say('bo.history.col.by')}
              </th>
              <th scope="col" style={{ width: 200 }}>
                {say('bo.history.col.source')}
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const { event, detail, by, source } = rowOf(l)
              return (
                <tr key={l.id}>
                  <td className="iv-nowrap">
                    {w.date(l.occurredAt)}
                    <span className="bo-sub">{w.time(l.occurredAt)}</span>
                  </td>
                  <td>
                    {event}
                    <span className="bo-sub">{detail}</span>
                  </td>
                  <td>{by}</td>
                  <td>{source}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Region>
      <div className="bo-cols bo-cols--2">
        <p className="iv-note">
          <Icon name="info" />
          <span>{say(notes.info)}</span>
        </p>
        {notes.lock && (
          <p className="iv-note">
            <Icon name="lock" />
            <span>{say(notes.lock)}</span>
          </p>
        )}
      </div>
    </>
  )
}
