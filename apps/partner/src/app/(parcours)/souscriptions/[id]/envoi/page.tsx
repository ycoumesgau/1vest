import type { Locale } from '@1vest/i18n'
import { ofName } from '@1vest/ui'
import { redirect } from 'next/navigation'
import { JourneyBanner } from '../../../../../components/journey-banner'
import { SendForm } from '../../../../../components/journey-forms'
import { companies } from '../../../../../lib/company-core'
import { companyTodo, todoByStep } from '../../../../../lib/company-edit'
import { companyStepHref, resumeStep } from '../../../../../lib/company-file'
import { partner } from '../../../../../lib/core'
import { day, money, say } from '../../../../../lib/format'
import { journeySteps } from '../../../../../lib/journey'
import { orderLine } from '../../../../../lib/lines'
import { orderOf } from '../../../../../lib/order'
import { session } from '../../../../../lib/session'
import { companySendProps } from '../../../../../lib/subscriber-text'
import { clientOfCompany } from '../../../../../lib/subscribers'
import { sendToClient } from '../../actions'

/**
 * PAR-31 step 3 (D2 v115, state 6): what is left and for whom, then « Envoyer à la cliente »; for
 * a company of the client, « Envoyer à [son signataire] » (D2 v211 `PAR-31-etats` 7).
 */
export default async function SendStep({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { locale } = await session()
  const { sub, holder, file, name, female, index, party } = await orderOf(id)
  if (sub.status !== 'draft') redirect(`/souscriptions/${id}`)
  if (sub.amount === null) redirect(`/souscriptions/${id}/montant`)
  const timeline = await partner.timeline(id)
  const attested = timeline.some((l) => l.action === 'subscription.attest')
  const fees = Math.round(((sub.amount ?? 0) * (sub.entryFeeBp ?? 0)) / 10_000)
  const line = orderLine(sub, index, locale)
  const total = money((sub.amount ?? 0) + fees, locale, 0, sub.currency)
  // A company of the client subscribes (D2 v211 `PAR-31-etats` 7): sent to its signatory by name.
  const signer = party?.signer ?? null
  // A company file the firm prepared, never sent: where the adviser takes it up (D2 v215 15).
  const unsent =
    party?.firmFile && file?.status === 'draft' && !file.sentToHolderAt
      ? await resumeOf(party, holder, locale)
      : null
  const company = companySendProps(party, file, locale, unsent)
  const shownFemale = signer ? signer.female : female
  return (
    <>
      <h1 className="iv-sr">
        {say('partner.journey.title', locale, { name, of: ofName(name, locale) })}
      </h1>
      <JourneyBanner
        holder={holder}
        file={file}
        party={party}
        referent={holder.referent?.name ?? null}
        locale={locale}
      />
      <SendForm
        action={sendToClient}
        steps={journeySteps('send', { id, female: shownFemale, attested, draft: true }, locale)}
        railTitle={say('partner.journey.title', locale, { name, of: ofName(name, locale) })}
        id={id}
        summary={
          party && signer
            ? say('partner.journey.company.saved_order.meta', locale, {
                client: signer.name,
                company: party.company,
                line,
                total,
              })
            : say('partner.journey.saved_order.meta', locale, { name, line, total })
        }
        attested={attested}
        female={shownFemale}
        company={company}
        locale={locale}
      />
    </>
  )
}

/**
 * The step where the adviser takes the company's file up, and when it was last saved: under the
 * signatory's own record, one the adviser follows, else one of the firm (D2 v215 16: a colleague
 * may finish the draft).
 */
async function resumeOf(
  party: NonNullable<Awaited<ReturnType<typeof orderOf>>['party']>,
  company: Awaited<ReturnType<typeof orderOf>>['holder'],
  locale: Locale,
) {
  const [mine, entity, people, tax, funds] = await Promise.all([
    partner.holders({ scope: 'mine' }),
    companies.file(company.id),
    companies.people(company.id),
    companies.tax(company.id).catch(() => null),
    companies.funds(company.id).catch(() => null),
  ])
  const client =
    (await clientOfCompany(party, company, mine?.items ?? [])) ??
    (await partner
      .holders({ scope: 'firm' })
      .then((firm) => clientOfCompany(party, company, firm?.items ?? []))
      .catch(() => null))
  if (!client || !entity) return null
  const owed = todoByStep(companyTodo(entity, people, client.personId ?? null, locale), locale)
  const step = resumeStep(owed, {
    // An American entity is no answer missing: its file goes (D2 v215 13).
    tax: Boolean(tax?.confirmed) && (tax?.missing ?? []).every((m) => m.key === 'us_entity'),
    funds: funds?.account.complete ?? false,
  })
  return {
    step: step.number,
    savedAt: entity.savedAt,
    href: companyStepHref(client.id, company.id, step.key),
  }
}
