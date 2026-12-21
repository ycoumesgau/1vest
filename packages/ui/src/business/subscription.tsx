'use client'

import {
  type ElementType,
  Fragment,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { Button, ButtonLink, IconButton, TextButton } from '../app/actions'
import { type Column, DataTable } from '../app/content'
import { DocumentOpener } from '../app/docpanel'
import { Avatar, Badge, type BadgeTone, StatusBanner } from '../app/feedback'
import { Check, OtpField } from '../app/inputs'
import { type DictationSettle, TextArea } from '../app/textarea'
import {
  cx,
  fill,
  formatAmount,
  formatNumber,
  formatPercent,
  Icon,
  pluralForm,
  tx,
  vars,
  type WithLocale,
} from '../core'
import { concentration, rateDecimals, rollValue, roundCents } from '../helpers'
import type { IconName } from '../icons'
import { useModal, useModalLayer } from '../layer'
import { IllustrationSlot } from './brand'
import { type FundAssetClass, FundMedia } from './identity'

// ---------- RiskIndicator ----------

/**
 * RiskIndicator: the PRIIPs risk indicator, 1 to 7. Full (the scale, its ends, the note) on a
 * fund page; `compact` (seven bars and « 6 sur 7 ») in a card or a table.
 */
export function RiskIndicator({
  level,
  compact,
  noHorizon,
  locale,
}: {
  /** 1 to 7; `null` when the level is not published (the sentence alone, no scale). */
  level: number | null
  compact?: boolean
  /**
   * The note without its holding period, for a fund closed to subscription, which shows none
   * (D2 v138, PAR-41-ferme).
   */
  noHorizon?: boolean
} & WithLocale) {
  if (level === null)
    return (
      <p className={cx('iv-risk', compact && 'iv-risk--compact', 'iv-risk--unknown')}>
        {tx('ui.risk.unknown', locale)}
      </p>
    )
  const scale = [1, 2, 3, 4, 5, 6, 7]
  const label = fill(tx('ui.risk.of', locale), { n: level })
  if (compact) {
    return (
      <span className="iv-risk iv-risk--compact">
        <span className="iv-risk__bars" aria-hidden="true">
          {scale.map((n) => (
            <i key={n} className={n <= level ? 'is-on' : undefined} />
          ))}
        </span>
        {label}
      </span>
    )
  }
  return (
    <div className="iv-risk">
      <p className="iv-risk__label">{fill(tx('ui.risk.label', locale), { n: level })}</p>
      <ol className="iv-risk__scale" aria-hidden="true">
        {scale.map((n) => (
          <li key={n} aria-current={n === level ? 'true' : undefined}>
            {n}
          </li>
        ))}
      </ol>
      <div className="iv-risk__ends" aria-hidden="true">
        <span>{tx('ui.risk.lowest', locale)}</span>
        <span>{tx('ui.risk.highest', locale)}</span>
      </div>
      <p className="iv-risk__note">
        {tx(noHorizon ? 'ui.risk.note.loss' : 'ui.risk.note', locale)}
      </p>
    </div>
  )
}

// ---------- FundCard, KeyFacts, FeeTable ----------

/**
 * FundCard: a fund in a catalogue. Its class, its state badge, its name (the link), three
 * facts, and the foot (the date of value or why it cannot be subscribed, one action).
 */
export function FundCard({
  name,
  href,
  linkAs: As = 'a',
  assetClass,
  status,
  description,
  facts,
  asOf,
  why,
  whyIcon = 'lock',
  action,
  family,
  locale,
}: {
  name: string
  href: string
  linkAs?: ElementType
  /** « Private Equity · FCPR evergreen ». */
  assetClass: string
  /** The fund's asset class (D0 v147): the picture on top, its rule and pill in the family's colour. */
  family?: FundAssetClass
  status: { tone: BadgeTone; label: string }
  /** Left out when the fund has no sentence of its own. */
  description?: ReactNode
  facts: { label: string; value: ReactNode }[]
  /** « Valeur liquidative au 13/11/2026 : 158,51 € ». */
  asOf?: ReactNode
  /** Why the person cannot subscribe (a lock icon goes with it). */
  why?: ReactNode
  /** « person » when the reason is an adviser (D1 `Catalogue`: « uniquement avec un conseiller »). */
  whyIcon?: IconName
  action?: ReactNode
} & WithLocale) {
  return (
    <article className={cx('iv-fund', 'iv-fund--link', family && 'iv-fund--media')}>
      {family && <FundMedia assetClass={family} name={name} locale={locale} />}
      <div className="iv-fund__top">
        <span className="iv-fund__class">{assetClass}</span>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <h3 className="iv-fund__name">
        <As href={href}>{name}</As>
      </h3>
      {description && <p className="iv-fund__desc">{description}</p>}
      {facts.length > 0 && (
        <dl className="iv-fund__facts">
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="iv-fund__foot">
        {why ? (
          <p className="iv-fund__why">
            <Icon name={whyIcon} />
            <span>{why}</span>
          </p>
        ) : (
          asOf && <span className="iv-fund__asof">{asOf}</span>
        )}
        {action}
      </div>
    </article>
  )
}

/**
 * KeyFacts: the key facts of a fund (value, minimum, fees, centralisation, ISIN…), each with an
 * optional small line (its date, its share class, « valeur d'exemple »).
 */
export function KeyFacts({
  facts,
  rows,
}: {
  /** A label may hold a marked term (TermHelp): it then names its row by `id`. */
  facts: { label: ReactNode; id?: string; value: ReactNode; sub?: ReactNode }[]
  /** As rows, label left and value right (D0 v14): two columns, one under 600 px. */
  rows?: boolean
}) {
  return (
    <dl className={cx('iv-facts', rows && 'iv-facts--rows')}>
      {facts.map((fact, index) => (
        <div key={fact.id ?? (typeof fact.label === 'string' ? fact.label : index)}>
          <dt>{fact.label}</dt>
          <dd>
            {fact.value}
            {fact.sub && <small>{fact.sub}</small>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export type Fee = {
  name: string
  rate: string
  base: string
  /** With `parts`: the rate of each share class, in the order of `parts`. */
  rates?: string[]
}

/** FeeTable: the fees of a share class, stacked under 600 px, with the note to the KID. */
export function FeeTable({
  id,
  caption,
  note,
  fees,
  footnote,
  parts,
  locale,
}: {
  id: string
  caption: ReactNode
  note?: ReactNode
  fees: Fee[]
  /** « Le détail des coûts figure dans le document d'informations clés. » */
  footnote?: ReactNode
  /** Several share classes side by side, when the adviser compares: one rate column each. */
  parts?: string[]
} & WithLocale) {
  // Share classes compared (D0 v14): one column per class, the base under the fee's name.
  const columns: Column<Fee>[] = parts
    ? [
        {
          key: 'name',
          header: tx('ui.fees.name', locale),
          cell: (fee) => (
            <>
              {fee.name}
              <small>{fee.base}</small>
            </>
          ),
        },
        ...parts.map((part, i) => ({
          key: `rate-${i}`,
          header: part,
          cell: (fee: Fee) => fee.rates?.[i] ?? fee.rate,
          numeric: true,
        })),
      ]
    : [
        { key: 'name', header: tx('ui.fees.name', locale), cell: (fee) => fee.name },
        { key: 'rate', header: tx('ui.fees.rate', locale), cell: (fee) => fee.rate, numeric: true },
        { key: 'base', header: tx('ui.fees.base', locale), cell: (fee) => fee.base },
      ]
  return (
    <div className="iv-fees">
      <DataTable
        id={id}
        caption={caption}
        note={note}
        columns={columns}
        rows={fees}
        rowKey={(fee) => fee.name}
        stack
        className={parts ? 'iv-fees--compare' : undefined}
      />
      {footnote && <p className="iv-fees__note">{footnote}</p>}
    </div>
  )
}

// ---------- OwnerBadge, StatusTimeline ----------

/**
 * OwnerBadge: who the next action is expected from, named for the reader's audience. `me`
 * (« À vous d'agir ») is the strong one; `none` when nothing is expected.
 */
export function OwnerBadge({
  owner,
  label,
  icon,
  locale,
}: {
  owner: 'me' | 'other' | 'none'
  /** « Votre conseiller », « 1vest », « Conformité »; for `me`, what is awaited (« À vous de lire »). */
  label?: string
  icon?: IconName
} & WithLocale) {
  const text =
    owner === 'me'
      ? (label ?? tx('ui.owner.me', locale))
      : owner === 'none'
        ? tx('ui.owner.none', locale)
        : (label ?? '')
  return (
    <span
      className={cx(
        'iv-owner',
        owner === 'me' && 'iv-owner--me',
        owner === 'none' && 'iv-owner--none',
      )}
    >
      {owner !== 'none' && <Icon name={icon ?? 'person'} />}
      <span className="iv-sr">{tx('ui.owner.sr', locale)}</span>
      {text}
    </span>
  )
}

export type TimelineStep = {
  label: string
  /** The label as drawn when a word of it is marked (a lexicon's term); `label` stays its text. */
  shown?: ReactNode
  state: 'done' | 'current' | 'todo' | 'refused'
  meta?: ReactNode
  /**
   * Under the current or refused step: an OwnerBadge or an action, never both on one line (D0 v56:
   * a state never sits beside a button).
   */
  extra?: ReactNode
  /** Tells apart two steps with the same label, such as two history lines; else the label. */
  id?: string
  /**
   * The current step cannot go on (D1 suite v18 `DossierRefuseAppels`): drawn as current, said
   * « Bloqué : » to a screen reader.
   */
  blocked?: boolean
}

const tlPrefix = {
  done: 'ui.timeline.done',
  current: 'ui.timeline.current',
  todo: 'ui.timeline.todo',
  refused: 'ui.timeline.refused',
} as const

const tlIcon: Partial<Record<TimelineStep['state'], IconName>> = { done: 'check', refused: 'close' }

/**
 * StatusTimeline: the steps of a subscription as one audience reads them (labels from
 * `status.<audience>.*`), each state said in words for screen readers.
 */
export function StatusTimeline({
  title,
  steps,
  flat,
  locale,
}: {
  title?: ReactNode
  steps: TimelineStep[]
  /** The list alone, out of its box, under a heading of the page (D1 `Confirmation`). */
  flat?: boolean
} & WithLocale) {
  const list = (
    <ol className="iv-timeline">
      {steps.map((step) => {
        const icon = tlIcon[step.state]
        return (
          <li
            key={step.id ?? step.label}
            className={`iv-tl iv-tl--${step.state}`}
            aria-current={step.state === 'current' ? 'step' : undefined}
          >
            <span className="iv-tl__dot">{icon && <Icon name={icon} />}</span>
            <div className="iv-tl__body">
              <span className="iv-tl__label">
                <span className="iv-sr">
                  {tx(
                    step.blocked && step.state === 'current'
                      ? 'ui.timeline.blocked'
                      : tlPrefix[step.state],
                    locale,
                  )}
                </span>
                {step.shown ?? step.label}
              </span>
              {step.meta && <span className="iv-tl__meta">{step.meta}</span>}
              {step.extra && <div className="iv-tl__extra">{step.extra}</div>}
            </div>
          </li>
        )
      })}
    </ol>
  )
  if (flat) return list
  return (
    <div className="iv-box">
      {title && (
        <div className="iv-box__head">
          <h3 className="iv-box__title">{title}</h3>
        </div>
      )}
      {list}
    </div>
  )
}

/** StatusLine: the condensed timeline of a list row: the status, its owner, the dots. */
export function StatusLine({
  label,
  owner,
  steps,
  current,
}: {
  label: string
  owner: ReactNode
  /** The number of steps. */
  steps: number
  /** Index of the current step, from 0; `steps` when all are done. */
  current: number
}) {
  return (
    <div className="iv-statusline">
      <div className="iv-statusline__row">
        <span>{label}</span>
        {owner}
      </div>
      <ol className="iv-timeline iv-timeline--inline" aria-hidden="true">
        {Array.from({ length: steps }, (_, i) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: dots are positions
            key={i}
            className={cx(
              'iv-tl',
              i < current ? 'iv-tl--done' : i === current ? 'iv-tl--current' : 'iv-tl--todo',
            )}
          >
            <span className="iv-tl__dot" />
          </li>
        ))}
      </ol>
    </div>
  )
}

// ---------- RequirementItem ----------

export type RequirementState =
  | 'accepted'
  | 'refused'
  | 'todo'
  | 'received'
  | 'checking'
  | 'expired'
  | 'waived'
  /** INV-61 « Dispense demandée »: the team asked 1vest to waive it (D1 (suite) v20). */
  | 'waiver_requested'

const reqTone: Record<RequirementState, BadgeTone> = {
  accepted: 'success',
  refused: 'error',
  todo: 'warning',
  received: 'info',
  checking: 'info',
  expired: 'warning',
  waived: 'neutral',
  waiver_requested: 'plain',
}

/** A list of RequirementItem. */
export function Requirements({ children }: { children: ReactNode }) {
  return <ul className="iv-reqs">{children}</ul>
}

/**
 * FileHead (D0 v23, the file of an entity, INV-61): opens the file with its title, its state
 * Badge and a filter (« Tout, À moi », a SegmentedControl), the bar of what is done, then what
 * remains, counted by kind.
 */
export function FileHead({
  title,
  state,
  filter,
  done,
  total,
  remains,
  note,
  rest,
  locale,
}: {
  title: ReactNode
  state?: ReactNode
  filter?: ReactNode
  done: number
  total: number
  /** A sentence after the count: the entity's kind (« Holding patrimoniale ou familiale. », INV-61). */
  note?: ReactNode
  /** The words after the count where every piece is also accepted (« sont fournies et acceptées. »). */
  rest?: string
  /** What remains before the whole file is sent: « 3 pièces à fournir ». */
  remains: { icon: IconName; count: number; text: ReactNode }[]
} & WithLocale) {
  const share = total > 0 ? Math.round((done / total) * 1000) / 10 : 0
  const form = pluralForm(done, locale)
  return (
    <header className="iv-filehead">
      <div className="iv-filehead__top">
        <h2 className="iv-filehead__title">{title}</h2>
        {state}
        {filter}
      </div>
      <div className="iv-filehead__progress">
        <div
          className="iv-progress"
          role="progressbar"
          aria-label={tx('ui.filehead.progress', locale)}
          aria-valuenow={done}
          aria-valuemin={0}
          aria-valuemax={total}
        >
          <span style={{ width: `${share}%` }} />
        </div>
        <span>
          <b>
            {fill(tx(`ui.filehead.done.${form}`, locale), {
              done: String(done),
              total: String(total),
            })}
          </b>{' '}
          {rest ?? tx(`ui.filehead.done.rest.${form}`, locale)}
          {note && <> {note}</>}
        </span>
      </div>
      {remains.length > 0 && (
        <ul className="iv-filehead__blocks" aria-label={tx('ui.filehead.remains', locale)}>
          {remains.map((item, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list, never reordered
            <li key={i}>
              <Icon name={item.icon} />
              <span>
                <b>{item.count}</b> {item.text}
              </span>
            </li>
          ))}
        </ul>
      )}
    </header>
  )
}

/**
 * ReqSection (D0 v23): one part of an entity's file, its title, its count, then « Envoyer pour
 * revue » or the Badge « En cours de revue » (`action`), above its list of requirements.
 */
export function ReqSection({
  title,
  count,
  action,
  children,
}: {
  title: ReactNode
  /** « 1 pièce sur 3 fournie », « 3 pièces. Envoyée le 26/11/2026 ». */
  count: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  const id = useId()
  return (
    <section className="iv-reqsection" aria-labelledby={id}>
      <div className="iv-reqsection__head">
        <h3 className="iv-reqsection__title" id={id}>
          {title}
        </h3>
        <span className="iv-reqsection__count">{count}</span>
        {action}
      </div>
      <Requirements>{children}</Requirements>
    </section>
  )
}

/**
 * RequirementItem: a document or a piece of information the file needs, in one of seven
 * states, with who it is asked of, its date, the reason of a refusal and one action. The state's
 * Badge opens the line under the title, at the same place on every line, and `__side` holds the
 * button alone (D0 v56): a status beside « Remplacer » reads as a second button. No « · » between
 * the Badge and the text; it only parts two pieces of text (« Paul Estève · Reçu le 24/11/2026 »).
 */
export function RequirementItem({
  icon = 'document',
  title,
  meta,
  state,
  reason,
  action,
  assignee,
  detail,
  stateLabel,
  id,
  below,
  locale,
}: {
  icon?: IconName
  title: ReactNode
  /** The line's anchor (`piece-{id}`, D1 (suite) v29 point 1): a link may lead to the piece. */
  id?: string
  /**
   * What opens under the line, across its width (D1 (suite) v29 point 1): the drop zone its
   * « Fournir » opens, the file being sent; after the reason of a refusal, which stays readable.
   */
  below?: ReactNode
  /** « Demandé à vous, avant le 02/12/2026 ». */
  meta: ReactNode
  /**
   * A second line under `meta`: why the piece is asked (« Pour établir qui détient l'entité. »,
   * D1 v269 `DossierEntite`, #721 point 28.12); a list draws one line each (a waiver asked: its
   * reason, then who decides, D1 (suite) v20).
   */
  detail?: ReactNode | ReactNode[]
  /** The Badge's words where a screen names the state its own way (« Non applicable », INV-61). */
  stateLabel?: string
  /**
   * In a team, the person the requirement is given to: after the state, before `meta`. An object
   * when the line names them otherwise than the Avatar does (« Vous », « Hugues Montclar,
   * président », INV-61).
   */
  assignee?: string | { name: string; label: ReactNode }
  state: RequirementState
  /** The reason of a refusal: a short bold title and the explanation. */
  reason?: { title: ReactNode; text: ReactNode }
  action?: ReactNode
} & WithLocale) {
  return (
    <li id={id}>
      <div className={cx('iv-req', state === 'waived' && 'iv-req--waived')}>
        <span className="iv-req__icon">
          <Icon name={icon} />
        </span>
        <div>
          <span className="iv-req__title">{title}</span>
          <span className="iv-req__meta">
            <Badge tone={reqTone[state]}>{stateLabel ?? tx(`ui.req.${state}`, locale)}</Badge>
            <span>
              {assignee && (
                <>
                  <span className="iv-req__who">
                    <Avatar
                      name={typeof assignee === 'string' ? assignee : assignee.name}
                      size="sm"
                      decorative
                    />
                    {typeof assignee === 'string' ? assignee : assignee.label}
                  </span>
                  {' · '}
                </>
              )}
              {meta}
            </span>
          </span>
          {(Array.isArray(detail) ? detail : detail ? [detail] : []).map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of lines, never reordered
            <span key={i} className="iv-req__meta">
              {line}
            </span>
          ))}
        </div>
        {action && <div className="iv-req__side">{action}</div>}
        {reason && (
          <p className="iv-req__reason">
            <Icon name="error" />
            <span>
              <b>{reason.title}</b> {reason.text}
            </span>
          </p>
        )}
        {below && <div className="iv-req__below">{below}</div>}
      </div>
    </li>
  )
}

// ---------- RequestThread ----------

export type ThreadMessage = {
  id: string
  who: string
  /** « 21/11/2026 à 09:14 ». */
  time: string
  /** ISO date of the message, for `<time dateTime>`. */
  dateTime?: string
  mine?: boolean
  /** The avatar's letters when the name gives the wrong ones (1vest's « 1V », D1). */
  initials?: string
  body: ReactNode
  /** The pieces received with the message. */
  attachments?: ThreadPiece[]
}

/**
 * A received piece. The back office decides on each one (D0 v14): `review` puts « Accepter » and
 * « Refuser », of the same weight, beside it; once decided, `verdict` says what and when.
 */
export type ThreadPiece = {
  name: string
  href: string
  review?: {
    onAccept: () => void
    /** « Refuser » as a button; or, with `refuseHref`, a link to the screen's refusal panel. */
    onRefuse?: () => void
    refuseHref?: string
  }
  /** « 25/11/2026 à 09:02 »; a refusal gives its reason (« illisible »). */
  verdict?: { refused?: boolean; reason?: string; time: string }
  /**
   * Waiting on someone else's decision, for a viewer who cannot decide it (D3 v123): « À décider
   * par la conformité », then who decides it and where.
   */
  wait?: { label: string; detail?: string }
  /** Where the piece came from, fixed by the system (« Reçu par e-mail et saisi par 1vest, le … »). */
  origin?: string
}

/**
 * The pieces of a message (`iv-pieces`, D0 v14, D3 v121): each one's link, then its verdict, or
 * « Accepter » and « Refuser » while it waits. RequestThread draws them; a screen that draws a
 * thread's messages itself (BO-21, a folded request) uses them alone.
 */
export function ThreadPieces({
  pieces,
  linkAs,
  locale,
}: {
  pieces: ThreadPiece[]
  /** The screen's link for « Refuser » given as `refuseHref` (Next's Link that keeps the scroll). */
  linkAs?: ElementType
} & WithLocale) {
  const opener = useContext(DocumentOpener)
  // « Accepter » pressed: it waits for the answer, and a second press sends nothing.
  const [accepting, setAccepting] = useState<string>()
  // New pieces from the screen (its answer came back, said or failed): « Accepter » is free again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `pieces` is the trigger, not read.
  useEffect(() => setAccepting(undefined), [pieces])
  return (
    <ul className="iv-pieces" aria-label={tx('ui.piece.list', locale)}>
      {pieces.map((piece) => (
        <li key={piece.href} className="iv-piece">
          <a
            className="iv-attach"
            href={piece.href}
            aria-haspopup={opener?.has(piece.href) ? 'dialog' : undefined}
            onClick={(event) => {
              // A piece the viewer holds opens there (D2 v213); its address saves the file.
              if (!opener?.has(piece.href) || event.ctrlKey || event.metaKey || event.shiftKey)
                return
              event.preventDefault()
              opener.open(piece.href)
            }}
          >
            <Icon name="attach" size="sm" />
            <span>{piece.name}</span>
          </a>
          {piece.origin && <span className="iv-t-caption iv-muted">{piece.origin}</span>}
          {piece.verdict ? (
            <p
              className={cx(
                'iv-piece__verdict',
                piece.verdict.refused && 'iv-piece__verdict--refused',
              )}
            >
              <Icon name={piece.verdict.refused ? 'cancel' : 'check-circle'} />
              <span>
                {piece.verdict.refused
                  ? piece.verdict.reason
                    ? fill(tx('ui.piece.refused.why', locale), { reason: piece.verdict.reason })
                    : tx('ui.piece.refused', locale)
                  : tx('ui.piece.accepted', locale)}{' '}
                <small>{fill(tx('ui.piece.when', locale), { time: piece.verdict.time })}</small>
              </span>
            </p>
          ) : piece.wait ? (
            <p className="iv-piece__verdict iv-piece__verdict--wait">
              <Icon name="clock" />
              <span>
                {piece.wait.label}
                {piece.wait.detail && <small> {piece.wait.detail}</small>}
              </span>
            </p>
          ) : (
            piece.review && (
              <div className="iv-piece__actions">
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={fill(tx('ui.piece.accept.name', locale), { name: piece.name })}
                  busy={accepting === piece.href}
                  onClick={() => {
                    setAccepting(piece.href)
                    piece.review?.onAccept()
                  }}
                >
                  {tx('ui.piece.accept', locale)}
                </Button>
                {piece.review.refuseHref ? (
                  <ButtonLink
                    as={linkAs}
                    href={piece.review.refuseHref}
                    variant="secondary"
                    size="sm"
                    aria-label={fill(tx('ui.piece.refuse.name', locale), { name: piece.name })}
                  >
                    {tx('ui.piece.refuse', locale)}
                  </ButtonLink>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={fill(tx('ui.piece.refuse.name', locale), { name: piece.name })}
                    onClick={piece.review.onRefuse}
                  >
                    {tx('ui.piece.refuse', locale)}
                  </Button>
                )}
              </div>
            )
          )}
        </li>
      ))}
    </ul>
  )
}

/**
 * RequestThread: a request about one element and its messages, with the reply box, a TextArea
 * with dictation (D0 v81: « réponse à une demande »): one line that grows, its microphone at the
 * line's end (D0 v84). Enter goes to the line; « Envoyer » or Ctrl+Enter (⌘+Enter) sends; a
 * dictation never sends. Sent while dictating, the dictation stops and the send waits for its last
 * words, 3 s at most, « Envoyer » busy; the message goes with them, or past 3 s without them (D0
 * v90). `onReply` is given the text sent. A request closed while the send waits sends nothing, and says so on a status line (D0 v92). Nothing confidential leaves by e-mail: the thread lives
 * in the space.
 */
export function RequestThread({
  id,
  title,
  meta,
  status,
  messages,
  reply,
  onReply,
  onAttach,
  replyLabel,
  replyHelp,
  sendLabel,
  busy: replying,
  closed,
  children,
  linkAs,
  locale,
}: {
  id: string
  title: ReactNode
  /** « Demandé à vous par 1vest, le 21/11/2026. Réponse attendue avant le 05/12/2026. » */
  meta: ReactNode
  status?: { tone: BadgeTone; label: string }
  messages: ThreadMessage[]
  reply?: { value: string; onChange: (value: string) => void }
  /** Given the text sent, with the dictation's last words (D0 v90). */
  onReply?: (text: string) => void
  onAttach?: () => void
  /** « Votre réponse ». */
  replyLabel?: string
  /** A closed or expired request: this line (« Demande close le 28/11/2026 ») replaces the reply. */
  closed?: ReactNode
  /** Under the reply: what sending it does (D2 v116, PAR-32 state 5). */
  replyHelp?: ReactNode
  /** The send button's name, « Envoyer à Léonie Barthès » (D2 v116); « Envoyer » by default. */
  sendLabel?: string
  /** A reply sent and not yet answered: the send button waits, and a second press sends nothing. */
  busy?: boolean
  /**
   * What the reader may do besides replying, after the messages (D2 v116, PAR-32 state 5:
   * « Modifier le montant ou les frais »; PAR-33 state 8: « Répondre ou modifier »). With it,
   * the actions and the reply sit in the thread's foot, under a rule.
   */
  children?: ReactNode
  /** The screen's link, for a piece's « Refuser » given as a link. */
  linkAs?: ElementType
} & WithLocale) {
  const settle = useRef<DictationSettle | null>(null)
  const [sending, setSending] = useState(false)
  // Said once a send that waited finds the request closed (D0 v92).
  const [said, setSaid] = useState('')
  // The screen's handler of the latest render, and a send under way: a second press waits.
  const sent = useRef(onReply)
  sent.current = onReply
  const busy = useRef(false)
  const waiting = Boolean(replying)
  // The reply still there: a request closed, or the thread gone, while the send waits sends nothing.
  const open = useRef(false)
  open.current = Boolean(reply && !closed)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const send = () => {
    if (!sent.current || busy.current || waiting || !reply) return
    const text = settle.current ? settle.current() : reply.value
    if (typeof text === 'string') return sent.current(text)
    busy.current = true
    setSending(true)
    void text.then((done) => {
      busy.current = false
      setSending(false)
      if (open.current && mounted.current) sent.current?.(done)
      else if (mounted.current) setSaid(tx('ui.thread.closedWhileSending', locale))
    })
  }
  const composer =
    reply && !closed ? (
      <div className="iv-composer">
        <TextArea
          label={replyLabel ?? tx('ui.thread.reply', locale)}
          rows={1}
          grow
          placeholder={tx('ui.thread.placeholder', locale)}
          value={reply.value}
          onChange={reply.onChange}
          settle={settle}
          onKeyDown={(event) => {
            // Enter goes to the line; Ctrl+Enter (⌘+Enter on a Mac) sends (D0 v84).
            if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || !onReply) return
            event.preventDefault()
            send()
          }}
          locale={locale}
        />
        {onAttach && (
          <IconButton icon="attach" label={tx('ui.thread.attach', locale)} onClick={onAttach} />
        )}
        <IconButton
          icon="send"
          variant="filled"
          label={sendLabel ?? tx('ui.thread.send', locale)}
          aria-busy={sending || waiting || undefined}
          aria-disabled={sending || waiting || undefined}
          onClick={onReply && send}
        />
      </div>
    ) : null
  return (
    <section className="iv-thread" aria-labelledby={id}>
      <div className="iv-thread__head">
        <div>
          <h3 className="iv-thread__title" id={id}>
            {title}
          </h3>
          <span className="iv-thread__meta">{meta}</span>
        </div>
        {status && <Badge tone={status.tone}>{status.label}</Badge>}
      </div>
      <ol className="iv-msgs">
        {messages.map((message) => (
          <li key={message.id} className={cx('iv-msg', message.mine && 'iv-msg--mine')}>
            {!message.mine && (
              <Avatar name={message.who} initials={message.initials} size="sm" decorative />
            )}
            <span className="iv-msg__who">
              {message.who} <time dateTime={message.dateTime}>{message.time}</time>
            </span>
            <div className="iv-msg__body">
              {message.body}
              {message.attachments && message.attachments.length > 0 && (
                <ThreadPieces pieces={message.attachments} linkAs={linkAs} locale={locale} />
              )}
            </div>
          </li>
        ))}
      </ol>
      {closed && <p className="iv-thread__closed">{closed}</p>}
      <p className="iv-sr" role="status">
        {said}
      </p>
      {children || replyHelp ? (
        <div className="iv-thread__foot">
          {children}
          {composer}
          {composer && replyHelp && <p className="iv-t-footnote iv-muted">{replyHelp}</p>}
        </div>
      ) : (
        composer
      )}
    </section>
  )
}

// ---------- SignatureBlock ----------

export type Signer = {
  name: string
  /** « Président. Signé le 24/11/2026 à 16:02 ». */
  meta: ReactNode
  status: { tone: BadgeTone; label: string }
}

export type SignRead = {
  /** DocumentRows with `toRead`, in the order of reading. */
  rows: ReactNode
  left: number
  total: number
  /** Opens the first document left to read: what the locked gesture does. */
  onFirst: () => void
}
/** The phone's biometrics: the iPhone's Face ID, or Android's « empreinte ou visage » (owner, 2026-12-01). */
export type Biometric = 'faceid' | 'android'

const SIGNSHEET = {
  faceid: {
    // D0 v103: « Face ID » with a non-breaking space.
    face: 'ui.signsheet.sign',
    retry: 'ui.signsheet.again',
    failed: 'ui.signsheet.unrecognised',
    waiting: 'ui.signsheet.waiting',
  },
  android: {
    face: 'ui.signsheet.face.android',
    retry: 'ui.signsheet.retry.android',
    failed: 'ui.signsheet.failed.android',
    waiting: 'ui.signsheet.waiting.android',
  },
} as const

/**
 * The signing gesture before the code (D0 v38): `email` asks for the code (the web), `faceid`
 * opens the phone's confirmation sheet, with `onFallback` « Recevoir un code par e-mail ».
 * Not drawn once `code` is there, unless a document is left to read again.
 */
export type SignRequest = {
  channel?: 'email' | 'faceid'
  onRequest: () => void
  /** Under the freed gesture: « Nous l'envoyons à c•••••@exemple.fr. Il est valable 10 minutes. » */
  hint?: ReactNode
  busy?: boolean
  onFallback?: () => void
  /** `faceid`: the phone's sheet is open; the gesture carries `aria-expanded` (D0 v103). */
  expanded?: boolean
  /** The gesture's words where the screen names it (D1 (suite) v64 3 a « Recevoir le code »). */
  label?: ReactNode
  /**
   * A box still to tick (D1 (suite) v64 3 a): the gesture held, described by this reason said
   * under it (« Lisez d'abord les deux documents. », then « Cochez d'abord la case. »), and a
   * click sends nothing.
   */
  held?: ReactNode
}

/**
 * SignatureBlock: what is signed (the summary), R7 visible before signing, then the code
 * received by e-mail and « Signer »; several signers with the rule; or the stamp once signed.
 * The demo's signature is simple: not a qualified e-signature.
 *
 * Read before signing (D0 v38): with `read`, the block is in two numbered steps. « 1. Lisez les
 * documents »: the rows to read (DocumentRows with `toRead`, the form last), kept in the block
 * after the reading and while the code is typed. « 2. Signez »: the count, a `status`
 * (« Encore 2 documents à lire », then « Les 3 documents sont lus », and step 1 takes its check),
 * then the gesture, `request`: « Recevoir le code par e-mail » on the web, « Signer avec Face ID »
 * in the app (`biometric="android"`: « Signer avec l’empreinte ou le visage »). While a document is left, the gesture is `.is-locked`, `aria-disabled`, described
 * by the count, never mute: a click opens the first document left (`read.onFirst`). Freed, it
 * carries `.is-unlocked` once. The code is sent on that click, never at the end of the reading,
 * so its ten minutes start when the person is ready; then `code` and « Signer » take its place.
 * While a document is left, neither the code nor « Signer » is drawn, even if the page passes
 * them. Back from the last document, the page gives the focus to the freed gesture
 * (`.iv-sign__go .iv-button`), whose halo plays once the reading modal has let the page go.
 * Each signer reads for themself: the page gives each one their own `read`.
 */
export function SignatureBlock({
  id,
  title,
  summary,
  warning,
  consent,
  code,
  signers,
  rule,
  signed,
  onSign,
  signLabel,
  busy,
  compact,
  read,
  request,
  illustration,
  stacked,
  note,
  biometric = 'faceid',
  suspended,
  locale,
}: {
  id: string
  title: ReactNode
  /**
   * The signature cannot be given now (D1 suite v10 `SignatureRestreinte`, #897): « 2. Signez »
   * holds this box in place of the gesture, the code and « Signer »; step 1 stays open.
   */
  suspended?: ReactNode
  /** The phone's biometrics the gesture names: Face ID, or Android's « empreinte ou visage » (#375). */
  biometric?: Biometric
  summary?: { label: ReactNode; value: ReactNode }[]
  /** The document's drawing above the title (D1 `Signature`). */
  illustration?: boolean
  /** The summary with each label above its value (`iv-kv--stacked`, D1 `Signature`). */
  stacked?: boolean
  /** The last line of the block: « Vos lectures et votre signature sont enregistrées… ». */
  note?: ReactNode
  /** R7, with its lock-up period filled. */
  warning?: ReactNode
  /**
   * A box to tick under « 2. Signez », before the gesture (D1 (suite) v64 3 a: « Je signe ces deux
   * documents au nom de … »): the caller holds the gesture until it is ticked.
   */
  consent?: ReactNode
  code?: {
    value: string
    onChange: (value: string) => void
    /** « Code envoyé à c•••••@exemple.fr, valable 10 minutes. » */
    hint: ReactNode
    onResend?: () => void
    error?: ReactNode
  }
  signers?: Signer[]
  /** « Signature conjointe : deux signataires requis. 1 signature sur 2. » */
  rule?: ReactNode
  /** Once signed: the stamp, and the signed document. */
  signed?: {
    offline?: boolean
    title: ReactNode
    text: ReactNode
    document?: { label: string; href: string }
  }
  onSign?: () => void
  /** The final button's words where the screen names them (D1 (suite) v64 3 b « Signer pour la société »). */
  signLabel?: ReactNode
  busy?: boolean
  /** Beside cards in a column: the smaller title (D0 v14). */
  compact?: boolean
} & WithLocale &
  // The documents to read before signing (D0 v38) come with the gesture that asks for the code:
  // the count and the lock live beside it.
  ({ read?: undefined; request?: SignRequest } | { read: SignRead; request: SignRequest })) {
  const countId = useId()
  const left = Math.max(0, read?.left ?? 0)
  const locked = Boolean(read) && left > 0
  // Freed after being locked: the halo, once (a block that opens already read has none).
  const [wasLocked, setWasLocked] = useState(locked)
  if (locked && !wasLocked) setWasLocked(true)
  // The halo plays where it is seen: freed while a reading modal holds the page (the last
  // document read), it waits for the page to be given back.
  const block = useRef<HTMLElement>(null)
  const [halo, setHalo] = useState(false)
  if (locked && halo) setHalo(false)
  useEffect(() => {
    if (!wasLocked || locked) return
    const held = () => Boolean(block.current?.closest('[inert]'))
    if (!held()) {
      setHalo(true)
      return
    }
    const observer = new MutationObserver(() => {
      if (held()) return
      observer.disconnect()
      setHalo(true)
    })
    observer.observe(document.body, { attributes: true, attributeFilter: ['inert'], subtree: true })
    return () => observer.disconnect()
  }, [wasLocked, locked])
  const steps = Boolean(read) && !signed
  const gestureLabel =
    request?.label ??
    tx(request?.channel === 'faceid' ? SIGNSHEET[biometric].face : 'ui.sign.request', locale)
  const heldId = `${id}-held`
  const gesture = locked ? (
    <Button
      size="lg"
      icon="lock"
      className="is-locked"
      aria-disabled
      aria-describedby={countId}
      onClick={read?.onFirst}
    >
      {gestureLabel}
    </Button>
  ) : request?.held ? (
    <Button size="lg" aria-disabled aria-describedby={heldId}>
      {gestureLabel}
    </Button>
  ) : (
    <Button
      size="lg"
      className={halo ? 'is-unlocked' : undefined}
      busy={request?.busy}
      aria-expanded={request?.channel === 'faceid' ? Boolean(request.expanded) : undefined}
      onClick={request?.onRequest}
    >
      {gestureLabel}
    </Button>
  )
  return (
    <section
      className={cx('iv-sign', compact && 'iv-sign--compact')}
      aria-labelledby={id}
      ref={block}
    >
      {illustration && <IllustrationSlot state="idle" size="md" />}
      <h3 className="iv-sign__title" id={id}>
        {title}
      </h3>
      {signed ? (
        <>
          <div className="iv-sign__stamp">
            <Icon name={signed.offline ? 'signature' : 'check-circle'} />
            <div>
              <b>{signed.title}</b>
              {signed.text}
            </div>
          </div>
          {signed.document && (
            <a className="iv-attach iv-attach--start" href={signed.document.href}>
              <Icon name="download" size="sm" />
              <span>{signed.document.label}</span>
            </a>
          )}
        </>
      ) : (
        <>
          {rule && <p className="iv-sign__rule">{rule}</p>}
          {summary && (
            <dl className={cx('iv-kv', stacked && 'iv-kv--stacked')}>
              {summary.map((item, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: label nodes carry no key
                <Fragment key={i}>
                  <dt>{item.label}</dt>
                  <dd>{item.value}</dd>
                </Fragment>
              ))}
            </dl>
          )}
          {warning && (
            <div className="iv-banner iv-banner--warning">
              <Icon name="warning" />
              <div className="iv-banner__body">{warning}</div>
            </div>
          )}
          {signers && (
            <ul className="iv-signers">
              {signers.map((signer) => (
                <li key={signer.name} className="iv-signer">
                  <Avatar name={signer.name} size="sm" decorative />
                  <span className="iv-signer__text">
                    <span className="iv-signer__name">{signer.name}</span>
                    <span className="iv-signer__meta">{signer.meta}</span>
                  </span>
                  <Badge tone={signer.status.tone}>{signer.status.label}</Badge>
                </li>
              ))}
            </ul>
          )}
          {read && (
            <>
              <h4 className={cx('iv-sign__step', !locked && 'is-done')}>
                <span className="iv-sign__num">
                  {locked ? (
                    '1'
                  ) : (
                    <>
                      <Icon name="check" />
                      <span className="iv-sr">
                        {fill(tx('ui.sign.step.done', locale), { n: 1 })}
                      </span>
                    </>
                  )}
                </span>
                {tx('ui.sign.step.read', locale)}
              </h4>
              <ul className="iv-list iv-list--toread">{read.rows}</ul>
              <h4 className="iv-sign__step">
                <span className="iv-sign__num">{'2'}</span>
                {tx('ui.sign.step.sign', locale)}
              </h4>
            </>
          )}
          {!suspended && consent}
          {suspended}
          {!suspended && steps && (locked || !code) && request && (
            <div className="iv-sign__go">
              <p className="iv-sign__count" role="status" id={countId}>
                {locked ? (
                  fill(tx(left === 1 ? 'ui.sign.left.one' : 'ui.sign.left.many', locale), {
                    n: left,
                  })
                ) : (
                  <>
                    <Icon name="check-circle" />
                    {fill(
                      tx(read?.total === 1 ? 'ui.sign.read.one' : 'ui.sign.read.many', locale),
                      { n: read?.total ?? 0 },
                    )}
                  </>
                )}
              </p>
              {request.channel === 'faceid' ? (
                <div className="iv-sign__face">
                  <span className="iv-sign__faceicon">
                    <Icon name="face" />
                  </span>
                  {gesture}
                  {!locked && !request.held && request.onFallback && (
                    <Button variant="tertiary" size="sm" onClick={request.onFallback}>
                      {tx('ui.signsheet.code', locale)}
                    </Button>
                  )}
                </div>
              ) : (
                gesture
              )}
              {/* Locked or not, the reason the gesture waits, under it (D1 (suite) v64 3 a). */}
              {request.held && (
                <p className="iv-sign__hint" id={heldId}>
                  {request.held}
                </p>
              )}
              {!locked && !request.held && request.hint && (
                <p className="iv-sign__hint">{request.hint}</p>
              )}
            </div>
          )}
          {!suspended && code && !locked && (
            <div className="iv-sign__code">
              <OtpField
                label={tx('ui.sign.code', locale)}
                value={code.value}
                onChange={code.onChange}
                error={code.error}
                locale={locale}
              />
              <p className="iv-sign__hint">
                {code.hint}{' '}
                {code.onResend && (
                  <TextButton onClick={code.onResend}>{tx('ui.sign.resend', locale)}</TextButton>
                )}
              </p>
            </div>
          )}
          {!suspended && onSign && !locked && (
            <Button
              size="lg"
              busy={busy}
              // Six digits typed, then « Signer » (D1 `SignatureCode`).
              disabled={Boolean(code) && (code?.value.length ?? 0) < 6}
              onClick={onSign}
            >
              {signLabel ?? tx('ui.sign.action', locale)}
            </Button>
          )}
        </>
      )}
      {note && <p className="iv-t-caption iv-muted">{note}</p>}
    </section>
  )
}

/** What a page says on the sheet in place of the kit's order texts (INV-57's mandate, INV-48's file). */
export type SignSheetTexts = {
  /** « Signer avec Face ID », or « Confirmer avec Face ID » (D1 v239 `MRecapDossierFaceId`). */
  face?: ReactNode
  retry?: ReactNode
  /** « Face ID ne vous a pas reconnue. Réessayez, ou recevez un code par e-mail. » */
  failed?: ReactNode
  /** Once done: « Mandat signé avec Face ID le 27/11/2026 à 14:32. » */
  done?: ReactNode
  /**
   * State `refused`, 1vest refusing Face ID (D1 v256 #641): « Votre demande n'a pas pu être
   * confirmée avec Face ID. Confirmez-la avec un code reçu par e-mail. »
   */
  refused?: ReactNode
}

/**
 * SignSheet (D0 v23, v103, MOB-04): the phone's confirmation sheet that « Signer avec Face ID »
 * opens. It says again what is signed (by default the fund, the amount invested and the total;
 * `rows` for a mandate or a file, D1 v239 #455), then asks for Face ID, with the code by e-mail as
 * the fallback; failed, a message and the same choice; done, it says so, and either the app
 * closes it or `doneAction` (« Fermer », « Continuer ») does.
 *
 * D0 v103 (#458): `note` under the buttons, hidden once done; `waiting` makes the Face ID button
 * busy and disabled, says « Face ID en cours… » or « Enregistrement de la signature… », and
 * disables the code; `code` takes the buttons' place when the page shows the code in the sheet.
 * With `open`, the kit hosts it as a BottomSheet: the scrim, the page inert, the focus trapped and
 * first on its first button; Escape and the scrim call `onClose`, neither while waiting nor once
 * done; the focus goes back to the page's trigger, which carries `aria-expanded`.
 */
export function SignSheet({
  fund,
  amount,
  total,
  title,
  rows,
  state = 'ask',
  signedAt,
  onFaceId,
  onCode,
  note,
  waiting,
  waitShown = true,
  saving,
  code,
  texts,
  doneTitle,
  doneRows,
  doneAction,
  savingInPlace,
  doneAfterRows,
  open,
  onClose,
  biometric = 'faceid',
  locale,
}: {
  /** The fund and its share: « 1vest Capital Europe 3, part A ». */
  fund?: ReactNode
  /** In euros: the amount invested, then the total to pay, fees included. */
  amount?: number
  total?: number
  /** « Signer votre mandat de prélèvement », « Confirmer votre dossier »; by default the order's. */
  title?: ReactNode
  /** What is signed, in place of the fund, the amount and the total. */
  rows?: { label: ReactNode; value: ReactNode }[]
  /** `refused`: 1vest refused Face ID; the code by e-mail is the one way on (D1 v256). */
  state?: 'ask' | 'failed' | 'done' | 'code' | 'refused'
  /** Once signed: the date and the time it was recorded. */
  signedAt?: { date: string; time: string }
  onFaceId?: () => void
  onCode?: () => void
  /** The line under the buttons: the withdrawal sentence, « Vous signez seulement ce mandat… ». */
  note?: ReactNode
  /** Face ID asked (`biometric`), or `core` recording (`saving`). */
  waiting?: 'biometric' | 'saving'
  /**
   * Whether the wait is shown yet: under 300 ms nothing changes (D0 v103), though the sheet
   * already holds; the page's timer says when.
   */
  waitShown?: boolean
  /** The line while `core` records: « Enregistrement de la signature… » by default. */
  saving?: ReactNode
  /** The code by e-mail inside the sheet (state `code`): the field and its button. */
  code?: ReactNode
  texts?: SignSheetTexts
  /** Once done: the sheet's title (« Votre mandat de prélèvement »), its rows, and its button. */
  doneTitle?: ReactNode
  doneRows?: { label: ReactNode; value: ReactNode }[]
  /**
   * Once done, the sheet's button: a block button, secondary for « Fermer », primary for
   * « Continuer » (D1 v239); without it, the app closes the sheet.
   */
  doneAction?: { label: ReactNode; onClick: () => void; variant?: 'primary' | 'secondary' }
  /**
   * While `core` records, the buttons give way to the waiting line with the small spinner
   * (D1 v254 `MFeuilleAttenteEtats`, v256 `MRachatFaceIdEtats`), in place of the busy button.
   */
  savingInPlace?: boolean
  /** Once done, the rows first, then the line that says so (D1 v256 `MRachatFaceIdEtats`). */
  doneAfterRows?: boolean
  /** Hosted by the kit as a modal sheet (D0 v103); without it, the page places the sheet. */
  open?: boolean
  onClose?: () => void
  /** Face ID, or Android's « empreinte ou visage » (#375). */
  biometric?: Biometric
} & WithLocale) {
  const id = useId()
  const hosted = open !== undefined
  const layer = useModalLayer(Boolean(open))
  const held = Boolean(waiting) || state === 'done'
  const closing = useRef(onClose)
  closing.current = onClose
  const stays = useRef(held)
  stays.current = held
  const shut = useCallback(() => {
    if (!stays.current) closing.current?.()
  }, [])
  const ref = useModal(layer.ready, shut, layer.scrim)
  if (hosted && !open) return null
  const say = SIGNSHEET[biometric]
  const done = state === 'done'
  const busy = Boolean(waiting) && waitShown
  const savingLine = savingInPlace && busy && waiting === 'saving'
  const shown =
    done && doneRows
      ? doneRows
      : (rows ?? [
          { label: tx('ui.signsheet.fund', locale), value: fund },
          {
            label: tx('ui.signsheet.amount', locale),
            value: <span className="iv-tnum">{formatAmount(amount ?? 0, { locale })}</span>,
          },
          {
            label: tx('ui.signsheet.total', locale),
            value: <span className="iv-tnum">{formatAmount(total ?? 0, { locale })}</span>,
          },
        ])
  const doneLine = (
    <p className="iv-signsheet__msg iv-signsheet__msg--ok" role="status">
      <Icon name="check-circle" />
      <span>
        {texts?.done ??
          (signedAt
            ? fill(tx('ui.signsheet.done', locale), signedAt)
            : tx('ui.signsheet.done.short', locale))}
      </span>
    </p>
  )
  const sheet = (
    <div
      ref={hosted ? ref : undefined}
      className={cx('iv-sheet iv-signsheet', !hosted && 'iv-sheet--persistent')}
      role="dialog"
      aria-modal="true"
      aria-labelledby={id}
      tabIndex={hosted ? -1 : undefined}
    >
      <span className="iv-sheet__handle" aria-hidden="true" />
      <h2 className="iv-signsheet__title" id={id}>
        {done && doneTitle ? doneTitle : (title ?? tx('ui.signsheet.title', locale))}
      </h2>
      {done && !doneAfterRows && doneLine}
      {shown.length > 0 && (
        <dl className="iv-kv">
          {shown.map((row, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the rows are the sheet's fixed lines, in order
            <Fragment key={index}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </Fragment>
          ))}
        </dl>
      )}
      {done && doneAfterRows && doneLine}
      {(state === 'failed' || state === 'refused') && (
        <p className="iv-signsheet__msg" role="alert">
          <Icon name="error" />
          <span>
            {state === 'refused' ? texts?.refused : (texts?.failed ?? tx(say.failed, locale))}
          </span>
        </p>
      )}
      {state === 'code' ? (
        code
      ) : savingLine ? (
        <p className="iv-signsheet__msg" role="status">
          <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
          <span>{saving ?? tx('ui.signsheet.saving', locale)}</span>
        </p>
      ) : state === 'refused' ? (
        <div className="iv-signsheet__face">
          <Button size="lg" onClick={onCode}>
            {tx('ui.signsheet.code', locale)}
          </Button>
        </div>
      ) : done && doneAction ? (
        <Button variant={doneAction.variant ?? 'primary'} block onClick={doneAction.onClick}>
          {doneAction.label}
        </Button>
      ) : (
        <div className="iv-signsheet__face">
          <span className="iv-sign__faceicon">
            <Icon name={done ? 'check-circle' : 'face'} />
          </span>
          {done ? null : (
            <>
              <Button size="lg" busy={busy} disabled={busy} onClick={onFaceId}>
                {state === 'failed'
                  ? (texts?.retry ?? tx(say.retry, locale))
                  : (texts?.face ?? tx(say.face, locale))}
              </Button>
              {busy && (
                <p className="iv-signsheet__status" role="status">
                  {waiting === 'saving'
                    ? (saving ?? tx('ui.signsheet.saving', locale))
                    : tx(say.waiting, locale)}
                </p>
              )}
              <Button variant="tertiary" disabled={busy} onClick={onCode}>
                {tx('ui.signsheet.code', locale)}
              </Button>
            </>
          )}
        </div>
      )}
      {note && !done && <p className="iv-signsheet__note">{note}</p>}
    </div>
  )
  if (!hosted) return sheet
  return layer.place(
    // biome-ignore lint/a11y/noStaticElementInteractions: a tap on the scrim closes, beside Escape and the sheet's own buttons
    <div
      ref={layer.scrim}
      className="iv-scrim iv-scrim--sheet iv-scrim--modal"
      onMouseDown={(event) => event.target === event.currentTarget && shut()}
    >
      {sheet}
    </div>,
  )
}

// ---------- FeeBar, ConcentrationGauge ----------

const noValue = '—'

/** Motion is cut when the system asks for it, or inside `.iv-reduce` (the sheet's own switch). */
function reducedMotion(node: Element | null): boolean {
  return (
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
    Boolean(node?.closest('.iv-reduce'))
  )
}

/** A figure that rolls to its new value in `duration-300` (D0 MI-10); at once when reduced. */
function useRolled(target: number | undefined, node: RefObject<HTMLElement | null>) {
  const [shown, setShown] = useState(target)
  const current = useRef(target)
  useEffect(() => {
    const from = current.current
    if (
      target === undefined ||
      from === undefined ||
      from === target ||
      reducedMotion(node.current)
    ) {
      current.current = target
      setShown(target)
      return
    }
    let frame = 0
    const start = performance.now()
    const tick = (now: number) => {
      const progress = (now - start) / 300
      const value = rollValue(from, target, progress)
      current.current = value
      setShown(value)
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, node])
  return shown
}

/**
 * FeeBar (D0 v23, INV-52, PAR-31): what the investor will pay, under the amount field: the amount
 * invested, the entry fee in rate and in euros, the total. The bar is decorative, the list says it
 * all. The figures roll and are not a live region: the total is said in `__say` (D0 v27, its rule
 * in the sheet since v28), a hidden status after the list, as a whole sentence (« Total à régler :
 * 20 800,00 €, dont 800,00 € de frais d'entrée. », « sans frais d'entrée » at a zero rate), once
 * typing has stopped for 500 ms; empty while the amount is empty or `invalid` (the Amount field
 * speaks). `by` says, in the advised channel, who set the fee and
 * when. Before the amount is typed, dashes.
 */
export function FeeBar({
  amount,
  rate,
  by,
  invalid,
  atMost,
  locale,
}: {
  /** In euros; left out before the amount is typed. */
  amount?: number
  /**
   * The rate is a ceiling, another sets the real one (D1 v236 `MontantSeuleConseillee`: her
   * adviser fixes it later): « Frais d'entrée, 4 % au plus », « 800,00 € au plus », « Total à
   * régler, au plus ».
   */
  atMost?: boolean
  /** The amount field is in error (under the share's minimum): the total is not announced. */
  invalid?: boolean
  /** The entry fee, in percent (4 for 4 %). */
  rate: number
  by?: ReactNode
} & WithLocale) {
  const ref = useRef<HTMLDivElement>(null)
  const fee = amount === undefined ? undefined : roundCents(amount * rate) / 100
  const total =
    amount === undefined || fee === undefined ? undefined : roundCents((amount + fee) * 100) / 100
  const shownFee = useRolled(fee, ref)
  const shownTotal = useRolled(total, ref)
  // The sentence the status holds: the whole total, in the page's language; empty while the
  // amount is empty or `invalid` (the Amount field speaks). It is drawn with the page (a status
  // does not announce what it holds when the page opens), emptied at once, and any other change
  // is written 500 ms after the last one, so a stable entry is announced once.
  const sentence =
    invalid || total === undefined || fee === undefined
      ? ''
      : fill(
          tx(
            rate > 0 ? (atMost ? 'ui.feebar.say.most' : 'ui.feebar.say') : 'ui.feebar.say.free',
            locale,
          ),
          {
            total: formatAmount(total, { locale }),
            fee: formatAmount(fee, { locale }),
          },
        )
  const [announced, setAnnounced] = useState(sentence)
  useEffect(() => {
    if (sentence === '') return setAnnounced('')
    const timer = setTimeout(() => setAnnounced(sentence), 500)
    return () => clearTimeout(timer)
  }, [sentence])
  const money = (value: number | undefined) =>
    value === undefined ? noValue : formatAmount(value, { locale })
  return (
    <div className="iv-feebar" ref={ref}>
      <div className="iv-feebar__track" aria-hidden="true">
        {amount !== undefined && <span style={{ flexGrow: amount }} />}
        {amount !== undefined && fee !== undefined && fee > 0 && (
          <span className="is-fee" style={{ flexGrow: fee }} />
        )}
      </div>
      <dl className="iv-feebar__rows">
        <div>
          <dt>
            <span className="iv-feebar__key" aria-hidden="true" />
            {tx('ui.feebar.amount', locale)}
          </dt>
          <dd>{money(amount)}</dd>
        </div>
        <div>
          <dt>
            <span className="iv-feebar__key is-fee" aria-hidden="true" />
            {fill(tx(atMost ? 'ui.feebar.fee.most' : 'ui.feebar.fee', locale), {
              rate: formatPercent(rate, { locale, decimals: rateDecimals(rate) }),
            })}
          </dt>
          <dd>
            {atMost && shownFee !== undefined
              ? fill(tx('ui.feebar.value.most', locale), { amount: money(shownFee) })
              : money(shownFee)}
          </dd>
        </div>
        <div className="iv-feebar__total">
          <dt>{tx(atMost ? 'ui.feebar.total.most' : 'ui.feebar.total', locale)}</dt>
          <dd>{money(shownTotal)}</dd>
        </div>
      </dl>
      <p className="iv-sr iv-feebar__say" role="status">
        {announced}
      </p>
      {by && (
        <p className="iv-feebar__by">
          <Icon name="person" />
          <span>{by}</span>
        </p>
      )}
    </div>
  )
}

/**
 * ConcentrationGauge (D0 v23, INV-52, rule 7): the order's amount against the top of the band of
 * financial investments the investor declared, with the 10 % mark. The scale runs to three times
 * the threshold, the mark at its third. Over the threshold, a warning with a box to tick: it is a
 * warning, the investor decides (« Continuer » waits for the box, held by the caller). Only the
 * band is known, never the exact wealth: show the gauge only to whoever declared it. An order the
 * adviser prepared (D1 v177 `MontantConseilleSeuil`) speaks of « cette souscription », names the
 * band under its top, and says in the warning what the client may do instead (`advice`).
 */
export function ConcentrationGauge({
  amount,
  base,
  threshold = 10,
  accepted = false,
  onAccept,
  order = false,
  advice,
  over,
  ackId,
  locale,
}: {
  /** In euros; left out before the amount is typed. */
  amount?: number
  /**
   * The top of the declared band, in euros, and the date it was declared; `low`, the bottom of
   * the band, when the screen names it (« de 300 000 à 1 000 000 € »).
   */
  base: { amount: number; date: string; low?: number }
  /** In percent. */
  threshold?: number
  accepted?: boolean
  onAccept?: (accepted: boolean) => void
  /** « Cette souscription représente », for an order already entered (D1 v177). */
  order?: boolean
  /** After the warning's text, before the box: « … demandez-lui une modification. » */
  advice?: ReactNode
  /**
   * Whether the amount passes the threshold, as the server reckons it (in cents), where it says:
   * the box shows exactly when the server waits for it.
   */
  over?: boolean
  /** The box's id, for « Continuer » to name what it waits for (`aria-describedby`, D1 v177). */
  ackId?: string
} & WithLocale) {
  const computed = amount === undefined ? undefined : concentration(amount, base.amount, threshold)
  const share = computed && over !== undefined ? { ...computed, over } : computed
  // The box answers one amount: when the amount changes, it is unticked.
  const answered = useRef(amount)
  const accept = useRef(onAccept)
  accept.current = onAccept
  useEffect(() => {
    if (amount === answered.current) return
    answered.current = amount
    if (accepted) accept.current?.(false)
  }, [amount, accepted])
  const limit = formatPercent(threshold, { locale, decimals: rateDecimals(threshold) })
  return (
    <div className={cx('iv-gauge', share?.over && 'iv-gauge--over')}>
      <p className="iv-gauge__label">{tx('ui.gauge.label', locale)}</p>
      <div className="iv-gauge__bar" aria-hidden="true">
        <div className="iv-gauge__track">
          <span
            className="iv-gauge__fill"
            style={share ? vars({ '--v': `${share.fill.toFixed(1)}%` }) : undefined}
          />
        </div>
        <span className="iv-gauge__mark">{limit}</span>
      </div>
      {share ? (
        <p className="iv-gauge__text">
          {tx(order ? 'ui.gauge.share.order' : 'ui.gauge.share.before', locale)}{' '}
          <b>{formatPercent(share.shown, { locale, decimals: share.decimals })}</b>{' '}
          {tx('ui.gauge.share.after', locale)}
          <small>
            {fill(tx(base.low === undefined ? 'ui.gauge.base' : 'ui.gauge.base.band', locale), {
              amount: formatAmount(base.amount, { locale, decimals: 0 }),
              date: base.date,
              low: formatNumber(base.low ?? 0, locale),
            })}
          </small>
        </p>
      ) : (
        <p className="iv-gauge__text">{tx('ui.gauge.empty', locale)}</p>
      )}
      {share?.over && (
        <StatusBanner
          tone="warning"
          title={fill(tx('ui.gauge.over.title', locale), { threshold: limit })}
          locale={locale}
        >
          {fill(tx('ui.gauge.over.text', locale), { threshold: limit })}
          {advice && <> {advice}</>}
          <Check
            className="iv-gauge__ack"
            id={ackId}
            label={tx('ui.gauge.ack', locale)}
            checked={accepted}
            onChange={(event) => onAccept?.(event.target.checked)}
          />
        </StatusBanner>
      )}
    </div>
  )
}

// ---------- PaymentCard ----------

export type PaymentState = 'expected' | 'received' | 'matched' | 'check' | 'error'

/**
 * The state line of a payment: expected, received, matched, to check, or `error` (D0 v46: a
 * direct debit the bank sent back, on the error ground, first in the card).
 */
export function PaymentStatus({
  state,
  title,
  icon: errorIcon = 'warning',
  children,
}: {
  state: PaymentState
  title: ReactNode
  /** The `error` state's icon: `cancel` for a cancelled date, `warning` for a failure (D0 v106, #470). */
  icon?: 'cancel' | 'warning'
  children: ReactNode
}) {
  const icon: IconName =
    state === 'expected'
      ? 'hourglass'
      : state === 'error'
        ? errorIcon
        : state === 'check'
          ? 'warning'
          : 'check-circle'
  return (
    <div
      className={cx(
        'iv-pay__state',
        (state === 'received' || state === 'matched') && 'iv-pay__state--ok',
        state === 'check' && 'iv-pay__state--check',
        state === 'error' && 'iv-pay__state--error',
      )}
    >
      <Icon name={icon} />
      <div>
        <b>{title}</b>
        {children}
      </div>
    </div>
  )
}

/** One step of a direct debit (D0 v46): « Prélèvement prévu le… », « Prélevé, en cours de
 * confirmation », « Reçu ». */
export type PaymentStep = { label: string; detail?: string; state: 'done' | 'current' | 'todo' }

const payLabel = {
  remaining: 'ui.pay.remaining',
  settled: 'ui.pay.settled',
} as const

/**
 * PaymentCard: the transfer instructions (amount, beneficiary, a visibly fictitious IBAN and
 * BIC, the reference) with copy buttons, and the state of the payment. Nothing is paid.
 *
 * D0 v46. A direct debit (up to 50 000 € for a retail investor, socle 9): the mandate, the account
 * debited (masked but its last digits, with whose name it is in, `note`), the date of the debit
 * and the date the funds count as received, then its three `steps` (an ordered list named
 * « Étapes du prélèvement », the current one `aria-current="step"`, a done one read « Fait : »)
 * and, while nothing is debited, `onSwitch` (« Vous préférez régler par virement ? », « Régler par
 * virement »), which opens the screen's confirmation Dialog; gone once the sum is debited. A
 * debit sent back by the bank: the card becomes a transfer, with the error Badge « Prélèvement
 * rejeté » and a PaymentStatus `error` as its `notice`, first. A payment the holder receives (a
 * distribution, a redemption): the amount, the account credited and the date, no instructions;
 * before the unit's value is known, `estimate` (« Estimation ») and a `note` on what it rests on.
 */
export function PaymentCard({
  id,
  title,
  status,
  label,
  amount,
  estimate,
  note,
  notice,
  rows = [],
  payments,
  state,
  steps,
  onSwitch,
  switchTo = 'transfer',
  switchExpanded,
  switchOff,
  onCopy,
  onDownloadRib,
  actions,
  wide,
  level = 3,
  locale,
}: {
  id: string
  title: ReactNode
  /** The title's level: 2 where the card is a section of the page itself (RGAA 9.1). */
  level?: 2 | 3
  status: { tone: BadgeTone; label: string }
  /**
   * Above the amount (D0 v47, words of v49), for an order paid by the sum of its payments:
   * « Reste à régler » while part of it is expected, « Total réglé » once it is all received
   * (v49 replaced v48's « Montant de l'ordre »).
   */
  label?: 'remaining' | 'settled'
  /** Already formatted (`formatAmount`). */
  amount: string
  /** The amount is not fixed yet: the « Estimation » Badge after it (a redemption asked for). */
  estimate?: boolean
  /** Under the amount: what an estimate rests on, and when it is fixed. */
  note?: ReactNode
  /** First in the card, under its head: a PaymentStatus `error` for a debit sent back. */
  notice?: ReactNode
  /**
   * « Bénéficiaire », « IBAN (fictif) »…; `copyLabel` adds a copy button named with it. What is
   * copied is `copyValue` when given (an IBAN without its spaces), else the value as shown.
   */
  rows?: {
    label: string
    /** A word of it may be marked (a lexicon's term); a row copied then needs `copyValue`. */
    value: ReactNode
    copyLabel?: string
    copyValue?: string
    /** Under the value: « Compte au nom de Camille Vasseur ». */
    note?: string
  }[]
  /**
   * « Paiements de cet ordre » (D0 v47): each transfer received and each refund sent, after the
   * instructions. A refund's amount carries its minus (« − 500,00 € »). Left out while one
   * payment is expected and nothing is received; a payment no longer expected is not listed.
   */
  payments?: {
    key: string
    /** « Virement reçu le 26/11/2026 ». */
    label: string
    /** « Référence SOUS-2026-00042 ». */
    detail?: string
    amount: string
    status: { tone: BadgeTone; label: string }
  }[]
  /** A PaymentStatus. */
  state?: ReactNode
  /** The three steps of a direct debit, after the rows. */
  steps?: PaymentStep[]
  /** « Régler par virement », while nothing is debited. */
  onSwitch?: () => void
  /**
   * The method `onSwitch` offers (D1 `Reglement`, kit addition): `transfer` from a debit, as
   * D0 v46 draws it; `direct_debit` from an expected transfer (« Régler par prélèvement »).
   */
  switchTo?: 'transfer' | 'direct_debit'
  /** The sheet `onSwitch` opened, in the app (D0 v103: the trigger carries `aria-expanded`). */
  switchExpanded?: boolean
  /**
   * The switch cannot open yet (D1 suite v10 `ReglementPrelevementEtats`, #897): the button stays,
   * inactive (`aria-disabled`, a click that does nothing), and this reason sits under it, named
   * by `aria-describedby`.
   */
  switchOff?: ReactNode
  onCopy?: (value: string) => void
  /**
   * « Télécharger le RIB » (D0 v34), while the payment is expected: some banks ask for the
   * beneficiary's bank details as a file before they record a transfer. A one-page PDF with the
   * same beneficiary, IBAN, BIC and reference, the demonstration's mention and a visibly fictitious
   * IBAN. Left out once the payment is received.
   */
  onDownloadRib?: () => void
  /**
   * After « Télécharger le RIB », in the same row: « Ajouter à mon agenda » and its footnote
   * (D1 v236 `Echeance`, `EcheanceAppel`).
   */
  actions?: ReactNode
  /** Follows the width of its container, with no maximum width (D0 v14 `.iv-wide`). */
  wide?: boolean
} & WithLocale) {
  const [copied, setCopied] = useState<'done' | 'failed' | undefined>()
  const copy = (value: string) => {
    if (onCopy) return onCopy(value)
    const write = navigator.clipboard?.writeText(value)
    if (!write) return setCopied('failed')
    write.then(
      () => setCopied('done'),
      () => setCopied('failed'),
    )
  }
  const Title = level === 2 ? 'h2' : 'h3'
  return (
    <section className={cx('iv-pay', wide && 'iv-wide')} aria-labelledby={id}>
      <div className="iv-pay__head">
        <Title className="iv-pay__title" id={id}>
          {title}
        </Title>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      {notice}
      {label && <p className="iv-pay__label">{tx(payLabel[label], locale)}</p>}
      <p className="iv-pay__amount">
        {amount}
        {estimate && <Badge tone="plain">{tx('ui.pay.estimate', locale)}</Badge>}
      </p>
      {note && <p className="iv-pay__note">{note}</p>}
      {rows.length > 0 && (
        <dl className="iv-pay__rows">
          {rows.map((row) => (
            <div
              key={row.label}
              className={cx('iv-pay__row', row.copyLabel && 'iv-pay__row--copy')}
            >
              <dt>{row.label}</dt>
              <dd>
                {row.value}
                {row.copyLabel && (
                  <IconButton
                    icon="copy"
                    label={row.copyLabel}
                    onClick={() => copy(row.copyValue ?? String(row.value))}
                    title={tx('ui.copy', locale)}
                  />
                )}
                {row.note && <span className="iv-amount__why">{row.note}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className="iv-sr" role="status">
        {copied && tx(copied === 'done' ? 'ui.copied' : 'ui.copy.failed', locale)}
      </p>
      {(onDownloadRib || actions) && (
        <div className="iv-pay__actions">
          {onDownloadRib && (
            <Button variant="secondary" size="sm" icon="download" onClick={onDownloadRib}>
              {tx('ui.pay.rib', locale)}
            </Button>
          )}
          {actions}
        </div>
      )}
      {payments && payments.length > 0 && (
        <>
          <h4 className="iv-pay__listtitle" id={`${id}-l`}>
            {tx('ui.pay.list', locale)}
          </h4>
          <ul className="iv-pay__list" aria-labelledby={`${id}-l`}>
            {payments.map((payment) => (
              <li key={payment.key}>
                <span>
                  {payment.label}
                  {payment.detail && <small>{payment.detail}</small>}
                </span>
                <span>
                  <b>{payment.amount}</b>
                  <Badge tone={payment.status.tone}>{payment.status.label}</Badge>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {steps && (
        <ol className="iv-pay__steps" aria-label={tx('ui.pay.steps', locale)}>
          {steps.map((step) => (
            <li
              key={step.label}
              className={
                cx(step.state === 'done' && 'is-done', step.state === 'current' && 'is-current') ||
                undefined
              }
              aria-current={step.state === 'current' ? 'step' : undefined}
            >
              <div>
                {step.state === 'done' && (
                  <span className="iv-sr">{tx('ui.pay.done', locale)}</span>
                )}
                {step.label}
                {step.detail && <span>{step.detail}</span>}
              </div>
            </li>
          ))}
        </ol>
      )}
      {state}
      {(onSwitch || switchOff) && (
        <p className="iv-pay__switch">
          {tx(switchTo === 'direct_debit' ? 'ui.pay.switch.debit' : 'ui.pay.switch', locale)}
          <Button
            variant="tertiary"
            size="sm"
            onClick={onSwitch}
            disabled={Boolean(switchOff)}
            aria-describedby={switchOff ? `${id}-switch-why` : undefined}
            aria-expanded={switchOff ? undefined : switchExpanded}
          >
            {tx(
              switchTo === 'direct_debit' ? 'ui.pay.switch.debit.action' : 'ui.pay.switch.action',
              locale,
            )}
          </Button>
        </p>
      )}
      {switchOff && (
        <p className="iv-field__help" id={`${id}-switch-why`}>
          {switchOff}
        </p>
      )}
    </section>
  )
}
