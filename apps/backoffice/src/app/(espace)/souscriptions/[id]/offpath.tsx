import { StatusBanner, TextArea } from '@1vest/ui'
import { clientKey } from '../../../../lib/contacts'
import type { Holder, Subscription } from '../../../../lib/core'
import { bo } from '../../../../lib/core'
import { heldOf, modeOf, personChoices, stepsOf, TAKE_OVER_MODES } from '../../../../lib/offpath'
import { short, type Words } from '../../../../lib/say'
import { Outcome, one, type Query } from '../../_parts/frame'
import { UrlDialog } from '../../_parts/overlay'
import { TakeOverForm } from '../../_parts/takeover'
import { cancelAction, takeOverAction } from '../../actions'

/** The longest reason `core` keeps (`REASON_MAX`). */
const REASON_MAX = 1000

/** Whether the address opens a dialog of « Autres actions » that `core` offers: its refusal is
 * then said in the dialog, not above the page. */
export const offPathOpen = (
  s: Pick<Subscription, 'actions'>,
  query: Record<string, string | string[] | undefined>,
) =>
  (!!one(query.reprendre) && s.actions.includes('take_over')) ||
  (!!one(query.annuler) && s.actions.includes('cancel'))

/**
 * The dialogs of « Autres actions » (D3 v111 `BO-21-reprise`, `BO-21-reprise-personne`, v114
 * `BO-21-annuler`), opened by the page's address (`?reprendre=`, `?annuler=1`) when `core`
 * offers the action to the caller; closing goes back to the page as it was.
 */
export async function OffPathDialogs({
  s,
  holder,
  name,
  here,
  query,
  w,
}: {
  s: Subscription
  holder: Pick<Holder, 'person'> | null
  name: string
  here: string
  query: Awaited<Query>
  w: Words
}) {
  const { say, locale } = w
  const lead = say('bo.off.lead', {
    reference: s.reference,
    name,
    status: say(`status.backoffice.${s.status}`),
  })
  const she = clientKey(holder) === '.f'
  // A refusal of `core`, or a field missing, said atop the dialog that kept what was typed.
  const error = one(query.erreur)
  const refused = error ? <Outcome query={{ erreur: error }} w={w} /> : null
  if (one(query.reprendre) && s.actions.includes('take_over')) {
    const people = await bo.expectedPeople(s.id)
    const step = (key: string) => ({ value: key, label: say(`status.backoffice.${key}`) })
    return (
      <UrlDialog
        close={here}
        title={say('bo.off.takeover')}
        form="bo21-reprise"
        submit={say('bo.off.takeover')}
        cancel={say('bo.close')}
        wide
        locale={locale}
      >
        <div className="bo-stack">
          {refused}
          <p>{lead}</p>
          <TakeOverForm
            id="bo21-reprise"
            action={takeOverAction}
            hidden={{ subscription: s.id, back: here }}
            modes={TAKE_OVER_MODES.map((m) => ({
              value: m,
              label: say(`bo.off.takeover.mode.${m}`),
            }))}
            mode={modeOf(one(query.reprendre))}
            steps={{
              back: stepsOf(s, 'back').map(step),
              force: stepsOf(s, 'force').map(step),
            }}
            step={one(query.etape) ?? ''}
            people={
              people
                ? personChoices(
                    people.people,
                    // Staff are named as the back office names them: « Sarah B. ».
                    { me: w.me ? short(w.me.user.displayName) : null, she, holder: name },
                    say,
                  )
                : null
            }
            person={one(query.personne) ?? ''}
            reason={one(query.motif) ?? ''}
            words={{
              mode: say('bo.off.takeover.mode'),
              step: say('bo.off.takeover.step'),
              noStep: say('bo.off.takeover.step.none'),
              person: say('bo.off.takeover.person'),
              noPerson: say('bo.off.takeover.person.none'),
              unread: say('bo.off.takeover.unread'),
              reason: say('bo.off.reason'),
              help: say('bo.off.reason.help'),
              locks: say('bo.off.takeover.locks'),
            }}
            max={REASON_MAX}
            locale={locale}
          />
        </div>
      </UrlDialog>
    )
  }
  if (one(query.annuler) && s.actions.includes('cancel')) {
    const payments = await bo.payments(s.id)
    const held = payments ? heldOf(payments) : null
    const advised = s.channel === 'advised'
    const whose = `${she ? 'f' : 'm'}${advised ? '.adviser' : ''}`
    const paid = payments === null ? 'unread' : held ? 'held' : 'none'
    return (
      <UrlDialog
        close={here}
        title={say('bo.off.cancel.title')}
        form="bo21-annuler"
        submit={say('bo.off.cancel.title')}
        cancel={say('bo.close')}
        danger
        wide
        locale={locale}
      >
        <div className="bo-stack">
          {refused}
          <p>{lead}</p>
          <form id="bo21-annuler" action={cancelAction} className="bo-stack">
            <input type="hidden" name="subscription" value={s.id} />
            <input type="hidden" name="back" value={here} />
            {advised && <input type="hidden" name="advised" value="1" />}
            <StatusBanner tone="warning" title={say('bo.off.cancel.final')} wide locale={locale}>
              {say('bo.off.cancel.final.text')}
            </StatusBanner>
            <TextArea
              name="reason"
              label={say('bo.off.cancel.internal')}
              help={say('bo.off.cancel.internal.help')}
              required
              rows={3}
              maxLength={REASON_MAX}
              defaultValue={one(query.motif) ?? ''}
              locale={locale}
            />
            <TextArea
              name="sharedReason"
              label={say(`bo.off.cancel.shared.${whose}`)}
              help={say(
                advised ? 'bo.off.cancel.shared.help.adviser' : 'bo.off.cancel.shared.help',
              )}
              required
              rows={2}
              maxLength={REASON_MAX}
              defaultValue={one(query.partage) ?? ''}
              locale={locale}
            />
            <dl className="iv-kv">
              <dt>{say('bo.off.cancel.paid')}</dt>
              <dd>
                {paid === 'held' && held
                  ? held.at
                    ? say('bo.off.cancel.paid.held', {
                        amount: w.money(held.amount, held.currency),
                        date: w.date(held.at),
                      })
                    : say('bo.off.cancel.paid.held.undated', {
                        amount: w.money(held.amount, held.currency),
                      })
                  : say(`bo.off.cancel.paid.${paid}`)}
                <span className="bo-sub">{say(`bo.off.cancel.paid.${paid}.sub`)}</span>
              </dd>
            </dl>
          </form>
        </div>
      </UrlDialog>
    )
  }
  return null
}

/**
 * « Hors du parcours normal » (D3 v111 `BO-21-hors-parcours`, v127 `BO-21-saisir-enregistree`):
 * under « Contrôle », what each action of « Autres actions » does, for those the menu offers.
 */
export function OffPathLegend({
  paper,
  enter,
  s,
  w,
}: {
  paper: boolean
  /** « Saisir pour le compte de » is offered. */
  enter: boolean
  s: Pick<Subscription, 'actions'>
  w: Words
}) {
  const { say } = w
  const rows = [
    enter && 'enter',
    paper && 'paper',
    s.actions.includes('take_over') && 'takeover',
    s.actions.includes('cancel') && 'cancel',
  ].filter((row): row is string => !!row)
  if (rows.length === 0) return null
  return (
    <div style={{ marginTop: 24 }}>
      {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus */}
      <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby="bo21-hors">
        <table className="iv-datatable iv-datatable--compact">
          <caption id="bo21-hors">
            {say('bo.off.legend')}
            <small>{say('bo.off.legend.note')}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.off.legend.action')}</th>
              <th scope="col">{say('bo.off.legend.effect')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row}>
                <td className="iv-nowrap">
                  <b>{say(`bo.off.legend.${row}`)}</b>
                </td>
                <td>{say(`bo.off.legend.${row}.effect`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
