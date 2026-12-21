'use client'

import {
  type ElementType,
  type FocusEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { Button, IconButton } from '../app/actions'
import { Keys, PanelNav, type PanelStep } from '../app/detail'
import { Avatar, Badge, type BadgeTone } from '../app/feedback'
import { Check, SegmentedControl, Select } from '../app/inputs'
import { TextArea } from '../app/textarea'
import { cx, fill, Icon, tx, type WithLocale } from '../core'
import { counted, freeKey } from '../helpers'
import type { IconName } from '../icons'
import { onTop, useBackCloses, useModal, useModalLayer } from '../layer'
import { type Unsaved, useUnsavedQuestion } from '../unsaved'

// ---------- Shared marks ----------

export type CheckResultKind = 'ok' | 'look' | 'block' | 'info'

const resultIcon: Record<CheckResultKind, IconName> = {
  ok: 'check-circle',
  look: 'visibility',
  block: 'block',
  info: 'info',
}

/** The result of one control line: conforme, à regarder, bloquant, information. */
export function CheckResult({ kind, locale }: { kind: CheckResultKind } & WithLocale) {
  return (
    <span className={`iv-result iv-result--${kind}`}>
      <Icon name={resultIcon[kind]} />
      {tx(`ui.check.${kind}`, locale)}
    </span>
  )
}

/** Match: identical (=), close (≈) or different (≠), said in words for screen readers. */
export function Match({ kind, locale }: { kind: 'same' | 'close' | 'differs' } & WithLocale) {
  const sign = { same: '=', close: '≈', differs: '≠' }[kind]
  return (
    <span className={`iv-match iv-match--${kind}`}>
      <span aria-hidden="true">{sign}</span>
      <span className="iv-sr">{tx(`ui.match.${kind}`, locale)}</span>
    </span>
  )
}

/** Age in the status: normal, amber past the target, red when late. */
export function Age({
  children,
  level = 'ok',
  locale,
}: {
  /** « 3 j », « Aujourd'hui ». */
  children: ReactNode
  level?: 'ok' | 'amber' | 'red'
} & WithLocale) {
  return (
    <span className={cx('iv-age', level !== 'ok' && `iv-age--${level}`)}>
      <Icon name={level === 'red' ? 'warning' : 'clock'} />
      {children}
      <span className="iv-sr">{tx(`ui.age.${level}`, locale)}</span>
    </span>
  )
}

/** Assignee: the person a task is assigned to, or « Non assignée ». */
export function Assignee({
  name,
  label,
  avatarOnly,
  locale,
}: {
  name?: string
  /** « Sophie R. (vous) ». */
  label?: string
  avatarOnly?: boolean
} & WithLocale) {
  if (!name) {
    return <span className="iv-assignee iv-assignee--none">{tx('ui.assignee.none', locale)}</span>
  }
  return (
    <span className="iv-assignee">
      {avatarOnly ? <Avatar name={name} /> : <Avatar name={name} decorative />}
      {!avatarOnly && (label ?? name)}
    </span>
  )
}

// ---------- CheckList ----------

export type CheckLine = {
  n: number
  label: ReactNode
  /** Where the line reads its data from. */
  source: ReactNode
  result: CheckResultKind
  /** A line to look at: its « Vu » box and its optional comment. */
  ack?: {
    seen: boolean
    onSeen: (seen: boolean) => void
    comment: string
    onComment: (value: string) => void
  }
  /** A blocking line: why it cannot be ticked, and its action. */
  block?: { text: ReactNode; action?: ReactNode }
}

/**
 * A control's counts: the lines that comply, those to look at and how many are seen, the blocking
 * ones, and the information lines.
 */
export type CheckCounts = { ok: number; look: number; seen: number; block: number; info?: number }

/**
 * The count to look at, in the owner's words (D0 v83): « 3 à regarder » while none is seen,
 * « 2 à regarder et 1 vu » on the way, « 3 vus » once all are seen.
 */
function lookWords(look: number, seen: number, locale: WithLocale['locale']) {
  // Seen lines are among those to look at: never fewer than none, never more than all.
  const done = Number.isFinite(seen) ? Math.min(Math.max(Math.floor(seen), 0), look) : 0
  if (done === 0) return fill(tx('ui.checks.look.left', locale), { count: look })
  if (done === look)
    return fill(tx(look > 1 ? 'ui.checks.look.seen.many' : 'ui.checks.look.seen.one', locale), {
      count: look,
    })
  return fill(tx(done > 1 ? 'ui.checks.look.part.many' : 'ui.checks.look.part.one', locale), {
    count: look - done,
    seen: done,
  })
}

/**
 * CheckSummary (D0 v80, v82, v83): the counts of a control on a plain line, no pill: only each count's
 * icon takes its status colour, the words stay in the text's colour. « Conformes » green;
 * « à regarder » orange, even once all are seen (the colour says the lines' status, not the
 * progress); « bloquant » red, or « Aucun bloquant » with a muted icon: the absence of a problem
 * is not celebrated; « information » blue, when there is some. At the head of a CheckList, or alone (`iv-checks__sum--alone`) where the
 * lines are not shown.
 */
export function CheckSummary({
  label,
  counts,
  inList,
  locale,
}: {
  label: ReactNode
  counts: CheckCounts
  /** The first item of a CheckList's list; alone otherwise. */
  inList?: boolean
} & WithLocale) {
  // Whole counts: a negative, a fraction, infinity or not a number counts nothing (as the tabs).
  const ok = counted(counts.ok)
  const look = counted(counts.look)
  const block = counted(counts.block)
  const info = counted(counts.info)
  const { seen } = counts
  // « Aucun bloquant » only for a count known to be none: an unknown one says nothing.
  const blockKnown = Number.isFinite(counts.block) && counts.block >= 0
  const pills = (
    <>
      {label}
      <span className="iv-checks__pill--ok">
        <Icon name="check-circle" size="sm" />
        {fill(tx(ok > 1 ? 'ui.checks.ok.many' : 'ui.checks.ok.one', locale), { count: ok })}
      </span>
      {look > 0 && (
        <span className="iv-checks__pill--look">
          <Icon name="visibility" size="sm" />
          {lookWords(look, seen, locale)}
        </span>
      )}
      {block > 0 ? (
        <span className="iv-checks__pill--block">
          <Icon name="block" size="sm" />
          {fill(tx(block > 1 ? 'ui.checks.block.many' : 'ui.checks.block.one', locale), {
            count: block,
          })}
        </span>
      ) : (
        blockKnown && (
          <span className="iv-checks__pill--none">
            <Icon name="check-circle" size="sm" />
            {tx('ui.checks.block.none', locale)}
          </span>
        )
      )}
      {info > 0 && (
        <span className="iv-checks__pill--info">
          <Icon name="info" size="sm" />
          {fill(tx(info > 1 ? 'ui.checks.info.many' : 'ui.checks.info.one', locale), {
            count: info,
          })}
        </span>
      )}
    </>
  )
  return inList ? (
    <li className="iv-checks__sum">{pills}</li>
  ) : (
    <div className="iv-checks__sum iv-checks__sum--alone">{pills}</div>
  )
}

/**
 * CheckList: the control lines computed by the rules, with the count by result at the top. A
 * line to look at is ticked « Vu »; a blocking line is never ticked: it is corrected, or a
 * request is opened.
 */
export function CheckList({
  label,
  lines,
  foot,
  locale,
}: {
  label: string
  lines: CheckLine[]
  /** The decision buttons and their note. */
  foot?: ReactNode
} & WithLocale) {
  const count = (kind: CheckResultKind) => lines.filter((line) => line.result === kind).length
  const look = lines.filter((line) => line.result === 'look')
  const counts = {
    ok: count('ok'),
    look: look.length,
    seen: look.filter((line) => line.ack?.seen).length,
    block: count('block'),
    info: count('info'),
  }
  return (
    <div>
      <ul className="iv-checks" aria-label={label}>
        <CheckSummary label={label} counts={counts} locale={locale} inList />
        {lines.map((line) => (
          <li key={line.n}>
            <div className={cx('iv-checkrow', line.result === 'block' && 'iv-checkrow--block')}>
              <span className="iv-checkrow__n">{line.n}</span>
              <div>
                <span className="iv-checkrow__label">{line.label}</span>
                <span className="iv-checkrow__src">{line.source}</span>
              </div>
              <CheckResult kind={line.result} locale={locale} />
              {line.ack && (
                <div className="iv-checkrow__ack">
                  <Check
                    label={tx('ui.checks.seen', locale)}
                    checked={line.ack.seen}
                    onChange={(event) => line.ack?.onSeen(event.target.checked)}
                  />
                  <div className="iv-field">
                    <div className="iv-input">
                      <input
                        type="text"
                        aria-label={tx('ui.checks.comment', locale)}
                        placeholder={tx('ui.checks.comment', locale)}
                        value={line.ack.comment}
                        onChange={(event) => line.ack?.onComment(event.target.value)}
                      />
                    </div>
                  </div>
                </div>
              )}
              {line.block && (
                <div className="iv-checkrow__block">
                  <span>{line.block.text}</span>
                  {line.block.action}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
      {foot && <div className="iv-box__foot iv-checks__foot">{foot}</div>}
    </div>
  )
}

// ---------- GatePanel ----------

export type GateState = 'todo' | 'progress' | 'second' | 'ok' | 'refused'

const gateIcon: Record<GateState, IconName> = {
  todo: 'circle',
  progress: 'hourglass',
  second: 'group',
  ok: 'check-circle',
  refused: 'cancel',
}

const gateClass = (state: GateState) =>
  state === 'second' ? 'progress' : state === 'todo' ? undefined : state

/** A list of gates (`iv-gates`): the investor file and the subscription. */
export function GatePanel({ children }: { children: ReactNode }) {
  return <div className="iv-gates">{children}</div>
}

/**
 * Gate: one decision gate, its state, who holds it, and its actions. `second` asks a second
 * look by another person: one person cannot do both.
 */
export function Gate({
  name,
  state,
  by,
  second,
  actions,
  stateLabel,
  locale,
}: {
  name: string
  state: GateState
  by: ReactNode
  /** The state's words where the design names it otherwise (D3 v236, « En préparation »). */
  stateLabel?: string
  /** The second-look note. */
  second?: ReactNode
  actions?: ReactNode
} & WithLocale) {
  const variant = gateClass(state)
  return (
    <div className={cx('iv-gate', variant && `iv-gate--${variant}`)}>
      <span className="iv-gate__name">{name}</span>
      <span className="iv-gate__state">
        <Icon name={gateIcon[state]} />
        {stateLabel ?? tx(`ui.gate.${state}`, locale)}
      </span>
      <span className="iv-gate__by">{by}</span>
      {second && (
        <p className="iv-gate__second">
          <Icon name="group" />
          <span>{second}</span>
        </p>
      )}
      {actions && <div className="iv-gate__actions">{actions}</div>}
    </div>
  )
}

/** GatePill: the condensed gate of a header or a list row (« Dossier : En cours »). */
export function GatePill({ name, state, locale }: { name: string; state: GateState } & WithLocale) {
  const variant = gateClass(state)
  return (
    <span className={cx('iv-gatepill', variant && `iv-gatepill--${variant}`)}>
      <Icon name={gateIcon[state]} />
      {name}
      {tx('ui.gate.sep', locale)}
      <b>{tx(`ui.gate.${state}`, locale)}</b>
    </span>
  )
}

// ---------- ReviewLayout ----------

export type ReviewItem = {
  id: string
  group: string
  label: string
  /** « À contrôler », « Refusé : trop ancien ». */
  state: string
  tone: 'wait' | 'ok' | 'ko'
}

const reviewIcon = { wait: 'hourglass', ok: 'check-circle', ko: 'cancel' } as const

/**
 * ReviewLayout: the review desk: the pieces of the file, the document with its tools, and the
 * fields read beside what was declared, then the decision.
 */
export function ReviewLayout({
  items,
  current,
  onSelect,
  fileName,
  document,
  tools,
  fields,
  itemsLabel,
  fieldsTitle,
  locale,
}: {
  items: ReviewItem[]
  current: string
  onSelect: (id: string) => void
  fileName: string
  /** The page: an IdCardSpecimen, an image, or an EmptyState « Aperçu du document ». */
  document: ReactNode
  tools?: { onZoomOut?: () => void; onZoomIn?: () => void; onRotate?: () => void; href?: string }
  /** ReadField rows and the decision (`iv-review__decide`). */
  fields: ReactNode
  /** « Pièces du dossier ». */
  itemsLabel: string
  /** « Champs lus sur la pièce ». */
  fieldsTitle: string
} & WithLocale) {
  let group = ''
  const pageName = fill(tx('ui.review.page', locale), { name: fileName })
  return (
    <div className="iv-review">
      <nav className="iv-review__items" aria-label={itemsLabel}>
        {items.map((item) => {
          const head = item.group !== group
          group = item.group
          return (
            <div key={item.id} className="iv-review__entry">
              {head && <p className="iv-review__group">{item.group}</p>}
              <button
                type="button"
                className="iv-review__item"
                aria-current={item.id === current ? 'true' : undefined}
                onClick={() => onSelect(item.id)}
              >
                <Icon name={reviewIcon[item.tone]} className={`is-${item.tone}`} />
                <span>
                  {item.label}
                  <small>{item.state}</small>
                </span>
              </button>
            </div>
          )
        })}
      </nav>
      <div className="iv-review__doc">
        <div className="iv-review__tools">
          <b>{fileName}</b>
          {tools?.onZoomOut && (
            <IconButton
              icon="zoom-out"
              label={tx('ui.review.zoom_out', locale)}
              onClick={tools.onZoomOut}
            />
          )}
          {tools?.onZoomIn && (
            <IconButton
              icon="zoom-in"
              label={tx('ui.review.zoom_in', locale)}
              onClick={tools.onZoomIn}
            />
          )}
          {tools?.onRotate && (
            <IconButton
              icon="rotate"
              label={tx('ui.review.rotate', locale)}
              onClick={tools.onRotate}
            />
          )}
          {tools?.href && (
            <a
              className="iv-iconbtn"
              href={tools.href}
              target="_blank"
              rel="noreferrer"
              aria-label={tx('ui.review.open', locale)}
            >
              <Icon name="open-in-new" />
            </a>
          )}
        </div>
        {/* It scrolls when the document is wider or taller than it (a zoom, a phone): a named
            region that takes the focus, so the keyboard can scroll it (WCAG 2.1.1). */}
        {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls must take the focus */}
        <div className="iv-review__page" role="region" aria-label={pageName} tabIndex={0}>
          {document}
        </div>
      </div>
      <aside className="iv-review__fields" aria-label={fieldsTitle}>
        <h3>{fieldsTitle}</h3>
        {fields}
      </aside>
    </div>
  )
}

/** ReadField: a value read on the document, its match, and what was declared. */
export function ReadField({
  label,
  value,
  match,
  declared,
  locale,
}: {
  label: string
  value: ReactNode
  match: 'same' | 'close' | 'differs'
  /** « Déclaré : 14/03/1987 ». */
  declared: ReactNode
} & WithLocale) {
  return (
    <div className={cx('iv-readfield', match === 'differs' && 'iv-readfield--diff')}>
      <span className="iv-readfield__label">{label}</span>
      <span className="iv-readfield__val">{value}</span>
      <Match kind={match} locale={locale} />
      <span className="iv-readfield__decl">{declared}</span>
    </div>
  )
}

/**
 * IdCardSpecimen: the demo identity card, marked « Spécimen » and named as a demonstration
 * specimen. Never a real document.
 */
export function IdCardSpecimen({
  fields,
  mrz,
  locale,
}: {
  fields: { label: string; value: string }[]
  mrz: string
} & WithLocale) {
  return (
    <div className="iv-idcard" role="img" aria-label={tx('ui.idcard.alt', locale)}>
      <span className="iv-idcard__head">{tx('ui.idcard.head', locale)}</span>
      <span className="iv-idcard__photo">
        <Icon name="person" />
      </span>
      <dl>
        {fields.map((field) => (
          <div key={field.label}>
            <dt>{field.label}</dt>
            <dd>{field.value}</dd>
          </div>
        ))}
      </dl>
      <span className="iv-idcard__mrz">{mrz}</span>
      {/* The watermark is drawn by the sheet from `data-mark` (D0 v31): a decoration, pale on
          purpose, is no text of the page. « Spécimen » is written in the head and the name. */}
      <span
        className="iv-idcard__spec"
        data-mark={tx('ui.idcard.specimen', locale)}
        aria-hidden="true"
      />
    </div>
  )
}

/** RefusalReasons: the closed list of reasons for refusing a document, and the client's message. */
export function RefusalReasons({
  legend,
  reasons,
  value,
  onChange,
  message,
  messageLabel,
  messageHelp,
  locale,
}: {
  legend: string
  reasons: { value: string; label: string }[]
  value?: string
  onChange: (value: string) => void
  message: { value: string; onChange: (value: string) => void }
  /** « Message pour le client ». */
  messageLabel: string
  /** Under the message: « Prérempli par le motif, modifiable. » (D3 v123). */
  messageHelp?: string
} & WithLocale) {
  const name = useId()
  return (
    <fieldset className="iv-reasons">
      <legend>{legend}</legend>
      <div className="iv-reasons__grid">
        {reasons.map((reason) => (
          <Check
            key={reason.value}
            type="radio"
            name={name}
            label={reason.label}
            checked={value === reason.value}
            onChange={() => onChange(reason.value)}
          />
        ))}
      </div>
      <TextArea
        id={`${name}-m`}
        label={messageLabel}
        help={messageHelp}
        optional
        rows={2}
        value={message.value}
        onChange={message.onChange}
        locale={locale}
      />
    </fieldset>
  )
}

// ---------- ScreeningHit ----------

export type HitRow = {
  label: string
  person: string
  entry: string
  match: 'same' | 'close' | 'differs'
}

/** The person beside the list entry, field by field, each with its sign. */
function HitGrid({ rows, locale }: { rows: HitRow[] } & WithLocale) {
  return (
    <div className="iv-hit__grid">
      <span className="is-head" />
      <span className="is-head">{tx('ui.hit.person', locale)}</span>
      <span className="is-head" />
      <span className="is-head">{tx('ui.hit.entry', locale)}</span>
      {rows.map((row) => [
        <span key={`${row.label}-l`} className="is-label">
          {row.label}
        </span>,
        <span key={`${row.label}-p`}>{row.person}</span>,
        <span key={`${row.label}-m`} className="is-mid">
          <Match kind={row.match} locale={locale} />
        </span>,
        <span key={`${row.label}-e`}>{row.entry}</span>,
      ])}
    </div>
  )
}

/**
 * ScreeningHit: a possible match on a list, the person beside the list entry, field by field;
 * the decision with its required reason; or the outcome once decided. The list is a
 * demonstration list: entries are fictitious.
 */
export function ScreeningHit({
  id,
  title,
  status,
  meta,
  rows,
  decide,
  outcome,
  confirmed,
  onCompare,
  tag,
  level = 3,
  locale,
}: {
  /** The title's level: 2 where the match is a section of the page itself (RGAA 9.1). */
  level?: 2 | 3
  id: string
  title: ReactNode
  status: { tone: BadgeTone; label: string }
  /** Beside the status: « Exemple de démonstration » on an invented entry (D3 v188). */
  tag?: ReactNode
  /** « Liste de démonstration (entrée fictive). Similarité du nom : 86 %. » */
  meta: ReactNode
  rows: HitRow[]
  /** The reason field and the two decisions. */
  decide?: ReactNode
  outcome?: { icon: IconName; title: ReactNode; text: ReactNode }
  confirmed?: boolean
  /** « Comparer en grand » in the head (D0 v58): opens the SideBySide of this match. */
  onCompare?: () => void
} & WithLocale) {
  const Title = level === 2 ? 'h2' : 'h3'
  return (
    <section className={cx('iv-hit', confirmed && 'iv-hit--confirmed')} aria-labelledby={id}>
      <div className="iv-hit__head">
        <Title className="iv-hit__title" id={id}>
          {title}
        </Title>
        <Badge tone={status.tone}>{status.label}</Badge>
        {tag}
        {onCompare && (
          <Button variant="secondary" size="sm" onClick={onCompare}>
            {tx('ui.hit.compare', locale)}
          </Button>
        )}
      </div>
      <p className="iv-hit__meta">{meta}</p>
      <HitGrid rows={rows} locale={locale} />
      {decide && (
        <>
          <p className="iv-hit__legend">
            {(['same', 'close', 'differs'] as const).map((kind) => (
              <span key={kind}>
                <Match kind={kind} locale={locale} />
                {tx(`ui.match.${kind}`, locale)}
              </span>
            ))}
          </p>
          <div className="iv-hit__decide">{decide}</div>
        </>
      )}
      {outcome && (
        <div className="iv-hit__outcome">
          <Icon name={outcome.icon} />
          <div>
            <b>{outcome.title}</b>
            {outcome.text}
          </div>
        </div>
      )}
    </section>
  )
}

/**
 * SideBySide (D0 v58, v60, v63, v65): « Comparer en grand » of a ScreeningHit (BO-43), full screen in a
 * scrim (`role="dialog"`, `aria-modal="true"`). The bar: the title, its line, the position
 * (« Correspondance 1 sur 2 »), the previous and the next match, « Fermer la comparaison ». The
 * body: the person with the document checked on the left, the list's entry on the right
 * (`dl.iv-sidebyside__entry`), then the fields compared, then the keys. The foot: the required
 * reason and the two decisions, of the same weight (`decide`). For an entity, the register's
 * extract on the left. ← and → change the match from the bar only (its title, the chevrons); in
 * the body they scroll it, and the keys line says « depuis l'en-tête ». Escape closes and gives
 * the focus back to the button. A reason typed and not saved (`unsaved`, D0 v74, v75): every closing
 * (« Fermer la comparaison », Escape, the scrim, « Retour ») and every move to another match ask
 * « Enregistrer vos modifications ? » first.
 */
export function SideBySide({
  open,
  onClose,
  title,
  sub,
  position,
  previous,
  next,
  person,
  entry,
  rows,
  keysLabel,
  decide,
  unsaved,
  locale,
}: {
  open: boolean
  onClose: () => void
  /** « Étienne Rouvière face à l'entrée de la liste ». */
  title: ReactNode
  /** « Criblage du 09/11/2026 contre les listes… Similarité du nom : 86 % ». */
  sub?: ReactNode
  /** « Correspondance 1 sur 2 ». */
  position: ReactNode
  previous: PanelStep
  next: PanelStep
  /** The document checked (an IdCardSpecimen), or the register's extract for an entity. */
  person: { title?: ReactNode; note?: ReactNode; doc: ReactNode }
  entry: {
    title?: ReactNode
    note?: ReactNode
    fields: { label: ReactNode; value: ReactNode; wide?: boolean }[]
  }
  rows: HitRow[]
  /** What ← and → do: « correspondance précédente ou suivante ». */
  keysLabel: string
  /** The required reason, « Écarter (faux positif) » and « Confirmer », of the same weight. */
  decide: ReactNode
  /** A reason typed and not saved (D0 v74): its closings and its moves ask first. */
  unsaved?: Unsaved
} & WithLocale) {
  const id = useId()
  const layer = useModalLayer(open)
  const { ask, question } = useUnsavedQuestion(unsaved, open, locale)
  const now = useRef(onClose)
  now.current = onClose
  const close = useCallback(() => ask(() => now.current()), [ask])
  const ref = useModal(layer.ready, close, layer.scrim, '.iv-sidepanel__title')
  // Full screen, as the piece viewer: « Retour » in the browser closes it. With a reason not
  // saved, its entry comes back before the question, as in SidePanel.
  const [again, setAgain] = useState(0)
  const pending = useRef(unsaved)
  pending.current = unsaved
  useBackCloses(
    layer.ready,
    () => {
      if (pending.current) setAgain((n) => n + 1)
      close()
    },
    again,
  )
  const through = (step: PanelStep): PanelStep => {
    const go = step.onClick
    return go ? { label: step.label, onClick: () => ask(go) } : step
  }
  // Another match, while open, is said aloud (its title and its position); the focus stays.
  const said = useRef<string | null>(null)
  const [say, setSay] = useState('')
  useEffect(() => {
    if (!layer.ready) {
      said.current = null
      setSay('')
      return
    }
    const box = ref.current as HTMLElement | null
    const read = (selector: string) => box?.querySelector(selector)?.textContent ?? ''
    const now = `${read('.iv-sidepanel__title')}, ${read(`[id="${id}-p"]`)}`
    if (said.current !== null && said.current !== now) setSay(now)
    said.current = now
  })
  const steps = useRef({ previous, next })
  steps.current = { previous, next }
  useEffect(() => {
    if (!layer.ready) return
    const onKey = (event: KeyboardEvent) => {
      if (!onTop(layer.scrim.current) || !freeKey(event)) return
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      // From the head only (its title, the chevrons): in the body, the arrows scroll (D0 v63).
      const target = event.target instanceof Element ? event.target : null
      if (!target?.closest('.iv-sidebyside__bar')) return
      const step = event.key === 'ArrowLeft' ? steps.current.previous : steps.current.next
      const go = step.onClick
      if (!go) return
      event.preventDefault()
      ask(go)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [layer.ready, layer.scrim, ask])
  if (!open) return question || null
  return (
    <>
      {layer.place(
        // biome-ignore lint/a11y/noStaticElementInteractions: a click on the scrim closes, beside Escape and the close button
        <div
          ref={layer.scrim}
          className="iv-scrim iv-scrim--modal iv-scrim--viewer"
          onMouseDown={(event) => event.target === event.currentTarget && close()}
        >
          <section
            ref={ref as unknown as { current: HTMLElement | null }}
            className="iv-sidebyside"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-t`}
          >
            <div className="iv-sidebyside__bar">
              <div className="iv-sidepanel__titles">
                <h2 className="iv-sidepanel__title" id={`${id}-t`} tabIndex={-1}>
                  {title}
                </h2>
                {sub && <span className="iv-sidepanel__sub">{sub}</span>}
                <span className="iv-sr" aria-live="polite">
                  {say}
                </span>
              </div>
              <PanelNav
                axis="horizontal"
                position={position}
                positionId={`${id}-p`}
                previous={through(previous)}
                next={through(next)}
                closeLabel={tx('ui.compare.close', locale)}
                onClose={close}
              />
            </div>
            {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the body scrolls alone, by the keyboard too (axe, scrollable-region-focusable, at 390 px) */}
            <div className="iv-sidebyside__body" tabIndex={0}>
              <div className="iv-sidebyside__sides">
                <section className="iv-sidebyside__side" aria-labelledby={`${id}-g`}>
                  <h3 id={`${id}-g`}>{person.title ?? tx('ui.hit.person', locale)}</h3>
                  {person.note && <p>{person.note}</p>}
                  <div className="iv-sidebyside__doc">{person.doc}</div>
                </section>
                <section className="iv-sidebyside__side" aria-labelledby={`${id}-d`}>
                  <h3 id={`${id}-d`}>{entry.title ?? tx('ui.hit.entry', locale)}</h3>
                  {entry.note && <p>{entry.note}</p>}
                  <dl className="iv-sidebyside__entry">
                    {entry.fields.map((field, index) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: an entry's fields never move
                      <div key={index} className={field.wide ? 'is-wide' : undefined}>
                        <dt>{field.label}</dt>
                        <dd>{field.value}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              </div>
              <HitGrid rows={rows} locale={locale} />
              <Keys
                locale={locale}
                keys={[
                  // The arrows change the match from the head only (D0 v63, v65).
                  {
                    keys: ['←', '→'],
                    label: fill(tx('ui.sidebyside.keys.from', locale), { label: keysLabel }),
                  },
                  { keys: [tx('ui.keys.escape', locale)], label: tx('ui.keys.close', locale) },
                ]}
              />
            </div>
            <div className="iv-sidebyside__foot">{decide}</div>
          </section>
        </div>,
      )}
      {question}
    </>
  )
}

// ---------- PipelineBoard, QueueRow ----------

export type Deal = {
  id: string
  name: string
  fund: string
  /** Already formatted. */
  amount: string
  /** None for a card read only (a client's own subscription shown to the firm, D2 v133). */
  href?: string
  owner?: ReactNode
  age: ReactNode
  assignee: ReactNode
}

/** A card's content, the same whether the card is a link or read only. */
function DealBody({ deal }: { deal: Deal }) {
  return (
    <>
      <span className="iv-dealcard__name">{deal.name}</span>
      <span className="iv-dealcard__fund">{deal.fund}</span>
      <span className="iv-dealcard__amount">{deal.amount}</span>
      {deal.owner}
      <span className="iv-dealcard__row">
        {deal.age}
        {deal.assignee}
      </span>
    </>
  )
}

export type BoardScope = 'mine' | 'all'
export type BoardSort = 'age' | 'amount' | 'name'

/**
 * BoardTools (D0 v58): over a board or a work list, above its filters, « Moi / Tous » (« Moi »
 * by default: what is assigned to me) and « Trier par » (the age in the status by default, the
 * amount, the name). The screen keeps both in the address and sorts the cards.
 */
export function BoardTools({
  label,
  scope,
  onScope,
  sort,
  onSort,
  locale,
}: {
  /** The toggle's name: « Souscriptions affichées ». */
  label: string
  scope: BoardScope
  onScope: (scope: BoardScope) => void
  /** Left out with `onSort`: a list that does not sort. */
  sort?: BoardSort
  onSort?: (sort: BoardSort) => void
} & WithLocale) {
  return (
    <div className="iv-board__tools">
      <SegmentedControl
        label={label}
        value={scope}
        onChange={onScope}
        options={[
          { value: 'mine', label: tx('ui.board.mine', locale) },
          { value: 'all', label: tx('ui.board.all', locale) },
        ]}
      />
      {sort && onSort && (
        <Select
          label={tx('ui.board.sort', locale)}
          value={sort}
          onChange={(event) => onSort(event.target.value as BoardSort)}
          options={(['age', 'amount', 'name'] as const).map((value) => ({
            value,
            label: tx(`ui.board.sort.${value}`, locale),
          }))}
          locale={locale}
        />
      )}
    </div>
  )
}

/**
 * PipelineBoard: the subscriptions by status, one column each with its count; the board
 * scrolls sideways when the columns do not fit (seven statuses at 1440 px, D3). Each column
 * lists all its cards, with no « voir plus » (D0 v58): past `--board-list-max` (560 px) its list
 * scrolls alone, named (« Dossier en cours, 7 souscriptions ») and focusable for the keyboard.
 * `tools`: a BoardTools, over the board.
 */
export function PipelineBoard({
  label,
  columns,
  empty,
  tools,
  linkAs: As = 'a',
  level = 3,
  locale,
}: {
  /** The columns' level: 2 where the board is the page's own content (RGAA 9.1). */
  level?: 2 | 3
  label: string
  columns: { status: string; deals: Deal[] }[]
  /** « Aucune souscription ». */
  empty: string
  tools?: ReactNode
  linkAs?: ElementType
} & WithLocale) {
  const base = useId()
  const Head = level === 2 ? 'h2' : 'h3'
  // A card half hidden by the board's edge is scrolled fully into view when it takes the focus.
  const reveal = (event: FocusEvent<HTMLElement>) =>
    event.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  const board = (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling board is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className="iv-board" role="region" aria-label={label} tabIndex={0}>
      {columns.map((column, index) => (
        <section
          key={column.status}
          className="iv-board__col"
          aria-labelledby={`${base}-col-${index}`}
        >
          <Head className="iv-board__head" id={`${base}-col-${index}`}>
            {column.status} <span>{column.deals.length}</span>
          </Head>
          <ul
            className="iv-board__list"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: a list that scrolls alone takes the focus (D0 v58)
            tabIndex={0}
            aria-label={fill(
              tx(column.deals.length === 1 ? 'ui.board.list.one' : 'ui.board.list.many', locale),
              { status: column.status, count: column.deals.length },
            )}
          >
            {column.deals.length === 0 ? (
              <li className="iv-board__empty">{empty}</li>
            ) : (
              column.deals.map((deal) => (
                <li key={deal.id}>
                  {deal.href ? (
                    <As className="iv-dealcard" href={deal.href} onFocus={reveal}>
                      <DealBody deal={deal} />
                    </As>
                  ) : (
                    <div className="iv-dealcard">
                      <DealBody deal={deal} />
                    </div>
                  )}
                </li>
              ))
            )}
          </ul>
        </section>
      ))}
    </div>
  )
  if (!tools) return board
  return (
    <>
      {tools}
      {board}
    </>
  )
}

export type QueueTask = {
  id: string
  task: string
  subject: string
  detail?: string
  age: ReactNode
  assignee: ReactNode
  mine?: boolean
  actions: ReactNode
}

/** QueueTable: the work queue of a team, oldest first, each task with its age and its assignee. */
export function QueueTable({
  id,
  caption,
  note,
  tasks,
  locale,
}: {
  id: string
  caption: ReactNode
  note?: ReactNode
  tasks: QueueTask[]
} & WithLocale) {
  const headers = [
    tx('ui.queue.task', locale),
    tx('ui.queue.subject', locale),
    tx('ui.queue.age', locale),
    tx('ui.queue.assignee', locale),
  ]
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className="iv-datatable-wrap" role="region" aria-labelledby={id} tabIndex={0}>
      <table className="iv-datatable iv-queue">
        <caption id={id}>
          {caption}
          {note && <small>{note}</small>}
        </caption>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col">
                {header}
              </th>
            ))}
            <th scope="col">
              <span className="iv-sr">{tx('ui.queue.actions', locale)}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <tr key={task.id} className={task.mine ? 'is-mine' : undefined}>
              <td data-label={headers[0]}>
                <span className="iv-queue__task">{task.task}</span>
              </td>
              <td data-label={headers[1]}>
                {task.subject}
                {task.detail && <small>{task.detail}</small>}
              </td>
              <td data-label={headers[2]}>{task.age}</td>
              <td data-label={headers[3]}>{task.assignee}</td>
              <td>
                <div className="iv-queue__actions">{task.actions}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
