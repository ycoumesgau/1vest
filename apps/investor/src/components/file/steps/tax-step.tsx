import type { MessageKey } from '@1vest/i18n'
import { COUNTRIES } from '@1vest/places'
import { saveBlock } from '@/components/file/actions'
import { TaxStatus, type TaxTexts } from '@/components/file/tax-status'
import { stepContact } from '@/lib/contact'
import { loadFileStep } from '@/lib/file-context'
import { dataOf, proposedCountry } from '@/lib/file-step'
import { journeySteps, journeyTexts, nextOf, oneBlock } from '@/lib/journey'
import { sayer, type Texts } from '@/lib/text'

/** `core`'s reasons for a country without a number (`NO_TIN_REASONS`). */
const NO_TIN_REASONS = ['not_issued', 'not_yet_received', 'other'] as const
/** The links D1 suggests for a relative (`ResidenceFiscaleFonction`); any other is typed. */
const PEP_LINKS = ['spouse', 'child', 'child_spouse', 'parent', 'associate'] as const

/**
 * INV-44 « Résidence fiscale et statut » (D1 `ResidenceFiscale`; step 6 of the direct rail, 5 of
 * the file on its own): the blocks `tax_residence` and `pep_status` of the holder's file.
 */
export async function TaxStep({ id, back }: { id?: string; back?: string | null }) {
  const x = await sayer()
  const { flow, file, owner, holder } = await loadFileStep(id)
  const taxBlock = file.blocks.find((b) => b.kind === 'tax_residence')
  const pepBlock = file.blocks.find((b) => b.kind === 'pep_status')
  const tax = dataOf(file.blocks, 'tax_residence')
  const residences = Array.isArray(tax.residences) ? tax.residences : []
  const proposal =
    residences.length === 0 ? proposedCountry(tax, dataOf(file.blocks, 'contact')) : null
  const civility = dataOf(file.blocks, 'identity').civility ?? owner?.person?.civility
  const g = civility === 'Mme' ? 'f' : 'm'
  const names = x.l === 'en' ? new Intl.DisplayNames(['en-GB'], { type: 'region' }) : null
  const countries = COUNTRIES.map((c) => ({
    value: c.iso2,
    label: names?.of(c.iso2) ?? c.name,
  }))
  return (
    <TaxStatus
      steps={oneBlock(journeySteps(id ?? '', 'residence-fiscale', x, flow), back)}
      // Reached by « Modifier » on INV-106 (#974): back to the update once saved.
      next={back ?? nextOf(id ?? '', 'residence-fiscale', flow)}
      tax={{
        initial: proposal ? { ...tax, residences: [{ country: proposal }] } : tax,
        savedAt: taxBlock?.createdAt ?? null,
        save: saveBlock.bind(null, file.id, 'tax_residence'),
        proposed: proposal !== null,
      }}
      pep={{
        initial: dataOf(file.blocks, 'pep_status'),
        savedAt: pepBlock?.createdAt ?? null,
        save: saveBlock.bind(null, file.id, 'pep_status'),
      }}
      countries={countries}
      texts={taxTexts(x, g, Boolean(owner?.adviserFirmId))}
      journey={journeyTexts(x, flow)}
      contact={stepContact(x, g, { owner, holder, file }, 'us_person')}
      locale={x.l}
    />
  )
}

/**
 * INV-106 opened from « Résidence fiscale et statut » (#954, D1 suite v12 `MiseAJourFiscalite`):
 * INV-44's fields in place, the PEP questions with them, the move abroad by « Modifier vos
 * coordonnées »; the certification covers it all and is signed with the update's code.
 */
export async function TaxEdit({
  move,
  certified,
}: {
  move: string
  /**
   * Certified during this update (the tax block saved with the box ticked since it opened): the
   * box starts ticked. Else unticked, as the frame draws it: the certification of before does not
   * cover what she changes now.
   */
  certified: boolean
}) {
  const x = await sayer()
  const { file, owner } = await loadFileStep(undefined)
  const taxBlock = file.blocks.find((b) => b.kind === 'tax_residence')
  const pepBlock = file.blocks.find((b) => b.kind === 'pep_status')
  const civility = dataOf(file.blocks, 'identity').civility ?? owner?.person?.civility
  const g = civility === 'Mme' ? 'f' : 'm'
  const names = x.l === 'en' ? new Intl.DisplayNames(['en-GB'], { type: 'region' }) : null
  return (
    <TaxStatus
      inline
      tax={{
        initial: {
          ...dataOf(file.blocks, 'tax_residence'),
          selfCertification: certified ? true : undefined,
        },
        savedAt: taxBlock?.createdAt ?? null,
        save: saveBlock.bind(null, file.id, 'tax_residence'),
        proposed: false,
      }}
      pep={{
        initial: dataOf(file.blocks, 'pep_status'),
        savedAt: pepBlock?.createdAt ?? null,
        save: saveBlock.bind(null, file.id, 'pep_status'),
      }}
      countries={COUNTRIES.map((c) => ({ value: c.iso2, label: names?.of(c.iso2) ?? c.name }))}
      texts={{
        ...taxTexts(x, g, Boolean(owner?.adviserFirmId)),
        cert: x.say('inv.file.tax.cert'),
        certText: x.say('inv.update.tax.edit.cert'),
      }}
      edit={{
        move: {
          text: x.say('inv.update.tax.edit.move'),
          label: x.say('inv.change.country'),
          href: move,
        },
        review: x.say('inv.update.tax.edit.review'),
        left: x.say('inv.update.tax.edit.left'),
      }}
      locale={x.l}
    />
  )
}

/** INV-44's texts, for the step and for INV-106's card (`inline`). */
export function taxTexts(x: Texts, g: 'f' | 'm', advised: boolean): TaxTexts {
  const say = (key: string) => x.say(key as MessageKey)
  return {
    title: x.say('inv.file.tax.title'),
    lead: x.say('inv.file.tax.lead'),
    residence: x.say('inv.file.tax.residence'),
    country: x.say('inv.file.tax.country'),
    proposed: x.say('inv.file.tax.country.proposed'),
    unsure: say(`inv.file.tax.unsure.${g}`),
    tin: x.say('inv.file.tax.tin'),
    tinIn: x.say('inv.file.tax.tin.in'),
    tinFrance: x.say('inv.file.tax.tin.fr'),
    tinWhere: x.say('inv.file.tax.tin.where'),
    tinNone: x.say('inv.file.tax.tin.none'),
    tinHas: x.say('inv.file.tax.tin.has'),
    notIn: x.say('inv.file.tax.notin'),
    notInAny: x.say('inv.file.tax.notin.any'),
    reasons: NO_TIN_REASONS.map((value) => ({
      value,
      label: x.say(`inv.file.tax.notin.${value}`),
    })),
    reasonDetail: x.say('inv.file.tax.notin.detail'),
    add: x.say('inv.file.tax.add'),
    addHelp: x.say('inv.file.tax.add.help'),
    nth: ([2, 3, 4, 5] as const).map((n) => x.say(`inv.file.tax.nth.${n}`)),
    nthCountry: x.say('inv.file.tax.nth.country'),
    remove: x.say('inv.file.tax.remove'),
    removed: x.say('inv.file.tax.removed'),
    undo: x.say('inv.file.tax.undo'),
    why: x.say('inv.file.tax.why'),
    us: x.say('inv.file.tax.us'),
    usYes: x.say('inv.file.tax.us.yes'),
    usYesText: x.say(advised ? 'inv.file.tax.us.yes.text' : 'inv.file.tax.us.yes.text.direct'),
    yes: x.say('inv.yes'),
    no: x.say('inv.no'),
    pepTitle: x.say('inv.file.pep.title'),
    pepSelf: x.say('inv.file.pep.self'),
    pepSelfHelp: x.say('inv.file.pep.self.help'),
    pepClose: x.say('inv.file.pep.close'),
    pep: {
      close: x.say('inv.file.pep.details.close'),
      self: x.say('inv.file.pep.details.self'),
      name: x.say('inv.file.pep.name'),
      link: x.say('inv.file.pep.link'),
      links: PEP_LINKS.map((value) => ({
        value,
        label: x.say(`inv.file.pep.link.${value}`),
      })),
      function: x.say('inv.file.pep.function'),
      country: x.say('inv.file.pep.country'),
      started: x.say('inv.file.pep.started'),
      ended: x.say('inv.file.pep.ended'),
      ongoing: x.say('inv.file.pep.ongoing'),
      note: x.say('inv.file.pep.note'),
      dateHelp: x.say('ui.date.placeholder'),
      dateError: x.say('ui.date.help'),
    },
    certTitle: x.say('inv.file.tax.cert.title'),
    cert: x.say('inv.file.tax.cert'),
    certText: x.say('inv.file.tax.cert.text'),
    help: {
      title: x.say('inv.file.tax.help'),
      unsure: x.say('inv.file.tax.help.unsure'),
      home: x.say('inv.file.tax.help.unsure.home'),
      work: x.say('inv.file.tax.help.unsure.work'),
      interests: x.say('inv.file.tax.help.unsure.interests'),
      treaty: x.say('inv.file.tax.help.unsure.treaty'),
      answered: x.say('inv.file.tax.help.answered'),
      still: say(`inv.file.tax.help.still.${g}`),
      stillNote: say(`inv.file.tax.help.still.note.${g}`),
      note: x.say('inv.file.tax.help.note'),
      tin: {
        title: x.say('inv.file.tax.help.tin'),
        where: x.say('inv.file.tax.help.tin.where'),
        france: x.say('inv.file.tax.help.tin.fr'),
        notice: x.say('inv.file.tax.help.tin.notice'),
        taxReturn: x.say('inv.file.tax.help.tin.return'),
        online: x.say('inv.file.tax.help.tin.online'),
        other: x.say('inv.file.tax.help.tin.other'),
        otherText: x.say('inv.file.tax.help.tin.other.text'),
        none: x.say('inv.file.tax.help.tin.none'),
        noneText: x.say('inv.file.tax.help.tin.none.text'),
      },
      us: {
        title: x.say('inv.file.tax.help.us'),
        why: x.say('inv.file.tax.help.us.why'),
        who: say(`inv.file.tax.help.us.who.${g}`),
        whoText: x.say('inv.file.tax.help.us.who.text'),
        items: [
          x.say('inv.file.tax.help.us.nationality'),
          say(`inv.file.tax.help.us.born.${g}`),
          x.say('inv.file.tax.help.us.card'),
          x.say('inv.file.tax.help.us.days'),
        ],
      },
      pep: {
        title: x.say('inv.file.pep.help'),
        why: x.say('inv.file.pep.help.why'),
        functions: x.say('inv.file.pep.help.functions'),
        items: (['state', 'courts', 'bank', 'public'] as const).map((k) =>
          x.say(`inv.file.pep.help.functions.${k}`),
        ),
        close: x.say('inv.file.pep.help.close'),
        closeText: x.say('inv.file.pep.help.close.text'),
      },
    },
  }
}
