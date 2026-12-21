import { Badge, Compare, DemoTag, Icon } from '@1vest/ui'
import Link from 'next/link'
import type { ReactNode } from 'react'
import type {
  FileRegisters,
  RegisterElement,
  RegisterGap,
  RegisterValue,
  RegistryReport,
} from '../../../../../lib/core'
import { short } from '../../../../../lib/formats'
import type { Words } from '../../../../../lib/say'
import { Region } from '../../../_parts/region'
import { leftByKind } from '../../dossiers/[id]/decision-gate'
import { PersonReportItem } from './person-reports'
import { openReports, ReportItem, ReportResult, reportOnRow } from './registry-reports'

/**
 * BO-42 « 3. Registres » (D3 v174 `BO-42-entite`, v187 `BO-42-registres-etats`): the entity's
 * declaration beside the company register and the simulated register of beneficial owners, six
 * rows and a result each, then the points compliance closes. The table says what the declaration
 * and the registers showed at the consultation; a point says what was done with a gap.
 */

/** Between two owners' names: punctuation, the same in both languages. */
const LIST_SEPARATOR = ', '

type Person = { personId: string; name: string; role?: string; civility?: string | null }

/** Nine digits that fail the Luhn check, as every SIREN of the demo does (rule 9). */
export function fictitious(siren: string) {
  let sum = 0
  for (let i = 0; i < siren.length; i++) {
    let d = Number(siren[siren.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return sum % 10 !== 0
}

/** « 900 000 017 ». */
const spaced = (siren: string) => siren.replace(/(\d{3})(?=\d)/g, '$1 ')

const country = (code: string, locale: string) => {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}

/** One side's value as BO-42 prints it; `marked` holds the people the other side lacks. */
export function shownValue(
  element: RegisterElement,
  value: RegisterValue,
  w: Pick<Words, 'say' | 'money' | 'locale'>,
  marked: Set<string> = new Set(),
): ReactNode {
  const { say } = w
  if (value === null || (Array.isArray(value) && value.length === 0))
    return <span className="iv-muted">{say('bo.reg.empty')}</span>
  const mark = (p: Person, text: string) =>
    marked.has(p.personId) ? <mark key={p.personId}>{text}</mark> : text
  switch (element) {
    case 'seat': {
      const seat = value as { city: string; country: string }
      return `${seat.city}, ${country(seat.country, w.locale)}`
    }
    case 'share_capital':
      return w.money(value as number)
    case 'officers':
      return (value as Person[]).map((o, i) => {
        const key = `inv.vehicle.role.${o.role}.${o.civility === 'Mme' ? 'f' : 'm'}`
        // A role with no label of its own is left unsaid, never shown as its code (rule 1).
        const role = say(key)
        return (
          <span key={o.personId}>
            {i > 0 && <br />}
            {mark(o, role ? `${o.name}, ${role}` : o.name)}
          </span>
        )
      })
    case 'beneficial_owners':
      return (value as Person[]).map((o, i) => (
        <span key={o.personId}>
          {i > 0 && LIST_SEPARATOR}
          {mark(o, o.name)}
        </span>
      ))
    default:
      return String(value)
  }
}

/** The people one list names and the other does not, marked in a point's comparison. */
export const lacking = (a: RegisterValue, b: RegisterValue) => {
  if (!Array.isArray(a)) return new Set<string>()
  const other = new Set(Array.isArray(b) ? b.map((p) => p.personId) : [])
  return new Set(a.filter((p) => !other.has(p.personId)).map((p) => p.personId))
}

/**
 * The outcomes « Clore le point » offers (v187): « Divergence signalée au greffe » for the owners
 * of a company the register holds alone, never for a company not found.
 */
export function outcomesFor(
  gap: Pick<RegisterGap, 'element'>,
  registers: Pick<FileRegisters, 'found'>,
) {
  return (['corrected', 'explained', 'reported_to_registry'] as const).filter(
    (o) => o !== 'reported_to_registry' || (gap.element === 'beneficial_owners' && registers.found),
  )
}

export type RegistersState = 'notyet' | 'open' | 'closed' | 'none'

/**
 * A request sent from a point (v187 state 5): to whom, its message, and the answer when one
 * came; read from the request's thread.
 */
export type PointRequest = { to: string | null; message: string | null; answer: string | null }

/** The head's badge (v187 state 4): open points, all closed, none ever, or not consulted yet. */
export function stateOf(registers: FileRegisters | null): RegistersState {
  if (!registers || registers.consultedAt === null) return 'notyet'
  if (registers.open > 0) return 'open'
  return registers.gaps.length > 0 ? 'closed' : 'none'
}

export function RegistersBlock({
  registers,
  fileId,
  requests = {},
  reports = [],
  entity = '',
  decidable = false,
  graphPeople,
  powersPeople,
  w,
}: {
  registers: FileRegisters | null
  /** The investor file, for the points' actions. */
  fileId: string
  /** The requests sent from points, by point. */
  requests?: Record<string, PointRequest>
  /** The team's reports of an error of the register, from INV-62 (D3 v219). */
  reports?: RegistryReport[]
  /** The entity's name, said in a report's point. */
  entity?: string
  /** Compliance, the file in review: a report's gestures are offered. */
  decidable?: boolean
  /** The people of block 1's graph: a report on one of them opens their box there. */
  graphPeople?: ReadonlySet<string>
  /** The people of block 4: where one not in block 1's graph is seen (D3 v225 7). */
  powersPeople?: ReadonlySet<string>
  w: Words
}) {
  const { say } = w
  const state = stateOf(registers)
  // The reports are points of the block too (D3 v219, v220 `BO-42-registres-points-etats`): one
  // kind open, its own badge (v187's or v219's); both, « n points à clore »; all closed after a
  // report, « Points clos ».
  const reportsOpen = openReports(reports)
  const gapsOpen = state === 'open' ? (registers?.open ?? 0) : 0
  const points = reportsOpen + gapsOpen
  const reportBadge =
    reports.length === 0 || (reportsOpen === 0 && gapsOpen > 0) ? null : gapsOpen === 0 &&
      reportsOpen > 0 ? (
      <Badge tone="warning">
        {say(`bo.reg.badge.reports.${reportsOpen > 1 ? 'many' : 'one'}`, { n: reportsOpen })}
      </Badge>
    ) : points > 0 ? (
      <Badge tone="warning">
        {say(`bo.reg.badge.points.${points > 1 ? 'many' : 'one'}`, { n: points })}
      </Badge>
    ) : state !== 'notyet' ? (
      <Badge tone="success">{say('bo.reg.badge.points.closed')}</Badge>
    ) : null
  // Before the consultation, the reports' badge stands beside « Pas encore consultés » (D3 v225
  // `BO-42-signalement-personne-suite` 6).
  const badge =
    state === 'notyet' && reportBadge ? (
      <>
        <Badge tone="plain">{say('bo.reg.badge.notyet')}</Badge>
        {reportBadge}
      </>
    ) : (
      (reportBadge ??
      (state === 'open' ? (
        <Badge tone="warning">
          {say(`bo.reg.badge.open.${(registers?.open ?? 0) > 1 ? 'many' : 'one'}`, {
            n: registers?.open ?? 0,
          })}
        </Badge>
      ) : state === 'closed' ? (
        <Badge tone="success">{say('bo.reg.badge.closed')}</Badge>
      ) : state === 'none' ? (
        <Badge tone="success">{say('bo.reg.badge.none')}</Badge>
      ) : (
        <Badge tone="plain">{say('bo.reg.badge.notyet')}</Badge>
      )))
    )
  const lede =
    state === 'open' && registers && !registers.found
      ? say('bo.reg.lede.notfound')
      : reports.length > 0 && state !== 'notyet'
        ? // « … Restent 1 écart et 1 signalement. » with both kinds open (v220).
          gapsOpen > 0 && reportsOpen > 0
          ? `${say('bo.reg.lede.reports')} ${say('bo.reg.lede.left', { left: leftByKind(gapsOpen, reportsOpen, w) })}`
          : say('bo.reg.lede.reports')
        : say(`bo.reg.lede.${state}`)
  const officerOf = (id: string | undefined) => registerOfficer(registers, id)
  return (
    <section className="iv-box" aria-labelledby="bo42-registers">
      <div
        className={`iv-pointshead${points > 0 && state !== 'notyet' ? ' bo-pointshead--todo' : ''}`}
      >
        <h3 id="bo42-registers">{say('bo.reg.title')}</h3>
        {badge}
        <span>{lede}</span>
      </div>
      {registers && <RegistersTable registers={registers} reports={reports} w={w} />}
      {((registers && registers.gaps.length > 0) || reports.length > 0) && (
        <ul className="iv-points" style={{ marginTop: 16 }}>
          {(registers?.gaps ?? []).map((gap) => (
            <PointItem
              key={gap.id}
              gap={gap}
              registers={registers as FileRegisters}
              fileId={fileId}
              request={requests[gap.id] ?? null}
              w={w}
            />
          ))}
          {/* The register's reports first, then the people's (D3 v221 state 1). */}
          {reports
            .filter((r) => !r.person)
            .map((report) => (
              <ReportItem
                key={report.id}
                report={report}
                fileId={fileId}
                entity={entity}
                decidable={decidable}
                w={w}
              />
            ))}
          {reports
            .filter((r) => r.person)
            .map((report) => (
              <PersonReportItem
                key={report.id}
                report={report}
                fileId={fileId}
                entity={entity}
                decidable={decidable}
                inGraph={graphPeople?.has(report.person?.id ?? '') ?? false}
                seen={
                  powersPeople?.has(report.person?.id ?? '')
                    ? 'powers'
                    : officerOf(report.person?.id)
                      ? 'register'
                      : undefined
                }
                officer={officerOf(report.person?.id)}
                registerAt={registers?.consultedAt}
                w={w}
              />
            ))}
        </ul>
      )}
    </section>
  )
}

/**
 * A person among the register's officers, once consulted: where a person not in block 1 appears
 * (D3 v225 7), and her office on her card (5: « Fiche lue au registre des sociétés (directrice
 * générale) »).
 */
export function registerOfficer(
  registers: FileRegisters | null | undefined,
  personId: string | undefined,
): Person | undefined {
  if (!registers?.consultedAt || !personId) return undefined
  const officers = registers.rows.find((r) => r.element === 'officers')?.registered
  return Array.isArray(officers) ? officers.find((o) => o.personId === personId) : undefined
}

function RegistersTable({
  registers,
  reports,
  w,
}: {
  registers: FileRegisters
  reports: RegistryReport[]
  w: Words
}) {
  const { say } = w
  const na = <span className="iv-muted">{say('bo.reg.na')}</span>
  // Before the sending (v187 state 2), the declaration alone: the registers « À l'envoi du
  // dossier », the result « Pas encore ».
  const notYet = registers.consultedAt === null
  const absent = (
    <span className="iv-muted">{say(notYet ? 'bo.reg.atsending' : 'bo.reg.notfound')}</span>
  )
  const answered = registers.found === true
  return (
    <Region cls="iv-datatable-wrap" by="bo42-registers-t">
      <table className="iv-datatable iv-datatable--compact">
        <caption id="bo42-registers-t">
          {say('bo.reg.caption')}
          <small>
            {registers.consultedAt === null
              ? registers.preparedBy?.length
                ? say('bo.reg.caption.notyet.by', {
                    names: new Intl.ListFormat(w.locale, { type: 'conjunction' }).format(
                      registers.preparedBy,
                    ),
                  })
                : say('bo.reg.caption.notyet')
              : say('bo.reg.caption.sub', { date: w.date(registers.consultedAt) })}
          </small>
        </caption>
        <thead>
          <tr>
            <th scope="col" style={{ width: 176 }}>
              {say('bo.reg.col.element')}
            </th>
            <th scope="col">{say('bo.reg.col.declared')}</th>
            <th scope="col">{say('bo.reg.col.company')}</th>
            <th scope="col">{say('bo.reg.col.owners')}</th>
            <th scope="col">{say('bo.reg.col.result')}</th>
          </tr>
        </thead>
        <tbody>
          {registers.rows.map((row) => {
            const owners = row.element === 'beneficial_owners'
            const registered = answered ? shownValue(row.element, row.registered, w) : absent
            // A line the team reported says what became of the report (D3 v219).
            const report = reportOnRow(reports, row.element)
            return (
              <tr key={row.element}>
                <td>{say(`bo.reg.el.${row.element}`)}</td>
                <td>{shownValue(row.element, row.declared, w)}</td>
                <td>{owners ? (answered ? na : absent) : registered}</td>
                <td>{owners ? registered : na}</td>
                <td className="iv-nowrap">
                  {report ? (
                    <ReportResult report={report} element={row.element} w={w} />
                  ) : row.result === 'gap' ? (
                    <Badge tone="warning">{say('bo.reg.gap')}</Badge>
                  ) : row.result === null ? (
                    <span className="iv-muted">{say('bo.reg.notyet')}</span>
                  ) : (
                    say('bo.reg.same')
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Region>
  )
}

/**
 * A point's gap as its item and « Clore le point » show it (v187): the company's text when it
 * is not found, else the two sides compared, the people one side lacks marked.
 */
export function GapShown({
  gap,
  registers,
  w,
}: {
  gap: Pick<RegisterGap, 'element'>
  registers: FileRegisters
  w: Words
}) {
  const { say } = w
  const consulted = registers.consultedAt ?? ''
  if (gap.element === 'company') {
    const number = registers.registrationNumber
    return (
      <p>
        {number
          ? say('bo.reg.point.company.text', {
              number: fictitious(number)
                ? say('bo.reg.fictitious', { number: spaced(number) })
                : spaced(number),
              date: w.date(consulted),
            })
          : say('bo.reg.point.company.none', { date: w.date(consulted) })}
      </p>
    )
  }
  const row = registers.rows.find((r) => r.element === gap.element)
  if (!row) return null
  const owners = gap.element === 'beneficial_owners'
  return (
    <Compare
      sides={[
        {
          icon: 'edit',
          source: say('bo.reg.src.declared'),
          value: shownValue(row.element, row.declared, w, lacking(row.declared, row.registered)),
        },
        {
          icon: 'document',
          source: say(owners ? 'bo.reg.src.owners' : 'bo.reg.src.company'),
          value: shownValue(row.element, row.registered, w, lacking(row.registered, row.declared)),
        },
      ]}
    />
  )
}

function PointItem({
  gap,
  registers,
  fileId,
  request,
  w,
}: {
  gap: RegisterGap
  registers: FileRegisters
  fileId: string
  request: PointRequest | null
  w: Words
}) {
  const { say, locale } = w
  const base = `/conformite/entites/${fileId}`
  const label =
    gap.element === 'company' ? say('bo.reg.point.company') : say(`bo.reg.el.${gap.element}`)
  if (gap.closedAt && gap.outcome) {
    const mine = gap.closedBy !== null && gap.closedBy === w.me?.user.id
    // « Isabelle K. », as BO-41 names a colleague (D3 v187).
    const name = gap.closedByName ? short(gap.closedByName) : ''
    return (
      <li className="iv-point iv-point--resolved">
        <p className="iv-point__title">
          <Icon name="check-circle" />
          <span>
            {say('bo.reg.closed', {
              element: label,
              date: w.date(gap.closedAt),
              name: mine ? say('bo.reg.closed.you', { name }) : name,
              outcome: say(`bo.reg.outcome.${gap.outcome}.line`),
            })}{' '}
            {gap.outcome === 'reported_to_registry' && <DemoTag locale={locale} />}
          </span>
        </p>
        <div className="iv-point__answer">
          <b>{say('bo.reg.reason')}</b>
          {say('bo.reg.quoted', { text: gap.reason ?? '' })}
          <small>{say('bo.reg.reason.by', { name })}</small>
        </div>
      </li>
    )
  }
  const waiting = gap.requestId !== null && gap.requestStatus === 'open'
  return (
    <li className="iv-point">
      <h4 className="iv-point__title">{label}</h4>
      <GapShown gap={gap} registers={registers} w={w} />
      {gap.requestId && gap.requestCreatedAt && (
        <div className="iv-point__answer">
          <b>
            {request?.to
              ? say('bo.reg.asked.to', { date: w.date(gap.requestCreatedAt), name: request.to })
              : say('bo.reg.asked', { date: w.date(gap.requestCreatedAt) })}
          </b>
          {request?.message && say('bo.reg.quoted', { text: request.message })}
          {/* « En attente de réponse. Voir la demande » on one small line (v187 state 5). */}
          <small>
            {say(waiting ? 'bo.reg.asked.open' : 'bo.reg.asked.answered')}{' '}
            <Link
              className="iv-link"
              href={`/conformite/dossiers/${fileId}/demande?point=${gap.id}&demande=${gap.requestId}`}
            >
              {say('bo.reg.asked.see')}
            </Link>
          </small>
          {request?.answer && (
            <>
              <b>{say('bo.reg.answer')}</b>
              {say('bo.reg.quoted', { text: request.answer })}
            </>
          )}
        </div>
      )}
      {/* Closing a point and asking are compliance's: not shown to others (#897, D3 v205 3). */}
      {(w.me?.staffRoles as string[] | undefined)?.includes('compliance') && (
        <div className="iv-point__actions">
          <Link
            className="iv-button iv-button--primary iv-button--sm"
            href={`${base}?clore=${gap.id}`}
            scroll={false}
          >
            {say('bo.reg.close')}
          </Link>
          {!waiting && (
            <Link
              className="iv-button iv-button--secondary iv-button--sm"
              href={`/conformite/dossiers/${fileId}/demande?point=${gap.id}`}
            >
              {say('bo.reg.ask')}
            </Link>
          )}
        </div>
      )}
    </li>
  )
}

/**
 * An entity's person a request went to, with their part (v187 state 5): « Paul Estève,
 * préparateur » on the point, « …, préparateur du dossier » on the request (`prefix`).
 */
export function addresseeLine(
  to: { name: string; role?: 'preparer' | 'signatory' | null },
  say: Words['say'],
  prefix: 'bo.reg.to' | 'bo.reg.request.to' = 'bo.reg.to',
) {
  return to.role ? say(`${prefix}.${to.role}`, { name: to.name }) : to.name
}

/**
 * BO-24 from a point: « Voir la demande » (`demande` = the point's request) reads it;
 * « Demander un élément » (no `demande`) composes a new one; a request not the point's is none.
 */
export function pointRequestMode(
  pointRequestId: string | null | undefined,
  asked: string | undefined,
): 'read' | 'compose' | 'none' {
  if (!asked) return 'compose'
  return pointRequestId && pointRequestId === asked ? 'read' : 'none'
}

/** Each state of the request: the two drawn (v187 state 5), then BO-24's own for the others. */
const STATE = {
  open: { tone: 'info', key: 'bo.reg.request.open' },
  answered: { tone: 'success', key: 'bo.reg.request.answered' },
  closed: { tone: 'plain', key: 'bo.req.state.closed' },
  cancelled: { tone: 'plain', key: 'bo.req.state.cancelled' },
} as const

/** A request sent from a registers point (D3 v187 `BO-42-registres-etats` 5): its point, to whom, where it stands. */
export function SentFromPoint({
  name,
  point,
  registers,
  to,
  status,
  w,
}: {
  name: string
  point: string
  registers: string
  to: { name: string; role?: 'preparer' | 'signatory' | null } | null
  /** `open`, `answered`, `closed` or `cancelled` (core's request states). */
  status: string
  w: Words
}) {
  const { say } = w
  const state = STATE[status as keyof typeof STATE] ?? STATE.closed
  return (
    <section className="iv-box" aria-labelledby="bo24-sent">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo24-sent">
          {say('bo.reg.request.title')}
        </h2>
        <span className="iv-muted">{name}</span>
      </div>
      <dl className="iv-kv">
        <dt>{say('bo.reg.request.point')}</dt>
        <dd>
          <Link className="iv-link" href={registers}>
            {point}
          </Link>
          <span className="bo-sub">
            {say('bo.reg.request.review')} {say('bo.reg.request.point.fixed')}
          </span>
        </dd>
        <dt>{say('bo.reg.request.to')}</dt>
        <dd>{to ? addresseeLine(to, say, 'bo.reg.request.to') : say('bo.req.to.investor')}</dd>
        <dt>{say('bo.reg.request.state')}</dt>
        <dd>
          <Badge tone={state.tone}>{say(state.key)}</Badge>
        </dd>
      </dl>
    </section>
  )
}
