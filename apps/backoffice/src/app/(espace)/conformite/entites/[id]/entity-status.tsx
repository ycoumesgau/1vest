import { Icon } from '@1vest/ui'
import {
  drawn,
  type EntityStatus,
  type EntityStatusRow,
  type Ownership,
  type StatusDecision,
  statusRowOf,
} from '../../../../../lib/ownership'
import type { Words } from '../../../../../lib/say'
import { Gesture, Opens, panelHref } from './ownership'

type Who = (user: { id: string; name: string | null } | null) => string

/** « Cotée, ou filiale d'une société cotée » and the others, joined as the box lists them. */
export const statusNames = (statuses: readonly EntityStatus[], w: Words) =>
  statuses.map((s) => w.say(`bo.st.status.${s}`)).join(w.say('bo.own.links.sep'))

/** « déclarée cotée » as a panel's sub says it, after the entity's name (D3 v232 4 bis, 4 ter). */
export const statusShort = (statuses: readonly EntityStatus[], w: Words) =>
  statuses.map((s) => w.say(`bo.st.short.${s}`)).join(w.say('bo.own.links.sep'))

/** What a confirmation rests on: « Liste … sur Euronext Paris, consultée le 11/11/2026. ». */
function sourceWords(d: StatusDecision, w: Words): string {
  const s = d.source
  if (!s) return ''
  if (s.kind === 'public') {
    return w.say('bo.st.confirmed.public', { source: s.name, day: w.date(s.consultedOn) })
  }
  return s.title ? w.say('bo.st.confirmed.document', { title: s.title }) : ''
}

/** Whether the team declared someone above the entity: the branch goes on from them. */
const heldBy = (o: Ownership, id: string) =>
  drawn(o).some((l) => l.to === id && l.status !== 'to_correct')

/**
 * The statuses the team declared on an entity it added, in the box of its node (D3 v232 4 to 4
 * quater): undecided, one card with « Confirmer le statut » and « Ne pas retenir » and the note
 * that the branch stops there; confirmed, one line per status with its source and « Annuler »;
 * not retained, the card back with the team, with compliance's reason and, when no one is above,
 * the warning that the branch is incomplete.
 */
export function EntityStatuses({
  o,
  id,
  fileId,
  who,
  w,
}: {
  o: Ownership
  id: string
  fileId: string
  who: Who
  w: Words
}) {
  const row = statusRowOf(o, id)
  if (!row || row.statuses.length === 0) return null
  const { say } = w
  const name = o.nodes.find((n) => n.id === id)?.name ?? ''
  const undecided = row.statuses.filter((s) => s.decision === null).map((s) => s.status)
  const confirmed = row.statuses.filter((s) => s.decision?.kind === 'confirmed')
  const notRetained = row.statuses.filter((s) => s.decision?.kind === 'not_retained')
  return (
    <>
      {confirmed.length > 0 && (
        <ul className="bo-lines">
          {confirmed.map((s, i) => (
            <li key={s.status}>
              <span>
                <b>{say(`bo.st.status.${s.status}`)}</b>
              </span>
              <span className="bo-sub">
                {[
                  sourceWords(s.decision as StatusDecision, w),
                  say('bo.st.confirmed.by', {
                    by: who(s.decision?.by ?? null),
                    date: w.date(s.decision?.at),
                  }),
                ]
                  .filter(Boolean)
                  .join(' ')}
              </span>
              {/* One « Annuler » takes back the confirmation, said once under its last line. */}
              {o.decidable && i === confirmed.length - 1 && (
                <span className="bo-row">
                  <Gesture
                    fileId={fileId}
                    action="cancel_entity_status"
                    field="organisationId"
                    value={id}
                    label={say('bo.st.cancel')}
                    variant="tertiary"
                  />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {undecided.length > 0 && (
        <UndecidedCard o={o} row={row} statuses={undecided} fileId={fileId} name={name} w={w} />
      )}
      {notRetained.length > 0 && (
        <div className="iv-proposal">
          <p className="iv-proposal__head">
            <Icon name="hourglass" />
            {say('bo.st.card.notRetained')}
          </p>
          <p>
            <b>
              {statusNames(
                notRetained.map((s) => s.status),
                w,
              )}
            </b>
            {say('bo.ctl.end')}
          </p>
          <p className="bo-sub">
            {say('bo.st.notRetained.by', {
              by: who(notRetained[0]?.decision?.by ?? null),
              date: w.date(notRetained[0]?.decision?.at),
              reason: notRetained[0]?.decision?.reason ?? '',
            })}
          </p>
        </div>
      )}
      {row.incomplete && (
        <p className="iv-note">
          <Icon name="warning" />
          <span>{say('bo.st.incomplete', { name })}</span>
        </p>
      )}
    </>
  )
}

/** « Statut déclaré par le client » (D3 v232 4): to decide, apart from the entity's link. */
function UndecidedCard({
  o,
  row,
  statuses,
  fileId,
  name,
  w,
}: {
  o: Ownership
  row: EntityStatusRow
  statuses: EntityStatus[]
  fileId: string
  name: string
  w: Words
}) {
  const { say } = w
  const by = row.declared?.by
  const role = by?.role === 'preparer' || by?.role === 'signatory' ? by.role : 'other'
  return (
    <>
      <div className="iv-proposal">
        <p className="iv-proposal__head">
          <Icon name="group" />
          {say('bo.st.card.declared')}
        </p>
        <p>
          <b>{statusNames(statuses, w)}</b>
          {say('bo.ctl.end')}
          {!heldBy(o, row.organisationId) && ` ${say('bo.st.nobodyAbove')}`}
        </p>
        <p className="iv-proposal__src">
          {say(`bo.st.declared.${role}`, {
            who: by?.name ?? '',
            at: w.dateTime(row.declared?.at),
          })}
        </p>
        {o.decidable && (
          <div className="iv-proposal__actions">
            <Opens
              href={panelHref(fileId, `confirmer-statut=${row.organisationId}`)}
              label={say('bo.st.confirm')}
              variant="primary"
            />
            <Opens
              href={panelHref(fileId, `ne-pas-retenir=${row.organisationId}`)}
              label={say('bo.st.notRetain')}
            />
          </div>
        )}
      </div>
      <p className="iv-note">
        <Icon name="hourglass" />
        <span>{say('bo.st.stops', { name })}</span>
      </p>
    </>
  )
}
