import type { MessageKey } from '@1vest/i18n'
import type { EntityFileSection } from '@/lib/entity-file'
import type { Texts } from '@/lib/text'

/**
 * INV-65's read (`GET /v1/investor/subscriptions/{id}/entity-file/tax`), as `core` serves it in
 * JSON: the answers as saved, the residences as they stand, the questions with what the register
 * proposes, the status, the persons who control the entity, what is still to answer, the form
 * and who signs it, the section of INV-61.
 */
export type YesNo = 'no' | 'yes'
export const QUESTIONS = ['financialInstitution', 'investmentIncome', 'investmentAssets'] as const
export type Question = (typeof QUESTIONS)[number]
export const NO_TIN_REASONS = ['not_issued', 'cannot_obtain', 'not_required'] as const
export type NoTinReason = (typeof NO_TIN_REASONS)[number]
export type NoTin = { reason: NoTinReason; text?: string }
export type Residence = { country?: string; tin?: string; noTin?: NoTin }
export type ControllingAnswer = { personId: string; tin?: string; noTin?: NoTin }
export type TaxStatus = 'financial_institution' | 'active_nfe' | 'passive_nfe'

export type TaxAnswers = {
  residences?: Residence[]
  us?: YesNo
  financialInstitution?: YesNo
  investmentIncome?: YesNo
  investmentAssets?: YesNo
  giin?: string
  controlling?: ControllingAnswer[]
  signerId?: string
}

/** `core`'s bounds (`entity-tax-rules.ts`). */
export const RESIDENCES_MAX = 5
export const TIN_MAX = 40
export const NO_TIN_TEXT_MAX = 2000

export type TaxMissing =
  | { key: 'us_entity' }
  | { key: 'residence_country' | 'residence_number'; index: number; country: string | null }
  | { key: 'giin' | 'giin_invalid' }
  | { key: 'questions'; count: number }
  | { key: 'confirm' }
  | { key: 'persons_waiting' }
  | { key: 'person_residence' | 'person_number'; personId: string; name: string }

export type ControllingPerson = {
  personId: string
  name: string
  shareBp: number | null
  basis: 'capital' | 'votes' | 'legal_representative'
  country: string | null
}

export type TaxRepresentative = {
  personId: string
  name: string
  office: string | null
  you: boolean
  reachable: boolean
  /** Her powers as 1vest holds them (#1152, D1 (suite) v51 1-2). */
  powers: 'in_review' | 'validated' | 'to_correct'
  /** Her address on file, for one with no access: the invitation goes there (BO-34 rule 2). */
  email: string | null
}

type By = { name: string; you: boolean }

export type EntityTax = {
  subscriptionId: string
  fileId: string
  status: string
  savedAt: string | null
  answeredBy: By | null
  answers: TaxAnswers
  register: { country: string | null; tin: string | null }
  residences: (Residence & { tinFrom: 'register' | 'typed' | null })[]
  questions: Record<Question, YesNo | null>
  proposal:
    | { answers: Record<Question, YesNo>; activityCode: string; year: number }
    | { reason: 'accounts_missing' | 'activity_missing' | 'accounts_unread' }
  taxStatus: TaxStatus | null
  confirmed: { at: string; by: By } | null
  controlling:
    | { state: 'graph_pending' | 'calculation_incomplete' }
    | { state: 'list'; persons: ControllingPerson[] }
  missing: TaxMissing[]
  callback: { at: string } | null
  form: {
    state: 'to_sign' | 'sent' | 'signed'
    representatives: TaxRepresentative[]
    signer: TaxRepresentative | null
    sent: { at: string; by: By } | null
    signed: {
      at: string
      name: string
      method: 'email_code' | 'face_id'
      documentId: string | null
    } | null
    resign: boolean
    /** The signature no longer valid ((suite) v50 3 b). */
    /** The signature an answer changed since voided, and when it changed ((suite) v50 3 b). */
    previous: { at: string; changedAt: string | null } | null
    /** The demo mailbox's alias for a signer to invite with no address on file (v54 1 b). */
    demoAddress: string | null
    /** The invitation sent with the form to a signer with no access (v51 3). */
    invitation: {
      email: string
      at: string
      expiresAt: string
      openedAt: string | null
      expired: boolean
    } | null
  }
  section: EntityFileSection
  can: {
    fill: boolean
    /** And the section not accepted by 1vest: « Modifier » offered, in its review too. */
    edit: boolean
    confirm: boolean
    send: boolean
    cancel: boolean
    /** « Renvoyer l'invitation » (v51 3 b). */
    resend: boolean
    sign: boolean
    callback: boolean
  }
}

/**
 * « de Hugues Montclar », « d’Aurélie Montclar »: the key of a person's name after « de », French
 * eliding it before a vowel (never before an « h », as the frames write « de Hugues »).
 */
export const ofPersonKey = (name: string) =>
  /^[aeiouyàâäéèêëîïôöùûü]/i.test(name) ? ('inv.et.of.d' as const) : ('inv.et.of.de' as const)

/** A GIIN's shape (v31 19 b): XXXXXX.XXXXX.XX.XXX, as `core` checks it. */
export const validGiin = (giin: string) =>
  /^[0-9A-Z]{6}\.[0-9A-Z]{5}\.[0-9A-Z]{2}\.[0-9]{3}$/.test(giin.trim().toUpperCase())

/** The status the three answers lead to, as `core` derives it (`statusOf`). */
export function statusOf(q: Record<Question, YesNo | null | undefined>): TaxStatus | null {
  if (q.financialInstitution === 'yes') return 'financial_institution'
  if (q.financialInstitution !== 'no' || !q.investmentIncome || !q.investmentAssets) return null
  return q.investmentIncome === 'yes' || q.investmentAssets === 'yes' ? 'passive_nfe' : 'active_nfe'
}

/** Where a missing answer is on the page: the bar's « Suivante » goes there. */
export function anchorOf(m: TaxMissing): string {
  switch (m.key) {
    case 'us_entity':
      return 'et-us'
    case 'residence_country':
    case 'residence_number':
      return `et-res-${m.index}`
    case 'giin':
    case 'giin_invalid':
      return 'et-giin'
    case 'questions':
      return 'et-h-status'
    case 'confirm':
      return 'et-confirm'
    case 'persons_waiting':
      return 'et-h-persons'
    default:
      return `et-person-${m.personId}`
  }
}

/** A country's name in the session's language, from its ISO code. */
export const countryName = (code: string | null | undefined, x: Pick<Texts, 'l'>) =>
  code
    ? (new Intl.DisplayNames([x.l === 'en' ? 'en-GB' : 'fr-FR'], { type: 'region' }).of(code) ??
      code)
    : ''

/** The name of one missing answer, as the bar says it (« numéro fiscal de Bastien Montclar »). */
function nameOf(m: TaxMissing, x: Texts) {
  switch (m.key) {
    case 'residence_country':
      return x.say('inv.et.missing.residence_country')
    case 'residence_number':
      return x.say('inv.et.missing.residence_number', { country: countryName(m.country, x) })
    case 'giin':
    case 'giin_invalid':
      return x.say('inv.et.missing.giin')
    case 'questions':
      return x.say('inv.et.missing.questions')
    case 'confirm':
      return x.say('inv.et.missing.confirm')
    case 'person_residence':
      return x.say('inv.et.missing.person_residence', { name: m.name })
    case 'person_number':
      return x.say('inv.et.missing.person_number', { name: m.name })
    default:
      return ''
  }
}

/** How many answers one missing line stands for: the questions count each. */
const weightOf = (m: TaxMissing) => (m.key === 'questions' ? m.count : 1)

/**
 * The bar (v269, v29 points 18 and 20, v31 19, v46 1 and 2): an American entity stops the
 * section; the persons waiting for « Détention et contrôle » count no answer; a GIIN to correct
 * says so; else « Encore N réponses » and the first to give, or the person they all concern.
 */
export type TaxLeft =
  | { kind: 'us'; say: string }
  | { kind: 'left'; n: number; say: string; href: string; name: string }
  | null

export function leftOf(view: Pick<EntityTax, 'missing'>, x: Texts): TaxLeft {
  const missing = view.missing
  const [first] = missing
  if (!first) return null
  if (first.key === 'us_entity') return { kind: 'us', say: x.say('inv.et.us.bar') }
  const counted = missing.filter((m) => m.key !== 'persons_waiting')
  const n = counted.reduce((sum, m) => sum + weightOf(m), 0)
  const href = `#${anchorOf(first)}`
  if (first.key === 'persons_waiting' && n === 0)
    return { kind: 'left', n: 1, say: x.say('inv.et.persons.waiting.bar'), href, name: '' }
  const head = counted[0] ?? first
  if (head.key === 'giin_invalid' && counted.length === 1) {
    const name = x.say('inv.et.missing.giin')
    return { kind: 'left', n: 1, say: x.say('inv.et.fix.one', { name }), href, name }
  }
  // « Encore 2 réponses pour Bastien Montclar »: every answer left is one person's.
  const persons = new Set(
    counted.map((m) =>
      m.key === 'person_residence' || m.key === 'person_number' ? m.personId : '',
    ),
  )
  if (n > 1 && persons.size === 1 && !persons.has('') && 'name' in head)
    return {
      kind: 'left',
      n,
      say: x.say('inv.et.left.person', { n, name: head.name }),
      href: `#${anchorOf(head)}`,
      name: head.name,
    }
  const name = nameOf(head, x)
  const all = n === weightOf(head)
  return {
    kind: 'left',
    n,
    say:
      n === 1
        ? x.say('inv.et.left.one', { name })
        : all
          ? x.say('inv.et.left.all', { n, name })
          : x.say('inv.et.left.other', { n, name }),
    href: `#${anchorOf(head)}`,
    name,
  }
}

/** « Bénéficiaire effectif, 68 % », or the legal representative kept (v31 rule: one word for all). */
export function basisOf(p: ControllingPerson, x: Texts) {
  if (p.basis === 'legal_representative') return x.say('inv.et.person.basis.legal_representative')
  return p.shareBp === null
    ? x.say('inv.et.person.basis.owner')
    : x.say('inv.et.person.basis.owner.share', { share: x.rate(p.shareBp) })
}

/** A status's name (« Entité non financière passive »). */
export const statusName = (s: TaxStatus, x: Texts) => x.say(`inv.et.status.${s}` as MessageKey)
