import {
  Badge,
  ButtonLink,
  FeeBar,
  FeeTable,
  formatNumber,
  groupIban,
  Icon,
  Mark,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import NextLink from 'next/link'
import { AmountEntry, MethodChoice } from '@/components/amount-entry'
import { ConcentrationBox } from '@/components/concentration-box'
import { Journey } from '@/components/journey'
import { Term } from '@/components/lexicon'
import { ReasonDialog } from '@/components/reason-dialog'
import { TaxChoice } from '@/components/tax-choice'
import { ACK_ID, gaugeOf } from '@/lib/concentration'
import { api } from '@/lib/core'
import { nextDealingOf, ruleOf } from '@/lib/dealing'
import { journeySteps, journeyTexts, nextOf, savedAt, situationHref } from '@/lib/journey'
import { loadOrder } from '@/lib/order'
import { askable, taxRegimeOf, totalOf, unitsWithoutNav } from '@/lib/orders'
import { legalFormOf } from '@/lib/positions'
import { adviserOf } from '@/lib/redemption'
import { sayer } from '@/lib/text'
import { acceptConcentration, askChange, saveAmount, saveAnswers } from '../actions'

/** Before a vowel, « de 1vest … »; « de Qorval » never. */
const VOWEL = /^[aeiouyàâäéèêëîïôöùûüAEIOUYÀÂÄÉÈÊËÎÏÔÖÙÛÜ]/

/**
 * INV-52 « Montant et frais » (D1 `MontantConseille`): the order as the adviser entered it, read
 * only; the entry fee and the total; the client's own choice of the tax regime where the fund
 * offers one. The fees come only from `core` (rule 9). Over 10 % of the financial investments
 * declared, the concentration warning, which « Continuer » waits for (v177
 * `MontantConseilleSeuil`, rule 7).
 *
 * The amount is hers to enter on her own draft, and on a direct order she completes (D1 `Montant`,
 * `MontantVirement`, `MMontant`; v236 `MontantSeuleConseillee`): the field, the gauge following
 * it, the payment method with its mandate, the tax regime. On a direct order the fee is the
 * class's direct rate; on her draft of an advised order it is the published ceiling, « au plus »,
 * her adviser fixing it before she signs.
 */
export default async function Montant({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const x = await sayer()
  const { sub, fund, shareClass, prepared, owner, flow } = await loadOrder(id, {
    journey: true,
    ordering: true,
  })
  const { amount } = totalOf(sub)
  // Hers to enter: her own draft (`core` lets an advised client set its amount only then), or a
  // direct order she completes.
  const entering =
    sub.status === 'draft' || (sub.channel === 'direct' && sub.status === 'awaiting_investor')
  const direct = sub.channel === 'direct'
  const by = prepared
    ? { icon: 'person' as const, text: x.say('inv.from.adviser', { date: x.day(prepared.at) }) }
    : undefined
  const taxed = taxRegimeOf(fund)
  const changeable = askable(sub)
  const adviser = prepared?.name || null
  const female = owner?.person?.civility === 'Mme'
  const answer = (sub.answers as { taxRegime?: 'yes' | 'no' }).taxRegime ?? null
  // A minimum in units and no unit value yet: nothing to enter, her order cannot be taken (D1
  // v259 `MontantMinimumParts`); the gauge, the payment method and the fees wait for an amount.
  const unknownUnits = entering ? unitsWithoutNav(shareClass) : null
  const unknown = unknownUnits != null
  const gauge = unknown ? null : gaugeOf(sub, x, entering)
  // « … investir moins, demandez-lui une modification. »: the link within the sentence.
  const advice = x.say('inv.gauge.advice', { ask: '\u0000' }).split('\u0000')
  const change = {
    ask: x.say('inv.change.ask'),
    title: x.say('inv.change.request.title'),
    body: adviser ? x.say('inv.change.body', { name: adviser }) : x.say('inv.change.body.adviser'),
    message: adviser
      ? x.say('inv.change.message', { name: adviser })
      : x.say('inv.change.message.adviser'),
    count: x.say('inv.change.count'),
    most: x.say('inv.change.most'),
    missing: x.say('inv.change.missing'),
    long: x.say('inv.change.long'),
    note: x.say(female ? 'inv.change.wait.f' : 'inv.change.wait.m'),
    send: x.say('inv.change.send'),
    retry: x.say('inv.change.retry'),
    cancel: x.say('inv.change.cancel'),
    failedTitle: x.say('inv.change.failed.title'),
    failed: x.say('inv.change.request.failed'),
  }
  const fees = [
    shareClass?.entryFeeCapBp != null && {
      name: x.say('inv.fact.entry'),
      rate: x.say('inv.fact.atmost', { rate: x.rate(shareClass.entryFeeCapBp) }),
      base: x.say('inv.fees.entry.base'),
    },
    shareClass?.ongoingCostsBp != null && {
      name: x.say('inv.fact.ongoing'),
      rate: x.say('inv.fact.peryear', { rate: x.rate(shareClass.ongoingCostsBp, 2) }),
      base: x.say('inv.fees.ongoing.base'),
    },
  ].filter((f): f is { name: string; rate: string; base: string } => Boolean(f))

  // The field's help: the class's minimum, the fund named with its article (D1 `Montant`).
  const fundName = fund?.name ?? ''
  const min = shareClass?.minimumAmount
  const help =
    min != null && shareClass
      ? x.say('inv.amount.entry.help', {
          min: x.euros(min, sub.currency),
          code: shareClass.code,
          of: x.say(VOWEL.test(fundName) ? 'inv.amount.entry.of.vowel' : 'inv.amount.entry.of', {
            fund: fundName,
          }),
        })
      : x.say('inv.amount.entry.help.free')
  // The rate shown: the direct one set for the class, or the ceiling her adviser stays under.
  const capBp = shareClass?.entryFeeCapBp ?? null
  const rateBp = entering && !direct ? (capBp ?? 0) : (sub.entryFeeBp ?? 0)
  // Her draft of an advised order whose class publishes no ceiling: no rate to show, « 0 % au
  // plus » would be false; her adviser sets it (`core` caps it only by a published ceiling).
  const unset = entering && !direct && capBp == null
  const adviserName = sub.adviser?.name ?? owner?.referent?.name ?? null
  // Her adviser asked to talk the tax regime over first (PAR-31, `taxToDiscuss`): the note on
  // the choice names the adviser, on an advised order only (D1 suite v63).
  const talkName =
    !direct && (sub.answers as { taxToDiscuss?: boolean }).taxToDiscuss === true
      ? adviserName
      : null
  const file = entering && owner ? await api.file(owner.id) : null
  const iban = file?.blocks.find((b) => b.kind === 'bank_details')?.data.iban as string | undefined
  // Where her rail holds the bank details: « banque » in the file's steps, « informations » on the
  // return rails; a file sent and waiting is no longer hers to change (`envoye`).
  const bankStep =
    flow === 'direct' ? 'banque' : flow === 'retour' || flow === 'connu' ? 'informations' : null
  const situation = situationHref(flow, id)
  const mandate = (
    <section className="iv-box iv-flat inv-stack inv-gap12" aria-labelledby="h-mandat">
      <h3 className="iv-t-label" id="h-mandat">
        {x.say('inv.sign.mandate')}
      </h3>
      <dl className="iv-kv iv-kv--stacked">
        <dt>{x.say('inv.sign.mandate.creditor')}</dt>
        <dd>{[fund ? legalFormOf(fund) : null, fund?.name].filter(Boolean).join(' ')}</dd>
        <dt>{x.say('inv.sign.mandate.creditorId')}</dt>
        <dd>{x.say('inv.sign.mandate.creditorId.value')}</dd>
        {iban && (
          <>
            <dt>{x.say('inv.sign.mandate.account')}</dt>
            <dd>{x.say('inv.sign.mandate.account.value', { iban: groupIban(iban) })}</dd>
          </>
        )}
        <dt>{x.say('inv.sign.mandate.reference')}</dt>
        <dd>{x.say('inv.sign.mandate.reference.value')}</dd>
      </dl>
      <p className="iv-t-footnote iv-muted inv-flat">
        {x.say('inv.amount.mandate.note')}
        {bankStep && (
          <>
            {' '}
            <NextLink className="iv-link" href={`/souscrire/${id}/${bankStep}`}>
              {x.say('inv.amount.mandate.change')}
            </NextLink>
          </>
        )}
      </p>
    </section>
  )
  // Her adviser, for an advised order; « Aide et contact » (INV-105) otherwise.
  const contact = !direct ? adviserOf(owner, sub.id) : null
  const blocked = unknown && (
    <div className="inv-stack inv-gap12">
      <TextField
        label={x.say('inv.amount.amount')}
        name="amount"
        inputMode="decimal"
        suffix="€"
        className="inv-amount"
        value=""
        disabled
        aria-describedby="inv-amount-unknown"
        locale={x.l}
      />
      <div id="inv-amount-unknown">
        <StatusBanner
          tone="warning"
          title={x.say('inv.amount.unknown.title')}
          actions={
            <>
              <ButtonLink href={contact?.writeHref ?? '/profil/aide'} variant="secondary" size="sm">
                {contact
                  ? x.say('inv.amount.unknown.adviser', { name: contact.name })
                  : x.say('inv.amount.unknown.onevest')}
              </ButtonLink>
              <NextLink className="iv-link" href="/souscrire">
                {x.say('inv.amount.unknown.funds')}
              </NextLink>
            </>
          }
          locale={x.l}
        >
          {unknownUnits === 1
            ? x.say('inv.amount.unknown.text.one')
            : x.say('inv.amount.unknown.text', { units: formatNumber(unknownUnits ?? 0, x.l, 0) })}
        </StatusBanner>
      </div>
    </div>
  )
  const entry = entering && !unknown && (
    <AmountEntry
      saved={sub.amount}
      held={gauge?.held ?? false}
      save={saveAmount.bind(null, id)}
      texts={{
        label: x.say('inv.amount.amount'),
        help,
        below:
          min != null && shareClass
            ? x.say('inv.amount.entry.below', {
                min: x.euros(min, sub.currency),
                code: shareClass.code,
              })
            : x.say('inv.amount.entry.invalid'),
        belowFloor: x.say('inv.amount.entry.belowFloor'),
        invalid: x.say('inv.amount.entry.invalid'),
        missing: x.say('inv.amount.entry.missing'),
        failed: x.say('inv.amount.entry.failed'),
      }}
      locale={x.l}
    />
  )
  const method =
    entering &&
    !unknown &&
    (sub.paymentMethod.directDebitOffered ? (
      <MethodChoice
        method={sub.paymentMethod.method}
        save={saveAnswers.bind(null, id)}
        mandate={mandate}
        texts={{
          legend: x.say('inv.amount.method'),
          small: x.say('inv.amount.method.legend.small'),
          debit: x.say('inv.method.direct_debit'),
          debitDesc: x.say('inv.amount.method.debit.desc'),
          transfer: x.say('inv.method.transfer'),
          transferDesc: x.say('inv.amount.method.transfer.desc'),
          failed: x.say('inv.amount.method.failed'),
        }}
        locale={x.l}
      />
    ) : (
      // Over the threshold, the transfer only (D1 `MontantVirement`, rule 5).
      <div className="inv-stack inv-gap8">
        <h2 className="iv-t-label">{x.say('inv.amount.method')}</h2>
        <p className="iv-t-subhead inv-flat">
          <b>{x.say('inv.amount.method.only')}</b>{' '}
          {x.say('inv.amount.method.only.why', {
            threshold: x.euros(sub.paymentMethod.threshold, sub.currency),
          })}
        </p>
        <p className="iv-t-footnote iv-muted inv-flat">{x.say('inv.amount.method.only.note')}</p>
      </div>
    ))
  const feeCaption = entering
    ? direct
      ? shareClass && x.say('inv.amount.entry.fee.direct', { code: shareClass.code })
      : capBp == null
        ? x.say('inv.amount.fee.adviser.free')
        : adviserName
          ? x.say('inv.amount.fee.adviser', { name: adviserName, cap: x.rate(capBp) })
          : x.say('inv.amount.fee.adviser.unnamed', { cap: x.rate(capBp) })
    : null
  return (
    <Journey
      fields="required"
      // Read again once the amount is saved: the hold of the gauge comes back with it.
      key={String(sub.amount)}
      steps={journeySteps(id, 'montant', x, flow)}
      saved={savedAt(sub, x)}
      title={x.say('inv.amount.title')}
      next={{
        href: nextOf(id, 'montant', flow),
        blocked: !unknown && ((taxed && answer === null) || (entering && sub.amount == null)),
        // Locked by the banner, which it names (D1 v259).
        held: unknown || (gauge?.held ?? false),
        waitsFor: unknown ? 'inv-amount-unknown' : ACK_ID,
      }}
      texts={journeyTexts(x)}
      locale={x.l}
    >
      <div className="inv-journey-body inv-gap32">
        <div className="iv-pagecols inv-side380">
          <div className="iv-pagecols__main">
            {blocked}
            {entry}
            {!entering && (
              <section className="iv-box iv-confirm" aria-labelledby="h-ordre">
                <div className="iv-box__head">
                  <h2 className="iv-box__title" id="h-ordre">
                    {x.say('inv.amount.order')}
                  </h2>
                  <Badge tone="plain">{x.say('inv.amount.readonly')}</Badge>
                </div>
                {prepared && (
                  <p className="iv-confirm__by">
                    <Icon name="person" />
                    <span>{x.say('inv.amount.by', { name: prepared.name })}</span>
                  </p>
                )}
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
                {changeable && (
                  <>
                    <div className="iv-box__foot">
                      <ReasonDialog
                        send={askChange.bind(null, id)}
                        next={`/souscriptions/${id}`}
                        texts={change}
                        locale={x.l}
                      />
                    </div>
                    <p className="iv-t-caption iv-muted inv-mt8">
                      {x.say('inv.change.request.note')}
                    </p>
                  </>
                )}
              </section>
            )}
            {gauge && (
              <div className="inv-stack inv-gap8">
                <ConcentrationBox
                  gauge={gauge}
                  accept={acceptConcentration.bind(null, id, gauge.shown)}
                  advice={
                    gauge.order && changeable ? (
                      <>
                        {advice[0]}
                        <ReasonDialog
                          send={askChange.bind(null, id)}
                          next={`/souscriptions/${id}`}
                          texts={change}
                          trigger="inline"
                          label={x.say('inv.gauge.advice.ask')}
                          locale={x.l}
                        />
                        {advice[1]}
                      </>
                    ) : undefined
                  }
                  failed={x.say('inv.decl.failed')}
                  locale={x.l}
                />
                {situation && (
                  <p className="iv-t-footnote inv-flat">
                    <NextLink className="iv-link" href={situation}>
                      {x.say('inv.gauge.situation')}
                    </NextLink>
                  </p>
                )}
              </div>
            )}
            {method}
            {taxed && (
              <TaxChoice
                value={answer}
                save={saveAnswers.bind(null, id)}
                texts={{
                  legend: x.say('inv.tax.legend'),
                  intro: x.say('inv.tax.intro'),
                  commitments: [x.say('inv.tax.c1'), x.say('inv.tax.c2'), x.say('inv.tax.c3')],
                  yes: x.say('inv.yes'),
                  no: x.say('inv.no'),
                  note: x.say('inv.tax.note'),
                  failed: x.say('inv.tax.failed'),
                }}
                talk={
                  talkName
                    ? {
                        title: x.say('inv.tax.talk.title', { name: talkName }),
                        body: x.say('inv.tax.talk.body', { name: talkName }),
                      }
                    : null
                }
                locale={x.l}
              />
            )}
          </div>
          <aside className="iv-pagecols__side iv-pagecols__side--stay">
            {!unknown && (
              <section className="iv-box" aria-label={x.say('inv.amount.total')}>
                {unset ? (
                  <dl className="iv-kv inv-kv-end">
                    <dt>{x.say('inv.amount.amount')}</dt>
                    <dd className="iv-tnum">
                      {sub.amount == null
                        ? x.say('inv.track.amount.none')
                        : x.money(sub.amount, sub.currency)}
                    </dd>
                    <dt>{x.say('inv.fact.entry')}</dt>
                    <dd>{x.say('inv.track.fee.adviser')}</dd>
                  </dl>
                ) : (
                  <FeeBar
                    amount={entering && sub.amount == null ? undefined : amount / 100}
                    rate={rateBp / 100}
                    atMost={entering && !direct}
                    locale={x.l}
                  />
                )}
                {feeCaption && <p className="iv-t-caption iv-muted inv-mt12">{feeCaption}</p>}
                {prepared && (
                  <p className="iv-t-caption iv-muted inv-mt12">
                    {[
                      x.say('inv.amount.fee.by', {
                        name: prepared.name,
                        date: x.day(prepared.at),
                      }),
                      shareClass?.entryFeeCapBp != null
                        ? x.say('inv.amount.fee.cap', { rate: x.rate(shareClass.entryFeeCapBp) })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  </p>
                )}
              </section>
            )}
            <section className="iv-box inv-stack inv-gap10" aria-labelledby="h-date">
              <h2 className="iv-t-headline" id="h-date">
                {x.say('inv.amount.cutoff')}
              </h2>
              {sub.dealing ? (
                <dl className="iv-kv iv-kv--stacked">
                  <dt>
                    <Term slug="date-de-prise-en-compte" locale={x.l}>
                      {x.say('inv.amount.cutoff.next')}
                    </Term>
                  </dt>
                  <dd>{nextDealingOf(sub.dealing, x)}</dd>
                  {sub.dealing.rule && (
                    <>
                      <dt>{x.say('inv.amount.cutoff.rhythm')}</dt>
                      <dd>
                        {x.say('inv.amount.cutoff.rhythm.value', {
                          rule: ruleOf(sub.dealing, x) ?? '',
                        })}
                      </dd>
                    </>
                  )}
                </dl>
              ) : (
                <p className="iv-t-subhead inv-flat">{x.say('inv.amount.cutoff.rule')}</p>
              )}
              <p className="iv-note">
                <Icon name="info" />
                <span>{x.say('inv.amount.units')}</span>
              </p>
            </section>
          </aside>
        </div>
        {!unknown && fees.length > 0 && shareClass && (
          <FeeTable
            id="cap-frais"
            caption={x.say('inv.fees.caption', { code: shareClass.code })}
            note={x.say('inv.fees.note')}
            fees={fees}
            footnote={x.say('inv.fees.footnote')}
            locale={x.l}
          />
        )}
        <p className="iv-t-caption iv-muted inv-flat">{x.say('inv.risk')}</p>
      </div>
    </Journey>
  )
}
