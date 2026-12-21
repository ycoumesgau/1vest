import { Icon } from '@1vest/ui'
import { bo } from '../../../../lib/core'
import { short, words } from '../../../../lib/say'
import { RecordTabs } from '../../_parts/client'
import { Outcome, one, Page, type Query } from '../../_parts/frame'
import { UrlDialog } from '../../_parts/overlay'
import { demoPresenter } from '../../actions'
import { adminTabs } from '../tabs'
import { DemoResets } from './resets'

export const dynamic = 'force-dynamic'

/**
 * BO-94, the « Démonstration » family (D3 v233 `BO-94-remises`): the soft reset of the demo (no
 * code, the accounts created by sign-up kept) beside the full reset (the presenter's code first,
 * DL-15, D0 v120 `PresenterCode`), and the three checkpoints on the soft reset. Each is confirmed,
 * then announced ten seconds ahead with « Annuler » (`resets.tsx`); done, the demo profiles'
 * sessions have ended, this one too.
 */
export default async function Demonstration({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const admin = w.me?.staffRoles.includes('admin') ?? false
  const last = admin ? await bo.lastRestore() : null
  const restore = last?.lastRestore ?? null
  // The full reset only asks the code (DL-15); its confirmation is the page's script's.
  const asked = one(query.confirmer) === 'full'
  const confirming = one(query.etape) === 'confirmer'
  const codeState = one(query.code)
  const locked = codeState === 'bloque'
  const wrong = codeState === 'faux' || codeState === 'perdu'
  const left = Math.max(0, Number(one(query.reste)) || 0)
  const here = '/administration/demonstration'
  const who = restore?.by
    ? restore.by.id === w.me?.user.id
      ? say('bo.queue.you', { name: short(restore.by.name) })
      : short(restore.by.name)
    : restore
      ? say(
          restore.kind === 'reset' && restore.soft
            ? 'bo.demo.last.visitor'
            : 'bo.demo.last.someone',
        )
      : ''
  const lastLine = !last
    ? null
    : !restore
      ? say('bo.demo.last.none')
      : restore.kind === 'checkpoint'
        ? say('bo.demo.last.point', {
            at: w.dateTime(restore.at),
            who,
            point: say(`bo.demo.point.${restore.checkpoint}`) || restore.checkpoint || '',
          })
        : say(restore.soft ? 'bo.demo.last.demo' : 'bo.demo.last.full', {
            at: w.dateTime(restore.at),
            who,
          })
  return (
    <Page>
      <Outcome query={query} w={w} />
      <RecordTabs label={say('bo.admin.tabs')} locale={locale} tabs={await adminTabs(w, 'demo')} />
      <DemoResets
        admin={admin}
        last={lastLine}
        fullConfirm={admin && asked && confirming}
        locale={locale}
      />
      {admin && asked && !confirming && (
        <UrlDialog
          close={here}
          title={say('bo.demo.full.confirm')}
          form="bo94-code-form"
          submit={say('bo.demo.code.check')}
          cancel={say('bo.cancel')}
          alert
          className="iv-presenter"
          locale={locale}
        >
          <form id="bo94-code-form" action={demoPresenter}>
            <p>{say('bo.demo.code.text')}</p>
            {locked && (
              <div className="iv-presenter__lock" role="alert">
                <Icon name="lock" size="sm" />
                <span>
                  <b>{say('bo.demo.code.locked.title')}</b> {say('bo.demo.code.locked')}
                </span>
              </div>
            )}
            {codeState === 'absent' && (
              <p className="iv-note" role="alert">
                <Icon name="info" />
                <span>{say('bo.demo.code.missing')}</span>
              </p>
            )}
            <div
              className={`iv-field${wrong ? ' iv-field--error' : ''}${locked ? ' iv-field--disabled' : ''}`}
            >
              <label className="iv-field__label" htmlFor="bo94-code">
                {say('bo.demo.code')}
              </label>
              <div className="iv-input">
                <input
                  id="bo94-code"
                  name="code"
                  type="password"
                  autoComplete="off"
                  required
                  disabled={locked}
                  aria-invalid={wrong || undefined}
                  aria-describedby={wrong ? 'bo94-code-e' : undefined}
                />
              </div>
              {wrong && (
                <p className="iv-field__error" id="bo94-code-e">
                  <Icon name="error" size="sm" />
                  {codeState === 'perdu'
                    ? say('bo.demo.code.again')
                    : say(left === 1 ? 'bo.demo.code.wrong.one' : 'bo.demo.code.wrong', {
                        n: left,
                      })}
                </p>
              )}
            </div>
          </form>
        </UrlDialog>
      )}
    </Page>
  )
}
