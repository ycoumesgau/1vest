import { Icon } from '@1vest/ui'
import './declared-report.css'
import Link from 'next/link'
import type { RegistryReport } from '../../../../../lib/core'
import {
  declarationOf,
  drawn,
  linkWords,
  type Ownership,
  type OwnershipLink,
  openReportOn,
} from '../../../../../lib/ownership'
import type { Words } from '../../../../../lib/say'
import { reportAnchor } from './person-reports'
import { ReportAsked } from './registry-reports'

/**
 * BO-42 « 1. Détention et contrôle », a link the entity's team read and declared, then reported
 * wrong before compliance decided it (D3 v238 `BO-42-declare-signale-etats`, #1239). One point:
 * the declaration's card (v224) with the report under it, in the node's box, decided by the
 * report's gestures (« Corriger le lien », or « Retirer le lien » when the team says it does not
 * exist; « Accepter tel quel »; « Refuser »; « Demander une pièce »). « Accepter » and « Refuser »
 * of v224 are not shown alone on it, and it is counted once, under « Erreurs signalées par le
 * client ».
 */

const base = (fileId: string) => `/conformite/entites/${fileId}`

/** Whether a link is a declaration still to decide (declared, or corrected after a refusal). */
export const undecidedDeclaration = (l: OwnershipLink) => {
  const state = declarationOf(l)
  return state === 'declared' || state === 'corrected'
}

/** The declared links the team then reported, open: decided from the report (D3 v238). */
export const reportedDeclarations = (o: Ownership) =>
  drawn(o).filter((l) => undecidedDeclaration(l) && openReportOn(o, l.id) !== undefined)

/** Whether a node holds such a link: its flag is « Déclaré, erreur signalée ». */
export const declaredReportedNode = (o: Ownership, nodeId: string) =>
  reportedDeclarations(o).some((l) => l.from === nodeId)

/**
 * « Déclarés par le client »'s counts without the reported ones: each is counted once, as a line
 * of « Erreurs signalées par le client » (D3 v238 1).
 */
export const declarationsOf = (o: Ownership) => ({
  ...o.declarations,
  toDecide: Math.max(0, o.declarations.toDecide - reportedDeclarations(o).length),
})

const roleOf = (r: { role: string | null } | null | undefined) =>
  r?.role === 'preparer' || r?.role === 'signatory' ? r.role : 'other'

/** The report's piece: its title, linked, and the page; « Sans pièce » without. */
function PieceOf({ report, w }: { report: RegistryReport; w: Words }) {
  if (!report.document) return <>{w.say('bo.lr.piece.none')}</>
  return (
    <>
      <a className="iv-link" href={`/piece/${report.document.id}`} target="_blank" rel="noopener">
        {report.document.title}
      </a>
      {report.link?.page
        ? `, ${w.say('bo.lr.piece.page', { page: String(report.link.page) })}`
        : ''}
    </>
  )
}

/** « Lu sur : organigramme du groupe, page 1. Déclaré par Paul Estève, préparateur … ». */
function sourceWords(o: Ownership, l: OwnershipLink, w: Words): string {
  const { say } = w
  const read = l.source
    ? l.source.page === null
      ? say(l.proposedBy === 'reading' ? 'bo.own.read.on.nopage' : 'bo.own.piece.nopage', {
          title: l.source.title,
        })
      : say(l.proposedBy === 'reading' ? 'bo.own.read.on' : 'bo.own.piece', {
          title: l.source.title,
          page: String(l.source.page),
        })
    : say('bo.own.piece.none')
  const d = l.declared
  const entity = o.nodes.find((n) => n.id === o.subject)?.name ?? ''
  const by = say(`bo.own.declared.by.${roleOf(d?.by)}`, {
    who: d?.by?.name ?? '',
    entity,
    at: w.dateTime(d?.at),
  })
  return `${read} ${by}`
}

/** The four gestures, in the frame's order; the first follows « Ce qui est inexact ». */
function Gestures({
  report,
  fileId,
  stacked,
  w,
}: {
  report: RegistryReport
  fileId: string
  /** Under 600 px: full width, one under the other (`BO-42-declare-signale-390`). */
  stacked?: boolean
  w: Words
}) {
  const { say } = w
  const missing = report.link?.inexact.includes('missing') ?? false
  const size = stacked ? '' : ' iv-button--sm'
  const panel = (query: string) => `${base(fileId)}?${query}=${report.id}`
  return (
    <div className={stacked ? 'bo-dr-stack' : 'iv-proposal__actions bo-dr-actions'}>
      <Link
        className={`iv-button iv-button--primary${size}`}
        href={panel(missing ? 'retirer-signale' : 'corriger-signale')}
        scroll={false}
      >
        {say(missing ? 'bo.lr.remove' : 'bo.lr.correct')}
      </Link>
      <Link
        className={`iv-button iv-button--secondary${size}`}
        href={panel('accepter-signale')}
        scroll={false}
      >
        {say('bo.dr.accept')}
      </Link>
      <Link
        className={`iv-button iv-button--secondary${size}`}
        href={panel('refuser-signale')}
        scroll={false}
      >
        {say('bo.own.refuse')}
      </Link>
      <Link
        className={`iv-button iv-button--secondary${size}`}
        href={`/conformite/dossiers/${fileId}/demande?signalement=${report.id}`}
      >
        {say('bo.reg.report.ask')}
      </Link>
    </div>
  )
}

/**
 * The point (D3 v238 1): at 1440 px, the declaration's card, the report under a rule (« Erreur
 * signalée par le client, avant votre décision »: what is wrong, what is exact for the team, the
 * piece, who sent it), the piece asked since, and the gestures; under 600 px, one list of both and
 * the gestures stacked (`-390`).
 */
export function DeclaredReportPoint({
  o,
  l,
  report,
  fileId,
  w,
}: {
  o: Ownership
  l: OwnershipLink
  report: RegistryReport
  fileId: string
  w: Words
}) {
  const { say, locale } = w
  const inexact = (report.link?.inexact ?? []).map((x) => say(`bo.lr.inexact.${x}`)).join(', ')
  const quoted = say('bo.reg.quoted', { text: report.text })
  const sentBy = say(`bo.lr.by.${roleOf(report.by)}`, {
    who: report.by.name ?? '',
    at: w.dateTime(report.at),
  })
  const link = linkWords(o, l, say, locale)
  const state = declarationOf(l) === 'corrected' ? 'corrected' : 'declared'
  return (
    <div className="bo-dr" id={reportAnchor(report.id)}>
      <div className="iv-proposal bo-dr-wide">
        <p className="iv-proposal__head">
          <Icon name="group" />
          {say(`bo.own.card.${state}`)}
        </p>
        <p>{say('bo.own.proposal.text', { link })}</p>
        <p className="iv-proposal__src">{sourceWords(o, l, w)}</p>
        <div className="bo-dr-report">
          <p className="iv-proposal__head">
            <Icon name="warning" />
            {say('bo.dr.report')}
          </p>
          <dl className="iv-kv iv-kv--stacked">
            <dt>{say('bo.lr.inexact')}</dt>
            <dd>{inexact}</dd>
            <dt>{say('bo.reg.report.text')}</dt>
            <dd>{quoted}</dd>
            <dt>{say('bo.lr.piece')}</dt>
            <dd>
              <PieceOf report={report} w={w} />
            </dd>
            <dt>{say('bo.reg.report.by')}</dt>
            <dd>{sentBy}</dd>
          </dl>
        </div>
        <ReportAsked report={report} fileId={fileId} w={w} />
        {o.decidable && <Gestures report={report} fileId={fileId} w={w} />}
      </div>
      <div className="bo-stack bo-dr-narrow">
        <dl className="iv-kv iv-kv--stacked">
          <dt>{say('bo.dr.narrow.link')}</dt>
          <dd>{link}</dd>
          {l.source && (
            <>
              <dt>
                {say(l.proposedBy === 'reading' ? 'bo.dr.narrow.read' : 'bo.dr.narrow.piece')}
              </dt>
              <dd>
                {l.source.page === null
                  ? l.source.title
                  : `${l.source.title}, ${say('bo.lr.piece.page', { page: String(l.source.page) })}`}
              </dd>
            </>
          )}
          <dt>{say('bo.dr.narrow.declaredBy')}</dt>
          <dd>
            {say('bo.dr.narrow.on', {
              who: l.declared?.by?.name ?? '',
              date: w.date(l.declared?.at),
            })}
          </dd>
          <dt>{say('bo.lr.inexact')}</dt>
          <dd>{inexact}</dd>
          <dt>{say('bo.reg.report.text')}</dt>
          <dd>{quoted}</dd>
          <dt>{say('bo.lr.piece')}</dt>
          <dd>
            <PieceOf report={report} w={w} />
          </dd>
          <dt>{say('bo.dr.narrow.reportedBy')}</dt>
          <dd>
            {say('bo.dr.narrow.on', { who: report.by.name ?? '', date: w.dateTime(report.at) })}
          </dd>
        </dl>
        <ReportAsked report={report} fileId={fileId} w={w} />
        {o.decidable && <Gestures report={report} fileId={fileId} stacked w={w} />}
      </div>
    </div>
  )
}
