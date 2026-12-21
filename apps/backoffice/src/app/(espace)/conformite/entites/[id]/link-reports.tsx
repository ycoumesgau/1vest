import type { MessageKey } from '@1vest/i18n'
import { COUNTRIES } from '@1vest/places'
import { Badge, Icon, Proposal, StatusBanner, TextArea } from '@1vest/ui'
import Link from 'next/link'
import type { ReactNode } from 'react'
import type { RegistryReport } from '../../../../../lib/core'
import {
  asideWords,
  closedReportOn,
  genderOf,
  linkWords,
  NATURES,
  type Nature,
  type Ownership,
  type OwnershipLink,
  openLinkReports,
  openReportOn,
  percent,
  roomOf,
  shortLinkWords,
  toldPercent,
  typedBp,
} from '../../../../../lib/ownership'
import type { Words } from '../../../../../lib/say'
import { UrlPanel } from '../../../_parts/overlay'
import { ownershipAction } from './actions'
import { OpenWhenWide, ReportedLinkFields } from './link-report-fields'
import { reportAnchor } from './person-reports'
import { ReportAsked, whoOf } from './registry-reports'

/**
 * BO-42 « 1. Détention et contrôle », two gestures of the entity's team in INV-63 (D3 v232
 * `BO-42-gestes-client-etats`, #1217). A reading's proposal the team set aside reads under
 * « Écartées par le client (n) », apart from compliance's own, with « Valider quand même » and its
 * required reason. An error the team reports on a read link is a point of the kit in its node's
 * box, counted in « Erreurs signalées par le client » at the head of the column: « Corriger le
 * lien » (or « Retirer le lien » when the team says it does not exist), « Demander une pièce »
 * through BO-24, « Garder le lien » with an answer the team reads. The link counts as it is until
 * then.
 */

type Who = (user: { id: string; name: string | null } | null) => string

const base = (fileId: string) => `/conformite/entites/${fileId}`

/** « Pleine propriété de 40 % de … » inside a sentence: its first letter lowered. */
const lowered = (text: string, locale: string) =>
  `${text.charAt(0).toLocaleLowerCase(locale)}${text.slice(1)}`.replace(/\.$/, '')

/** « Écartée par Paul Estève, préparateur de l'équipe, le 08/11/2026 à 16:10. » */
function discardedBy(
  by: { name: string | null; role: string | null } | null,
  at: string,
  w: Words,
): string {
  const role = by?.role === 'preparer' || by?.role === 'signatory' ? by.role : 'other'
  return w.say(`bo.lr.discarded.by.${role}`, { who: by?.name ?? '', at: w.dateTime(at) })
}

/** « 1 écartée par le client » after « Aucune proposition à valider. » (D3 v232 1). */
export function discardedWords(o: Ownership, w: Words): string | null {
  const n = o.discardedByClient?.length ?? 0
  return n === 0 ? null : w.say(`bo.lr.discarded.${n === 1 ? 'one' : 'many'}`, { n: String(n) })
}

/**
 * « Écartées par le client (n) » (D3 v232 1): open at 1440 px while any is there [P: « tant que
 * personne de la conformité ne l'a vue »; no seen mark is kept, so open], folded under 600 px as
 * `-390` draws it. The link and the page read, who of
 * the team set it aside and when, why or « L'équipe n'a pas dit pourquoi. », and the one gesture.
 */
export function DiscardedByClient({ o, fileId, w }: { o: Ownership; fileId: string; w: Words }) {
  const { say, locale } = w
  const list = o.discardedByClient ?? []
  if (list.length === 0) return null
  return (
    <OpenWhenWide summary={say('bo.lr.discarded.list', { n: String(list.length) })}>
      <ul className="bo-lines">
        {list.map((d) => (
          <li key={d.linkId}>
            <span>
              <b>{d.fromName ?? ''}</b>
              {', '}
              {lowered(asideWords(o, d, say, locale), locale)}
            </span>
            {d.source && (
              <span className="bo-sub">
                {d.source.page === null
                  ? say('bo.own.read.on.nopage', { title: d.source.title })
                  : say('bo.own.read.on', { title: d.source.title, page: String(d.source.page) })}
              </span>
            )}
            <span className="bo-sub">
              <Icon name="group" /> {discardedBy(d.by, d.at, w)}{' '}
              {d.reason
                ? say('bo.lr.discarded.why', { reason: d.reason })
                : say('bo.lr.discarded.noWhy')}
            </span>
            {o.decidable && (
              <span className="bo-row">
                <Link
                  className="iv-button iv-button--secondary iv-button--sm"
                  href={`${base(fileId)}?valider-ecartee=${d.linkId}`}
                  scroll={false}
                >
                  {say('bo.lr.anyway')}
                </Link>
              </span>
            )}
          </li>
        ))}
      </ul>
    </OpenWhenWide>
  )
}

/** « Écartée par … le …, rétablie le … » on a proposal the team restored (D3 v232 1 ter). */
export function restoredWords(l: OwnershipLink, w: Words): string | null {
  const r = l.restoredByClient
  if (!r?.discardedAt || !r.at) return null
  const words = {
    who: r.discardedBy?.name ?? '',
    discarded: w.date(r.discardedAt),
    by: r.by?.name ?? '',
    date: w.date(r.at),
  }
  return r.by?.id && r.by.id === r.discardedBy?.id
    ? w.say('bo.lr.restored.same', words)
    : w.say('bo.lr.restored.other', words)
}

/** « Écartée par le client le …, validée par vous le … : « … » » (D3 v232 1 bis). */
export function anywayWords(l: OwnershipLink, who: Who, w: Words): string | null {
  const a = l.validatedAnyway
  if (!a) return null
  return w.say('bo.lr.anyway.meta', {
    discarded: w.date(a.discardedAt),
    who: who(a.by),
    date: w.date(a.at),
    reason: a.reason ?? '',
  })
}

/** « Corrigé par vous le …, sur signalement du client. » on the link's line (D3 v232 2 bis). */
export function correctedOnReport(o: Ownership, l: OwnershipLink, w: Words): string | null {
  const r = closedReportOn(o, l.id)
  if (!r?.closed || r.state !== 'corrected' || !r.linkOutcome || r.linkOutcome.removed) return null
  // « Déclaré par … le …, corrigé et accepté par vous le …, sur son signalement » (D3 v238 2).
  if (r.linkOutcome.declared)
    return w.say('bo.dr.corrected', {
      declarer: l.declared?.by?.name ?? '',
      declared: w.date(l.declared?.at),
      who: whoOf(r.closed.by, r.closed.name, w),
      date: w.date(r.closed.at),
    })
  return w.say('bo.lr.corrected', {
    who: whoOf(r.closed.by, r.closed.name, w),
    date: w.date(r.closed.at),
  })
}

/**
 * The note a closed report leaves under its link in the node's box (D3 v232 2 bis, 2 ter):
 * corrected, with what the team reads, one field retained per field named; or kept, with the
 * answer.
 */
export function ClosedReportNote({ o, l, w }: { o: Ownership; l: OwnershipLink; w: Words }) {
  const { say, locale } = w
  const r = closedReportOn(o, l.id)
  if (!r?.closed) return null
  const words = { who: whoOf(r.closed.by, r.closed.name, w), date: w.date(r.closed.at) }
  let text: string | null = null
  const after = r.linkOutcome?.after
  if (r.state === 'corrected' && r.linkOutcome && !r.linkOutcome.removed && after) {
    const fields = (r.link?.inexact ?? []).flatMap((x) => {
      if (x === 'who')
        return [
          say('bo.lr.corrected.who', {
            who: o.nodes.find((n) => n.id === after.from)?.name ?? '',
          }),
        ]
      if (x === 'nature' && after.type)
        return [
          say('bo.lr.corrected.nature', {
            nature: say(`bo.own.nature.${after.type}`).toLocaleLowerCase(locale),
          }),
        ]
      if (x === 'percent' && after.percentBp !== null)
        return [say('bo.lr.corrected.percent', { percent: percent(after.percentBp, locale) })]
      return []
    })
    const list = new Intl.ListFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { type: 'unit' })
    // A declaration corrected and accepted: what the team reads alone (D3 v238 2).
    text = r.linkOutcome.declared
      ? say('bo.dr.corrected.note', {
          told: say('bo.dr.corrected.told', { date: words.date, fields: list.format(fields) }),
        })
      : say('bo.lr.corrected.note', {
          ...words,
          link: shortLinkWords(o, l, say, locale),
          told: say('bo.lr.corrected.told', { date: words.date, fields: list.format(fields) }),
        })
  } else if (r.state === 'corrected' && r.linkOutcome?.refused && l.status === 'to_correct') {
    // Refused from the report: back with the team, which reads why (D3 v238 4).
    text = say('bo.dr.refused.note', { date: words.date, reason: l.refused?.reason ?? '' })
  } else if (r.state === 'retained' && r.accepted) {
    text = say('bo.dr.accepted.note', { date: words.date, answer: r.answer ?? '' })
  } else if (r.state === 'retained') {
    text = say('bo.lr.kept', { ...words, answer: r.answer ?? '' })
  }
  if (!text) return null
  return (
    <p className="iv-note" style={{ marginTop: 12 }}>
      <Icon name="check-circle" />
      <span>{text}</span>
    </p>
  )
}

const roleOf = (r: RegistryReport) =>
  r.by.role === 'preparer' || r.by.role === 'signatory' ? r.by.role : 'other'

/** The report's piece: its title, linked, and the page; « Sans pièce » without. */
function PieceOf({ report, w }: { report: RegistryReport; w: Words }) {
  if (!report.document) return <>{w.say('bo.lr.piece.none')}</>
  return (
    <>
      <a aria-haspopup="dialog" className="iv-link" href={`/piece/${report.document.id}`}>
        {report.document.title}
      </a>
      {report.link?.page
        ? `, ${w.say('bo.lr.piece.page', { page: String(report.link.page) })}`
        : ''}
    </>
  )
}

/**
 * The point of a report on a link, in its node's box (D3 v232 2, 2 ter): « Lien » with its source,
 * « Ce qui est inexact », « Ce qui est exact, selon l'équipe », « Pièce jointe », « Envoyé par »,
 * the piece asked since, and the three gestures while compliance decides.
 */
export function LinkReportPoint({
  o,
  l,
  report,
  fileId,
  meta,
  w,
}: {
  o: Ownership
  l: OwnershipLink
  report: RegistryReport
  fileId: string
  /** The link's source and validation (« Lu sur … Validé par vous le … »). */
  meta: string
  w: Words
}) {
  const { say, locale } = w
  const inexact = report.link?.inexact ?? []
  const missing = inexact.includes('missing')
  return (
    <li className="iv-point" id={reportAnchor(report.id)}>
      <h4 className="iv-point__title">{say('bo.lr.point')}</h4>
      <dl className="iv-kv iv-kv--stacked">
        <dt>{say('bo.lr.link')}</dt>
        <dd>
          {linkWords(o, l, say, locale)}
          {meta && <span className="bo-sub">{meta}</span>}
        </dd>
        <dt>{say('bo.lr.inexact')}</dt>
        <dd>{inexact.map((x) => say(`bo.lr.inexact.${x}`)).join(', ')}</dd>
        <dt>{say('bo.reg.report.text')}</dt>
        <dd>{say('bo.reg.quoted', { text: report.text })}</dd>
        <dt>{say('bo.lr.piece')}</dt>
        <dd>
          <PieceOf report={report} w={w} />
        </dd>
        <dt>{say('bo.reg.report.by')}</dt>
        <dd>
          {say(`bo.lr.by.${roleOf(report)}`, {
            who: report.by.name ?? '',
            at: w.dateTime(report.at),
          })}
        </dd>
      </dl>
      <ReportAsked report={report} fileId={fileId} w={w} />
      {o.decidable && (
        <div className="iv-point__actions">
          <Link
            className="iv-button iv-button--primary iv-button--sm"
            href={`${base(fileId)}?${missing ? 'retirer-signale' : 'corriger-signale'}=${report.id}`}
            scroll={false}
          >
            {say(missing ? 'bo.lr.remove' : 'bo.lr.correct')}
          </Link>
          <Link
            className="iv-button iv-button--secondary iv-button--sm"
            href={`/conformite/dossiers/${fileId}/demande?signalement=${report.id}`}
          >
            {say('bo.reg.report.ask')}
          </Link>
          <Link
            className="iv-button iv-button--secondary iv-button--sm"
            href={`${base(fileId)}?garder-lien=${report.id}`}
            scroll={false}
          >
            {say('bo.lr.keep')}
          </Link>
        </div>
      )}
    </li>
  )
}

/**
 * « Erreurs signalées par le client » at the head of the column (D3 v232 2): « n à traiter », and
 * each link reported, which opens its node's box. Absent with none open.
 */
export function LinkReportsBox({ o, fileId, w }: { o: Ownership; fileId: string; w: Words }) {
  const { say, locale } = w
  const open = openLinkReports(o)
  if (open.length === 0) return null
  // A declared link among them (D3 v238 1): the lede says it does not count until decided.
  const declaredOne = (r: RegistryReport) => {
    const l = o.links.find((x) => x.id === r.link?.id)
    return l?.status === 'declared'
  }
  const anyDeclared = open.some(declaredOne)
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h3 className="iv-box__title">{say('bo.lr.box')}</h3>
        {o.decidable && (
          <Badge tone="warning">{say('bo.lr.box.count', { n: String(open.length) })}</Badge>
        )}
      </div>
      <p className="bo-sub" style={{ margin: 0 }}>
        {say(anyDeclared ? 'bo.dr.box.lede' : 'bo.lr.box.lede')}
      </p>
      {open.map((r) => {
        const l = o.links.find((x) => x.id === r.link?.id)
        if (!l) return null
        const name = o.nodes.find((n) => n.id === l.from)?.name ?? ''
        return (
          <p key={r.id} style={{ margin: '8px 0 0' }}>
            <Link
              className="iv-link"
              href={`${base(fileId)}?personne=${encodeURIComponent(l.from)}#bo42-s1`}
              scroll={false}
            >
              {say(declaredOne(r) ? 'bo.dr.box.entry' : 'bo.lr.box.entry', {
                name,
                link: shortLinkWords(o, l, say, locale),
              })}
            </Link>
          </p>
        )
      })}
    </div>
  )
}

/** The node's flag in the drawing: « Erreur signalée » while a report on its links is open. */
export const reportedNode = (o: Ownership, nodeId: string) =>
  o.links.some((l) => l.from === nodeId && openReportOn(o, l.id) !== undefined)

/** « Validé malgré l'écart » (D3 v232 1 bis): a node whose link compliance validated anyway. */
export const anywayNode = (o: Ownership, nodeId: string) =>
  o.links.some((l) => l.from === nodeId && l.status === 'validated' && l.validatedAnyway)

/** The words the panels share with their client part (rule 1: keys, said here). */
function fieldTexts(w: Words): Record<string, string> {
  const { say } = w
  const t: Record<string, string> = {
    who: say('bo.own.panel.who'),
    whoGraph: say('bo.own.panel.who.graph'),
    whoPerson: say('bo.own.panel.who.person'),
    whoEntity: say('bo.own.panel.who.entity'),
    kindPerson: say('bo.own.kind.person'),
    kindEntity: say('bo.own.kind.entity'),
    firstNames: say('bo.own.panel.firstNames'),
    lastName: say('bo.own.panel.lastName'),
    legalName: say('bo.own.panel.legalName'),
    legalForm: say('bo.own.panel.legalForm'),
    country: say('bo.own.panel.country'),
    nature: say('bo.own.panel.nature'),
    percent: say('bo.own.panel.percent'),
    percentHint: say('bo.lr.percent.hint'),
    onPiece: say('bo.lr.onPiece'),
    onPieceHint: say('bo.lr.onPiece.hint'),
    'problem.over_total': say('bo.error.invalid.percentBp.over_total'),
  }
  for (const n of NATURES) t[`nature.${n}`] = say(`bo.own.nature.${n}`)
  return t
}

/** The graph's natures a correction may take: a representative's power is block 4's. */
const GRAPH_NATURES: readonly Nature[] = NATURES.filter((n) => n !== 'legal_representative')

/** A link the team declared, not decided yet: its report decides it too (D3 v238). */
const declaredLink = (l: OwnershipLink) => l.status === 'declared'

/** A required text the team reads, 2,000 characters at most (D3 v232 1 bis and 2 ter). */
const TEAM_TEXT_MAX = 2000

/**
 * The panels of D3 v232 (1 bis, 2 bis, 2 ter, 2 quater), opened by the page's address: « Valider
 * quand même » (`?valider-ecartee=`), « Corriger le lien » (`?corriger-signale=`), « Retirer le
 * lien » (`?retirer-signale=`), « Garder le lien » (`?garder-lien=`). None out of review.
 */
export function LinkReportPanels({
  ownership: o,
  query,
  fileId,
  pieces,
  w,
}: {
  ownership: Ownership
  query: Record<string, string | string[] | undefined>
  fileId: string
  /** The file's pieces accepted: a correction rests on one, or on the report's own. */
  pieces: { id: string; title: string }[]
  w: Words
}) {
  if (!o.decidable) return null
  const { say, locale } = w
  const one = (k: string) => {
    const v = query[k]
    return Array.isArray(v) ? v[0] : v
  }
  const nodeName = (id: string) => o.nodes.find((n) => n.id === id)?.name ?? ''
  const panel = (props: {
    query: string
    title: string
    sub?: string
    form: string
    submit: string
    needs: string[]
    action: string
    children: ReactNode
  }) => (
    <UrlPanel
      close={base(fileId)}
      title={props.title}
      sub={props.sub}
      form={props.form}
      submit={props.submit}
      needs={props.needs}
      clear
      locale={locale}
    >
      <form id={props.form} action={ownershipAction} className="bo-stack bo-stack--lg">
        <input type="hidden" name="file" value={fileId} />
        <input type="hidden" name="action" value={props.action} />
        <input type="hidden" name="back" value={`${base(fileId)}?${props.query}`} />
        {props.children}
      </form>
    </UrlPanel>
  )
  const discarded = (o.discardedByClient ?? []).find((d) => d.linkId === one('valider-ecartee'))
  if (discarded) {
    const name = discarded.fromName ?? ''
    const by = discarded.by?.name
    return panel({
      query: `valider-ecartee=${discarded.linkId}`,
      title: say('bo.lr.anyway.title'),
      sub: say('bo.lr.anyway.sub', { name }),
      form: 'bo42-anyway',
      submit: say('bo.lr.anyway.submit'),
      needs: ['reason'],
      action: 'validate_discarded_link',
      children: (
        <>
          <input type="hidden" name="linkId" value={discarded.linkId} />
          <section className="bo-stack">
            <h3 className="iv-t-label" style={{ margin: 0 }}>
              {say('bo.lr.anyway.shown')}
            </h3>
            <Proposal
              title={say('bo.lr.anyway.card')}
              locale={locale}
              source={[
                discarded.source
                  ? discarded.source.page === null
                    ? say('bo.own.read.on.nopage', { title: discarded.source.title })
                    : say('bo.own.read.on', {
                        title: discarded.source.title,
                        page: String(discarded.source.page),
                      })
                  : '',
                discarded.reason
                  ? say('bo.lr.anyway.discarded', {
                      who: by ?? '',
                      date: w.date(discarded.at),
                      reason: discarded.reason,
                    })
                  : say('bo.lr.discarded.short', { who: by ?? '', date: w.date(discarded.at) }),
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {say('bo.own.proposal.text', { link: asideWords(o, discarded, say, locale) })}
            </Proposal>
          </section>
          <TextArea
            name="reason"
            label={say('bo.own.panel.reason')}
            help={by ? say('bo.lr.anyway.hint', { who: by }) : say('bo.lr.anyway.hint.team')}
            required
            maxLength={TEAM_TEXT_MAX}
            locale={locale}
          />
          <p className="iv-note">
            <Icon name="info" />
            <span>{say('bo.lr.anyway.note')}</span>
          </p>
        </>
      ),
    })
  }
  const reportOf = (id: string | undefined) =>
    id ? (o.linkReports ?? []).find((r) => r.id === id && r.state === 'open') : undefined
  const linkOfReport = (r: RegistryReport | undefined) =>
    r ? o.links.find((l) => l.id === r.link?.id) : undefined
  // « Selon l'équipe »: the percentage the team gives when it says only that one is wrong and its
  // text names it (« 55 % »), else its words.
  const toldBp = (r: RegistryReport, l: OwnershipLink) => {
    const only = r.link?.inexact.length === 1 && r.link.inexact[0] === 'percent'
    const typed = only ? toldPercent(r.text, l.percentBp) : null
    return typed ? typedBp(typed) : null
  }
  // The report's piece, « Pacte d'associés de la SC, page 2 ».
  const toldPiece = (r: RegistryReport) =>
    r.document
      ? r.link?.page
        ? `${r.document.title}, ${say('bo.lr.piece.page', { page: String(r.link.page) })}`
        : r.document.title
      : null
  // On a declaration's « Corriger le lien », its piece beside it (D3 v238 2): « 10 %, sur … ».
  const told = (r: RegistryReport, l: OwnershipLink, withPiece = false) => {
    const bp = toldBp(r, l)
    const piece = withPiece && declaredLink(l) ? toldPiece(r) : null
    const said = bp !== null ? percent(bp, locale) : null
    return (
      <>
        <dt>{say(declaredLink(l) ? 'bo.dr.declared' : 'bo.lr.onGraph')}</dt>
        <dd>{linkWords(o, l, say, locale)}</dd>
        <dt>{say('bo.lr.team')}</dt>
        <dd>
          {said === null
            ? say('bo.reg.quoted', { text: r.text })
            : piece
              ? say('bo.dr.told.piece', { told: said, piece })
              : said}
        </dd>
      </>
    )
  }
  // « Refuser » prefilled from what the team says exact (D3 v238 3): « droits de vote de 10 %,
  // sur le pacte d'associés, page 2. », else its words.
  const refusePrefill = (r: RegistryReport, l: OwnershipLink) => {
    const bp = toldBp(r, l)
    if (bp === null || l.type === 'legal_representative')
      return say('bo.dr.refuse.prefill', { text: r.text })
    const what = say(`bo.lr.short.${l.type}` as MessageKey, { percent: percent(bp, locale) })
    const piece = toldPiece(r)
    return say('bo.dr.refuse.prefill', {
      text: `${piece ? say('bo.dr.told.piece', { told: what, piece }) : what}.`,
    })
  }
  // « Romane Esquirol, déclaré puis signalé par l'équipe » on a declaration (D3 v238 2, 3).
  const subOf = (l: OwnershipLink) =>
    say(declaredLink(l) ? 'bo.dr.sub' : 'bo.lr.sub', { name: nodeName(l.from) })
  // « Corriger le lien » (2 bis): the fields the report names, the report's piece first.
  const correcting = reportOf(one('corriger-signale'))
  const correctLink = linkOfReport(correcting)
  if (correcting && correctLink && correcting.link?.inexact.some((x) => x !== 'missing')) {
    const r = correcting
    const l = correctLink
    const names = locale === 'en' ? new Intl.DisplayNames(['en-GB'], { type: 'region' }) : null
    const countries = COUNTRIES.map((c) => ({ value: c.iso2, label: names?.of(c.iso2) ?? c.name }))
    const inGraph = new Set(o.links.flatMap((x) => [x.from, x.to]))
    const nodes = o.nodes
      .filter((n) => n.id !== o.subject && n.id !== l.from && n.id !== l.to && inGraph.has(n.id))
      .map((n) => ({ id: n.id, name: n.name, kind: n.kind }))
    const shown = r.document
      ? [
          {
            id: r.document.id,
            label: r.link?.page
              ? `${r.document.title}, ${say('bo.lr.piece.page', { page: String(r.link.page) })}`
              : r.document.title,
          },
        ]
      : []
    const choices = [
      ...shown,
      ...pieces.filter((p) => p.id !== r.document?.id).map((p) => ({ id: p.id, label: p.title })),
    ]
    const percentText = (bp: number | null) =>
      bp === null
        ? ''
        : new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
            maximumFractionDigits: 2,
            useGrouping: false,
          }).format(bp / 100)
    return panel({
      query: `corriger-signale=${r.id}`,
      title: say('bo.lr.correct'),
      sub: subOf(l),
      form: 'bo42-reported',
      // One gesture decides the declaration and closes the report (D3 v238 2).
      submit: say(declaredLink(l) ? 'bo.dr.correct.submit' : 'bo.lr.correct.submit'),
      needs: ['ready'],
      action: 'correct_reported_link',
      children: (
        <>
          <input type="hidden" name="reportId" value={r.id} />
          <dl className="iv-kv iv-kv--stacked">{told(r, l, true)}</dl>
          <section className="bo-stack">
            <h3 className="iv-t-label" style={{ margin: 0 }}>
              {say('bo.lr.retained')}
            </h3>
            <ReportedLinkFields
              form="bo42-reported"
              inexact={r.link?.inexact ?? []}
              current={{
                from: l.from,
                type: l.type as Nature,
                percent: percentText(l.percentBp),
                percentBp: l.percentBp,
              }}
              told={toldPercent(r.text, l.percentBp)}
              nodes={nodes}
              natures={GRAPH_NATURES}
              room={roomOf(o, l.to, l.id)}
              pieces={choices}
              countries={countries}
              t={fieldTexts(w)}
              locale={locale}
            />
          </section>
          {/* The decisions of block 2 on its chain re-open (2 bis's warning). */}
          {l.reopens.map((x) => {
            const g = genderOf(o.nodes.find((n) => n.id === x.personId))
            return (
              <StatusBanner key={x.personId} tone="warning" wide locale={locale}>
                <b>{say('bo.lr.reopens.lead')}</b>{' '}
                {say('bo.lr.reopens', {
                  name: x.name ?? '',
                  decision: say(`bo.own.decision.${x.decision}.${g}`),
                  was: x.shareBp === null ? '' : percent(x.shareBp, locale),
                })}
              </StatusBanner>
            )
          })}
          {declaredLink(l) && (
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.dr.correct.note')}</span>
            </p>
          )}
        </>
      ),
    })
  }
  // « Retirer le lien » (2 quater): the link said not to exist; the reason, the team's text.
  const removing = reportOf(one('retirer-signale'))
  const removeLink = linkOfReport(removing)
  if (removing && removeLink && removing.link?.inexact.includes('missing')) {
    const l = removeLink
    return panel({
      query: `retirer-signale=${removing.id}`,
      title: say('bo.lr.remove'),
      sub: subOf(l),
      form: 'bo42-reported-remove',
      submit: say('bo.lr.remove'),
      needs: ['reason'],
      action: 'remove_reported_link',
      children: (
        <>
          <input type="hidden" name="reportId" value={removing.id} />
          <dl className="iv-kv iv-kv--stacked">{told(removing, l)}</dl>
          {l.reopens.map((r) => {
            const g = genderOf(o.nodes.find((n) => n.id === r.personId))
            const words = {
              name: r.name ?? '',
              decision: say(`bo.own.decision.${r.decision}.${g}`),
              was: r.shareBp === null ? '' : percent(r.shareBp, locale),
              next: r.nextShareBp === null ? '' : percent(r.nextShareBp, locale),
            }
            return (
              <StatusBanner key={r.personId} tone="warning" wide locale={locale}>
                {r.nextShareBp === null
                  ? say(`bo.own.remove.warn.none.${g}`, words)
                  : say(`bo.own.remove.warn.${g}`, words)}
              </StatusBanner>
            )
          })}
          <TextArea
            name="reason"
            label={say('bo.own.panel.reason')}
            help={say('bo.own.panel.reason.hint')}
            defaultValue={removing.text.slice(0, 1000)}
            required
            maxLength={1000}
            locale={locale}
          />
        </>
      ),
    })
  }
  // « Accepter tel quel » (D3 v238 3): the declaration accepted as declared, with an answer the
  // team reads; the report closes.
  const accepting = reportOf(one('accepter-signale'))
  const acceptLink = linkOfReport(accepting)
  if (accepting && acceptLink && declaredLink(acceptLink)) {
    return panel({
      query: `accepter-signale=${accepting.id}`,
      title: say('bo.dr.accept'),
      sub: subOf(acceptLink),
      form: 'bo42-reported-accept',
      submit: say('bo.dr.accept'),
      needs: ['answer'],
      action: 'accept_reported_link',
      children: (
        <>
          <input type="hidden" name="reportId" value={accepting.id} />
          <dl className="iv-kv iv-kv--stacked">{told(accepting, acceptLink)}</dl>
          <TextArea
            name="answer"
            label={say('bo.lr.keep.answer')}
            help={say('bo.lr.keep.hint')}
            required
            maxLength={TEAM_TEXT_MAX}
            locale={locale}
          />
          <p className="iv-note">
            <Icon name="info" />
            <span>{say('bo.dr.accept.note')}</span>
          </p>
        </>
      ),
    })
  }
  // « Refuser le lien » (D3 v238 3): the reason prefilled from the report, to take up; the link
  // goes back to the team « à corriger », and the report closes with the refusal.
  const refusing = reportOf(one('refuser-signale'))
  const refuseLink = linkOfReport(refusing)
  if (refusing && refuseLink && declaredLink(refuseLink)) {
    const by = refusing.by.name
    return panel({
      query: `refuser-signale=${refusing.id}`,
      title: say('bo.dr.refuse.title'),
      sub: subOf(refuseLink),
      form: 'bo42-reported-refuse',
      submit: say('bo.own.refuse'),
      needs: ['reason'],
      action: 'refuse_reported_link',
      children: (
        <>
          <input type="hidden" name="reportId" value={refusing.id} />
          <dl className="iv-kv iv-kv--stacked">{told(refusing, refuseLink)}</dl>
          <TextArea
            name="reason"
            label={say('bo.own.panel.reason')}
            help={by ? say('bo.dr.refuse.hint', { who: by }) : say('bo.dr.refuse.hint.team')}
            defaultValue={refusePrefill(refusing, refuseLink).slice(0, TEAM_TEXT_MAX)}
            required
            maxLength={TEAM_TEXT_MAX}
            locale={locale}
          />
          <p className="iv-note">
            <Icon name="info" />
            <span>{say('bo.dr.refuse.note')}</span>
          </p>
        </>
      ),
    })
  }
  // « Garder le lien » (2 ter): an answer the team reads; the link counts as it is. Not on a
  // declaration, which « Accepter tel quel » decides (D3 v238).
  const keeping = reportOf(one('garder-lien'))
  const keepLink = linkOfReport(keeping)
  if (keeping && keepLink && !declaredLink(keepLink)) {
    return panel({
      query: `garder-lien=${keeping.id}`,
      title: say('bo.lr.keep'),
      sub: subOf(keepLink),
      form: 'bo42-reported-keep',
      submit: say('bo.lr.keep'),
      needs: ['answer'],
      action: 'keep_reported_link',
      children: (
        <>
          <input type="hidden" name="reportId" value={keeping.id} />
          <dl className="iv-kv iv-kv--stacked">{told(keeping, keepLink)}</dl>
          <TextArea
            name="answer"
            label={say('bo.lr.keep.answer')}
            help={say('bo.lr.keep.hint')}
            required
            maxLength={TEAM_TEXT_MAX}
            locale={locale}
          />
        </>
      ),
    })
  }
  return null
}
