import { Badge, Icon, StatusBanner } from '@1vest/ui'
import Link from 'next/link'
import type { ReactNode } from 'react'
import type { Requirement } from '../../../../../lib/core'
import type { Namer } from '../../../../../lib/risk'
import type { Words } from '../../../../../lib/say'

/**
 * BO-41 « Pièces » beyond a piece to accept: a waiver the entity's team asked (D3 v210
 * `BO-42-dispense-etats`, #1000) and a piece whose INV-66 section the client reviews (D3 v227
 * `BO-41-piece-section-revue-etats`, #1192).
 */

/** Where a waiver stands on an item: asked, given, or refused and the item asked again. */
export type WaiverState = 'asked' | 'waived' | 'again'

export function waiverState(r: Requirement): WaiverState | null {
  if (r.status === 'waiver_requested') return 'asked'
  if (r.status === 'waived') return 'waived'
  if (r.status === 'requested' && r.waiver?.refused) return 'again'
  return null
}

/** The 409 `core` answers a decision on a piece its section took back (D3 v227 state 3). */
export const HELD_CONFLICT = 'conflict.wrong_status.section_to_review'

const at = (iso: string, w: Words) => ({ date: w.date(iso), time: w.time(iso) })

/** « Paul Estève, préparateur de l'équipe de Corbélie Participations SAS, le 05/11/2026 à 14:12 ». */
function askedWho(r: Requirement, entity: string, w: Words) {
  const asked = r.waiver?.asked
  if (!asked) return null
  const name = asked.by ?? entity
  return r.addresseeRole === 'lp_preparer' && entity
    ? w.say('bo.waiver.asked.who.preparer', { name, entity, ...at(asked.at, w) })
    : w.say('bo.waiver.asked.who', { name, ...at(asked.at, w) })
}

/** The team's reason, as typed: the item's while it waits, its ask's once decided. */
const askedReason = (r: Requirement) => r.waiverRequestReason ?? r.waiver?.asked.text ?? ''

/** In place of the document: the team's request, or what became of it (D3 v210 2 and 6). */
export function WaiverPage({
  r,
  entity,
  namer,
  w,
}: {
  r: Requirement
  entity: string
  namer: Namer
  w: Words
}) {
  const { say } = w
  const state = waiverState(r)
  const asked = r.waiver?.asked
  if (!state || (state === 'waived' && !asked)) return null
  if (state === 'asked')
    return (
      <Box title={say('bo.waiver.asked.title')} badge={say('bo.waiver.asked.badge')} tone="warning">
        <dl className="iv-kv iv-kv--stacked">
          <dt>{say('bo.waiver.asked.by')}</dt>
          <dd>{askedWho(r, entity, w)}</dd>
          <dt>{say('bo.waiver.asked.reason')}</dt>
          <dd>{say('bo.waiver.asked.reason.text', { reason: askedReason(r) })}</dd>
        </dl>
      </Box>
    )
  const step = asked
    ? say(state === 'waived' ? 'bo.waiver.step' : 'bo.waiver.again.asked.text', {
        name: asked.by ?? entity,
        reason: askedReason(r),
        ...at(asked.at, w),
      })
    : ''
  if (state === 'waived')
    return (
      <Box
        title={say('bo.waiver.waived.title')}
        badge={say('bo.waiver.waived.badge')}
        tone="success"
      >
        <dl className="iv-kv iv-kv--stacked">
          <dt>{say('bo.waiver.asked.by')}</dt>
          <dd>{step}</dd>
          {r.decidedAt && (
            <>
              <dt>{say('bo.waiver.waived.by')}</dt>
              <dd>
                {say('bo.waiver.waived.who', {
                  name: namer(r.decidedBy ?? null) ?? '',
                  ...at(r.decidedAt, w),
                })}
              </dd>
            </>
          )}
          <dt>{say('bo.waiver.waived.reason')}</dt>
          <dd>{r.waivedReason}</dd>
        </dl>
      </Box>
    )
  const refused = r.waiver?.refused
  if (!refused) return null
  const by = namer(refused.byId) ?? refused.by ?? ''
  return (
    <Box title={say('bo.waiver.again.title')} badge={say('bo.waiver.again.badge')} tone="warning">
      <dl className="iv-kv iv-kv--stacked">
        <dt>{say('bo.waiver.again.asked')}</dt>
        <dd>{step}</dd>
        <dt>{say('bo.waiver.again.refused')}</dt>
        <dd>{say('bo.waiver.again.refused.text', { name: by, ...at(refused.at, w) })}</dd>
      </dl>
      {refused.text && (
        <ol className="iv-msgs" aria-label={say('bo.waiver.again.thread')}>
          <li className="iv-msg iv-msg--mine">
            <p className="iv-msg__who">
              {by}{' '}
              <time dateTime={refused.at}>
                {say('bo.waiver.again.at', { date: w.date(refused.at), time: w.time(refused.at) })}
              </time>
            </p>
            <div className="iv-msg__body">{refused.text}</div>
          </li>
        </ol>
      )}
      <p className="iv-note">
        <Icon name="clock" />
        <span>{say('bo.waiver.again.wait')}</span>
      </p>
    </Box>
  )
}

function Box({
  title,
  badge,
  tone,
  children,
}: {
  title: string
  badge: string
  tone: 'warning' | 'success'
  children: ReactNode
}) {
  return (
    <div className="iv-box bo-waiver-box">
      <div className="iv-box__head">
        <h3 className="iv-box__title">{title}</h3>
        <Badge tone={tone}>{badge}</Badge>
      </div>
      {children}
    </div>
  )
}

/**
 * « Décision » beside a waiver (D3 v210 2, 6, 7): two gestes for compliance while it waits, the
 * sentence of BO-41-regard-etats for anyone else, what became of it once decided.
 */
export function WaiverDecision({
  r,
  canWaive,
  here,
  namer,
  meId,
  w,
}: {
  r: Requirement
  canWaive: boolean
  here: string
  namer: Namer
  meId: string | undefined
  w: Words
}) {
  const { say } = w
  const state = waiverState(r)
  if (!state) return null
  if (state === 'waived') {
    if (!r.decidedAt) return null
    const date = w.date(r.decidedAt)
    return (
      <>
        <h3>{say('bo.waiver.decision')}</h3>
        <p className="iv-note">
          <Icon name="check-circle" />
          <span>
            {r.decidedBy && r.decidedBy === meId
              ? say('bo.waiver.waived.done.me', { date })
              : say('bo.waiver.waived.done', { name: namer(r.decidedBy ?? null) ?? '', date })}
          </span>
        </p>
      </>
    )
  }
  if (state === 'again')
    return (
      <>
        <h3>{say('bo.waiver.decision')}</h3>
        <p className="iv-note">
          <Icon name="hourglass" />
          <span>{say('bo.waiver.again.decision')}</span>
        </p>
      </>
    )
  if (!canWaive)
    return (
      <>
        <h3>{say('bo.waiver.decision')}</h3>
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.waiver.not_mine')}</span>
        </p>
      </>
    )
  const piece = `${here}&piece=${encodeURIComponent(r.id)}`
  return (
    <>
      <h3>{say('bo.waiver.decision')}</h3>
      <p className="iv-note">
        <Icon name="info" />
        <span>{say('bo.waiver.decision.lead')}</span>
      </p>
      <div className="bo-actions bo-waiver-actions">
        <Link
          className="iv-button iv-button--primary"
          href={`${piece}&dispense=donner`}
          scroll={false}
        >
          {say('bo.waiver.give')}
        </Link>
        <Link
          className="iv-button iv-button--secondary"
          href={`${piece}&dispense=refuser`}
          scroll={false}
        >
          {say('bo.waiver.refuse')}
        </Link>
      </div>
      <p className="bo-sub">{say('bo.waiver.note')}</p>
    </>
  )
}

/** « Demande de l'équipe » atop both panels: who asked, the day, the reason as typed. */
export function WaiverRequest({ r, entity, w }: { r: Requirement; entity: string; w: Words }) {
  const asked = r.waiver?.asked
  if (r.status !== 'waiver_requested' || !asked) return null
  return (
    <dl className="iv-kv iv-kv--stacked">
      <dt>{w.say('bo.waiver.panel.request')}</dt>
      <dd>
        {w.say('bo.waiver.panel.request.text', {
          name: asked.by ?? entity,
          date: w.date(asked.at),
          reason: askedReason(r),
        })}
      </dd>
    </dl>
  )
}

/**
 * In place of « Accepter la pièce », « Refuser » and « Dispenser » on a piece whose section the
 * client reviews (D3 v227 states 1 to 3): the reason `core` gives with the link to the ownership,
 * or, after a decision refused for it, the error.
 */
export function HeldNote({
  r,
  fileId,
  conflict,
  w,
}: {
  r: Requirement
  fileId: string
  conflict: boolean
  w: Words
}) {
  const { say } = w
  const reason = r.heldReason ?? null
  if (conflict) {
    const since = reason
      ? w.date(reason.at) === w.date(new Date().toISOString())
        ? w.time(reason.at)
        : say('bo.held.since.day', { date: w.date(reason.at) })
      : null
    return (
      <StatusBanner tone="error" title={say('bo.held.conflict.title')} locale={w.locale}>
        {since ? say('bo.held.conflict.text', { since }) : say('bo.held.conflict.text.now')}
      </StatusBanner>
    )
  }
  return (
    <StatusBanner tone="info" title={say('bo.held.title')} locale={w.locale}>
      {say('bo.held.text')}
      {reason && (
        <>
          {' '}
          {say(`bo.held.reason.${reason.kind}`, {
            payer: reason.payer,
            entity: reason.entity,
            date: w.date(reason.at),
          })}{' '}
          <Link className="iv-link" href={`/conformite/entites/${encodeURIComponent(fileId)}`}>
            {say('bo.held.link')}
          </Link>
        </>
      )}
    </StatusBanner>
  )
}
