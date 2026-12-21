import type { MessageKey } from '@1vest/i18n'
import { signingDevice } from '@1vest/portal/native/server'
import { groupIban, Icon, Mark } from '@1vest/ui'
import NextLink from 'next/link'
import { FirmPay } from '@/components/firm-pay'
import { Term } from '@/components/lexicon'
import { SignSuspended } from '@/components/sign-suspended'
import { Signature, type ToRead } from '@/components/signature'
import { onEachBiometric } from '@/lib/biometric'
import { fullName } from '@/lib/civility'
import { signerOffice, titleOf } from '@/lib/company-file'
import { readCompanyFile } from '@/lib/company-file-read'
import { api } from '@/lib/core'
import { nextDealingOf } from '@/lib/dealing'
import { askChallenge } from '@/lib/face-id-actions'
import { journeySteps, journeyTexts, savedAt } from '@/lib/journey'
import { masked } from '@/lib/mask'
import { loadOrder } from '@/lib/order'
import { signsMandate, taxRegimeOf, totalOf } from '@/lib/orders'
import { legalFormOf } from '@/lib/positions'
import { signSuspendedFor } from '@/lib/sign-suspended'
import { sayer } from '@/lib/text'
import { recordReading, requestCode, sign } from '../actions'
import { signWithFaceId } from '../face-id'

/** The lines of a reading the texts name (`inv.doc.cat.*`); another keeps `core`'s title. */
const CATEGORY_TITLES = ['kid', 'regulation', 'subscription_form']

const GROUPS = ['risks', 'documents', 'fees', 'tax', 'source_of_funds', 'advice'] as const
const GROUP_TITLES: Record<(typeof GROUPS)[number], MessageKey> = {
  risks: 'inv.decl.risks.title',
  documents: 'inv.decl.documents.title',
  fees: 'inv.decl.fees.title',
  tax: 'inv.decl.tax.title',
  source_of_funds: 'inv.decl.sof.title',
  advice: 'inv.decl.advice.title',
}

/**
 * INV-54 « Récapitulatif et signature » (D1 `Signature` and its states): the order as it will
 * be signed, with what someone else entered marked; the declarations accepted; then the
 * signature block, read before signing (#68). An advised order adds what the adviser's firm
 * receives under the order (D1 suite v36 `SignatureRemuneration`, #148).
 */
export default async function SignatureStep({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const x = await sayer()
  const { sub, fund, shareClass, owner, prepared, flow } = await loadOrder(id, {
    journey: true,
    ordering: true,
  })
  // A company's order (D1 (suite) v64 4 c): its holder and its account from the company's file.
  const [readings, file, phone, company] = await Promise.all([
    api.readings(id),
    owner ? api.file(owner.id) : null,
    signingDevice(),
    flow === 'societe' && owner ? readCompanyFile(owner.id) : null,
  ])
  const { amount, fee, total } = totalOf(sub)
  const companyIban = company?.funds?.account.iban ?? null
  const by = prepared && x.day(prepared.at)
  const person = owner?.person
  const female = person?.civility === 'Mme'
  const name = person ? fullName(x, person) : ''
  const answers = sub.answers as { taxRegime?: 'yes' | 'no' }
  const email = file?.blocks.find((b) => b.kind === 'contact')?.data.email as string | undefined
  // A debit: the mandate is read in its own block and signed with the same code (D1
  // `SignatureMandat`), unless one already in force covers it.
  const debit = signsMandate(sub)
  const account = file?.blocks.find((b) => b.kind === 'bank_details')?.data.iban as
    | string
    | undefined
  const next = nextDealingOf(sub.dealing, x)
  const evergreen = fund?.fundType === 'evergreen' && !fund?.lockUp
  const years = fund?.horizonYears
  const warning = evergreen
    ? years
      ? x.say('inv.sign.r7.open', { years })
      : x.say('inv.sign.r7.open.term')
    : years
      ? x.say('inv.sign.r7.locked', { years })
      : x.say('inv.sign.r7.locked.term')

  // The declarations, accepted between the first and the last tick.
  const ticks = (sub.declarationsAccepted ?? []).map((d) => d.acceptedAt).sort()
  const first = ticks[0]
  const last = ticks.at(-1)
  const allTicked = GROUPS.every((g) => sub.declarationsAccepted?.some((d) => d.key === g))
  const ticked =
    first && last
      ? x.day(first) === x.day(last)
        ? x.say('inv.sign.decl.day', { date: x.day(first), from: x.hour(first), to: x.hour(last) })
        : x.say('inv.sign.decl.days', {
            from: `${x.day(first)} ${x.hour(first)}`,
            to: `${x.day(last)} ${x.hour(last)}`,
          })
      : ''

  const docs: ToRead[] | null =
    readings?.map((r) => ({
      key: r.category,
      version: r.version,
      documentId: r.documentId,
      title: CATEGORY_TITLES.includes(r.category)
        ? x.say(`inv.doc.cat.${r.category}` as MessageKey)
        : r.title,
      pages: Math.max(1, r.pages),
      page: r.page ?? 0,
      read: r.readAt ? { date: x.day(r.readAt), time: x.hour(r.readAt) } : null,
      meta: r.pages === 1 ? x.say('inv.sign.meta.one') : x.say('inv.sign.meta', { n: r.pages }),
    })) ?? null

  const summary = (
    <>
      <section className="iv-box iv-confirm" aria-labelledby="r-ordre">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="r-ordre">
            {x.say('inv.amount.order')}
          </h2>
          <NextLink className="iv-link iv-t-footnote" href={`/souscrire/${id}/montant`}>
            {x.say('inv.sign.review')}
          </NextLink>
        </div>
        {prepared && (
          <p className="iv-confirm__by">
            <Icon name="person" />
            <span>{x.say('inv.sign.by', { name: prepared.name, date: x.day(prepared.at) })}</span>
          </p>
        )}
        <dl className="iv-kv iv-kv--stacked">
          {company ? (
            <>
              <dt>{x.say('inv.sign.holder')}</dt>
              <dd>
                {x.say('inv.cf.order.holder', {
                  company: company.review.name,
                  name: company.review.signer.name,
                  title: titleOf(company.review, signerOffice(company), x, true),
                })}
                {company.review.signer.powersAcceptedAt && (
                  <Mark
                    icon="shield-check"
                    text={x.say('inv.cf.order.powers', {
                      date: x.day(company.review.signer.powersAcceptedAt),
                    })}
                  />
                )}
              </dd>
            </>
          ) : (
            name && (
              <>
                <dt>{x.say('inv.sign.holder')}</dt>
                <dd>{x.say(female ? 'inv.sign.holder.f' : 'inv.sign.holder.m', { name })}</dd>
              </>
            )
          )}
          <dt>{x.say('inv.amount.fund')}</dt>
          <dd>
            {x.say('inv.amount.fund.value', {
              fund: fund?.name ?? '',
              code: shareClass?.code ?? '',
            })}
            <span className="iv-mark">
              {[shareClass?.isin, x.say(`inv.holding.${sub.holdingForm}` as MessageKey)]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </dd>
          <dt>{x.say('inv.amount.amount')}</dt>
          <dd className="iv-tnum">
            {x.money(amount, sub.currency)}
            {by && <Mark icon="person" text={x.say('inv.from.adviser', { date: by })} />}
          </dd>
          <dt>{x.say('inv.sign.fee')}</dt>
          <dd className="iv-tnum">
            {x.say('inv.sign.fee.value', {
              rate: x.rate(sub.entryFeeBp ?? 0),
              amount: x.money(fee, sub.currency),
            })}
            {by && <Mark icon="person" text={x.say('inv.sign.fee.by', { date: by })} />}
          </dd>
          <dt>{x.say('inv.amount.total')}</dt>
          <dd className="iv-tnum">
            <b>{x.money(total, sub.currency)}</b>
          </dd>
          <dt>{x.say('inv.amount.method')}</dt>
          <dd>
            {/* The company's account pays (4 c): « depuis le compte de la société ». */}
            {companyIban
              ? x.say(
                  sub.paymentMethod.method === 'direct_debit'
                    ? 'inv.cf.order.method.direct_debit'
                    : 'inv.cf.order.method.transfer',
                  { last: companyIban.replace(/\s/g, '').slice(-4) },
                )
              : x.say(
                  sub.paymentMethod.method === 'direct_debit'
                    ? 'inv.sign.method.direct_debit'
                    : 'inv.sign.method.transfer',
                )}
            {debit ? (
              <span className="iv-mark">{x.say('inv.sign.mandate.below')}</span>
            ) : (
              by && <Mark icon="person" text={x.say('inv.from.adviser', { date: by })} />
            )}
          </dd>
          {taxRegimeOf(fund) && answers.taxRegime && (
            <>
              <dt>{x.say('inv.sign.tax')}</dt>
              <dd>
                {x.say(answers.taxRegime === 'yes' ? 'inv.yes' : 'inv.no')}
                <Mark icon="edit" text={x.say('inv.from.you')} />
              </dd>
            </>
          )}
          <dt>
            <Term slug="date-de-prise-en-compte" locale={x.l}>
              {x.say('inv.amount.cutoff')}
            </Term>
          </dt>
          <dd>
            {x.say('inv.sign.cutoff.value')}
            {next && (
              <span className="iv-mark">{x.say('inv.sign.cutoff.next', { date: next })}</span>
            )}
          </dd>
          <dt>{x.say('inv.sign.withdrawal')}</dt>
          <dd>
            {fund?.withdrawalPeriodDays
              ? x.say('inv.sign.withdrawal.days', { days: fund.withdrawalPeriodDays })
              : x.say('inv.sign.withdrawal.none')}
          </dd>
        </dl>
      </section>
      {sub.channel === 'advised' && sub.firmShare && (
        <FirmPay
          firm={sub.firm?.name ?? ''}
          amount={amount}
          fee={fee}
          feeBp={sub.entryFeeBp ?? 0}
          shareBp={sub.firmShare.bp}
          managementFeeBp={
            shareClass?.fees?.find((f) => f.kind === 'management' && !f.example)?.rateBp || null
          }
          currency={sub.currency}
          x={x}
        />
      )}
      {debit && (
        <section className="iv-box" aria-labelledby="r-mandat">
          <div className="iv-box__head">
            <h2 className="iv-box__title" id="r-mandat">
              {x.say('inv.sign.mandate')}
            </h2>
            <NextLink className="iv-link iv-t-footnote" href={`/souscrire/${id}/montant`}>
              {x.say('inv.sign.review')}
            </NextLink>
          </div>
          <dl className="iv-kv iv-kv--stacked">
            <dt>{x.say('inv.sign.mandate.creditor')}</dt>
            <dd>{[fund ? legalFormOf(fund) : null, fund?.name].filter(Boolean).join(' ')}</dd>
            <dt>{x.say('inv.sign.mandate.creditorId')}</dt>
            <dd>{x.say('inv.sign.mandate.creditorId.value')}</dd>
            {account && (
              <>
                <dt>{x.say('inv.sign.mandate.account')}</dt>
                <dd>{x.say('inv.sign.mandate.account.value', { iban: groupIban(account) })}</dd>
              </>
            )}
            <dt>{x.say('inv.sign.mandate.amount')}</dt>
            <dd className="iv-tnum">
              {x.say('inv.sign.mandate.amount.value', { amount: x.money(total, sub.currency) })}
            </dd>
            <dt>{x.say('inv.sign.mandate.reference')}</dt>
            <dd>{x.say('inv.sign.mandate.reference.value')}</dd>
          </dl>
          <p className="iv-t-caption iv-muted inv-mt12">{x.say('inv.sign.mandate.note')}</p>
        </section>
      )}
      <section className="iv-box inv-stack inv-gap10" aria-labelledby="r-decl">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="r-decl">
            {x.say('inv.sign.decl')}
          </h2>
          <NextLink className="iv-link iv-t-footnote" href={`/souscrire/${id}/declarations`}>
            {x.say('inv.sign.review')}
          </NextLink>
        </div>
        <ul className="iv-t-subhead inv-checks">
          {GROUPS.filter((g) => sub.declarationsAccepted?.some((d) => d.key === g)).map((g) => (
            <li key={g} className="iv-hstack">
              <Icon name="check-circle" />
              {x.say(GROUP_TITLES[g]).replace(/^\d+\.\s*/, '')}
            </li>
          ))}
        </ul>
        <p className="iv-t-caption iv-muted inv-flat">
          {allTicked ? ticked : x.say('inv.sign.decl.missing')}
        </p>
      </section>
    </>
  )

  // A restricted file holds the signature (`core`'s `file_restricted`): « 2. Signez » says why,
  // before any code is asked (D1 suite v10 `SignatureRestreinte`, #897).
  const held = await signSuspendedFor(file, owner)
  const suspended = held ? <SignSuspended state={held} x={x} /> : undefined

  return (
    <Signature
      suspended={suspended}
      steps={journeySteps(id, 'signature', x, flow)}
      saved={savedAt(sub, x)}
      summary={summary}
      signSummary={[
        ...(debit ? [{ label: x.say('inv.sign.two'), value: x.say('inv.sign.two.value') }] : []),
        {
          label: x.say('inv.sign.block.fund'),
          value: x.say('inv.amount.fund.value', {
            fund: fund?.name ?? '',
            code: shareClass?.code ?? '',
          }),
        },
        {
          label: x.say('inv.sign.block.amount'),
          value: x.say('inv.sign.block.amount.value', {
            amount: x.money(amount, sub.currency),
            total: x.money(total, sub.currency),
          }),
        },
      ]}
      docs={docs}
      read={recordReading.bind(null, id)}
      formHref={`/souscrire/${id}/bulletin`}
      request={requestCode.bind(null, id)}
      sign={sign.bind(null, id)}
      next={`/souscrire/${id}/confirmation`}
      mask={email ? masked(email) : ''}
      texts={{
        title: x.say('inv.journey.step.signature'),
        signTitle: x.say(debit ? 'inv.sign.block.mandate' : 'inv.sign.block'),
        warning,
        caption: onEachBiometric('inv.sign.caption', (key) => x.say(key)),
        captionApp: x.say('inv.sign.caption.app'),
        hint: x.say(debit ? 'inv.sign.hint.mandate' : 'inv.sign.hint'),
        sent: x.say('inv.sign.sent'),
        of: x.say('inv.sign.of'),
        unavailable: x.say('inv.sign.unavailable'),
        failed: x.say('inv.sign.failed'),
        code: {
          invalid: x.say('inv.sign.code.invalid'),
          expired: x.say('inv.sign.code.expired'),
          attempts: x.say('inv.sign.code.attempts'),
          short: x.say('inv.sign.code.short'),
        },
      }}
      journey={journeyTexts(x)}
      locale={x.l}
      faceId={
        phone
          ? {
              fund: x.say('inv.amount.fund.value', {
                fund: fund?.name ?? '',
                code: shareClass?.code ?? '',
              }),
              amount: amount / 100,
              total: total / 100,
              note: fund?.withdrawalPeriodDays
                ? x.say('inv.sign.withdrawal.days', { days: fund.withdrawalPeriodDays })
                : x.say('inv.faceid.sign.binding'),
              challenge: askChallenge.bind(null, { purpose: 'sign', subscriptionId: id }),
              sign: signWithFaceId.bind(null, id),
            }
          : undefined
      }
    />
  )
}
