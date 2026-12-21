import type { MessageKey } from '@1vest/i18n'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { saveBlock } from '@/components/file/actions'
import { type Band, Situation } from '@/components/file/situation'
import { api } from '@/lib/core'
import { loadFileStep } from '@/lib/file-context'
import { bandLabel, dataOf, sectorLabel } from '@/lib/file-step'
import { journeySteps, journeyTexts, nextOf } from '@/lib/journey'
import { sayer } from '@/lib/text'

const STATUSES = [
  'employee',
  'executive',
  'self_employed',
  'civil_servant',
  'retired',
  'not_working',
  'student',
] as const

const ORIGINS = [
  'professional_income',
  'savings',
  'inheritance_or_gift',
  'business_sale',
  'property_sale',
  'financial_gains',
  'other',
] as const

const BANDS = [
  ['incomeBand', 'income', 'inv.file.situation.income'],
  ['netWealthBand', 'netWealth', 'inv.file.situation.wealth'],
  ['financialAssetsBand', 'financialAssets', 'inv.file.situation.assets'],
  ['debtServiceBand', 'debtService', 'inv.file.situation.debt'],
] as const

/**
 * INV-43 « Situation professionnelle et financière » (D1 `Situation`, `SituationAutre`; step 5
 * of the direct rail, 4 of the file on its own): the block `wealth_and_source_of_funds` of the
 * holder's file, the bands and sectors as BO-94 holds them (`core`'s `file-choices`). In place
 * in INV-106 (`inline`, D1 v228): the same fields with no rail.
 */
export async function SituationStep({
  id,
  inline,
  keptSince,
  review,
}: {
  id?: string
  inline?: boolean
  /** In an update she opened (#974): when it opened, from which her saves read « gardés ». */
  keptSince?: string
  /**
   * Its review date come during it (#1003, D1 suite v19): « Enregistrée le … : elle compte pour la
   * revue. », with « Annuler mes changements » (`act`) beside it.
   */
  review?: { act: ReactNode }
}) {
  const x = await sayer()
  const { flow, file, owner } = await loadFileStep(id)
  const choices = await api.fileChoices()
  if (!choices) notFound()
  const block = file.blocks.find((b) => b.kind === 'wealth_and_source_of_funds')
  // The labels agree with the civility, as the recap writes « Salariée » (D1 6.75): the one of
  // the identity step, else the account's.
  const civility = dataOf(file.blocks, 'identity').civility ?? owner?.person?.civility
  const g = civility === 'Mme' ? 'f' : 'm'
  const bands: Band[] = BANDS.map(([field, kind, key]) => ({
    field,
    legend: x.say(key),
    help: x.say(`${key}.help` as MessageKey),
    options: choices.bands[kind].map((code) => ({ value: code, label: bandLabel(code, x.l) })),
  }))
  return (
    <Situation
      steps={inline ? undefined : journeySteps(id ?? '', 'situation', x, flow)}
      next={inline ? undefined : nextOf(id ?? '', 'situation', flow)}
      inline={inline}
      kept={
        inline && keptSince
          ? {
              since: keptSince,
              // Its review come, the day alone (D1 suite v19).
              at: review ? undefined : x.say('inv.update.open.kept.at'),
              on: x.say(review ? 'inv.update.open.review.kept.on' : 'inv.update.open.kept.on'),
              act: review?.act,
            }
          : undefined
      }
      initial={block?.data ?? {}}
      savedAt={block?.createdAt ?? null}
      save={saveBlock.bind(null, file.id, 'wealth_and_source_of_funds')}
      statuses={STATUSES.map((s) => ({
        value: s,
        label: x.say(`inv.file.status.${s}.${g}` as MessageKey),
      }))}
      sectors={choices.sectors.map((s) => ({ value: s, label: sectorLabel(s, x.l) }))}
      origins={ORIGINS.map((o) => ({ value: o, label: x.say(`inv.decl.sof.${o}` as MessageKey) }))}
      bands={bands}
      feminine={g === 'f'}
      texts={{
        title: x.say('inv.file.situation.title'),
        lead: x.say('inv.file.situation.lead'),
        activity: x.say('inv.file.situation.activity'),
        status: x.say('inv.file.situation.status'),
        profession: x.say('inv.file.situation.profession'),
        professionHelp: x.say('inv.file.situation.profession.help'),
        sector: x.say('inv.file.situation.sector'),
        sectorHelp: x.say('inv.file.situation.sector.help'),
        sectorHelpOwn: x.say('inv.file.situation.sector.help.own'),
        company: x.say('inv.file.situation.company'),
        companyPlaceholder: x.say('inv.file.situation.company.placeholder'),
        companyHelp: x.say('inv.file.situation.company.help'),
        other: x.say('inv.file.situation.other'),
        originTitle: x.say('inv.file.situation.origin.title'),
        origin: x.say('inv.file.situation.origin'),
        originHelp: x.say('inv.file.situation.origin.help'),
        legal: x.say('inv.file.situation.legal'),
        money: x.say('inv.file.situation.money'),
        reuse: x.say('inv.file.situation.reuse'),
      }}
      journey={inline ? undefined : journeyTexts(x, flow)}
      locale={x.l}
    />
  )
}
