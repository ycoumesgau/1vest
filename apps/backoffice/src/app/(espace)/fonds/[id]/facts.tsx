import { Badge } from '@1vest/ui'
import { clockOf, type Sheet } from '../../../../lib/funds'
import type { Words } from '../../../../lib/say'

/** The fund's facts (« Forme » … « Parts »): what its documents publish, « Non publié » else. */
export function Facts({ fund, w }: { fund: Sheet; w: Words }) {
  const { say } = w
  const none = <span className="iv-muted">{say('bo.fs.unpublished')}</span>
  const end = fund.dealingCalendar?.subscriptionEnd ?? null
  const start = fund.dealingCalendar?.subscriptionStart ?? null
  const subscribing = fund.status === 'open' && fund.openForSubscription
  const facts = [
    {
      key: 'form',
      label: say('bo.fs.fact.form'),
      value: say(`bo.fs.form.${fund.fundType}`, { form: fund.legalForm }) || fund.legalForm,
    },
    {
      key: 'manager',
      label: say('bo.fs.fact.manager'),
      value: fund.managementCompany?.legalName ?? none,
    },
    { key: 'depositary', label: say('bo.fs.fact.depositary'), value: fund.depositary ?? none },
    // The first day of its subscription period, as the seed publishes it (VCE 3: 31/07/2018,
    // the frame's « Date de création »).
    {
      key: 'created',
      label: say('bo.fs.fact.created'),
      value: start ? w.date(start) : none,
    },
    {
      key: 'valuation',
      label: say('bo.fs.fact.valuation'),
      value: fund.valuationFrequency ? say(`bo.fs.freq.${fund.valuationFrequency}`) : none,
    },
    {
      key: 'window',
      label: say('bo.fs.fact.window'),
      value: !subscribing
        ? say('bo.fs.window.closed')
        : end
          ? say('bo.fs.window.until', { date: w.date(end) })
          : say('bo.fs.window.open'),
    },
    {
      key: 'next',
      label: say('bo.fs.fact.next'),
      value: fund.dealing ? (
        <>
          {w.date(fund.dealing.dealingDate)}
          <small>{say('bo.fs.next.at', { time: clockOf(fund.dealing.rule.time, w.locale) })}</small>
        </>
      ) : (
        none
      ),
    },
    {
      key: 'classes',
      label: say('bo.fs.fact.classes'),
      value: fund.shareClasses.map((c) => c.code).join(', ') || none,
    },
  ]
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{fund.name}</h2>
        {fund.status === 'open' ? (
          <Badge tone={subscribing ? 'success' : 'neutral'}>
            {say(subscribing ? 'bo.fs.status.subscribing' : 'bo.fs.status.notSubscribing')}
          </Badge>
        ) : (
          <Badge>{say(`bo.fs.status.${fund.status}`) || fund.status}</Badge>
        )}
      </div>
      <dl className="iv-facts bo61-facts">
        {facts.map((f) => (
          <div key={f.key}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
