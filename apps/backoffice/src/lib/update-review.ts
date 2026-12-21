import { bandLabel } from '@1vest/i18n'
import type { Block, InvestorFile, Requirement } from './core'
import type { Words } from './say'

/**
 * BO-41 on an update the holder sent (D3 v172 `BO-41-mise-a-jour`): what changed, block by
 * block, before and after; the blocks confirmed unchanged; the pieces of the update.
 */

/** The update in review: sent by the holder, with when it opened and its change. */
export const sentUpdateOf = (file: InvestorFile) =>
  file.update?.sentAt ? (file.update as Required<NonNullable<InvestorFile['update']>>) : null

/**
 * « Ce qui a changé » is a tab of the file: on an update sent, and on an update that declares a
 * new country she has not sent yet, since her new self-certification is owed before she can
 * (D3 v196 `BO-41-mise-a-jour-justificatif-etats` state 1).
 */
export const showsChanges = (file: InvestorFile) =>
  Boolean(sentUpdateOf(file)) || file.update?.change?.kind === 'country'

/** The order of the blocks, as INV-106 and BO-45 list them. */
const ORDER = [
  'identity',
  'contact',
  'tax_residence',
  'wealth_and_source_of_funds',
  'suitability',
  'bank_details',
  'pep_status',
  'beneficial_owners',
]
const ordered = (blocks: Block[]) =>
  [...blocks].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))

/**
 * A block changed in the update: one `core` reads before and after for staff (`previous`), or
 * one still waiting for compliance. Its rows are the fields that differ; a masked phone or
 * e-mail is judged on the data in clear, as `core` names it (`changedKeys`).
 */
export function changedBlocks(file: InvestorFile, w: Words, opts: { she?: boolean } = {}) {
  return ordered(file.blocks)
    .filter((b) => b.previous !== undefined || b.status === 'pending_validation')
    .map((b) => {
      const after = rowsOf(b.kind, b.data, w)
      const before = b.previous ? rowsOf(b.kind, b.previous, w) : []
      const keys = b.changedKeys
      const differs = (r: Row, was: string) =>
        r.field === '*'
          ? keys
            ? keys.length > 0
            : was !== r.value
          : was !== r.value || (MASKED.includes(r.field) && (keys?.includes(r.field) ?? false))
      const rows = after
        .map((r) => ({
          key: r.key,
          field: r.field,
          label: r.label,
          before: before.find((x) => x.key === r.key)?.value ?? '',
          after: r.value,
        }))
        .filter((r) => differs({ ...r, value: r.after }, r.before))
        // A block with no fields of BO-41's is said changed as a whole, never by its raw data.
        .map((r) =>
          r.key === 'whole'
            ? {
                ...r,
                before: b.previous ? w.say('bo.update.whole.before') : '',
                after: w.say('bo.update.whole.after'),
              }
            : r,
        )
      // D3 v172: a new tax residence comes with its self-certification, signed anew.
      const cert = selfCertificationRow(b, rows.length > 0, file, w, opts.she ?? false)
      // A field `core` says changed that no row shows (an employer, a birth place, the issue date
      // of a document): named in a row of its own, so that a change is never read as none.
      const shown = new Set([...rows.map((r) => r.field), ...(cert ? [cert.field] : [])])
      const others = after.some((r) => r.field === '*')
        ? []
        : (keys ?? []).filter((k) => !shown.has(k))
      const other = others.length > 0 ? otherRow(others, w) : null
      const all = [...rows, ...(cert ? [cert] : []), ...(other ? [other] : [])]
      const same = after.filter(
        (r) => !rows.some((x) => x.key === r.key) && !others.includes(r.field) && r.value,
      )
      return { block: b, rows: all, same: same.map((r) => r.label) }
    })
}

/** The changed fields BO-41 has no row for, named by their labels; an unknown one is counted. */
function otherRow(fields: string[], w: Words) {
  const named = fields.map((k) => w.say(`bo.update.key.${k}`)).filter(Boolean)
  const unnamed = fields.length - named.length
  const list = [
    ...named,
    ...(unnamed > 0
      ? [w.say(unnamed === 1 ? 'bo.update.other.one' : 'bo.update.other.many', { n: unnamed })]
      : []),
  ]
  return {
    key: 'other',
    field: 'other',
    label: w.say('bo.update.field.other'),
    before: w.say('bo.update.other.before'),
    after: w.say('bo.update.other.after', { fields: list.join(', ') }),
  }
}

/** The fields staff read masked (#160): equal before and after, they may still have changed. */
const MASKED = ['phone', 'email']

function selfCertificationRow(
  b: Block,
  changed: boolean,
  file: InvestorFile,
  w: Words,
  she: boolean,
) {
  if (b.kind !== 'tax_residence' || !changed || b.data.selfCertification !== true) return null
  const signedAt = b.source === 'holder' ? b.createdAt : b.confirmedByHolderAt
  return {
    key: 'selfCertification',
    field: 'selfCertification',
    label: w.say('bo.update.field.selfCertification'),
    before:
      b.previous?.selfCertification === true && file.approvedAt
        ? w.say('bo.update.cert.before', { date: w.date(file.approvedAt) })
        : '',
    after: signedAt
      ? w.say(she ? 'bo.update.cert.after.f' : 'bo.update.cert.after', { date: w.date(signedAt) })
      : w.say('bo.update.cert.new'),
  }
}

/** The blocks the holder confirmed as they stood (« Par la cliente, inchangé »). */
export function unchangedBlocks(file: InvestorFile) {
  return ordered(file.blocks).filter(
    (b) => b.previous === undefined && b.status !== 'pending_validation',
  )
}

/** The pieces the update asked or received: those created since it opened. */
export function updatePieces(file: InvestorFile): Requirement[] {
  const since = sentUpdateOf(file)?.since
  if (!since) return []
  return file.requirements.filter((r) => Date.parse(r.createdAt) >= Date.parse(since))
}

/** A value in a stable form: the same data, whatever the order of its keys. */
const stable = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(stable).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v as object)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
          .join(',')}}`
      : JSON.stringify(v ?? null)

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

export const countryName = (code: unknown, w: Words) => {
  if (typeof code !== 'string' || !code) return ''
  try {
    return new Intl.DisplayNames([w.locale], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}

type Row = { key: string; label: string; value: string; field: string }

/** The fields of a block BO-41 compares, in words: what compliance reads before and after. */
export function rowsOf(kind: string, data: Record<string, unknown>, w: Words): Row[] {
  const { say } = w
  // `field`: the block's field the row reads, as `core` names what changed.
  const row = (key: string, label: string, value: string, field = key): Row => ({
    key,
    label: say(label),
    value,
    field,
  })
  const yes = (v: unknown) =>
    v === true ? say('bo.update.yes') : v === false ? say('bo.update.no') : ''
  const band = (v: unknown) => (typeof v === 'string' && v ? bandLabel(v, w.locale) : '')
  switch (kind) {
    case 'identity': {
      const doc = obj(data.idDocument)
      const nationalities = Array.isArray(data.nationalities) ? data.nationalities : []
      return [
        row('lastName', 'bo.field.lastName', str(data.lastName)),
        row('firstNames', 'bo.field.firstNames', str(data.firstNames)),
        row('birthDate', 'bo.field.birthDate', w.date(str(data.birthDate) || null)),
        row(
          'nationalities',
          'bo.update.field.nationality',
          nationalities.map((n) => countryName(n, w)).join(', '),
        ),
        row('idNumber', 'bo.update.field.idNumber', str(doc.number), 'idDocument'),
        row(
          'idExpires',
          'bo.field.idExpires',
          w.date(str(doc.effectiveExpiresOn) || str(doc.expiresOn) || null),
          'idDocument',
        ),
      ]
    }
    case 'contact': {
      const a = obj(data.address)
      return [
        row(
          'address',
          'bo.field.address',
          [
            str(a.line1),
            str(a.line2),
            [str(a.postalCode), str(a.city)].filter(Boolean).join(' '),
            countryName(a.country, w),
          ]
            .filter(Boolean)
            .join(', '),
        ),
        row('country', 'bo.update.field.residence', countryName(a.country, w), 'address'),
        row('phone', 'bo.update.field.phone', str(data.phone)),
        row('email', 'bo.update.field.email', str(data.email)),
      ]
    }
    case 'tax_residence': {
      const residences = (Array.isArray(data.residences) ? data.residences : []).map(obj)
      return [
        row(
          'countries',
          'bo.update.field.taxCountry',
          residences.map((r) => countryName(r.country, w)).join(', '),
          'residences',
        ),
        row(
          'tins',
          'bo.update.field.tin',
          residences
            .filter((r) => str(r.tin))
            .map((r) => `${str(r.tin)}, ${countryName(r.country, w)}`)
            .join(' ; '),
          'residences',
        ),
        row('usPerson', 'bo.update.field.usPerson', yes(data.usPerson)),
      ]
    }
    case 'wealth_and_source_of_funds': {
      const sources = Array.isArray(data.sourceOfFunds) ? data.sourceOfFunds : []
      return [
        row('income', 'bo.update.field.income', band(data.incomeBand), 'incomeBand'),
        row('netWealth', 'bo.update.field.netWealth', band(data.netWealthBand), 'netWealthBand'),
        row(
          'financialAssets',
          'bo.update.field.financialAssets',
          band(data.financialAssetsBand),
          'financialAssetsBand',
        ),
        row(
          'sources',
          'bo.field.sourceOfFunds',
          sources.map((s) => say(`bo.update.source.${String(s)}`) || String(s)).join(', '),
          'sourceOfFunds',
        ),
      ]
    }
    case 'bank_details':
      return [
        row('accountHolder', 'bo.field.accountHolder', str(data.accountHolder)),
        row('iban', 'bo.field.iban', str(data.iban)),
      ]
    case 'pep_status':
      return [
        row('isPep', 'bo.update.field.pep', yes(data.isPep)),
        row('closeToPep', 'bo.update.field.closeToPep', yes(data.closeToPep)),
      ]
    default:
      // A block BO-41 has no fields for (the suitability, the beneficial owners): changed as a
      // whole, said without its values.
      return [row('whole', 'bo.update.field.whole', stable(data), '*')]
  }
}
