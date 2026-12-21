import type { MessageKey } from '@1vest/i18n'
import type { EntityFileSection } from '@/lib/entity-file'
import type { Texts } from '@/lib/text'

/**
 * INV-66's read (`GET /v1/investor/subscriptions/{id}/entity-file/funds`), as `core` serves it in
 * JSON: the answers of the commitment, its two pieces, the entity's account RIB first, the
 * entities of the group that may pay, what is still owed, the section of INV-61.
 */
export const ORIGINS = [
  'operating_cash',
  'asset_sale',
  'partner_contribution',
  'subsidiary_dividends',
  'loan',
  'other',
] as const
export type Origin = (typeof ORIGINS)[number]

/** `core`'s bound of « Précisions » and « Pourquoi ? » (`FUNDS_TEXT_MAX`). */
export const FUNDS_TEXT_MAX = 2000

export type OtherPayer = { entityId: string | null; reason: string | null }

export type FundsAnswers = {
  origin: Origin | null
  explanation: string | null
  /** « Les fonds viendront d'une autre entité du groupe »: null, unchecked. */
  otherPayer: OtherPayer | null
}

export type FundsPiece = {
  itemId: string
  status: string
  document: { id: string; name: string; receivedAt: string; pages?: number | null } | null
}

export type Account = {
  documentId: string | null
  /** `none` before the RIB; `read`, its reading proposed fields; `unread`, typed (23 a). */
  mode: 'none' | 'read' | 'unread'
  proposed: { iban: string | null; bic: string | null; accountHolder: string | null } | null
  iban: string | null
  accountHolder: string | null
  bic: string | null
  accepted: { iban: boolean; accountHolder: boolean }
  /** The account's country when outside the EU and the EEA (23 b). */
  outside: string | null
  fictitious: boolean
  /** The name on the account, when it is not the entity's (23 c). */
  otherHolder: string | null
  complete: boolean
}

export type Payer = { id: string; name: string; validated: boolean }

export type PayerProblem = {
  kind: 'left' | 'unvalidated'
  entityId: string
  name: string
  at: string
}

export type FundsMissing =
  | 'origin'
  | 'explanation'
  | 'evidence'
  | 'rib'
  | 'rib_replace'
  | 'payer'
  | 'payer_reason'

export type EntityFunds = {
  subscriptionId: string
  fileId: string
  status: string
  savedAt: string | null
  answeredBy: { name: string; you: boolean } | null
  answers: FundsAnswers
  evidence: FundsPiece | null
  rib: FundsPiece | null
  account: Account
  payers: Payer[]
  /** 24 a (`none`), 24 b (`not_validated`), else `listed`. */
  payersState: 'none' | 'not_validated' | 'listed'
  payerProblem: PayerProblem | null
  missing: FundsMissing[]
  callback: { at: string } | null
  legalName: string
  section: EntityFileSection
  can: { fill: boolean; edit: boolean; callback: boolean }
}

/** A piece 1vest accepted or waived: no « Remplacer » nor « Retirer » (v29 point 25 a). */
export const DECIDED = ['accepted', 'waived']

/** Where each owed thing is on the page, for the bar's link. */
export const ANCHORS: Record<FundsMissing, string> = {
  origin: 'eo-origin',
  explanation: 'eo-explanation',
  payer: 'eo-payer',
  payer_reason: 'eo-payer',
  evidence: 'eo-evidence',
  rib: 'eo-rib',
  rib_replace: 'eo-rib',
}

type Name = 'origin' | 'explanation' | 'payer' | 'payer_reason' | 'evidence' | 'rib'
const ANSWERS: readonly Name[] = ['origin', 'explanation', 'payer', 'payer_reason']
const PIECES: readonly Name[] = ['evidence', 'rib']
const nameOf = (m: FundsMissing): Name => (m === 'rib_replace' ? 'rib' : m)

/** `also`: what is still missing, said on a second line after what is to review (v58 2). */
export type FundsLeft = {
  n: number
  say: string
  also?: string
  href: string
  name: string
} | null

/**
 * The bar (D1 (suite) v46 1 a, 1 b, 2; v29 22 to 24; v58 `OrigineFondsMotif`): « 1 réponse à
 * revoir : entité qui paiera » while the entity declared cannot pay, then on its own line what is
 * still missing (v58 2); « 1 pièce à remplacer : RIB de l'entité » for a RIB not in the entity's
 * name alone; else « Encore 2 réponses et 2 pièces : origine des fonds, précisions, justificatif,
 * RIB de l'entité », the answers before the pieces, in page order (« entité qui paiera, motif du
 * paiement », v58 1 b).
 */
export function leftOf(view: Pick<EntityFunds, 'missing' | 'payerProblem'>, x: Texts): FundsLeft {
  const say = (n: Name) => x.say(`inv.eo.missing.${n}` as MessageKey)
  const missing = view.payerProblem ? view.missing.filter((m) => m !== 'payer') : view.missing
  const rest = stillOf(missing, x, say)
  if (view.payerProblem) {
    const name = say('payer')
    const review = x.say('inv.eo.to_review', { list: name })
    if (!rest) return { n: 1, say: review, href: '#eo-payer', name }
    return {
      n: 1 + rest.n,
      say: x.say('inv.eo.sentence', { s: review }),
      also: x.say('inv.eo.sentence', { s: rest.say }),
      href: '#eo-payer',
      name,
    }
  }
  return rest
}

function stillOf(
  missing: readonly FundsMissing[],
  x: Texts,
  say: (n: Name) => string,
): { n: number; say: string; href: string; name: string } | null {
  const names = new Set(missing.map(nameOf))
  const answers = ANSWERS.filter((n) => names.has(n))
  const pieces = PIECES.filter((n) => names.has(n))
  const [first] = [...answers, ...pieces]
  if (!first) return null
  const list = [...answers, ...pieces].map(say).join(', ')
  const href = `#${ANCHORS[first]}`
  if (answers.length === 0 && pieces.length === 1 && missing.includes('rib_replace'))
    return { n: 1, say: x.say('inv.eo.replace', { list }), href, name: say(first) }
  const count = (n: number, of: 'answers' | 'pieces') =>
    x.say(`inv.eo.count.${of}.${n === 1 ? 'one' : 'other'}` as MessageKey, { n })
  const what =
    answers.length > 0 && pieces.length > 0
      ? x.say('inv.eo.and', {
          a: count(answers.length, 'answers'),
          b: count(pieces.length, 'pieces'),
        })
      : answers.length > 0
        ? count(answers.length, 'answers')
        : count(pieces.length, 'pieces')
  return {
    n: answers.length + pieces.length,
    say: x.say('inv.eo.left', { what, list }),
    href,
    name: say(first),
  }
}
