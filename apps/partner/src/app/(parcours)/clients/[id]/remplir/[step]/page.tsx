import '../../../client-file.css'
import { loadCommunes } from '@1vest/places'
import { ofName } from '@1vest/ui'
import { notFound } from 'next/navigation'
import { IdentityStep } from '../../../../../../components/client-file'
import {
  BankStep,
  ContactStep,
  SendStep,
  SituationStep,
  TaxStep,
} from '../../../../../../components/client-file-steps'
import { JourneyBanner } from '../../../../../../components/journey-banner'
import { fileSteps, returnTo, stepOfSlug } from '../../../../../../lib/client-file'
import { type FileView, partner } from '../../../../../../lib/core'
import {
  bankValues,
  contactValues,
  identityValues,
  sameFaces,
  shownDocuments,
  situationValues,
  taxValues,
} from '../../../../../../lib/file-blocks'
import { filePoints, fileSummary } from '../../../../../../lib/file-summary'
import { feminine, holderName, say } from '../../../../../../lib/format'
import { countryEntries } from '../../../../../../lib/places'
import { session } from '../../../../../../lib/session'
import { saveFileStep, sendFile } from '../actions'

/**
 * The evidence of the origin of wealth 1vest asks of the file while it waits on it (D2 v121,
 * state 5): asked, or refused and asked again.
 */
function evidenceAsked(file: FileView) {
  const item = (file.requirements ?? []).find(
    (r) =>
      r.kind === 'wealth_origin_evidence' && (r.status === 'requested' || r.status === 'rejected'),
  )
  return item ? { id: item.id, reason: item.reason ?? null } : null
}

/** PAR-24 « Remplir pour le client » (D2 v120): one step of the client's file, on their behalf. */
export default async function FileStep({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; step: string }>
  searchParams?: Promise<Record<string, string | undefined>>
}) {
  const { id, step: slug } = await params
  // « Modifier » from PAR-26's « Aider le client » (D2 v173 `PAR-26-suite` state 3): once saved,
  // the step goes back to the drawer rather than to the next step.
  const back = returnTo((await searchParams)?.retour)
  const step = stepOfSlug(slug)
  if (!step) notFound()
  const { me, locale } = await session()
  const holder = await partner.holder(id)
  if (!holder?.person || !holder.file) notFound()
  const [file, held, choices] = await Promise.all([
    partner.file(holder.file.id),
    partner.holderDocuments(id),
    partner.fileChoices(),
  ])
  if (!file) notFound()
  const name = holderName(holder)
  const female = feminine(holder)
  const saved = new Set(
    // A step is done when its block lacks nothing and holds no blocking point (#210's read).
    (file.blocks ?? [])
      .filter(
        (b) =>
          b.status !== 'missing' &&
          (b.missing?.length ?? 0) === 0 &&
          !(b.points ?? []).some((p) => p.level === 'blocking'),
      )
      .map((b) => b.kind),
  )
  const block = (kind: string) => file.blocks?.find((b) => b.kind === kind)?.data
  const railTitle = say('partner.file.rail', locale, { name, of: ofName(name, locale) })
  const steps = fileSteps(step.key, id, saved, locale)
  const hidden = { holderId: id, fileId: file.id, step: step.key, ...(back ? { back } : {}) }
  const countries = countryEntries(locale)
  const common = {
    action: saveFileStep,
    steps,
    railTitle,
    name,
    female,
    hidden,
    documents: step.block ? shownDocuments(step.key, block(step.block), held) : {},
    locale,
  }
  const banner = (
    <JourneyBanner
      holder={holder}
      file={file}
      referent={holder.referent?.name ?? null}
      locale={locale}
    />
  )
  switch (step.key) {
    case 'identity':
      return (
        <>
          {banner}
          <IdentityStep
            action={saveFileStep}
            steps={steps}
            railTitle={railTitle}
            name={name}
            female={female}
            hidden={hidden}
            initial={identityValues(block('identity'), holder.person)}
            document={common.documents.document ?? null}
            back={common.documents.back ?? null}
            sameFile={sameFaces(block('identity'))}
            countries={countries}
            nationalities={countries}
            adviser={me.user.displayName}
            adviserId={me.user.id}
            locale={locale}
          />
        </>
      )
    case 'contact': {
      const contact = block('contact')
      return (
        <>
          {banner}
          <ContactStep
            {...common}
            initial={contactValues(contact, block('tax_residence'), null)}
            email={typeof contact?.email === 'string' ? contact.email : ''}
            countries={countries}
            choices={choices}
          />
        </>
      )
    }
    case 'situation':
      return (
        <>
          {banner}
          <SituationStep
            {...common}
            initial={situationValues(block('wealth_and_source_of_funds'))}
            fromReading={((b) => (b?.fromReading ? 'all' : (b?.readFields ?? [])))(
              file.blocks?.find((x) => x.kind === 'wealth_and_source_of_funds'),
            )}
            choices={choices}
            evidence={evidenceAsked(file)}
          />
        </>
      )
    case 'bank':
      return (
        <>
          {banner}
          <BankStep
            {...common}
            initial={bankValues(block('bank_details'))}
            points={file.blocks?.find((b) => b.kind === 'bank_details')?.points ?? []}
          />
        </>
      )
    case 'tax': {
      const contact = block('contact')
      // The country proposed: the tax address's when it differs from the home (D2 v120).
      const taxAddress = block('tax_residence')?.taxAddress as { country?: string } | null
      const home =
        taxAddress?.country ??
        (contact?.address as { country?: string } | undefined)?.country ??
        null
      return (
        <>
          {banner}
          <TaxStep
            {...common}
            initial={taxValues(block('tax_residence'), home)}
            countries={countries}
          />
        </>
      )
    }
    case 'send': {
      const born = block('identity')?.birthCommune
      const communes = typeof born === 'string' ? await loadCommunes() : []
      const commune = (code: string) => {
        const found = communes.find((c) => c.code === code)
        return found ? `${found.name} (${found.department.code})` : ''
      }
      return (
        <>
          {banner}
          <SendStep
            {...common}
            action={sendFile}
            adviser={me.user.displayName}
            adviserId={me.user.id}
            points={filePoints(file, locale)}
            summary={fileSummary(file, female, countries, locale, commune)}
          />
        </>
      )
    }
    default:
      notFound()
  }
}
