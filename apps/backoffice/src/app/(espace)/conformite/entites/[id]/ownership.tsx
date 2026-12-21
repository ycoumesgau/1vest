import { COUNTRIES } from '@1vest/places'
import { Badge, Button, Disclosure, type GraphNode, Icon, Proposal } from '@1vest/ui'
import Link from 'next/link'
import type { ReactNode } from 'react'
import {
  addedOnly,
  type BeneficialOwner,
  changeWords,
  controlPathWords,
  controlWords,
  type Declaration,
  declarationFlag,
  declarationOf,
  drawing,
  drawn,
  edgeKey,
  genderOf,
  hasDeclarations,
  linkWords,
  nodeDeclaration,
  type Ownership,
  type OwnershipLink,
  openLinkReports,
  openReportOn,
  pathWords,
  percent,
  shareParts,
  splitWords,
  statusFlag,
  toldWords,
} from '../../../../../lib/ownership'
import type { Words } from '../../../../../lib/say'
import { Region } from '../../../_parts/region'
import { ownershipAction } from './actions'
import {
  DeclaredReportPoint,
  declarationsOf,
  declaredReportedNode,
  reportedDeclarations,
  undecidedDeclaration,
} from './declared-report'
import { EntityStatuses } from './entity-status'
import {
  anywayNode,
  anywayWords,
  ClosedReportNote,
  correctedOnReport,
  DiscardedByClient,
  discardedWords,
  LinkReportPoint,
  LinkReportsBox,
  reportedNode,
  restoredWords,
} from './link-reports'
import { type NarrowWords, OwnershipView } from './ownership-graph'
import { ReportedMark } from './person-reports'

type Who = (user: { id: string; name: string | null } | null) => string

/** The page's address with a panel's query: `?corriger=…` opens « Corriger » (D3 v210). */
export const panelHref = (fileId: string, query: string) => `/conformite/entites/${fileId}?${query}`

/** A gesture of blocks 1 and 2 that needs nothing typed: one button, its own form. */
export function Gesture({
  fileId,
  action,
  field,
  value,
  label,
  variant = 'secondary',
}: {
  fileId: string
  action: string
  field: 'linkId' | 'personId' | 'organisationId'
  value: string
  label: string
  variant?: 'primary' | 'secondary' | 'tertiary'
}) {
  return (
    <form action={ownershipAction} style={{ display: 'contents' }}>
      <input type="hidden" name="file" value={fileId} />
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name={field} value={value} />
      <Button type="submit" variant={variant} size="sm">
        {label}
      </Button>
    </form>
  )
}

/** A gesture that opens its panel (« Corriger », « Écarter », « Retirer »): a link. */
export function Opens({
  href,
  label,
  variant = 'secondary',
  add = false,
}: {
  href: string
  label: string
  variant?: 'primary' | 'secondary' | 'tertiary'
  /** « Ajouter … » carries the plus (v174 `ic-add`). */
  add?: boolean
}) {
  return (
    <Link className={`iv-button iv-button--${variant} iv-button--sm`} href={href} scroll={false}>
      {add && <Icon name="add" size="sm" />}
      {label}
    </Link>
  )
}

/** Where a link was read or who declared it (v174: « Lu sur : statuts de la SC, page 4. »). */
const sourceOf = (l: OwnershipLink, w: Words) => {
  const { say } = w
  if (l.proposedBy === 'reading' && l.source) {
    return l.source.page === null
      ? say('bo.own.read.on.nopage', { title: l.source.title })
      : say('bo.own.read.on', { title: l.source.title, page: String(l.source.page) })
  }
  return say('bo.own.declared')
}

/**
 * A preparer's proposal (#889): a proposal's card without the assistant's mark, since no reading
 * made it (the kit's `Proposal` marks every card « IA »).
 */
function Declared({
  title,
  children,
  source,
  actions,
}: {
  title: ReactNode
  children: ReactNode
  source: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="iv-proposal">
      <p className="iv-proposal__head">{title}</p>
      <p>{children}</p>
      <p className="iv-proposal__src">{source}</p>
      {actions && <div className="iv-proposal__actions">{actions}</div>}
    </div>
  )
}

/**
 * What a validated link rests on (D3 v210 states 2 and 3): its piece, and who added it, corrected
 * it (« Proposé à 40 %, corrigé par vous le … »), or validated it.
 */
export function linkMeta(l: OwnershipLink, o: Ownership, who: Who, w: Words): string {
  const { say, locale } = w
  // A read link says where it was read (« Lu sur : statuts de la SC, page 4. », D3 v232).
  const read = l.proposedBy === 'reading' ? 'bo.own.read.on' : 'bo.own.source.doc'
  const doc = l.source
    ? l.source.page === null
      ? say(`${read}.nopage`, { title: l.source.title })
      : say(read, { title: l.source.title, page: String(l.source.page) })
    : ''
  if (l.added) {
    const at = { who: who(l.added.by), date: w.date(l.added.at) }
    return l.source
      ? say('bo.own.added.piece', { ...at, title: doc.replace(/\.$/, '') })
      : say('bo.own.added.nopiece', at)
  }
  // Corrected on the team's report, the line says so alone (D3 v232 2 bis).
  const onReport = correctedOnReport(o, l, w)
  if (onReport) return [doc, onReport].filter(Boolean).join(' ')
  const c = l.corrected
  const corrected = c
    ? c.type === l.type && c.percentBp !== null
      ? say('bo.own.corrected.percent', {
          percent: percent(c.percentBp, locale),
          who: who(c.by),
          date: w.date(c.at),
        })
      : say('bo.own.corrected.other', {
          link: c.type
            ? linkWords(o, { ...l, type: c.type, percentBp: c.percentBp }, say, locale)
            : '',
          who: who(c.by),
          date: w.date(c.at),
        })
    : ''
  // « Déclaré par Paul Estève le 06/11/2026, accepté par vous le 07/11/2026 » (D3 v224 state 2).
  const anyway = anywayWords(l, who, w)
  const by = anyway
    ? anyway
    : l.declared && l.validatedBy && !c
      ? say('bo.own.declared.accepted', {
          who: l.declared.by?.name ?? '',
          date: w.date(l.declared.at),
          by: who(l.validatedBy),
          on: w.date(l.validatedAt),
        })
      : l.validatedBy && !c
        ? say('bo.own.validated.by', { who: who(l.validatedBy), date: w.date(l.validatedAt) })
        : ''
  return [doc, corrected, by].filter(Boolean).join(' ')
}

/** The piece a declaration rests on: « Pièce : …, page 2. », or « Sans pièce. » (D3 v224). */
function pieceOf(l: OwnershipLink, w: Words): string {
  const { say } = w
  if (!l.source) return say('bo.own.piece.none')
  return l.source.page === null
    ? say('bo.own.piece.nopage', { title: l.source.title })
    : say('bo.own.piece', { title: l.source.title, page: String(l.source.page) })
}

/**
 * Who declared a link, as its card says it (D3 v224): in full with their part of the team while
 * it waits on compliance, « Corrigé par … » once corrected, briefly once back with the team.
 */
function declaredWords(o: Ownership, l: OwnershipLink, state: Declaration, w: Words): string {
  const { say } = w
  const d = l.declared
  const name = d?.by?.name ?? ''
  const piece = pieceOf(l, w)
  if (state === 'corrected') {
    const c = l.correctedByClient
    return `${say('bo.own.declared.corrected', { who: c?.by?.name ?? name, at: w.dateTime(c?.at ?? d?.at) })} ${piece}`
  }
  if (state === 'to_correct') {
    return `${say('bo.own.declared.short', { who: name, date: w.date(d?.at) })} ${piece}`
  }
  const role = d?.by?.role === 'preparer' || d?.by?.role === 'signatory' ? d.by.role : 'other'
  const entity = o.nodes.find((n) => n.id === o.subject)?.name ?? ''
  return `${say(`bo.own.declared.by.${role}`, { who: name, entity, at: w.dateTime(d?.at) })} ${piece}`
}

/**
 * « Lien accepté. Romane Esquirol, droits de vote de 30 % de SC Montclar Patrimoine » (D3 v224
 * state 2): said once the link reads validated; null otherwise.
 */
export function acceptedToast(o: Ownership, linkId: string | undefined, w: Words) {
  const l = linkId ? o.links.find((x) => x.id === linkId) : undefined
  if (!l || declarationOf(l) !== 'accepted') return null
  const words = linkWords(o, l, w.say, w.locale)
  return {
    title: w.say('bo.own.accepted.toast'),
    text: w.say('bo.own.accepted.toast.text', {
      name: o.nodes.find((n) => n.id === l.from)?.name ?? '',
      link: `${words.charAt(0).toLowerCase()}${words.slice(1)}`,
    }),
  }
}

/** The declaration « Refuser » recalls in its panel (D3 v224 state 3): no gesture. */
export function DeclarationShown({ o, l, w }: { o: Ownership; l: OwnershipLink; w: Words }) {
  const { say, locale } = w
  const state = declarationOf(l) === 'corrected' ? 'corrected' : 'declared'
  return (
    <div className="iv-proposal">
      <p className="iv-proposal__head">
        <Icon name="group" />
        {say(`bo.own.card.${state}`)}
      </p>
      <p>{say('bo.own.proposal.text', { link: linkWords(o, l, say, locale) })}</p>
      <p className="iv-proposal__src">{declaredWords(o, l, 'to_correct', w)}</p>
    </div>
  )
}

/** « Refusé par vous le 07/11/2026 : « … » » (D3 v224 states 3 and 4). */
const refusedWords = (l: OwnershipLink, who: Who, w: Words) =>
  l.refused
    ? w.say('bo.own.refused.by', {
        who: who(l.refused.by),
        date: w.date(l.refused.at),
        reason: l.refused.reason ?? '',
      })
    : ''

/**
 * The link a declaration states: « Contrôle de SC Montclar Patrimoine par un autre moyen : <b>un
 * droit de veto</b>. » and its « Précisions » for a control by other means (D3 v232 3), else the
 * link as any card says it.
 */
function DeclaredLink({ o, l, w }: { o: Ownership; l: OwnershipLink; w: Words }) {
  const { say, locale } = w
  const control = controlWords(o, l, say)
  if (!control) return <p>{say('bo.own.proposal.text', { link: linkWords(o, l, say, locale) })}</p>
  return (
    <>
      <p>
        {control.lead}
        <b>{control.means}</b>
        {say('bo.ctl.end')}
      </p>
      {l.control?.detail && (
        <p className="bo-sub">{say('bo.ctl.detail', { detail: l.control.detail })}</p>
      )}
    </>
  )
}

/**
 * A link the entity's team declared, as its card (D3 v224 states 1, 3 and 4): the team's flag,
 * the link, who declared it and the piece; refused, compliance's reason and no gesture;
 * corrected, the version refused folded under « Avant la correction »; to decide, « Accepter »
 * and « Refuser ».
 */
function DeclaredCard({
  o,
  l,
  state,
  fileId,
  who,
  w,
}: {
  o: Ownership
  l: OwnershipLink
  state: Exclude<Declaration, 'accepted'>
  fileId: string
  who: Who
  w: Words
}) {
  const { say, locale } = w
  const before = l.correctedByClient
  return (
    <div className="iv-proposal">
      <p className="iv-proposal__head">
        <Icon name="group" />
        {say(`bo.own.card.${state}`)}
      </p>
      <DeclaredLink o={o} l={l} w={w} />
      <p className="iv-proposal__src">{declaredWords(o, l, state, w)}</p>
      {state === 'to_correct' && <p className="bo-sub">{refusedWords(l, who, w)}</p>}
      {state === 'corrected' && before && (
        <Disclosure summary={say('bo.own.beforeCorrection')}>
          <p>
            {say('bo.own.beforeCorrection.link', {
              link: before.type
                ? linkWords(
                    o,
                    { ...l, type: before.type, percentBp: before.percentBp },
                    say,
                    locale,
                  )
                : '',
              date: w.date(before.declaredAt),
            })}
          </p>
          <p className="bo-sub">{refusedWords(l, who, w)}</p>
        </Disclosure>
      )}
      {state !== 'to_correct' && o.decidable && (
        <div className="iv-proposal__actions">
          <Gesture
            fileId={fileId}
            action="accept_link"
            field="linkId"
            value={l.id}
            label={say('bo.own.accept')}
            variant="primary"
          />
          <Opens href={panelHref(fileId, `refuser-lien=${l.id}`)} label={say('bo.own.refuse')} />
        </div>
      )}
    </div>
  )
}

/** A proposal's card, read or declared, with « Valider », « Corriger », « Écarter » (v210 3, 4). */
function ProposalCard({
  o,
  l,
  fileId,
  ended,
  w,
}: {
  o: Ownership
  l: OwnershipLink
  fileId: string
  /** The review ended (approved or rejected): what was left undecided says so. */
  ended: boolean
  w: Words
}) {
  const { say, locale } = w
  const title = o.nodes.find((n) => n.id === l.from)?.name ?? ''
  const text = say('bo.own.proposal.text', { link: linkWords(o, l, say, locale) })
  // Out of review (v210 state 14): no gesture; once the review ended, why.
  const read = [sourceOf(l, w), restoredWords(l, w)].filter(Boolean).join(' ')
  const source = ended ? `${read} ${say('bo.own.undecided')}` : read
  const actions = o.decidable ? (
    <>
      <Gesture
        fileId={fileId}
        action="validate_link"
        field="linkId"
        value={l.id}
        label={say('bo.own.validate')}
        variant="primary"
      />
      <Opens href={panelHref(fileId, `corriger=${l.id}`)} label={say('bo.own.correct')} />
      <Opens href={panelHref(fileId, `ecarter=${l.id}`)} label={say('bo.own.setAside')} />
    </>
  ) : undefined
  return l.proposedBy === 'reading' ? (
    <Proposal title={title} source={source} actions={actions} locale={locale}>
      {text}
    </Proposal>
  ) : (
    <Declared title={title} source={source} actions={actions}>
      {text}
    </Declared>
  )
}

/** « 2 validées, 1 corrigée, 1 écartée. » (D3 v210 state 7): the counts above zero. */
function decidedWords(o: Ownership, w: Words) {
  const parts = (['validated', 'corrected', 'setAside'] as const)
    .filter((k) => o.proposals[k] > 0)
    .map((k) =>
      w.say(`bo.own.proposals.${k}.${o.proposals[k] === 1 ? 'one' : 'many'}`, {
        n: String(o.proposals[k]),
      }),
    )
  return parts.length > 0 ? `${parts.join(', ')}.` : ''
}

/**
 * « Propositions » (D3 v210 states 4 and 7): the proposals to decide, then those set aside folded
 * with their reasons; once all are decided, what became of them and « Fait ». Absent when no
 * proposal was ever received.
 */
function ProposalsBox({
  o,
  fileId,
  ended,
  who,
  w,
}: {
  o: Ownership
  fileId: string
  ended: boolean
  who: Who
  w: Words
}) {
  const { say, locale } = w
  const open = drawn(o).filter((l) => l.status === 'proposed')
  const received = o.proposals.validated + o.proposals.corrected + o.proposals.setAside
  if (open.length === 0 && received === 0 && !o.discardedByClient?.length) return null
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h3 className="iv-box__title">{say('bo.own.proposals')}</h3>
        {proposalsBadge(o, w)}
      </div>
      {open.map((l) => (
        <ProposalCard key={l.id} o={o} l={l} fileId={fileId} ended={ended} w={w} />
      ))}
      {open.length === 0 && (
        <p className="iv-muted">
          {[say('bo.own.proposals.none'), decidedWords(o, w), discardedWords(o, w)]
            .filter(Boolean)
            .join(' ')}
        </p>
      )}
      {o.setAside.length > 0 && (
        <Disclosure
          plain
          summary={say('bo.own.proposals.setAside.list', { n: String(o.setAside.length) })}
        >
          <ul className="bo-lines">
            {o.setAside.map((s) => (
              <li key={`${s.linkId}-${s.at}`}>
                <span>
                  {say('bo.own.setAside.entry', {
                    from: s.fromName ?? '',
                    link: toldWords(s, say, locale),
                  })}
                </span>
                <span className="bo-sub">
                  {say('bo.own.setAside.by', {
                    who: who(s.by),
                    date: w.date(s.at),
                    reason: s.reason ?? '',
                  })}
                </span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
      <DiscardedByClient o={o} fileId={fileId} w={w} />
    </div>
  )
}

/** The words under « Déclarés par le client » (D3 v224 states 1 to 4). */
function declarationsWords(o: Ownership, w: Words): string {
  const { say } = w
  const d = declarationsOf(o)
  // A declared link the team reported is decided there, and said so here (D3 v238 1).
  const reported = reportedDeclarations(o).length
  const there =
    reported > 0
      ? say(`bo.dr.declarations.${reported === 1 ? 'one' : 'many'}`, { n: String(reported) })
      : ''
  const words = declarationsLede(o, d, w, reported > 0)
  return there ? `${words} ${there}` : words
}

function declarationsLede(
  o: Ownership,
  d: Ownership['declarations'],
  w: Words,
  reported: boolean,
): string {
  const { say } = w
  const corrected = o.links.filter((l) => declarationOf(l) === 'corrected').length
  // A status to decide is said with its entity (D3 v232 4): « Un lien et un statut, sur … ».
  const statuses = (o.entityStatuses ?? []).filter((e) => e.undecided)
  const only = statuses.length === 1 ? statuses[0] : undefined
  if (only) {
    const name = o.nodes.find((n) => n.id === only.organisationId)?.name ?? ''
    const links = o.links.filter((l) => declarationOf(l) === 'declared')
    if (d.toDecide === 1) return say('bo.st.declarations.status', { name })
    if (d.toDecide === 2 && links.length === 1 && links[0]?.from === only.organisationId) {
      return say('bo.st.declarations.one', { name })
    }
  }
  if (d.toDecide > 0) {
    if (corrected === d.toDecide) {
      return say(`bo.own.declarations.corrected.${corrected === 1 ? 'one' : 'many'}`, {
        n: String(corrected),
      })
    }
    return say('bo.own.declarations.lede')
  }
  const parts = [say(reported ? 'bo.dr.declarations.none' : 'bo.own.declarations.none')]
  if (d.accepted > 0) {
    parts.push(
      say(`bo.own.declarations.accepted.${d.accepted === 1 ? 'one' : 'many'}`, {
        n: String(d.accepted),
      }),
    )
  }
  if (d.withClient > 0) {
    parts.push(say('bo.own.declarations.withClient', { n: String(d.withClient) }))
  }
  return parts.join(' ')
}

/**
 * « Déclarés par le client » (D3 v224), beside « Propositions »: how many links of the team's
 * wait on compliance (« 1 à décider »), on the team (« 1 chez le client »), or « Fait ». A
 * representative the team declared is not here: block 4 decides it, on its own line (D3 v228).
 */
function DeclarationsBox({ o, w }: { o: Ownership; w: Words }) {
  const { say } = w
  const d = declarationsOf(o)
  const reported = reportedDeclarations(o).length
  if (d.toDecide + d.withClient + d.accepted + reported === 0) return null
  const badge =
    d.toDecide > 0 ? (
      o.decidable ? (
        <Badge tone="warning">{say('bo.own.declarations.count', { n: String(d.toDecide) })}</Badge>
      ) : null
    ) : d.withClient > 0 ? (
      <Badge tone="info">{say('bo.own.declarations.client', { n: String(d.withClient) })}</Badge>
    ) : reported > 0 ? null : (
      <Badge tone="success">{say('bo.own.done')}</Badge>
    )
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h3 className="iv-box__title">{say('bo.own.declarations')}</h3>
        {badge}
      </div>
      <p className="bo-sub" style={{ margin: 0 }}>
        {declarationsWords(o, w)}
      </p>
    </div>
  )
}

/**
 * The box of a node chosen (D3 v210 state 5): one line per link it holds, each with its own
 * « Modifier » and « Retirer » when validated, the proposal's gestures when proposed; an entity
 * says who holds it; the subscriber has no gesture; a candidate points to block 2.
 */
function NodeBox({
  o,
  id,
  fileId,
  ended,
  who,
  mark,
  w,
}: {
  o: Ownership
  id: string
  fileId: string
  ended: boolean
  who: Who
  /** An open report on the person's card (D3 v221 state 2). */
  mark?: string
  w: Words
}) {
  const { say, locale } = w
  const node = o.nodes.find((n) => n.id === id)
  if (!node) return null
  const all = drawn(o).filter((l) => l.from === id)
  // A link the team reported is its point while compliance answers (D3 v232 2).
  const reported = all.flatMap((l) => {
    const report = openReportOn(o, l.id)
    return report ? [{ l, report }] : []
  })
  const own = all.filter((l) => !reported.some((r) => r.l.id === l.id))
  // A declared link reported before the decision: its card with the report (D3 v238 1).
  const reportedLinks = reported.filter((r) => !undecidedDeclaration(r.l))
  const reportedCards = reported.filter((r) => undecidedDeclaration(r.l))
  const heldBy = drawn(o).filter((l) => l.to === id && l.status === 'validated')
  // A legal representative's power, read only here: its gestures are block 4's (« Pouvoirs »).
  const powers = o.links.filter(
    (l) => l.from === id && l.type === 'legal_representative' && l.status === 'validated',
  )
  const name = (nodeId: string) => o.nodes.find((n) => n.id === nodeId)?.name ?? ''
  const b = o.beneficialOwners.find((x) => x.personId === id)
  // A node whose links wait on the team's declaration says so under its name (D3 v224).
  const declaration = nodeDeclaration(o, id)
  const waiting = declaration !== null && declaration !== 'accepted'
  // « Société anonyme, Bordeaux, France »: an entity's form and place (D3 v232 4).
  const names = locale === 'en' ? new Intl.DisplayNames(['en-GB'], { type: 'region' }) : null
  const country = (iso2: string) =>
    names?.of(iso2) ?? COUNTRIES.find((c) => c.iso2 === iso2)?.name ?? iso2
  const kind =
    node.kind === 'person'
      ? say('bo.own.kind.person')
      : [
          node.legalForm ?? say('bo.own.kind.entity'),
          node.place?.city ?? null,
          node.place?.country ? country(node.place.country) : null,
        ]
          .filter(Boolean)
          .join(', ')
  // An entity the client added with a status it declares: « Ajoutée par le client » (D3 v232 4).
  const addedEntity = (o.entityStatuses ?? []).some((e) => e.organisationId === id)
  const g = genderOf(node)
  const declaredControl = all.some(
    (l) => l.type === 'controls' && l.status !== 'validated' && declarationOf(l) === 'declared',
  )
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h3 className="iv-box__title">{node.name}</h3>
      </div>
      {waiting && (
        <p className="bo-sub" style={{ margin: 0 }}>
          {addedEntity
            ? say('bo.own.node.sub.added', { kind })
            : reportedCards.length > 0
              ? say('bo.dr.node.sub', { kind })
              : say(`bo.own.node.sub.${declaration}`, { kind })}
        </p>
      )}
      {(declaration === 'accepted' || declaration === null) && (
        <p className="bo-sub" style={{ margin: 0 }}>
          {b?.decision === 'candidate' ? say(`bo.lr.node.candidate.${g}`, { kind }) : kind}
        </p>
      )}
      {mark && (
        <p className="bo-stack" style={{ margin: 0 }}>
          <ReportedMark reportId={mark} w={w} />
        </p>
      )}
      {reportedCards.map(({ l, report }) => (
        <DeclaredReportPoint key={report.id} o={o} l={l} report={report} fileId={fileId} w={w} />
      ))}
      {reportedLinks.length > 0 && (
        <ul className="iv-points">
          {reportedLinks.map(({ l, report }) => (
            <LinkReportPoint
              key={report.id}
              o={o}
              l={l}
              report={report}
              fileId={fileId}
              meta={linkMeta(l, o, who, w)}
              w={w}
            />
          ))}
        </ul>
      )}
      {own.length > 0 && (
        <>
          <p className="iv-t-label">{say('bo.own.node.links')}</p>
          <ul className="bo-lines">
            {own.map((l) => {
              const state = declarationOf(l)
              if (state && state !== 'accepted') {
                return (
                  <li key={l.id}>
                    <DeclaredCard o={o} l={l} state={state} fileId={fileId} who={who} w={w} />
                  </li>
                )
              }
              if (l.status === 'proposed') {
                return (
                  <li key={l.id}>
                    <ProposalCard o={o} l={l} fileId={fileId} ended={ended} w={w} />
                  </li>
                )
              }
              const meta = linkMeta(l, o, who, w)
              return (
                <li key={l.id}>
                  <span>{linkWords(o, l, say, locale)}</span>
                  {meta && <span className="bo-sub">{meta}</span>}
                  {o.decidable && (
                    <span className="bo-row">
                      <Opens
                        href={panelHref(fileId, `modifier=${l.id}`)}
                        label={say('bo.own.edit')}
                      />
                      <Opens
                        href={panelHref(fileId, `retirer=${l.id}`)}
                        label={say('bo.own.remove')}
                        variant="tertiary"
                      />
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
          {own.map((l) => (
            <ClosedReportNote key={l.id} o={o} l={l} w={w} />
          ))}
        </>
      )}
      <EntityStatuses o={o} id={id} fileId={fileId} who={who} w={w} />
      {heldBy.length > 0 && (
        <>
          <p className="iv-t-label">{say('bo.own.held.by')}</p>
          <ul className="bo-lines">
            {heldBy.map((l) => (
              <li key={l.id}>
                <span>
                  <b>{name(l.from)}</b>
                  {say('bo.own.links.sep')}
                  {linkWords(o, l, say, locale)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {powers.length > 0 && (
        <>
          <p className="iv-t-label">{say('bo.own.node.powers')}</p>
          <ul className="bo-lines">
            {powers.map((l) => (
              <li key={l.id}>
                <span>{linkWords(o, l, say, locale)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {all.length === 0 && heldBy.length === 0 && powers.length === 0 && (
        <p className="iv-muted">{say('bo.own.node.none')}</p>
      )}
      {/* « Pas candidate dans le bloc 2 tant que son seul lien est déclaré » (D3 v224 state 1). */}
      {/* A control declared waits the same way, whatever share the person holds (v232 3). */}
      {declaration === 'declared' &&
        reportedCards.length === 0 &&
        (o.pending.some((p) => p.personId === id) || declaredControl) && (
          <p className="iv-note">
            <Icon name="info" />
            <span>
              {say(
                declaredControl
                  ? // No civility (a person the team declared): words that guess no gender.
                    `bo.ctl.notCandidate.${node?.kind === 'person' && !node.civility ? 'n' : g}`
                  : `bo.own.node.notCandidate.${g}`,
              )}
            </span>
          </p>
        )}
      {b?.decision === 'candidate' && (
        <p className="iv-note">
          <Icon name="info" />
          <a className="iv-link" href="#bo42-s2">
            {say(
              genderOf(node) === 'f' ? 'bo.own.node.candidate.see.f' : 'bo.own.node.candidate.see',
            )}
          </a>
        </p>
      )}
    </div>
  )
}

/**
 * BO-42 « 1. Détention et contrôle » (D3 v174 `BO-42-entite`, v210 `BO-42-graphe-etats`): the
 * graph `core` serves, « Ajouter une personne ou une entité », the proposals to decide, and the
 * box of the node chosen.
 */
/** The nodes block 1 draws, each with its box: « Personne » of a report opens one (D3 v221). */
export const graphPeople = (o: Ownership): Set<string> =>
  new Set(drawn(o).flatMap((l) => [l.from, l.to]))

export function OwnershipBlock({
  ownership: o,
  name,
  fileId,
  ended = false,
  who,
  marks,
  open,
  w,
}: {
  ownership: Ownership
  /** The entity's name, for the drawing's label. */
  name: string
  fileId: string
  /** The review ended (approved or rejected): what was left undecided says so (v210 state 14). */
  ended?: boolean
  who: Who
  /** The open reports on people's cards, by person (D3 v221 state 2). */
  marks?: ReadonlyMap<string, string>
  /** `?personne=`: the node whose box opens (« Personne » of a report). */
  open?: string
  w: Words
}) {
  const { say, locale } = w
  const names = locale === 'en' ? new Intl.DisplayNames(['en-GB'], { type: 'region' }) : null
  const countryName = (iso2: string) =>
    names?.of(iso2) ?? COUNTRIES.find((c) => c.iso2 === iso2)?.name ?? iso2
  const drawn_ = drawing(o, say, locale, countryName)
  // « Ajouté par vous » with the pencil, where a proposal's flag would be (D3 v210 state 2).
  // The team's flags carry their icon (D3 v224): the team's, the hourglass back with it, the check
  // once accepted.
  const ICONS = {
    declared: 'group',
    corrected: 'group',
    to_correct: 'hourglass',
    accepted: 'check-circle',
  } as const
  const STATUS_ICONS = {
    declared: 'group',
    confirmed: 'check-circle',
    incomplete: 'hourglass',
  } as const
  const nodes = drawn_.nodes.map((n) => {
    // « Déclaré, erreur signalée » on a declared link reported before the decision (D3 v238 1).
    if (declaredReportedNode(o, n.id))
      return {
        ...n,
        flag: (
          <>
            <Icon name="warning" />
            {say('bo.dr.flag')}
          </>
        ),
      }
    // « Erreur signalée » on the node while a report on its links is open (D3 v232 2).
    if (reportedNode(o, n.id))
      return { ...n, flag: <Badge tone="warning">{say('bo.pr.mark')}</Badge> }
    // « Validé malgré l'écart » once compliance validated a link the team set aside (v232 1 bis).
    if (n.state !== 'ubo' && anywayNode(o, n.id))
      return {
        ...n,
        flag: (
          <>
            <Icon name="check-circle" /> {say('bo.lr.anyway.flag')}
          </>
        ),
      }
    // A status the team declared (D3 v232 4 quater): one flag, the first listed, over the link's.
    const status = statusFlag(o, n.id)
    if (status) {
      return {
        ...n,
        flag: (
          <>
            <Icon name={STATUS_ICONS[status.kind]} />
            {say(
              status.kind === 'incomplete'
                ? 'bo.st.flag.incomplete'
                : `bo.st.flag.${status.kind}.${status.status}`,
            )}
          </>
        ),
      }
    }
    const declaration = declarationFlag(o, n.id)
    if (declaration) {
      return {
        ...n,
        flag: (
          <>
            <Icon name={ICONS[declaration]} />
            {n.flag}
          </>
        ),
      }
    }
    if (n.id === o.subject || n.state === 'ubo' || !addedOnly(o, n.id)) return n
    const first = o.links.find((l) => l.from === n.id && l.added)
    const g = genderOf(o.nodes.find((x) => x.id === n.id))
    return {
      ...n,
      flag: (
        <>
          <Icon name="edit" />{' '}
          {say(`bo.own.node.added.${g}`, { who: who(first?.added?.by ?? null) })}
        </>
      ),
    }
  })
  const boxes: Record<string, ReactNode> = {}
  for (const n of nodes) {
    boxes[n.id] = (
      <NodeBox
        o={o}
        id={n.id}
        fileId={fileId}
        ended={ended}
        who={who}
        mark={marks?.get(n.id)}
        w={w}
      />
    )
  }
  // The graph empty (v210 state 7): the subscriber alone, and where its holders are read; out of
  // review nothing is added, so nothing is said.
  const empty = drawn(o).length === 0 && o.decidable
  const add = o.decidable ? (
    <Opens href={panelHref(fileId, 'lien=ajouter')} label={say('bo.own.add')} add />
  ) : undefined
  return (
    <OwnershipView
      // A new `?personne=` opens that box: the view starts again from it.
      key={open ?? ''}
      initial={open}
      label={say('bo.own.graph.label', { name })}
      title={say('bo.own.title')}
      nodes={nodes}
      edges={drawn_.edges}
      subject={o.subject}
      add={add}
      zoomOut={say('bo.own.zoom.out')}
      zoomIn={say('bo.own.zoom.in')}
      legend={say('bo.own.legend')}
      proposedLegend={hasDeclarations(o) ? say('bo.own.legend.declared') : undefined}
      proposals={
        <>
          {empty && (
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.own.empty')}</span>
            </p>
          )}
          <ProposalsBox o={o} fileId={fileId} ended={ended} who={who} w={w} />
          <LinkReportsBox o={o} fileId={fileId} w={w} />
          <DeclarationsBox o={o} w={w} />
        </>
      }
      boxes={boxes}
      narrow={narrowWords(o, nodes, w)}
      locale={locale}
    />
  )
}

/**
 * The badge of « Propositions »: « n à valider » while proposals wait and may be decided, « Fait »
 * once all received are decided, else none.
 */
function proposalsBadge(o: Ownership, w: Words): ReactNode {
  const { say } = w
  const open = drawn(o).filter((l) => l.status === 'proposed').length
  const received = o.proposals.validated + o.proposals.corrected + o.proposals.setAside
  if (open > 0) {
    return o.decidable ? (
      <Badge tone="warning">{say('bo.own.proposals.count', { n: String(open) })}</Badge>
    ) : null
  }
  return received > 0 ? <Badge tone="success">{say('bo.own.done')}</Badge> : null
}

/**
 * The block's badge under 600 px (D3 v228 2): one waiting badge, « n à décider » for the proposals
 * and the declared links compliance decides (« n à valider » while only proposals wait, as v218);
 * « n chez le client », information, for the refused links the team corrects; both side by side if
 * need be; « Fait » only when nothing waits, here or with the client.
 */
function narrowBadge(o: Ownership, w: Words): ReactNode {
  const { say } = w
  const proposed = drawn(o).filter((l) => l.status === 'proposed').length
  // A declared link reported is counted once, as a report (D3 v238 1).
  const d = declarationsOf(o)
  const reports = openLinkReports(o).length
  const decide = o.decidable ? proposed + d.toDecide + reports : 0
  const received = o.proposals.validated + o.proposals.corrected + o.proposals.setAside + d.accepted
  if (decide === 0 && d.withClient === 0)
    return proposed === 0 && reports === 0 && received > 0 ? (
      <Badge tone="success">{say('bo.own.done')}</Badge>
    ) : null
  return (
    <span className="bo-badges">
      {decide > 0 && (
        <Badge tone="warning">
          {say(d.toDecide + reports > 0 ? 'bo.own.declarations.count' : 'bo.own.proposals.count', {
            n: String(decide),
          })}
        </Badge>
      )}
      {d.withClient > 0 && (
        <Badge tone="info">{say('bo.own.declarations.client', { n: String(d.withClient) })}</Badge>
      )}
    </span>
  )
}

/**
 * The list under 600 px's words (D3 v218 `BO-42-graphe-390`): the block's title and the badge the
 * proposals carry, the legend, « Ouvrir … » by node, and the link of a person no chain reaches.
 */
function narrowWords(o: Ownership, nodes: GraphNode[], w: Words): NarrowWords {
  const { say } = w
  return {
    title: say('bo.own.title'),
    badge: narrowBadge(o, w),
    validated: say('ui.graph.validated'),
    proposed: hasDeclarations(o) ? say('bo.own.legend.declared') : say('ui.graph.proposed'),
    ubo: say('bo.own.node.ubo'),
    reading: say('bo.own.narrow.reading'),
    loose: say('bo.own.narrow.loose'),
    open: Object.fromEntries(
      nodes
        .filter((n) => n.id !== o.subject)
        .map((n) => [n.id, say('bo.own.narrow.open', { name: n.name })]),
    ),
    declared: hasDeclarations(o) ? say('bo.own.node.declared') : undefined,
    // A declared link's line (D3 v228 2): the team's icon and where it waits, by link, so that a
    // person's read proposal beside it reads as a proposal, with its « IA » tag alone.
    states: Object.fromEntries(
      nodes.flatMap((n) => {
        const declaration = declarationFlag(o, n.id)
        if (
          declaration !== 'declared' &&
          declaration !== 'corrected' &&
          declaration !== 'to_correct'
        )
          return []
        const g = genderOf(o.nodes.find((x) => x.id === n.id))
        const pairs = new Map<string, OwnershipLink[]>()
        for (const l of drawn(o).filter((x) => x.from === n.id)) {
          const key = edgeKey(l.from, l.to)
          pairs.set(key, [...(pairs.get(key) ?? []), l])
        }
        return [...pairs].map(([key, pair]) => {
          const states = pair.map(declarationOf)
          // « Déclaré, erreur signalée » on the line too (D3 v238 `-390` 1).
          if (pair.some((l) => undecidedDeclaration(l) && openReportOn(o, l.id)))
            return [
              key,
              {
                text: (
                  <>
                    <Icon name="warning" /> {say('bo.dr.flag')}
                  </>
                ),
              },
            ]
          if (states.includes('declared') || states.includes('corrected'))
            return [
              key,
              {
                text: (
                  <>
                    <Icon name="group" /> {say('bo.own.narrow.declared')}
                  </>
                ),
              },
            ]
          if (states.includes('to_correct'))
            return [
              key,
              {
                text: (
                  <>
                    <Icon name="group" /> {say('bo.own.narrow.to_correct')}
                  </>
                ),
              },
            ]
          return [
            key,
            {
              text: say(`bo.own.node.proposed.${g}`),
              ai: pair.some((l) => l.proposedBy === 'reading' && l.status === 'proposed'),
            },
          ]
        })
      }),
    ),
    looseLink: Object.fromEntries(
      o.beneficialOwners
        .filter((b) => b.decision === 'other_means')
        .map((b) => [b.personId, say('bo.own.narrow.otherMeans')]),
    ),
  }
}

/** A decision taken back, kept in grey on its line (D3 v210 state 8). */
function cancelledWords(o: Ownership, b: BeneficialOwner, who: Who, w: Words) {
  const c = b.cancelled
  if (!c) return null
  const g = genderOf(o.nodes.find((n) => n.id === b.personId))
  const at = {
    who: who(c.decidedBy),
    date: w.date(c.decidedAt),
    by: who(c.cancelledBy),
    on: w.date(c.cancelledAt),
  }
  return c.decision === 'other_means'
    ? w.say('bo.own.cancelled.other_means', at)
    : w.say(`bo.own.cancelled.${c.decision}.${g}`, at)
}

/** A decision told in its cell (v174 « Confirmé par vous le 04/11/2026 »; v210 states 7 to 10). */
function Decision({
  o,
  b,
  fileId,
  ended,
  who,
  w,
}: {
  o: Ownership
  b: BeneficialOwner
  fileId: string
  ended: boolean
  who: Who
  w: Words
}) {
  const { say, locale } = w
  const g = genderOf(o.nodes.find((n) => n.id === b.personId))
  // « Annuler », without a reason (v210 [P] 8 and 10): the line comes back one step.
  const cancel = o.decidable ? (
    <Gesture
      fileId={fileId}
      action="cancel_beneficial_owner"
      field="personId"
      value={b.personId}
      label={say('bo.own.cancel')}
      variant="tertiary"
    />
  ) : null
  if (b.decision === 'confirmed' && !b.reopened) {
    return (
      <span className="bo-row">
        <Icon name="check-circle" />
        <span>
          {say(`bo.own.confirmed.${g}`, { who: who(b.decidedBy), date: w.date(b.decidedAt) })}
        </span>
        {cancel}
      </span>
    )
  }
  if (b.decision === 'set_aside' && !b.reopened) {
    return (
      <>
        <span className="bo-row">
          <span>
            {say(`bo.own.setAside.decided.${g}`, {
              who: who(b.decidedBy),
              date: w.date(b.decidedAt),
            })}
          </span>
          {cancel}
        </span>
        {b.reason && <span className="bo-sub">{b.reason}</span>}
      </>
    )
  }
  if (b.decision === 'other_means') {
    return (
      <span className="bo-row">
        <span>{say('bo.own.added.on', { who: who(b.decidedBy), date: w.date(b.decidedAt) })}</span>
        {cancel}
      </span>
    )
  }
  // A candidate: to decide, or re-opened by the graph (« À revoir », state 9).
  const r = b.reopened
  const was = cancelledWords(o, b, who, w)
  return (
    <>
      {r && <Badge tone="warning">{say('bo.own.review')}</Badge>}
      {o.decidable ? (
        <span className="bo-row">
          <Gesture
            fileId={fileId}
            action="confirm_beneficial_owner"
            field="personId"
            value={b.personId}
            label={say('bo.own.confirm')}
          />
          <Opens
            href={panelHref(fileId, `ecarter-candidat=${b.personId}`)}
            label={say('bo.own.setAside')}
          />
        </span>
      ) : (
        ended && <span className="bo-sub">{say('bo.own.undecided')}</span>
      )}
      {r && (
        <span className="bo-sub">
          {r.decision === 'other_means'
            ? say('bo.own.was.other_means', { who: who(r.decidedBy), date: w.date(r.decidedAt) })
            : say(`bo.own.was.${r.decision}.${g}`, {
                who: who(r.decidedBy),
                date: w.date(r.decidedAt),
                share: r.shareBp === null ? '' : percent(r.shareBp, locale),
              })}
        </span>
      )}
      {r?.changes.map((c) => (
        <span key={`${c.linkId}-${c.at}`} className="bo-sub">
          {changeWords(c, say, locale, w.date)}
        </span>
      ))}
      {!r && was && <span className="bo-sub">{was}</span>}
    </>
  )
}

/** A line's chain (v174), the representative's by default (v210 state 11), or other means (10). */
function pathCell(o: Ownership, b: BeneficialOwner, who: Who, w: Words): ReactNode {
  const { say, locale } = w
  const g = genderOf(o.nodes.find((n) => n.id === b.personId))
  // A control the team declared and compliance accepted (D3 v232 3 bis): the means and the
  // entity controlled down to the subscriber, then where it came from and its « Précisions ».
  const control = controlPathWords(o, b, say, locale)
  if (control) {
    const { link } = control
    return (
      <>
        {control.words}
        <span className="bo-sub">
          {say('bo.ctl.path.origin', { by: who(link.validatedBy), date: w.date(link.validatedAt) })}
          {link.control?.detail
            ? ` ${say('bo.ctl.path.detail', { detail: link.control.detail })}`
            : ''}
        </span>
      </>
    )
  }
  if (b.decision === 'other_means' || b.basis === 'other_means') {
    return (
      <>
        {say('bo.own.path.otherMeans')}
        {b.reason && <span className="bo-sub">{b.reason}</span>}
      </>
    )
  }
  if (b.basis === 'legal_representative') {
    const to = o.nodes.find((n) => n.id === o.subject)?.name ?? ''
    return say(`bo.own.path.rep.${g}`, { to })
  }
  const split = splitWords(o, b, say)
  return (
    <>
      {b.paths.map((p) => pathWords(o, p, say, locale)).join(' ')}
      {split && <span className="bo-sub">{split}</span>}
    </>
  )
}

/**
 * BO-42 « 2. Bénéficiaires effectifs » (D3 v174, v210 `BO-42-beneficiaires-etats`): the
 * candidates the rules compute from the validated graph, each with its chains, its share and
 * compliance's decision; the controls by other means added by hand.
 */
export function OwnersBlock({
  ownership: o,
  fileId,
  ended = false,
  who,
  marks,
  w,
}: {
  ownership: Ownership
  fileId: string
  /** The review ended (approved or rejected): what was left undecided says so (v210 state 14). */
  ended?: boolean
  who: Who
  /** The open reports on people's cards, by person (D3 v221 state 2). */
  marks?: ReadonlyMap<string, string>
  w: Words
}) {
  const { say, locale } = w
  // « n confirmés »: the owners standing, a control by other means among them.
  const confirmed = o.beneficialOwners.filter(
    (b) => (b.decision === 'confirmed' && !b.reopened) || b.decision === 'other_means',
  )
  const open = o.open.owners
  const node = (id: string) => o.nodes.find((n) => n.id === id)
  return (
    <section className="iv-box" aria-labelledby="bo42-s2">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo42-s2">
          {say('bo.own.owners.title')}
        </h2>
        {confirmed.length > 0 && (
          <span className="iv-muted bo-right">
            {say(`bo.own.owners.confirmed.${confirmed.length === 1 ? 'one' : 'many'}`, {
              n: String(confirmed.length),
            })}
          </span>
        )}
        {/* Out of review, « Fait » only when no candidate was left undecided (v210 state 14). */}
        {o.beneficialOwners.length > 0 &&
          (o.decidable || !o.beneficialOwners.some((b) => b.decision === 'candidate')) && (
            <Badge tone={open > 0 ? 'warning' : 'success'}>
              {open > 0 ? say('bo.own.owners.open', { n: String(open) }) : say('bo.own.done')}
            </Badge>
          )}
      </div>
      <Region cls="iv-datatable-wrap" by="bo42-be">
        <table className="iv-datatable">
          <caption id="bo42-be">
            {say('bo.own.owners.caption')}
            <small>{say('bo.own.owners.caption.sub')}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: '20%' }}>
                {say('bo.own.col.person')}
              </th>
              <th scope="col">{say('bo.own.col.path')}</th>
              <th scope="col" className="iv-nowrap">
                {say('bo.own.col.share')}
              </th>
              <th scope="col" style={{ width: '30%' }}>
                {say('bo.own.col.decision')}
              </th>
            </tr>
          </thead>
          <tbody>
            {o.beneficialOwners.length === 0 && (
              <tr>
                <td colSpan={4}>
                  <b>{say('bo.own.owners.empty.title')}</b>
                  <span className="bo-sub">{say('bo.own.owners.empty')}</span>
                </td>
              </tr>
            )}
            {o.beneficialOwners.map((b) => {
              const g = genderOf(node(b.personId))
              const parts = shareParts(b, say, locale)
              return (
                <tr key={b.personId}>
                  <td>
                    <b>{b.name}</b>
                    {b.legalRepresentative && (
                      <span className="bo-sub">{say(`bo.own.rep.${g}`)}</span>
                    )}
                    <ReportedMark reportId={marks?.get(b.personId)} w={w} />
                  </td>
                  <td>{pathCell(o, b, who, w)}</td>
                  <td className="iv-nowrap">
                    {parts.map((p, i) => (
                      <span
                        key={p.text}
                        style={i > 0 || parts.length > 1 ? { display: 'block' } : undefined}
                      >
                        {p.over ? <b>{p.text}</b> : p.text}
                      </span>
                    ))}
                  </td>
                  <td>
                    <Decision o={o} b={b} fileId={fileId} ended={ended} who={who} w={w} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Region>
      {/* What is still to do, and how (v174): nothing out of review (v210 state 14). */}
      {o.decidable && (
        <>
          <p className="iv-note" style={{ marginTop: 12 }}>
            <Icon name="info" />
            <span>
              {[
                // « Son lien est proposé, à valider »: a proposal's only; a link the team declared
                // says why in block 1 (D3 v224), one back with it has nothing to validate.
                ...o.pending
                  .filter((p) =>
                    drawn(o).some((l) => l.from === p.personId && l.status === 'proposed'),
                  )
                  .map((p) =>
                    say(`bo.own.pending.${genderOf(node(p.personId))}`, { name: p.name ?? '' }),
                  ),
                say('bo.own.manual'),
              ].join(' ')}
            </span>
          </p>
          <div className="iv-box__foot">
            <Opens
              href={panelHref(fileId, 'autres-moyens=1')}
              label={say('bo.own.otherMeans.add')}
              add
            />
          </div>
        </>
      )}
    </section>
  )
}
