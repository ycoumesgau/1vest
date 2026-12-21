import { Icon } from '@1vest/ui'
import type { CheckLine, Signatories, Subscription, TimelineLine } from '../../../../lib/core'
import type { Words } from '../../../../lib/say'

/**
 * BO-22's side column (D3 v174 `BO-22-institutionnel`, #721 point 29): « Signatures du bulletin »,
 * from INV-68's read served to the back office, and « Avancement », the five phases of an LP
 * order as its statuses and its timeline say them.
 */

const OFFICES = new Set(['president', 'chief_executive', 'manager'])
const STEPS = [
  'initiated',
  'invited',
  'vehicle_selected',
  'kyb_in_progress',
  'awaiting_signature',
  'signed',
  'commitment_confirmed',
] as const
type Step = (typeof STEPS)[number]

/** Where an order stands among the steps; `compliance_approved` waits on the signatures. */
const POSITION: Record<string, Step> = {
  initiated: 'initiated',
  invited: 'invited',
  vehicle_selected: 'vehicle_selected',
  kyb_in_progress: 'kyb_in_progress',
  compliance_approved: 'awaiting_signature',
  awaiting_signature: 'awaiting_signature',
  signed: 'signed',
  commitment_confirmed: 'commitment_confirmed',
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')

export function SignaturesBox({
  view,
  rule,
  w,
}: {
  view: Signatories | null
  /** Line 16's rule (`one_of_n`, `two_of_n`, `delegation`), for the box's first words. */
  rule: string | null
  w: Words
}) {
  const { say } = w
  if (!view)
    return (
      <section className="iv-sign iv-sign--compact iv-wide">
        <h3 className="iv-sign__title">{say('bo.inst.sign.title')}</h3>
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.inst.sign.unavailable')}</span>
        </p>
      </section>
    )
  const ruleWords =
    (rule === 'delegation' && view.rule.needed === 2
      ? say('bo.inst.rule.delegation.two')
      : rule
        ? say(`bo.inst.rule.${rule}`)
        : '') || ''
  const counted = say(view.rule.done === 1 ? 'bo.inst.sign.rule' : 'bo.inst.sign.rule.many', {
    rule: ruleWords,
    done: view.rule.done,
    needed: view.rule.needed,
  })
  const signed = view.signers.filter((x) => x.state === 'signed' && !x.onPaper)
  // « Chacun a lu… » only when `core` holds a reading before the signature for every signer.
  const allRead = signed.length > 0 && signed.every((x) => (x.readings ?? []).length > 0)
  return (
    <section className="iv-sign iv-sign--compact iv-wide">
      <h3 className="iv-sign__title">{say('bo.inst.sign.title')}</h3>
      <p className="iv-sign__rule">
        {counted}
        {allRead && ` ${say('bo.inst.sign.read')}`}
      </p>
      {view.paper && (
        <p className="iv-sign__rule">
          {say('bo.inst.sign.paper.deposited', {
            date: w.date(`${view.paper.signedOn}T12:00:00Z`),
            deposited: w.date(view.paper.depositedAt),
          })}
        </p>
      )}
      {view.signers.length === 0 ? (
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.inst.sign.none')}</span>
        </p>
      ) : (
        <ul className="iv-signers">
          {view.signers.map((x) => {
            const office =
              x.role && OFFICES.has(x.role)
                ? say(`bo.inst.role.${x.role}.${x.civility === 'Mme' ? 'f' : 'm'}`)
                : ''
            const when =
              x.state === 'signed' && x.signedAt
                ? x.onPaper
                  ? say('bo.inst.sign.paper', { date: w.date(x.signedAt) })
                  : say('bo.inst.sign.at', { date: w.date(x.signedAt), time: w.time(x.signedAt) })
                : ''
            const meta = [office, when].filter(Boolean).join('. ')
            return (
              <li className="iv-signer" key={x.name}>
                <span className="iv-avatar" aria-hidden="true">
                  {initials(x.name)}
                </span>
                <span className="iv-signer__text">
                  <span className="iv-signer__name">{x.name}</span>
                  {meta && <span className="iv-signer__meta">{meta}</span>}
                </span>
                <span
                  className={`iv-badge iv-badge--${x.state === 'signed' ? 'success' : x.state === 'to_sign' ? 'warning' : 'neutral'}`}
                >
                  {say(`bo.inst.sign.state.${x.state}`)}
                </span>
                {x.state === 'signed' && !x.onPaper && (x.readings ?? []).length > 0 && (
                  <ul className="bo-reads" aria-label={say('bo.inst.sign.reads')}>
                    {(x.readings ?? []).map((r) => (
                      <li key={r.category}>
                        {readingName(r, w)}
                        <span>
                          {say('bo.inst.sign.readAt', {
                            date: w.date(r.readAt),
                            time: w.time(r.readAt),
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** « Règlement du fonds, version de 03/2026 », « Bulletin de souscription du 06/11/2026 ». */
function readingName(r: { category: string; publishedAt: string | null }, w: Words): string {
  const { say } = w
  if (!r.publishedAt) return say(`bo.inst.read.${r.category}`) || r.category
  const month = new Date(r.publishedAt).toLocaleDateString('fr-FR', {
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  })
  return (
    say(`bo.inst.read.${r.category}.dated`, { month, date: w.date(r.publishedAt) }) || r.category
  )
}

/** The latest timeline row that moved the order to `status`. */
function movedTo(events: TimelineLine[], status: string) {
  return events
    .filter((e) => (e.after as { status?: string } | null)?.status === status)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]
}

export function ProgressBox({
  s,
  events,
  holder,
  approvedAt,
  lastSignatureAt,
  w,
}: {
  s: Subscription
  events: TimelineLine[]
  holder: string
  approvedAt: string | null
  lastSignatureAt: string | null
  w: Words
}) {
  const { say } = w
  const at = POSITION[s.status]
  // An order refused or cancelled shows no progress: the head says its status.
  if (!at) return null
  const now = STEPS.indexOf(at)
  const metaOf = (step: Step): string => {
    const row = movedTo(events, step)
    const date = row ? w.date(row.occurredAt) : ''
    switch (step) {
      case 'initiated':
        return say('bo.inst.step.meta.initiated', { date: w.date(s.createdAt) })
      case 'invited':
        return row ? say('bo.inst.step.meta.invited', { date }) : ''
      case 'vehicle_selected':
        return row ? say('bo.inst.step.meta.vehicle_selected', { date, entity: holder }) : ''
      case 'kyb_in_progress':
        return approvedAt
          ? say('bo.inst.step.meta.kyb_in_progress', { date: w.date(approvedAt) })
          : ''
      case 'awaiting_signature':
        return lastSignatureAt
          ? say('bo.inst.step.meta.awaiting_signature', {
              date: w.date(lastSignatureAt),
              time: w.time(lastSignatureAt),
            })
          : ''
      case 'commitment_confirmed':
        return row ? say('bo.inst.step.meta.commitment_confirmed', { date }) : ''
      default:
        return ''
    }
  }
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.inst.steps.title')}</h2>
      </div>
      <ol className="iv-timeline">
        {STEPS.map((step, i) => {
          const state = i < now ? 'done' : i === now ? 'current' : 'todo'
          const meta =
            state === 'current' && step !== 'commitment_confirmed'
              ? say('bo.inst.step.meta.current', {
                  date: w.date(s.statusChangedAt),
                  team: say(`bo.owner.${s.ownerRole ?? 'middle_office'}`) || '',
                })
              : state === 'done' || step === 'commitment_confirmed'
                ? metaOf(step)
                : ''
          return (
            <li
              key={step}
              className={`iv-tl iv-tl--${state}`}
              aria-current={state === 'current' ? 'step' : undefined}
            >
              <span className="iv-tl__dot">{state === 'done' && <Icon name="check" />}</span>
              <div className="iv-tl__body">
                <span className="iv-tl__label">
                  <span className="iv-sr">{say(`bo.inst.steps.${state}`)}</span>
                  {say(`bo.inst.step.${step}`)}
                </span>
                {meta && <span className="iv-tl__meta">{meta}</span>}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** Line 16's rule, for the signatures' box. */
export const ruleOf = (lines: CheckLine[] | null) =>
  lines?.find((l) => l.n === 16)?.params?.rule ?? null
