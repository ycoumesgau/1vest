import { Badge, Icon, StatusBanner, TextArea } from '@1vest/ui'
import Link from 'next/link'
import type {
  FileRegisters,
  RegisterElement,
  RegistryReport,
  ReportLine,
} from '../../../../../lib/core'
import { short } from '../../../../../lib/formats'
import type { Words } from '../../../../../lib/say'
import { UrlPanel } from '../../../_parts/overlay'
import { registryReportAction } from './actions'
import { shownValue } from './registers'
import { ReportCorrectForm } from './report-correct-form'

/**
 * BO-42 « 3. Registres », a report of an error of the register sent by the team from INV-62 (D3
 * v219 `BO-42-signalement-etats`, #1078): the line's « Résultat », the point with the team's words,
 * its piece and three gestures, and the panels « Corriger à la main » and « Le registre fait
 * foi ». « Demander une pièce » goes through BO-24, tied to the report.
 */

/** The table's row of a line reported; the lines off the table (SIREN, registration day, activity, other) have none. */
export const ROW_OF: Partial<Record<ReportLine, RegisterElement>> = {
  legal_name: 'legal_name',
  legal_form: 'legal_form',
  registered_office: 'seat',
  share_capital: 'share_capital',
  officers: 'officers',
}

/** A value retained by hand, as BO-42 prints it: the capital in euros, any other line as typed. */
export const keptValue = (line: ReportLine, value: string | number, w: Pick<Words, 'money'>) =>
  line === 'share_capital' && typeof value === 'number' ? w.money(value) : String(value)

/** « vous » for the reader, else « Isabelle K. », as BO-41 names a colleague. */
export const whoOf = (id: string | null, name: string | null, w: Words) =>
  id !== null && id === w.me?.user.id ? w.say('bo.reg.report.you') : short(name ?? '')

/** The open reports and the badge's words of the head (D3 v219 state 1: « 1 signalement à traiter »). */
export const openReports = (reports: RegistryReport[]) =>
  reports.filter((r) => r.state === 'open').length

/** The latest report naming the row's line, which « Résultat » tells in place of the gap's. */
export function reportOnRow(reports: RegistryReport[], element: RegisterElement) {
  return reports.filter((r) => r.lines.some((l) => ROW_OF[l] === element)).at(-1) ?? null
}

/** « Erreur signalée, par l'équipe, le … », « Corrigé à la main, retenu : … », « Registre retenu ». */
export function ReportResult({
  report,
  element,
  w,
}: {
  report: RegistryReport
  element: RegisterElement
  w: Words
}) {
  const { say } = w
  if (report.state === 'open' || !report.closed) {
    return (
      <>
        <Badge tone="warning">{say('bo.reg.report.result.open')}</Badge>
        <span className="bo-sub">
          {say('bo.reg.report.result.open.by', { date: w.date(report.at) })}
        </span>
      </>
    )
  }
  const name = whoOf(report.closed.by, report.closed.name, w)
  const date = w.date(report.closed.at)
  if (report.state === 'retained') {
    return (
      <>
        {say('bo.reg.report.result.retained')}
        <span className="bo-sub">{say('bo.reg.report.result.retained.by', { name, date })}</span>
      </>
    )
  }
  const kept = report.corrections.find((c) => ROW_OF[c.line] === element)
  return (
    <>
      {say('bo.reg.report.result.corrected')}
      {kept && (
        <span className="bo-sub">
          {say('bo.reg.report.result.corrected.by', {
            value: keptValue(kept.line, kept.value, w),
            name,
            date,
          })}
        </span>
      )}
    </>
  )
}

/**
 * « Ligne corrigée. Capital : 2 500 000,00 € retenus au dossier. » (v219 state 3), once the
 * correction is back: the report named by the address, and each value retained.
 */
export function CorrectedBanner({ report, w }: { report: RegistryReport; w: Words }) {
  const { say } = w
  return (
    <StatusBanner tone="success" wide locale={w.locale}>
      <b>{say('bo.done.file.correct_registry_report')}</b>{' '}
      {report.corrections
        .map((c) =>
          say(
            c.line === 'share_capital' ? 'bo.reg.report.done.capital' : 'bo.reg.report.done.kept',
            {
              line: say(`bo.reg.report.line.${c.line}`),
              value: keptValue(c.line, c.value, w),
            },
          ),
        )
        .join(' ')}
    </StatusBanner>
  )
}

const linesOf = (report: RegistryReport, w: Words) =>
  report.lines.map((l) => w.say(`bo.reg.report.line.${l}`)).join(', ')

/** The point of a report (D3 v219 states 1, 3, 4 and 5). */
export function ReportItem({
  report,
  fileId,
  entity,
  decidable,
  w,
}: {
  report: RegistryReport
  fileId: string
  /** The entity's name: « préparateur de l'équipe de Corbélie Participations SAS ». */
  entity: string
  /** Compliance, the file in review: the gestures are offered (#897). */
  decidable: boolean
  w: Words
}) {
  const { say } = w
  const base = `/conformite/entites/${fileId}`
  const by = report.by.name ?? ''
  if (report.state !== 'open' && report.closed) {
    const name = whoOf(report.closed.by, report.closed.name, w)
    const date = w.date(report.closed.at)
    return (
      <li className="iv-point iv-point--resolved">
        <p className="iv-point__title">
          <Icon name="check-circle" />
          <span>{say(`bo.reg.report.closed.${report.state}`, { name, date })}</span>
        </p>
        <div className="iv-point__answer">
          {report.state === 'corrected' ? (
            report.corrections.map((c) => (
              <span key={c.line}>
                <b>{say(`bo.reg.report.kept.${c.line}`)}</b>
                {say('bo.reg.report.kept.on', {
                  value: keptValue(c.line, c.value, w),
                  piece: c.documentTitle ?? '',
                })}
              </span>
            ))
          ) : (
            <>
              <b>{say('bo.reg.report.answer')}</b>
              {say('bo.reg.quoted', { text: report.answer ?? '' })}
            </>
          )}
          <small>
            {report.state === 'retained'
              ? say('bo.reg.reason.by', { name: short(report.closed.name ?? '') })
              : say('bo.reg.report.reported.by', { name: by, date: w.date(report.at) })}
          </small>
        </div>
      </li>
    )
  }
  return (
    <li className="iv-point">
      <h4 className="iv-point__title">{say('bo.reg.report.title')}</h4>
      <dl className="iv-kv">
        <dt>
          {say(report.lines.length > 1 ? 'bo.reg.report.lines.many' : 'bo.reg.report.lines.one')}
        </dt>
        <dd>{linesOf(report, w)}</dd>
        <dt>{say('bo.reg.report.text')}</dt>
        <dd>{say('bo.reg.quoted', { text: report.text })}</dd>
        <dt>{say('bo.reg.report.by')}</dt>
        <dd>
          <ReportSender report={report} entity={entity} w={w} />
        </dd>
      </dl>
      <ReportPiece report={report} w={w} />
      <ReportAsked report={report} fileId={fileId} w={w} />
      {decidable && (
        <div className="iv-point__actions">
          <Link
            className="iv-button iv-button--primary iv-button--sm"
            href={`${base}?signalement=${report.id}&geste=corriger`}
            scroll={false}
          >
            {say('bo.reg.report.correct')}
          </Link>
          <Link
            className="iv-button iv-button--secondary iv-button--sm"
            href={`/conformite/dossiers/${fileId}/demande?signalement=${report.id}`}
          >
            {say('bo.reg.report.ask')}
          </Link>
          <Link
            className="iv-button iv-button--secondary iv-button--sm"
            href={`${base}?signalement=${report.id}&geste=registre`}
            scroll={false}
          >
            {say('bo.reg.report.retain')}
          </Link>
        </div>
      )}
    </li>
  )
}

/** « Paul Estève, préparateur de l'équipe de Corbélie Participations SAS, le … à … ». */
export function ReportSender({
  report,
  entity,
  w,
}: {
  report: RegistryReport
  entity: string
  w: Words
}) {
  const role =
    report.by.role === 'preparer' || report.by.role === 'signatory' ? report.by.role : 'other'
  return (
    <>
      {w.say(`bo.reg.report.by.${role}`, {
        name: report.by.name ?? '',
        entity,
        at: w.dateTime(report.at),
      })}
    </>
  )
}

/** The piece the team joined to its report, if any. */
export function ReportPiece({ report, w }: { report: RegistryReport; w: Words }) {
  if (!report.document) return null
  return (
    <div className="iv-docrow">
      <span className="iv-docrow__icon">
        <Icon name="document" />
      </span>
      <span className="iv-docrow__text">
        <span className="iv-docrow__title">{report.document.title}</span>
        <span className="iv-docrow__meta">{w.say('bo.reg.report.piece')}</span>
      </span>
      <a
        aria-haspopup="dialog"
        className="iv-button iv-button--tertiary iv-button--sm"
        href={`/piece/${report.document.id}`}
      >
        {w.say('bo.reg.report.see')}
      </a>
    </div>
  )
}

/**
 * « Pièce demandée le 12/11/2026 par vous : [la demande]. En attente de l'équipe. » (v219 state
 * 4, v221 state 4): the request's subject leads to it; a person's piece given since ends the wait.
 */
export function ReportAsked({
  report,
  fileId,
  w,
}: {
  report: RegistryReport
  fileId: string
  w: Words
}) {
  const { say, locale } = w
  if (!report.request) return null
  // On a person's card only: a register's point waits as v219 draws it.
  const waiting = report.request.status === 'open' && !(report.person && report.request.given)
  // Our own subject (« Une pièce d'identité … ») reads inside the sentence; « Autre »'s is as typed.
  const subject =
    report.person && report.person.info !== 'other'
      ? `${report.request.subject.charAt(0).toLocaleLowerCase(locale)}${report.request.subject.slice(1)}`
      : report.request.subject
  return (
    <p className="iv-note">
      <Icon name="hourglass" />
      <span>
        {say('bo.reg.report.asked', {
          date: w.date(report.request.at),
          name: whoOf(report.request.by.id, report.request.by.name, w),
        })}{' '}
        <Link
          className="iv-link"
          href={`/conformite/dossiers/${fileId}/demande?signalement=${report.id}&demande=${report.request.id}`}
        >
          {subject}
        </Link>
        {say('bo.reg.report.asked.end')}
        {waiting && <> {say('bo.reg.report.asked.open')}</>}
      </span>
    </p>
  )
}

/** The register's value of a line, from the table's row, when the register answered. */
function registered(line: ReportLine, registers: FileRegisters | null, w: Words) {
  const element = ROW_OF[line]
  const row = element && registers?.found ? registers.rows.find((r) => r.element === element) : null
  return row && element ? shownValue(element, row.registered, w) : null
}

/** « Corriger à la main » and « Le registre fait foi » (D3 v219 states 2 and 5), by the page's address. */
export function ReportPanels({
  reports,
  registers,
  gesture,
  reportId,
  fileId,
  entity,
  pieces,
  decidable,
  error,
  w,
}: {
  reports: RegistryReport[]
  registers: FileRegisters | null
  /** `corriger` or `registre`, from `?geste=`. */
  gesture: string | undefined
  reportId: string | undefined
  fileId: string
  entity: string
  /** The file's pieces accepted, by id and title. */
  pieces: { id: string; title: string }[]
  decidable: boolean
  /** The page's `erreur`: a refusal of `core` under one of the fields (`invalid.corrections.…`). */
  error?: string
  w: Words
}) {
  const { say, locale } = w
  // A report on a person's card has its own panels (`PersonReportPanels`, D3 v221).
  const report = reports.find((r) => r.id === reportId && r.state === 'open' && !r.person)
  if (!report || !decidable || (gesture !== 'corriger' && gesture !== 'registre')) return null
  const base = `/conformite/entites/${fileId}`
  const sub = say('bo.reg.report.panel.sub', {
    entity,
    lines: linesOf(report, w).toLocaleLowerCase(locale),
  })
  const compared = (
    <dl className="iv-kv">
      {report.lines.map((line) => {
        const value = registered(line, registers, w)
        return value ? (
          <span key={line} style={{ display: 'contents' }}>
            <dt>
              {report.lines.length > 1
                ? `${say('bo.reg.report.panel.registry')}, ${say(`bo.reg.report.line.${line}`)}`
                : say('bo.reg.report.panel.registry')}
            </dt>
            <dd>{value}</dd>
          </span>
        ) : null
      })}
      <dt>{say('bo.reg.report.panel.team')}</dt>
      <dd>{say('bo.reg.quoted', { text: report.text })}</dd>
    </dl>
  )
  // The report's piece first, then the file's accepted ones (« Sur quelle pièce »).
  const options = [
    ...(report.document ? [{ value: report.document.id, label: report.document.title }] : []),
    ...pieces
      .filter((p) => p.id !== report.document?.id)
      .map((p) => ({ value: p.id, label: p.title })),
  ]
  if (gesture === 'registre') {
    return (
      <UrlPanel
        close={base}
        title={say('bo.reg.report.retain')}
        sub={sub}
        form="bo42-retain"
        submit={say('bo.reg.report.panel.retain')}
        needs={['answer']}
        clear
        locale={locale}
      >
        <form id="bo42-retain" action={registryReportAction} className="bo-stack bo-stack--lg">
          <input type="hidden" name="file" value={fileId} />
          <input type="hidden" name="action" value="retain_registry" />
          <input type="hidden" name="reportId" value={report.id} />
          {compared}
          <TextArea
            name="answer"
            label={say('bo.reg.report.answer')}
            help={say('bo.reg.report.panel.answer.help')}
            required
            maxLength={2000}
            locale={locale}
          />
        </form>
      </UrlPanel>
    )
  }
  return (
    <UrlPanel
      close={base}
      title={say('bo.reg.report.correct')}
      sub={sub}
      form="bo42-correct"
      submit={say('bo.reg.report.panel.correct')}
      needs={report.lines.flatMap((l) => [`value.${l}`, `piece.${l}`])}
      hold={options.length === 0}
      clear
      locale={locale}
    >
      <ReportCorrectForm
        fileId={fileId}
        reportId={report.id}
        lines={report.lines.map((line) => {
          const refused = (field: 'value' | 'documentId') => {
            const code = error?.startsWith(`invalid.corrections.${line}.${field}.`)
              ? error.slice(`invalid.corrections.${line}.${field}.`.length)
              : null
            return code ? say(`bo.reg.report.error.${field}`) : undefined
          }
          return {
            line,
            legend: report.lines.length > 1 ? say(`bo.reg.report.line.${line}`) : null,
            valueError: refused('value'),
            pieceError: refused('documentId'),
          }
        })}
        options={options}
        words={{
          value: say('bo.reg.report.panel.value'),
          piece: say('bo.reg.report.panel.piece'),
          pieceHelp: say('bo.reg.report.panel.piece.help'),
          capitalInvalid: say('bo.reg.report.error.value'),
        }}
        locale={locale}
        before={compared}
        after={
          <>
            {options.length === 0 && (
              <p className="iv-note">
                <Icon name="info" />
                <span>{say('bo.reg.report.panel.nopiece')}</span>
              </p>
            )}
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.reg.report.panel.note')}</span>
            </p>
          </>
        }
      />
    </UrlPanel>
  )
}
