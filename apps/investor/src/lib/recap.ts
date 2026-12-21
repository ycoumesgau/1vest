import type { MessageKey } from '@1vest/i18n'
import { COUNTRIES, NATIONALITIES } from '@1vest/places'
import { groupIban, type Provenance } from '@1vest/ui'
import type { Block } from './core'
import { bandLabel } from './file-step'
import type { StepSlug } from './journey'
import type { Texts } from './text'

/** A card of INV-48 (D1 `RecapDossier`): one block of the file, or two read together. */
export type RecapCard = {
  /** The anchor of the card's title, `c-…`, that « Suivant » leads to. */
  id: string
  title: string
  /** The blocks « Confirmer » confirms: the PEP block goes with the tax residence. */
  blockIds: string[]
  /** `done`: confirmed by the holder; `confirm`: to confirm; `complete`: a field is missing. */
  state: 'done' | 'confirm' | 'complete'
  /** « 25/11/2026 », the last confirmation, once done. */
  confirmedOn?: string
  /** Each line, with the key of its label: what another screen picks from the card (INV-101). */
  items: { key?: MessageKey; label: string; value: string; from?: Provenance }[]
  /** The step « Modifier » and « Compléter » open. */
  step: StepSlug
}

type Data = Record<string, unknown>
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Data) : {})

/** The cards, in the order of the rail (D1 `RecapDossier`). */
const CARDS: { id: string; kinds: string[]; title: MessageKey; step: StepSlug }[] = [
  { id: 'c-identity', kinds: ['identity'], title: 'inv.recap.identity', step: 'identite' },
  { id: 'c-contact', kinds: ['contact'], title: 'inv.recap.contact', step: 'coordonnees' },
  {
    id: 'c-situation',
    kinds: ['wealth_and_source_of_funds'],
    title: 'inv.recap.situation',
    step: 'situation',
  },
  {
    id: 'c-tax',
    kinds: ['tax_residence', 'pep_status'],
    title: 'inv.recap.tax',
    step: 'residence-fiscale',
  },
  { id: 'c-bank', kinds: ['bank_details'], title: 'inv.recap.bank', step: 'banque' },
]

/** A document of the holder, as the recap names it. */
export type RecapDocument = { id: string; title: string; uploadedBySide?: string | null }

/** What `core`'s read of the file adds to a block: its missing fields and its points. */
type Checked = Block & { missing?: string[]; points?: { level: string }[] }

/**
 * INV-48's cards from the file as `core` reads it: each value in words, its origin (« Saisi par
 * vous »), the card's state from the holder's confirmation and from what `core` finds missing.
 */
export function recapCards(
  blocks: readonly Checked[],
  absent: readonly string[],
  documents: readonly RecapDocument[],
  x: Texts,
) {
  const of = (kind: string) => blocks.find((b) => b.kind === kind)
  // A piece shows by its name, « Déposé par vous » (D1 v208 `RecapDossierSaisi`).
  const piece = (label: MessageKey, id: unknown): RecapCard['items'] => {
    const doc = typeof id === 'string' ? documents.find((d) => d.id === id) : undefined
    if (!doc) return []
    return [
      {
        key: label,
        label: x.say(label),
        value: doc.title,
        from: {
          icon: 'document',
          text: x.say(
            doc.uploadedBySide === 'partner' ? 'inv.from.uploaded.adviser' : 'inv.from.uploaded',
          ),
        },
      },
    ]
  }
  const country = (code: string) =>
    x.l === 'en'
      ? (new Intl.DisplayNames(['en-GB'], { type: 'region' }).of(code) ?? code)
      : (COUNTRIES.find((c) => c.iso2 === code)?.name ?? code)
  const from = (b: Block): Provenance =>
    b.source === 'holder'
      ? { icon: 'edit', text: x.say('inv.from.you') }
      : b.source === 'document' || b.source === 'ocr'
        ? { icon: 'document', text: x.say('inv.from.document') }
        : { icon: 'person', text: x.say('inv.from.adviser', { date: x.day(b.createdAt) }) }
  const address = (a: Data) =>
    [
      str(a.line1),
      str(a.line2),
      [str(a.postalCode), str(a.city)].filter(Boolean).join(' '),
      a.country ? country(str(a.country)) : '',
    ]
      .filter(Boolean)
      .join(', ')
  // A code of the file in words; a code with no words is shown as it is, never dropped or guessed
  // (as `bandLabel` does).
  const word = (key: string, code: string) => x.say(key as MessageKey) ?? code
  const identity = of('identity')
  const g = str(identity?.data.civility) === 'Mme' ? 'f' : 'm'

  const itemsOf = (kind: string, b: Block): RecapCard['items'] => {
    const d = b.data
    const mark = from(b)
    const line = (label: MessageKey, value: string, withMark = true) =>
      value ? [{ key: label, label: x.say(label), value, ...(withMark ? { from: mark } : {}) }] : []
    switch (kind) {
      case 'identity': {
        const civility = d.civility
          ? x.say(d.civility === 'Mme' ? 'inv.civility.Mme' : 'inv.civility.M')
          : ''
        const name = [civility, str(d.firstNames), str(d.lastName).toUpperCase()]
          .filter(Boolean)
          .join(' ')
        const place =
          d.birthCountry === 'FR'
            ? [str(d.birthPlace), d.birthDepartment ? `(${str(d.birthDepartment)})` : '']
                .filter(Boolean)
                .join(' ')
            : [str(d.birthPlace), d.birthCountry ? country(str(d.birthCountry)) : '']
                .filter(Boolean)
                .join(', ')
        const born = [d.birthDate ? x.day(str(d.birthDate)) : '', place]
          .filter(Boolean)
          .join(x.say('inv.recap.born.at'))
        const nationalities = (Array.isArray(d.nationalities) ? d.nationalities : [])
          .map((iso) => {
            const n = NATIONALITIES.find((m) => m.iso2 === iso)
            return n ? (x.l === 'en' ? n.en : n.fr) : String(iso)
          })
          .join(', ')
        const doc = obj(d.idDocument)
        const kindAndNumber = [
          doc.type ? word(`inv.file.identity.type.${str(doc.type)}`, str(doc.type)) : '',
          doc.number ? x.say('inv.recap.piece.number', { number: str(doc.number) }) : '',
        ]
          .filter(Boolean)
          .join(' ')
        const piece = [
          kindAndNumber,
          doc.expiresOn ? x.say('inv.recap.piece.until', { date: x.day(str(doc.expiresOn)) }) : '',
        ]
          .filter(Boolean)
          .join(', ')
        return [
          ...line('inv.recap.name', name),
          ...line('inv.recap.born', born),
          ...line('inv.recap.nationality', nationalities),
          ...line('inv.recap.piece', piece),
        ]
      }
      case 'contact': {
        const tax = obj(of('tax_residence')?.data)
        const taxAddress =
          tax.sameAddress === false ? address(obj(tax.taxAddress)) : x.say('inv.recap.same')
        return [
          ...line('inv.recap.home', address(obj(d.address))),
          ...(d.hosted
            ? piece('inv.recap.hosted', obj(d.host).attestationDocumentId)
            : piece('inv.recap.proof', obj(d.proof).documentId)),
          ...line('inv.recap.taxaddress', taxAddress),
          ...line('inv.recap.phone', str(d.phone)),
          // The account's address: never entered, so no origin (D1).
          ...line('inv.recap.email', str(d.email), false),
        ]
      }
      case 'wealth_and_source_of_funds': {
        const status = d.professionalStatus
          ? word(`inv.file.status.${str(d.professionalStatus)}.${g}`, str(d.professionalStatus))
          : ''
        const situation = [status, str(d.profession).toLocaleLowerCase(x.l)]
          .filter(Boolean)
          .join(', ')
        const band = (v: unknown) => (typeof v === 'string' ? bandLabel(v, x.l) : '')
        const origins = (Array.isArray(d.sourceOfFunds) ? d.sourceOfFunds : [])
          .map((o, i) => {
            const label = word(`inv.decl.sof.${String(o)}`, String(o))
            return i === 0 ? label : label.toLocaleLowerCase(x.l)
          })
          .join(', ')
        return [
          ...line('inv.recap.situation.status', situation),
          ...line('inv.recap.situation.income', band(d.incomeBand)),
          ...line('inv.recap.situation.wealth', band(d.netWealthBand)),
          ...line('inv.recap.situation.assets', band(d.financialAssetsBand)),
          ...line('inv.recap.situation.origin', origins),
        ]
      }
      case 'tax_residence': {
        const residences = (Array.isArray(d.residences) ? d.residences : []).map(obj)
        const tins = residences
          .map((r) =>
            r.tin
              ? str(r.tin)
              : r.noTinReason
                ? word(`inv.recap.notin.${str(r.noTinReason)}`, str(r.noTinReason))
                : '',
          )
          .filter(Boolean)
          .join(' ; ')
        const pep = of('pep_status')?.data ?? {}
        const pepText =
          pep.isPep === true && pep.closeToPep === true
            ? x.say('inv.recap.pep.both')
            : pep.isPep === true
              ? x.say('inv.recap.pep.self')
              : pep.closeToPep === true
                ? x.say('inv.recap.pep.close')
                : pep.isPep === false && pep.closeToPep === false
                  ? x.say('inv.recap.pep.none')
                  : ''
        return [
          ...line(
            'inv.recap.tax.countries',
            residences.map((r) => country(str(r.country))).join(', '),
          ),
          ...line('inv.recap.tax.tin', tins),
          ...line(
            'inv.recap.tax.us',
            typeof d.usPerson === 'boolean' ? x.say(d.usPerson ? 'inv.yes' : 'inv.no') : '',
          ),
          ...line('inv.recap.tax.pep', pepText),
        ]
      }
      case 'bank_details':
        return [
          ...line('inv.recap.iban', d.iban ? groupIban(str(d.iban)) : ''),
          ...line('inv.recap.bic', str(d.bic)),
          ...line('inv.recap.holder', str(d.accountHolder)),
          ...piece('inv.recap.rib', d.documentId),
        ]
      default:
        return []
    }
  }

  return CARDS.map((card): RecapCard => {
    const held = card.kinds.map(of).filter((b): b is Checked => b !== undefined)
    const main = held[0]
    // A block not yet written is to complete, whether or not `core` names it absent.
    const lacking =
      held.length < card.kinds.length ||
      card.kinds.some((k) => absent.includes(k)) ||
      held.some(
        (b) => (b.missing?.length ?? 0) > 0 || b.points?.some((p) => p.level === 'blocking'),
      )
    // A card that shows nothing to read is never offered to be confirmed.
    const items = main ? itemsOf(main.kind, main) : []
    const confirmed = held.length > 0 && held.every((b) => b.confirmedByHolderAt)
    const last = held
      .map((b) => b.confirmedByHolderAt)
      .filter(Boolean)
      .sort()
      .at(-1)
    return {
      id: card.id,
      title: x.say(card.title),
      blockIds: held.map((b) => b.id),
      state: lacking || items.length === 0 ? 'complete' : confirmed ? 'done' : 'confirm',
      confirmedOn: confirmed && last ? x.day(last) : undefined,
      items,
      step: card.step,
    }
  })
}
