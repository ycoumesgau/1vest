import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { ofName } from '@1vest/ui'
import type { CompanyFunds, CompanyIdentity, CompanyPeople } from './company-core'
import { type CompanyStepKey, companyStepHref } from './company-file'
import { sirenText } from './company-lines'
import type {
  CompanyReportLine,
  CompanyReviewSection,
  CompanyReviewSectionView,
  CompanyReviewView,
  FileView,
} from './core'
import { clock, day, say } from './format'

/**
 * #1247, the adviser's side (D2 v212 `PAR-societe-signalement`): the representative of a firm's
 * company reported a value of its file. What PAR-21, PAR-26 and the home say of it, and the blocks
 * of the panel « Aider … » that answers it. Pure: the pages read `core` and give the reads here.
 */

/** The panel's address on the page that holds the company's line (`?signalement=`). */
export const REPORT_PARAM = 'signalement'
/** « Renvoyé à … : » and what left (D2 v220 4): the toast, once, after « Renvoyer », on any page. */
export const RESENT_PARAM = 'renvoye'
/** « Votre réponse » (D2 v212 4): 1 000 characters at most, as `core` takes it. */
export const ANSWER_MAX = 1000

/**
 * The companies a list page reads beside its lines: the one its panel is open on and the one just
 * sent back. Once sent back, a company leaves PAR-26's list, and its toast still needs its review.
 */
export function askedCompanies(
  listed: string[],
  asked: Record<string, string | string[] | undefined>,
): string[] {
  const more = [asked[REPORT_PARAM], asked[RESENT_PARAM]].filter(
    (v): v is string => typeof v === 'string' && v !== '',
  )
  return [...new Set([...listed, ...more])]
}

/** « Tout le cabinet » (D2 v220 2): the reader's own reports first, the rest in core's order. */
export function mineFirst<T extends { assignee: { mine: boolean } }>(lines: T[]): T[] {
  return [...lines.filter((l) => l.assignee.mine), ...lines.filter((l) => !l.assignee.mine)]
}

export const reportHref = (page: string, holderId: string) =>
  `${page}?${REPORT_PARAM}=${encodeURIComponent(holderId)}`

/** The panel's order (D2 v212 2): the reported blocks first, then the file's. */
const ORDER: CompanyReviewSection[] = [
  'identity',
  'ownership',
  'people',
  'tax',
  'funds_and_account',
]

const CARD: Record<CompanyReviewSection, string> = {
  identity: 'identity',
  ownership: 'ownership',
  people: 'people',
  tax: 'tax',
  funds_and_account: 'funds',
}

export const sectionTitle = (key: CompanyReviewSection, locale: Locale) =>
  t(`partner.aid.co.card.${CARD[key]}` as MessageKey, locale)

/** The step where a section is corrected; the tax self-certification is the client's. */
const STEP: Partial<Record<CompanyReviewSection, CompanyStepKey>> = {
  identity: 'identity',
  ownership: 'ownership',
  people: 'people',
  funds_and_account: 'funds',
}

/**
 * The values read on the register (D2 v212 5), by the row the representative reported: no
 * « Corriger »; INV-62's line each names when passed to 1vest.
 */
const REGISTER: Readonly<Record<string, string>> = {
  name: 'legal_name',
  siren: 'siren',
  seat: 'registered_office',
  registered: 'registered_on',
  president: 'officers',
}

/** The words of the rows the representative may report (`inv.cf.row.*`), by their key. */
const ROW: Readonly<Record<string, MessageKey>> = {
  name: 'inv.cf.row.name',
  siren: 'inv.cf.row.siren',
  seat: 'inv.cf.row.seat',
  registered: 'inv.cf.row.registered',
  nature: 'inv.cf.row.nature',
  category: 'inv.cf.row.category',
  president: 'inv.cf.row.president',
  extract: 'inv.cf.row.extract',
  origin: 'inv.cf.row.origin',
  details: 'inv.cf.row.details',
  evidence: 'inv.cf.row.evidence',
  account: 'inv.cf.row.account',
  residence: 'inv.cf.row.residence',
  tin: 'inv.cf.row.tin',
  us: 'inv.cf.row.us',
  status: 'inv.cf.row.status',
  controlling: 'inv.cf.row.controlling',
  rule: 'inv.cf.row.rule',
  statutes: 'inv.cf.row.statutes',
  owner: 'inv.cf.row.owner',
  holder: 'inv.cf.row.holder',
  piece: 'inv.cf.row.piece',
  functions: 'inv.cf.row.functions',
  pep: 'inv.cf.row.pep',
}

/** The words of a reported field: its row's, by its key or the key's head (`owner.…`); else the block's. */
export function fieldLabel(field: string, section: CompanyReviewSection, locale: Locale) {
  const key = ROW[field] ?? ROW[field.split('.')[0] ?? '']
  return key ? t(key, locale) : sectionTitle(section, locale)
}

export const fromRegister = (s: Pick<CompanyReviewSectionView, 'key' | 'report'>) =>
  Boolean(s.report && (s.key === 'identity' || s.key === 'people') && s.report.field in REGISTER)

/** INV-62's lines a value of the register names (« Quelle information ? »), prefilled. */
export const registerLines = (field: string) => [REGISTER[field] ?? 'other']

const reported = (r: CompanyReviewView) => r.sections.filter((s) => s.state === 'reported')

/** The first open report: when it came. */
const firstAt = (r: CompanyReviewView) =>
  reported(r)
    .map((s) => s.report?.at ?? '')
    .filter(Boolean)
    .sort()[0] ?? null

/** Still with its representative: sent, not signed (a first file, an update, a restricted one). */
export const withClient = (r: CompanyReviewView) =>
  r.sentAt !== null && WITH_CLIENT.includes(r.status)
/** The statuses in which a sent file waits on its representative (`core`'s `SUBMITTABLE`). */
const WITH_CLIENT = ['draft', 'update_due', 'restricted']

/**
 * « Erreur signalée par … » (D2 v212 1), first in « Ce qui est attendu »: the reader's to answer
 * only; several blocks make one line, « 2 blocs signalés ».
 */
export function reportLine(r: CompanyReviewView, locale: Locale) {
  const open = reported(r)
  const at = firstAt(r)
  if (!r.mine || !withClient(r) || open.length === 0 || !at) return null
  const name = r.signer?.name ?? ''
  const [only] = open
  const values = {
    ofCompany: ofName(r.company, locale),
    date: day(at, locale),
    time: clock(at, locale),
  }
  return {
    title: say('partner.cr.expected.title', locale, { name }),
    meta:
      open.length === 1 && only
        ? say('partner.cr.expected.meta', locale, {
            ...values,
            block: sectionTitle(only.key, locale),
          })
        : say('partner.cr.expected.meta.many', locale, { ...values, n: String(open.length) }),
  }
}

/**
 * A report's line from `GET company-reports`: PAR-26's section (D2 v219 2), the PAR-21 line's
 * words, « Erreur signalée par … », « Dossier de … · bloc « … » · le … »; and the home's (v219 5),
 * « Erreur signalée : … », « Dossier de … · bloc « … » », its age neutral.
 */
export function listedReport(line: CompanyReportLine, locale: Locale) {
  const [only, ...more] = line.sections
  const one = only !== undefined && more.length === 0
  const values = {
    ofCompany: ofName(line.company, locale),
    date: day(line.at, locale),
    time: clock(line.at, locale),
  }
  const block = one ? sectionTitle(only, locale) : ''
  const n = String(line.sections.length)
  return {
    title: say('partner.cr.expected.title', locale, { name: line.by }),
    meta: one
      ? say('partner.cr.expected.meta', locale, { ...values, block })
      : say('partner.cr.expected.meta.many', locale, { ...values, n }),
    home: {
      title: say('partner.cr.home.title', locale, { name: line.by }),
      meta: one
        ? say('partner.cr.home.meta', locale, { ofCompany: values.ofCompany, block })
        : say('partner.cr.home.meta.many', locale, { ofCompany: values.ofCompany, n }),
    },
    /** « À vous d'agir », or the adviser it waits on in the firm's view. */
    owner: line.assignee.mine
      ? t('partner.cr.expected.owner', locale)
      : line.assignee.name || t('partner.dash', locale),
  }
}

const OFFICES = ['president', 'chief_executive', 'manager']

/**
 * The client's line (D2 v212 1, 3 b): « Confirmer et signer le dossier de … », what he confirmed
 * and in which office he signs; after « Renvoyer », « Confirmer la correction du dossier de … ».
 */
export function clientLine(r: CompanyReviewView, locale: Locale) {
  if (!withClient(r) || !r.sentAt) return null
  const shown = r.sections.filter((s) => s.state !== 'unchanged')
  const again = shown.filter((s) => s.state === 'to_confirm' && (s.corrected || s.answer))
  if (r.resentAt && again.length > 0 && reported(r).length === 0) {
    const rest = shown.filter((s) => s.state === 'to_confirm' && !s.corrected && !s.answer).length
    // Answers only (D2 v220 4): « … après votre réponse »; a correction among them, v212's title.
    const answersOnly = r.resentWhat?.corrected === 0 && r.resentWhat.answered > 0
    return {
      title: say(
        answersOnly ? 'partner.cr.client.title.answered' : 'partner.cr.client.title.again',
        locale,
        { ofCompany: ofName(r.company, locale) },
      ),
      meta: [
        say('partner.cr.client.resent', locale, { date: day(r.resentAt, locale) }),
        [
          again.length === 1
            ? t('partner.cr.client.left.again.one', locale)
            : say('partner.cr.client.left.again.many', locale, { n: String(again.length) }),
          ...(rest > 0 ? [say('partner.cr.client.left.rest', locale, { n: String(rest) })] : []),
        ].join(', ') + `, ${t('partner.cr.client.left.sign', locale)}`,
      ].join(' · '),
    }
  }
  const confirmed = shown.filter((s) => s.state === 'confirmed').length
  const office = OFFICES.includes(r.signer?.office ?? '') ? r.signer?.office : 'representative'
  return {
    title: say('partner.cr.client.title', locale, { ofCompany: ofName(r.company, locale) }),
    meta: [
      say('partner.cr.client.sent', locale, { date: day(r.sentAt, locale) }),
      confirmed === 1
        ? say('partner.cr.client.confirmed.one', locale, { total: String(shown.length) })
        : say('partner.cr.client.confirmed.many', locale, {
            n: String(confirmed),
            total: String(shown.length),
          }),
      t(`partner.cr.client.office.${office}` as MessageKey, locale),
    ].join(' · '),
  }
}

/** The company's badge in « Souscripteurs » (D2 v212 1, 3 b), while its file is with the client. */
export function fileBadge(r: CompanyReviewView | null | undefined) {
  if (!r || !withClient(r)) return null
  return reported(r).length > 0
    ? ({ tone: 'warning', key: 'partner.cr.badge.reported' } as const)
    : ({ tone: 'plain', key: 'partner.cr.badge.to_confirm' } as const)
}

export type Mark = { icon: 'document' | 'person'; text: string }
export type ReportRow = { key: string; label: string; value: string; mark: Mark | null }

const str = (v: unknown) => (typeof v === 'string' && v ? v : null)

/** Identity (D2 v212 5): the register's values, each « Lu sur l'extrait du registre du … ». */
export function identityRows(
  identity: CompanyIdentity | null,
  extractOn: string | null,
  locale: Locale,
): ReportRow[] {
  const reg = identity?.registry
  if (!reg) return []
  const mark: Mark | null = extractOn
    ? {
        icon: 'document',
        text: say('inv.cf.mark.extract', locale, { date: day(extractOn, locale) }),
      }
    : reg.consultedOn
      ? {
          icon: 'document',
          text: say('inv.cf.mark.register', locale, { date: day(reg.consultedOn, locale) }),
        }
      : null
  const rows: ReportRow[] = []
  if (reg.legalName)
    rows.push({ key: 'name', label: t('inv.cf.row.name', locale), value: reg.legalName, mark })
  if (reg.address?.city) {
    const cp = reg.address.postalCode ?? ''
    const city =
      reg.address.country === 'FR' && /^\d{5}$/.test(cp)
        ? `${reg.address.city} (${cp.slice(0, 2)})`
        : reg.address.city
    rows.push({ key: 'seat', label: t('inv.cf.row.seat', locale), value: city, mark })
  }
  if (reg.registrationNumber) {
    const n = sirenText(reg.registrationNumber)
    rows.push({
      key: 'siren',
      label: t('inv.cf.row.siren', locale),
      value: /^(0000|9000)/.test(reg.registrationNumber)
        ? say('inv.cf.row.siren.value', locale, { number: n })
        : n,
      mark,
    })
  }
  if (reg.registeredOn)
    rows.push({
      key: 'registered',
      label: t('inv.cf.row.registered', locale),
      value: say('inv.cf.row.registered.value', locale, { date: day(reg.registeredOn, locale) }),
      mark,
    })
  return rows
}

const ORIGINS = [
  'operating_cash',
  'asset_sale',
  'subsidiary_dividends',
  'shareholder_contribution',
  'partner_contribution',
  'borrowing',
  'loan',
  'other',
]
const EVIDENCE_KINDS = [
  'sale_certificate',
  'sale_deed',
  'notarial_deed',
  'business_sale_deed',
  'gift_or_inheritance_deed',
  'bank_statement',
  'payslip',
  'tax_notice',
  'other',
]

/** « Cession d'actif et trésorerie »: the origins, in the representative's words. */
export function originWords(v: unknown, locale: Locale): string | null {
  const list = Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string') : []
  const words = list.map((c) =>
    ORIGINS.includes(c) ? t(`inv.cf.origin.${c}` as MessageKey, locale) : c,
  )
  if (words.length <= 1) return words[0] ?? null
  return say('inv.cf.origin.and', locale, {
    first: words.slice(0, -1).join(', '),
    second: (words.at(-1) ?? '').toLowerCase(),
  })
}

type FileBlock = NonNullable<FileView['blocks']>[number] & {
  enteredBy?: string | null
  enteredByName?: string | null
  createdAt?: string | null
}

/** Who entered a block, from the reader's side: « Saisi par vous le … » or by name. */
function entered(b: FileBlock | undefined, me: string, kind: string | null, locale: Locale) {
  if (!b?.createdAt) return null
  const date = day(b.createdAt, locale)
  const mine = b.enteredBy === me
  const text = mine
    ? kind
      ? say('partner.cr.mark.entered.mine.evidence', locale, { date, kind })
      : say('partner.cr.mark.entered.mine', locale, { date })
    : b.enteredByName
      ? kind
        ? say('inv.cf.mark.entered.evidence', locale, { name: b.enteredByName, date, kind })
        : say('inv.cf.mark.entered', locale, { name: b.enteredByName, date })
      : null
  return text ? ({ icon: 'person', text } as const) : null
}

/** Origin of funds and account (D2 v212 2): the values and where each comes from. */
export function fundsRows(
  file: FileView | null,
  funds: CompanyFunds | null,
  me: string,
  locale: Locale,
): ReportRow[] {
  const rows: ReportRow[] = []
  const block = file?.blocks?.find((b) => b.kind === 'wealth_and_source_of_funds') as
    | FileBlock
    | undefined
  const code = str(block?.data?.evidenceKind)
  const kind =
    code && EVIDENCE_KINDS.includes(code)
      ? t(`inv.cf.evidence.kind.${code}` as MessageKey, locale)
      : null
  const on = str(block?.data?.evidenceOn)
  const by = entered(block, me, kind, locale)
  const origin = originWords(block?.data?.sourceOfFunds, locale)
  if (origin)
    rows.push({ key: 'origin', label: t('inv.cf.row.origin', locale), value: origin, mark: by })
  const detail = str(block?.data?.sourceOfFundsDetail)
  if (detail)
    rows.push({
      key: 'details',
      label: t('inv.cf.row.details', locale),
      value: detail,
      mark:
        kind && on
          ? {
              icon: 'document',
              text: say('inv.cf.mark.evidence.on', locale, { kind, date: day(on, locale) }),
            }
          : entered(block, me, null, locale),
    })
  const account = funds?.account
  if (account?.iban) {
    const iban = account.iban.replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ')
    rows.push({
      key: 'account',
      label: t('inv.cf.row.account', locale),
      value: say(
        account.fictitious ? 'inv.cf.row.account.fictitious' : 'inv.cf.row.account.value',
        locale,
        {
          iban,
        },
      ),
      mark:
        account.mode === 'read' && account.accountHolder
          ? {
              icon: 'document',
              text: say('inv.cf.mark.rib', locale, { holder: account.accountHolder }),
            }
          : null,
    })
  }
  return rows
}

/** « Personnes » and « Détention » (2): each person with what the file says of them. */
export function peopleRows(
  people: CompanyPeople | null,
  key: 'people' | 'ownership',
  locale: Locale,
): ReportRow[] {
  return (people?.persons ?? []).flatMap((p): ReportRow[] => {
    const name = `${p.firstNames} ${p.lastName}`.trim()
    if (key === 'ownership') {
      if (!p.owner) return []
      return [
        {
          key: `owner.${p.id}`,
          label: t('inv.cf.row.owner', locale),
          value:
            p.owner.shareBp == null
              ? name
              : `${name}, ${(p.owner.shareBp / 100).toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-GB')} %`,
          mark: null,
        },
      ]
    }
    const roles = [
      p.representative ? t('inv.cf.function.representative', locale) : null,
      p.signatory ? t('inv.cf.function.signatory', locale) : null,
      p.owner ? t('inv.cf.row.owner', locale).toLowerCase() : null,
    ].filter((r): r is string => Boolean(r))
    return [
      {
        key: `person.${p.id}`,
        label: name,
        value: roles.join(', ') || t('partner.dash', locale),
        mark: null,
      },
    ]
  })
}

/** A value of the comparison (3), in the rows' words; null where no row says it. */
export function changeWords(kind: string, field: string, value: unknown, locale: Locale) {
  const none = t('partner.cr.compare.none', locale)
  switch (`${kind}.${field}`) {
    case 'wealth_and_source_of_funds.sourceOfFunds':
      return { label: t('inv.cf.row.origin', locale), value: originWords(value, locale) ?? none }
    case 'wealth_and_source_of_funds.sourceOfFundsDetail':
      return { label: t('inv.cf.row.details', locale), value: str(value) ?? none }
    case 'bank_details.iban':
      return { label: t('inv.cf.row.account', locale), value: str(value) ?? none }
    case 'identity.entityKind':
      return {
        label: t('inv.cf.row.nature', locale),
        value: str(value) ? t(`inv.cf.kind.${value}` as MessageKey, locale) : none,
      }
    default:
      return null
  }
}

/**
 * The after-value cut in three around what changed (« Cession d'actif [et trésorerie] », D2 v212
 * 3): the words it shares with the before-value at its start and at its end stay plain.
 */
export function changedWords(before: string, after: string): [string, string, string] {
  const a = before.split(/(\s+)/)
  const b = after.split(/(\s+)/)
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  let tail = 0
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  )
    tail++
  const mark = b.slice(head, b.length - tail).join('')
  // The spaces around the change stay plain: only words are underlined.
  const lead = mark.match(/^\s*/)?.[0] ?? ''
  const trail = mark.slice(lead.length).match(/\s*$/)?.[0] ?? ''
  return [
    b.slice(0, head).join('') + lead,
    mark.slice(lead.length, mark.length - trail.length),
    trail + b.slice(b.length - tail).join(''),
  ]
}

export type BlockView = {
  key: CompanyReviewSection
  title: string
  sub: string
  badge: { tone: 'warning' | 'success' | 'plain' | 'info'; label: string }
  /** His sentence, word for word, and his proof (2). */
  quote: { by: string; text: string; documentId: string | null } | null
  rows: ReportRow[]
  /** What he corrected (3): before and after, then what stays. */
  compare: {
    before: { source: string; value: string }
    /** `marked`: the after-value cut around what changed, which alone is underlined (3). */
    after: { source: string; value: string; marked: [string, string, string] }
    rest: string
  } | null
  /**
   * The answer kept until « Renvoyer » (D2 v219 1): « Votre réponse, le … · partira avec
   * « Renvoyer » », its text, and « Valeurs inchangées. À confirmer de nouveau par … ».
   */
  kept: { source: string; text: string; note: string } | null
  /**
   * « Corriger » (a full page), asked first once an answer is kept (« Corriger le bloc ? »);
   * « Répondre sans corriger », or « Modifier la réponse » with its text; the register's two ways (5).
   */
  correct: string | null
  /**
   * « Corriger » shown disabled, with its reason underneath, when the step has nowhere to open: no
   * client record of the signer and no household holding the company (D2 v219 3).
   */
  correctBlocked: string | null
  /** « Corriger le bloc ? »: the window's sentence, once an answer is kept; null otherwise. */
  confirmCorrect: string | null
  answer: { edit: string | null } | null
  register: { extract: string; lines: string[]; text: string; documentId: string | null } | null
  /** Under 1vest's check (5 b). */
  checking: string | null
}

/**
 * The blocks of the panel (D2 v212 2 to 5): the reported first, with the sentence, the values and
 * the actions; the others with their state on the client's side.
 */
export function blockViews(
  r: CompanyReviewView,
  args: {
    rows: Partial<Record<CompanyReviewSection, ReportRow[]>>
    /** Where « Corriger » comes back to: the panel. */
    back: string
    /** The reader: « saisi par vous » when he entered the value before. */
    me: string
    locale: Locale
  },
): BlockView[] {
  const { locale } = args
  const name = r.signer?.name ?? ''
  const order = [
    ...ORDER.filter((k) => r.sections.find((s) => s.key === k)?.state === 'reported'),
    ...ORDER.filter((k) => r.sections.find((s) => s.key === k)?.state !== 'reported'),
  ]
  // The step opens under his client record (`mayServe`); without one, under the company itself,
  // from the household that holds it (D2 v219 3, `mayServeFromHousehold`); neither, and
  // « Corriger » says why.
  const under = r.signer?.clientId ?? (r.householdId ? r.holderId : null)
  const step = (key: CompanyReviewSection) => {
    const s = STEP[key]
    if (!s || !under) return null
    // In update mode (PAR-26-aide 20 a), back to this panel; the identity's new extract goes on
    // the block from here, not in the drawer's draft (`saveCompanyExtract`).
    return `${companyStepHref(under, r.holderId, s)}?retour=${encodeURIComponent(args.back)}`
  }
  return order.flatMap((key): BlockView[] => {
    const s = r.sections.find((x) => x.key === key)
    if (!s || s.state === 'unchanged') return []
    const title = sectionTitle(key, locale)
    const report = s.state === 'reported' && s.report ? s.report : null
    const corrected = report && s.pending === 'corrected' ? s.pendingAt : null
    const answered = report && s.pending === 'answered' ? s.pendingAt : null
    // « par vous » to the adviser who corrected or answered only; a colleague is named.
    const by = s.pendingBy && s.pendingBy.userId !== args.me ? s.pendingBy.name : null
    const register = report && fromRegister(s)
    const sub = report
      ? answered
        ? by
          ? say('partner.cr.block.answered.other', locale, {
              name: by,
              date: day(answered, locale),
              time: clock(answered, locale),
            })
          : say('partner.cr.block.answered', locale, {
              date: day(answered, locale),
              time: clock(answered, locale),
            })
        : corrected
          ? by
            ? say('partner.cr.block.corrected.other', locale, {
                name: by,
                date: day(corrected, locale),
              })
            : say('partner.cr.block.corrected', locale, { date: day(corrected, locale) })
          : say('partner.cr.block.reported', locale, {
              date: day(report.at, locale),
              time: clock(report.at, locale),
            })
      : s.state === 'checking' && s.transmittedAt
        ? say('partner.cr.block.transmitted', locale, {
            date: day(s.transmittedAt, locale),
            time: clock(s.transmittedAt, locale),
          })
        : s.state === 'confirmed' && s.confirmedAt
          ? say('partner.cr.block.confirmed', locale, { name, date: day(s.confirmedAt, locale) })
          : key === 'people'
            ? t('partner.cr.block.people', locale)
            : key === 'tax'
              ? t('partner.cr.block.tax', locale)
              : r.sentAt
                ? say('partner.cr.block.sent', locale, { date: day(r.sentAt, locale) })
                : ''
    const badge: BlockView['badge'] = report
      ? answered
        ? { tone: 'info', label: t('partner.cr.badge.answered', locale) }
        : corrected
          ? {
              tone: 'info',
              label: by
                ? say('partner.cr.badge.corrected.other', locale, { name: by })
                : t('partner.cr.badge.corrected', locale),
            }
          : { tone: 'warning', label: t('partner.cr.badge.reported', locale) }
      : s.state === 'checking'
        ? { tone: 'info', label: t('partner.cr.badge.checking', locale) }
        : s.state === 'confirmed'
          ? { tone: 'success', label: t('partner.cr.badge.confirmed', locale) }
          : key === 'tax'
            ? { tone: 'plain', label: t('partner.cr.badge.reserved', locale) }
            : { tone: 'plain', label: t('partner.cr.badge.to_confirm', locale) }
    const changes = (corrected ? (s.before?.changes ?? []) : []).flatMap((c) => {
      const b = changeWords(c.kind, c.field, c.before, locale)
      const a = changeWords(c.kind, c.field, c.after, locale)
      return b && a ? [{ before: b.value, after: a.value }] : []
    })
    const before = s.before
    const unseen = t('partner.cr.compare.unseen', locale)
    const beforeValue = changes.map((c) => c.before).join(' · ') || unseen
    const afterValue = changes.map((c) => c.after).join(' · ') || unseen
    // Only values the rows word are compared; a correction of others (a new extract, the
    // owners) shows the block's values as they stand now (#1337).
    const compare =
      corrected && before && changes.length > 0
        ? {
            before: {
              source: before.approved
                ? say('inv.cf.before.approved', locale, { date: day(before.at, locale) })
                : before.by?.userId === args.me
                  ? say('partner.cr.compare.before', locale, { date: day(before.at, locale) })
                  : before.by?.name
                    ? say('partner.cr.compare.before.other', locale, {
                        name: before.by.name,
                        date: day(before.at, locale),
                      })
                    : t('inv.cf.before.bare', locale),
              value: beforeValue,
            },
            after: {
              source: by
                ? say('partner.cr.compare.after.other', locale, {
                    name: by,
                    date: day(corrected, locale),
                    ofName: ofName(name, locale),
                  })
                : say('partner.cr.compare.after', locale, {
                    date: day(corrected, locale),
                    ofName: ofName(name, locale),
                  }),
              value: afterValue,
              marked: changedWords(beforeValue, afterValue),
            },
            rest: say('partner.cr.compare.rest', locale, { name }),
          }
        : null
    // Before a correction, the values as he was shown them; the register's for a value it holds.
    const rows = report && !compare ? (args.rows[key] ?? []) : []
    return [
      {
        key,
        title,
        sub,
        badge,
        quote: report
          ? {
              by: say('partner.cr.quote.by', locale, {
                name,
                date: day(report.at, locale),
                field: fieldLabel(report.field, key, locale),
              }),
              text: report.text,
              documentId: report.documentId,
            }
          : null,
        rows,
        compare,
        kept:
          answered && s.pendingText !== null
            ? {
                source: by
                  ? say('partner.cr.kept.by.other', locale, {
                      name: by,
                      date: day(answered, locale),
                      time: clock(answered, locale),
                    })
                  : say('partner.cr.kept.by', locale, {
                      date: day(answered, locale),
                      time: clock(answered, locale),
                    }),
                text: s.pendingText,
                note: by
                  ? say('partner.cr.kept.note.other', locale, { name, by })
                  : say('partner.cr.kept.note', locale, { name }),
              }
            : null,
        correct: report && !register ? step(key) : null,
        correctBlocked:
          report && !register && STEP[key] && !under
            ? t('partner.cr.correct.no_household', locale)
            : null,
        // Once answered, « Corriger » withdraws the answer: asked first (D2 v219 1 b), naming a
        // colleague whose answer it is (v220 1).
        confirmCorrect: answered
          ? by
            ? say('partner.cr.correct.body.other', locale, { name, by })
            : say('partner.cr.correct.body', locale, { name })
          : null,
        // « Répondre sans corriger » until an answer is kept, then « Modifier la réponse »; a
        // correction made takes its place (« Renvoyer » sends it).
        answer:
          report && !register && !corrected
            ? { edit: answered ? (s.pendingText ?? '') : null }
            : null,
        register:
          report && register
            ? {
                // A newer extract answers the identity's values only (the register's officers are
                // read on it, but « Personnes » is no step it fills).
                extract: key === 'identity' ? (step('identity') ?? '') : '',
                lines: registerLines(report.field),
                text: report.text,
                documentId: report.documentId,
              }
            : null,
        checking:
          s.state === 'checking' ? say('partner.cr.register.checking', locale, { name }) : null,
      },
    ]
  })
}

/**
 * The panel's banner, always there while a block is reported (D2 v220 3): a warning while one
 * waits for a correction or an answer (v219 6, v220 « [k] reste(nt) »), then an info saying what
 * was done, « Vous » for the reader's own only (v219 1, v220 1 and 3).
 */
export function panelBanner(
  r: CompanyReviewView,
  me: string,
  locale: Locale,
): { tone: 'warning' | 'info'; text: string } | null {
  const open = reported(r)
  const name = r.signer?.name ?? ''
  const [only] = open
  if (open.length === 0 || !only) return null
  const left = open.filter((s) => s.pending === null).length
  if (left > 0) {
    // While a block is left (v219 6, v220 3): a warning; once some are handled, how many are left.
    if (open.length === 1)
      return {
        tone: 'warning',
        text: say('partner.cr.panel.banner', locale, {
          name,
          block: sectionTitle(only.key, locale),
        }),
      }
    return {
      tone: 'warning',
      text:
        left === open.length
          ? say('partner.cr.panel.banner.many', locale, { name, n: String(open.length) })
          : say('partner.cr.panel.banner.left', locale, {
              name,
              n: String(open.length),
              left:
                left === 1
                  ? t('partner.cr.panel.left.one', locale)
                  : say('partner.cr.panel.left.many', locale, { n: String(left) }),
            }),
    }
  }
  // Every block handled, « Renvoyer » open (v220 3): « Vous » only for the reader's own; a
  // colleague's single answer names him; else the subject-less count.
  const answered = open.filter((s) => s.pending === 'answered').length
  const corrected = open.length - answered
  const mine = open.every((s) => s.pendingBy?.userId === me)
  const block = sectionTitle(only.key, locale)
  const one = open.length === 1
  if (mine && answered === 0)
    return {
      tone: 'info',
      text: one
        ? say('partner.cr.panel.banner.corrected', locale, { name, block })
        : say('partner.cr.panel.banner.corrected.many', locale, { name, n: String(corrected) }),
    }
  if (mine && corrected === 0)
    return {
      tone: 'info',
      text: one
        ? say('partner.cr.panel.banner.answered', locale, { name, block })
        : say('partner.cr.panel.banner.answered.many', locale, { name, n: String(answered) }),
    }
  if (one && answered === 1 && only.pendingBy)
    return {
      tone: 'info',
      text: say('partner.cr.panel.banner.answered.other', locale, {
        name,
        block,
        by: only.pendingBy.name,
      }),
    }
  const what = [
    ...(corrected > 0
      ? [
          corrected === 1
            ? t('partner.cr.panel.done.corrected.one', locale)
            : say('partner.cr.panel.done.corrected.many', locale, { n: String(corrected) }),
        ]
      : []),
    ...(answered > 0
      ? [
          answered === 1
            ? t('partner.cr.panel.done.answered.one', locale)
            : say('partner.cr.panel.done.answered.many', locale, { n: String(answered) }),
        ]
      : []),
  ].join(', ')
  return {
    tone: 'info',
    text: say(
      one ? 'partner.cr.panel.banner.done.one' : 'partner.cr.panel.banner.done.many',
      locale,
      {
        name,
        what: what.charAt(0).toUpperCase() + what.slice(1),
      },
    ),
  }
}

/**
 * What a « Renvoyer » sent, in the history's words (D2 v219 4, v220 4): « 1 bloc corrigé, 1 réponse
 * sans correction »; empty when nothing is counted.
 */
export function resentWords(corrected: number, answered: number, locale: Locale) {
  return [
    ...(corrected > 0
      ? [
          corrected === 1
            ? t('partner.cr.event.resent.corrected.one', locale)
            : say('partner.cr.event.resent.corrected.many', locale, { n: String(corrected) }),
        ]
      : []),
    ...(answered > 0
      ? [
          answered === 1
            ? t('partner.cr.event.resent.answered.one', locale)
            : say('partner.cr.event.resent.answered.many', locale, { n: String(answered) }),
        ]
      : []),
  ].join(', ')
}

/** « Renvoyer à … » and, while closed, why (2). */
export function resendState(r: CompanyReviewView, locale: Locale) {
  const open = reported(r)
  if (open.length === 0) return null
  return {
    label: say('partner.cr.resend', locale, { name: r.signer?.name ?? '' }),
    why: r.canResend ? null : t('partner.cr.resend.why', locale),
  }
}
