import type { MessageKey } from '@1vest/i18n'
import { AdviserCard, Badge, ButtonLink, Icon, Mark, Outcome } from '@1vest/ui'
import { redirect } from 'next/navigation'
import { Journey } from '@/components/journey'
import { journeySteps, journeyTexts, OFFLINE_STEP, offlineOf, savedAt } from '@/lib/journey'
import { loadOrder } from '@/lib/order'
import { sayer } from '@/lib/text'

/**
 * An advised order `core` holds (D1 v217 `SouscriptionConseilleeBloquee`, PRD 10, section 5): a
 * United States person or an account outside the EU and the EEA, as `core` says it
 * (`blockedBy`). It replaces INV-52 to INV-54, which `core` refuses her (409 `holder_case`): the
 * order as her adviser prepared it, read only and with no « Demander une modification », her
 * adviser beside it, and the foot back to the home. No contact box: her adviser carries the case.
 */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const x = await sayer()
  const { sub, fund, shareClass, owner, prepared, flow } = await loadOrder(id, { journey: true })
  const [held] = offlineOf(sub)
  if (!held) redirect(`/souscrire/${id}/informations`)
  if (sub.channel === 'direct') redirect(`/souscrire/${id}/${OFFLINE_STEP}`)
  const g = owner?.person?.civility === 'Mme' ? 'f' : 'm'
  const say = (key: string, values?: Record<string, string>) => x.say(key as MessageKey, values)
  const adviser = prepared?.name || sub.adviser?.name || owner?.referent?.name || ''
  const firm = sub.firm?.name ?? owner?.adviserFirm?.name
  const city = owner?.adviserFirm?.city
  const email = owner?.referent?.email
  const by = prepared
    ? { icon: 'person' as const, text: x.say('inv.from.adviser', { date: x.day(prepared.at) }) }
    : undefined
  const reason = say(held === 'us_person' ? `inv.held.us_person.${g}` : `inv.held.${held}`)
  const follow = adviser
    ? x.say('inv.held.follow', { name: adviser })
    : x.say('inv.held.follow.adviser')
  return (
    <Journey
      steps={journeySteps(id, OFFLINE_STEP, x, flow)}
      stepName={x.say('inv.journey.step.adviser')}
      title={x.say('inv.amount.order')}
      saved={savedAt(sub, x)}
      foot="none"
      next={{ href: '/', label: x.say('inv.offline.home') }}
      texts={journeyTexts(x, flow)}
      locale={x.l}
    >
      <div className="inv-journey-body inv-gap24 inv-step-contact inv-held">
        <Outcome title={x.say('inv.held.outcome')}>{`${reason} ${follow}`}</Outcome>
        <div className="iv-pagecols inv-side320">
          <div className="iv-pagecols__main">
            <section className="iv-box iv-confirm" aria-labelledby="h-ordre">
              <div className="iv-box__head">
                <h2 className="iv-box__title" id="h-ordre">
                  {x.say('inv.amount.order')}
                </h2>
                <Badge tone="plain">{x.say('inv.amount.readonly')}</Badge>
              </div>
              <p className="iv-confirm__by">
                <Icon name="person" />
                <span>
                  {adviser ? x.say('inv.held.by', { name: adviser }) : x.say('inv.held.by.adviser')}
                </span>
              </p>
              <dl className="iv-kv iv-kv--stacked">
                <dt>{x.say('inv.amount.fund')}</dt>
                <dd>
                  {x.say('inv.amount.fund.value', {
                    fund: fund?.name ?? '',
                    code: shareClass?.code ?? '',
                  })}
                </dd>
                <dt>{x.say('inv.amount.amount')}</dt>
                <dd className="iv-tnum">
                  {sub.amount != null ? x.money(sub.amount, sub.currency) : '—'}
                  {by && <Mark {...by} />}
                </dd>
                <dt>{x.say('inv.amount.method')}</dt>
                <dd>
                  {x.say(
                    sub.paymentMethod.method === 'direct_debit'
                      ? 'inv.method.direct_debit'
                      : 'inv.method.transfer',
                  )}
                  {by && <Mark {...by} />}
                </dd>
              </dl>
            </section>
          </div>
          {adviser && firm && (
            <aside className="iv-pagecols__side">
              <AdviserCard
                name={adviser}
                title={
                  city ? x.say('inv.adviser.title.city', { city }) : x.say('inv.adviser.title')
                }
                firm={firm}
                color={
                  firm === owner?.adviserFirm?.name
                    ? (owner?.adviserFirm?.color ?? undefined)
                    : undefined
                }
                actions={
                  email ? (
                    <ButtonLink href={`mailto:${email}`} variant="secondary" size="sm" icon="mail">
                      {x.say('inv.held.write')}
                    </ButtonLink>
                  ) : undefined
                }
                locale={x.l}
              />
            </aside>
          )}
        </div>
        <p className="iv-t-caption iv-muted inv-flat">{x.say('inv.held.caption')}</p>
      </div>
    </Journey>
  )
}
