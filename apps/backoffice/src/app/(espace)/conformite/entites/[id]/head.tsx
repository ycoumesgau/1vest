import { Gate, Icon, OwnerBadge } from '@1vest/ui'
import Link from 'next/link'
import type { InvestorFile, Subscription } from '../../../../../lib/core'
import type { Words } from '../../../../../lib/say'
import { fileGate, subscriptionGate } from '../../../../../lib/states'
import { pendingHits, ScreeningValue } from '../../dossiers/[id]/parts'

/**
 * BO-42's head (D3 v174 `BO-42-entite`): the entity, its file's status and who is to act, its
 * client group, who prepares the file and since when, the linked subscription, the screening, and
 * the two gates, then « Avant la décision » with the count by tab.
 */
export function EntityHead({
  file,
  name,
  order,
  orderWords,
  who,
  before,
  draft = null,
  w,
}: {
  file: InvestorFile
  name: string
  order: Subscription | null
  /** « 1vest Scale-up Fund IV, 5 000 000,00 € ». */
  orderWords: string
  who: (userId: string | null | undefined) => string
  /** The actions before the decision: in « Pièces », on this tab, in « Points à vérifier… ». */
  before: { pieces: number; here: number; decision: number } | null
  /**
   * A draft (D3 v236, #1238): the blocks already decidable (none while nothing is sent), the
   * actions on this tab, and since when the team prepares it.
   */
  draft?: { blocks: 'none' | 'ownership' | 'people' | 'both'; here: number; since: string } | null
  w: Words
}) {
  const { say, locale } = w
  const review = file.review
  const fileState = fileGate(file)
  const subState = order ? subscriptionGate(order) : null
  const mine =
    ['submitted', 'in_review'].includes(file.status) ||
    pendingHits(file).length > 0 ||
    (draft?.here ?? 0) > 0
      ? ((w.me?.staffRoles as string[] | undefined)?.includes('compliance') ?? false)
      : false
  const tone =
    file.status === 'approved' ? 'success' : file.status === 'rejected' ? 'error' : 'info'
  const total = before ? before.pieces + before.here + before.decision : 0
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{name}</h2>
        {draft ? (
          <span className="iv-badge iv-badge--plain">{say('bo.own.draft.badge')}</span>
        ) : (
          <span className={`iv-badge iv-badge--${tone}`}>
            {say(`bo.file.status.${file.status}`)}
          </span>
        )}
        {mine ? (
          <OwnerBadge owner="me" label="" icon="person" locale={locale} />
        ) : (
          // Nothing sent yet (v236 state 1): the client's team acts, not compliance.
          draft?.blocks === 'none' && (
            <OwnerBadge
              owner="other"
              label={say('bo.own.draft.owner')}
              icon="group"
              locale={locale}
            />
          )
        )}
      </div>
      <div className="bo-cols bo-cols--2">
        <dl className="iv-kv">
          {review?.clientGroup && (
            <>
              <dt>{say('bo.rev.group')}</dt>
              <dd>{review.clientGroup.name}</dd>
            </>
          )}
          {review && review.preparedBy.length > 0 && (
            <>
              <dt>{say('bo.rev.prepared')}</dt>
              <dd>
                {review.preparedBy
                  .map((p) => say('bo.rev.prepared.value', { name: p.name, date: w.date(p.since) }))
                  .join(say('bo.rev.prepared.sep'))}
              </dd>
            </>
          )}
          {order && (
            <>
              <dt>{say('bo.file.order')}</dt>
              <dd>
                <Link className="iv-link" href={`/souscriptions/${order.id}`}>
                  {order.reference}
                </Link>
                {orderWords && say('bo.file.order.words', { words: orderWords })}
              </dd>
            </>
          )}
          <dt>{say('bo.file.screening')}</dt>
          <dd>{draft ? say('bo.own.draft.screening') : <ScreeningValue file={file} w={w} />}</dd>
        </dl>
        <div className="iv-gates">
          <Gate
            name={say('bo.gate.file.long')}
            state={fileState}
            locale={locale}
            {...(draft ? { stateLabel: say('bo.own.draft.gate') } : {})}
            by={
              draft
                ? say('bo.own.draft.gate.by', { date: w.date(draft.since) })
                : fileState === 'ok' && file.approvedAt
                  ? say('bo.gate.by.team.done', {
                      team: say('bo.owner.compliance'),
                      who: who(file.approvedBy),
                      date: w.date(file.approvedAt),
                    })
                  : say('bo.gate.by.since', {
                      team: say('bo.owner.compliance'),
                      date: w.date(file.updatedAt),
                    })
            }
          />
          {order && subState && (
            <Gate
              name={say('bo.gate.subscription')}
              state={subState}
              locale={locale}
              by={
                subState === 'ok' && order.middleOfficeCheckedAt
                  ? say('bo.gate.by.team.done', {
                      team: say('bo.owner.middle_office'),
                      who: who(order.middleOfficeCheckedBy),
                      date: w.date(order.middleOfficeCheckedAt),
                    })
                  : say('bo.gate.by.since', {
                      team: say('bo.owner.middle_office'),
                      date: w.date(order.statusChangedAt),
                    })
              }
            />
          )}
        </div>
      </div>
      {draft && draft.here > 0 && (
        <p className="iv-todo bo-todo-sep" role="status">
          <Icon name="flag" className="iv-todo__icon" />
          <span>
            <b>
              {say(draft.here === 1 ? 'bo.own.draft.todo.one' : 'bo.own.draft.todo', {
                n: draft.here,
                blocks: draft.blocks === 'none' ? '' : say(`bo.own.draft.blocks.${draft.blocks}`),
              })}
            </b>
            {say('bo.own.draft.todo.then')}
          </span>
        </p>
      )}
      {before && (
        <p className="iv-todo bo-todo-sep" role="status">
          <Icon name="flag" className="iv-todo__icon" />
          <span>
            <b>
              {total === 0
                ? say('bo.file.todo.none')
                : say(total === 1 ? 'bo.file.todo.one' : 'bo.file.todo.many', { n: total })}
            </b>{' '}
            {[
              before.pieces > 0 && say('bo.rev.before.pieces', { n: before.pieces }),
              before.here > 0 && say('bo.rev.before.here', { n: before.here }),
              before.decision > 0 && say('bo.rev.before.decision', { n: before.decision }),
            ]
              .filter(Boolean)
              .join(say('bo.cat.sep'))}
            {total > 0 && say('bo.rev.before.stop')}
            {total > 0 && (
              <ThenDecision href={`/conformite/dossiers/${file.id}?onglet=decision`} w={w} />
            )}
          </span>
        </p>
      )}
    </div>
  )
}

/** « La décision s'ouvre ensuite dans Points à vérifier et décision. », the tab linked. */
function ThenDecision({ href, w }: { href: string; w: Words }) {
  const [head, tail] = w.say('bo.rev.before.then', { link: '\u0000' }).split('\u0000')
  return (
    <>
      {head}
      <Link className="iv-link" href={href}>
        {w.say('bo.file.tab.decision')}
      </Link>
      {tail}
    </>
  )
}
