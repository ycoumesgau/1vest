import '../parameters.css'
import { Icon, PageColumns } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { bo } from '../../../../../lib/core'
import { short, words } from '../../../../../lib/say'
import { SPOT_SETTINGS, spotChange, spotSettingsOf } from '../../../../../lib/spot-check-settings'
import { RecordTabs } from '../../../_parts/client'
import { Outcome, Page, type Query } from '../../../_parts/frame'
import { adminParameters, adminTabs } from '../../tabs'
import { familyLinks } from '../families'
import { SpotSettingsForm } from './form'

export const dynamic = 'force-dynamic'

const AUDIT = '/administration/journal-d-audit'

/**
 * BO-94 « Paramètres », family « Rémunération » (D3 v202 `BO-94-remuneration`, #850): the form
 * « Contrôle par sondage de l'attestation annuelle », held by `core` as `remuneration.spot_check`,
 * where it shows and its latest change. The frame's first form, « Rémunération des cabinets »
 * (the statements' frequency, the minimum paid, the second approval's threshold), is not built
 * here: its frequency and minimum have no rule behind them yet.
 */
export default async function RemunerationParameters({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  if (!w.me?.staffRoles.includes('admin')) notFound()
  const params = await adminParameters()
  const held = spotSettingsOf(params.find((p) => p.key === SPOT_SETTINGS)?.value)
  if (!held) notFound()
  const history = (await bo.parameterHistory(SPOT_SETTINGS)) ?? null
  const change = history ? spotChange(history) : null
  const count = (key: string, n: number) => say(`${key}.${n === 1 ? 'one' : 'many'}`, { n })
  const shown = change?.value ?? held
  const error = (code: string) => say(`bo.params.spot.error.${code}`)
  return (
    <Page>
      <Outcome query={query} w={w} />
      <RecordTabs
        label={say('bo.admin.tabs')}
        locale={locale}
        tabs={await adminTabs(w, 'params')}
      />
      <PageColumns
        sections={{
          label: say('bo.params.families'),
          links: familyLinks(w, 'remuneration', params),
        }}
        main={
          <div className="bo-stack bo-stack--lg">
            <SpotSettingsForm
              held={held}
              lines={[
                {
                  name: 'draw',
                  id: 'bo94s-tirage',
                  label: say('bo.params.spot.draw'),
                  help: say('bo.params.spot.draw.help'),
                  unit: {
                    one: say('bo.params.spot.draw.unit.one'),
                    many: say('bo.params.spot.draw.unit'),
                  },
                },
                {
                  name: 'defaultDays',
                  id: 'bo94s-prop',
                  label: say('bo.params.spot.default'),
                  help: say('bo.params.spot.default.help'),
                  unit: {
                    one: say('bo.params.spot.days.unit.one'),
                    many: say('bo.params.spot.days.unit'),
                  },
                },
                {
                  name: 'horizonDays',
                  id: 'bo94s-max',
                  label: say('bo.params.spot.horizon'),
                  help: say('bo.params.spot.horizon.help'),
                  unit: {
                    one: say('bo.params.spot.days.unit.one'),
                    many: say('bo.params.spot.days.unit'),
                  },
                },
              ]}
              words={{
                title: say('bo.params.spot.title'),
                save: say('bo.params.save'),
                unchanged: say('bo.params.unchanged'),
                one: say('bo.params.spot.changes.one'),
                many: say('bo.params.spot.changes.many'),
              }}
              errors={{
                whole_1_to_50: error('whole_1_to_50'),
                whole_1_to_365: error('whole_1_to_365'),
                at_least_default: error('at_least_default'),
              }}
            >
              <p>{say('bo.params.spot.lead')}</p>
            </SpotSettingsForm>
            <PageColumns
              halves
              main={
                <div className="iv-box">
                  <div className="iv-box__head">
                    <h2 className="iv-box__title">{say('bo.params.where')}</h2>
                  </div>
                  <dl className="iv-kv iv-kv--stacked">
                    <dt>{say('bo.params.spot.where')}</dt>
                    <dd>
                      {say('bo.params.spot.where.text')}{' '}
                      <Link className="iv-link" href="/partenaires">
                        {say('bo.params.spot.where.open')}
                      </Link>
                    </dd>
                  </dl>
                </div>
              }
              side={
                <div className="iv-box">
                  <div className="iv-box__head">
                    <h2 className="iv-box__title">{say('bo.params.changes')}</h2>
                  </div>
                  <dl className="iv-kv iv-kv--stacked">
                    <dt>{say('bo.params.spot.where')}</dt>
                    <dd>
                      {say('bo.params.spot.change', {
                        draw: count('bo.params.spot.change.draw', shown.draw),
                        default: count('bo.params.spot.change.days', shown.defaultDays),
                        horizon: count('bo.params.spot.change.days', shown.horizonDays),
                      })}
                      <span className="bo-sub">
                        {change?.by
                          ? say('bo.params.change.by', {
                              date: w.date(change.at),
                              name: short(change.by.name),
                            })
                          : say('bo.params.spot.change.origin')}
                      </span>
                    </dd>
                  </dl>
                </div>
              }
            />
            <p className="iv-note">
              <Icon name="info" />
              <span>
                {say('bo.params.audit.lead')}{' '}
                <Link className="iv-link" href={AUDIT}>
                  {say('bo.params.audit.link')}
                </Link>
                {say('bo.params.audit.end')}
                {say('bo.params.spot.audit.after')}
              </span>
            </p>
          </div>
        }
      />
    </Page>
  )
}
