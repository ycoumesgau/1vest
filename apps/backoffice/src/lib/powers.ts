import type { Words } from './say'

/** The entity's signature rule (BO-34): one alone, two jointly, a delegation with its limit. */
export type SignatureRule = 'one_of_n' | 'two_of_n' | 'delegation'

export type PowerDecision = 'to_decide' | 'accepted' | 'refused'

type Who = { id: string; name: string | null } | null

/** One signatory of BO-42 « 4. Pouvoirs » (D3 v216), as `core`'s `files/{id}/powers` serves it. */
export type Signatory = {
  linkId: string
  personId: string
  name: string
  civility: string | null
  role: 'legal_representative' | 'authorised_signatory'
  /** The post the reading of the document named (« Président »); null: the link's kind alone. */
  roleTitle: string | null
  /** Under `delegation`, the authorised signatory who signs alone up to the limit. */
  delegate: boolean
  document: { documentId: string; title: string; date: string; page?: number | null } | null
  decision: PowerDecision
  decidedBy: Who
  decidedAt: string | null
  reason: string | null
  /** The decision last cancelled (« Refusé le …, annulé par vous le … », v216 state 2). */
  cancelled: {
    decision: Exclude<PowerDecision, 'to_decide'>
    decidedAt: string
    by: Who
    at: string
  } | null
  /** A legal representative compliance added in block 1: corrected there (v216 state 10). */
  addedInBlock1: boolean
  /**
   * Declared by the entity's team (INV-63, D3 v228): who, with their part of the team, when;
   * back with the team once refused (« chez le client »); its correction and the version refused
   * before it (« Avant la correction »). Absent from an older core.
   */
  declared?: {
    by: (NonNullable<Who> & { role: string | null }) | null
    at: string
    withClient: boolean
    corrected: {
      by: Who
      at: string
      before: {
        document: { documentId: string; title: string; date: string } | null
        page: number | null
        refusedAt: string | null
        /** Who refused it; absent from an older core. */
        refusedBy?: Who
        reason: string | null
      }
    } | null
  } | null
}

export type Powers = {
  decidable: boolean
  rule: SignatureRule
  /** Minor units, under `delegation` only. */
  limit: number | null
  /** The document setting the rule and where in it; none: « Non fourni » (v216 state 5). */
  ruleSource: { documentId: string; title: string; reference: string | null } | null
  ruleMet: boolean
  signatories: Signatory[]
  /** The pieces compliance accepted on this file, which « Accepter » may attach (v216 state 4). */
  pieces: { documentId: string; title: string; date: string }[]
  /** Declared representatives refused, back with the team (« 1 chez le client », D3 v228). */
  withClient?: number
  open: number
}

/** BO-41's sentence of block 4 before the decision (v216 state 8), from the file's review. */
export type SignatureSummary = {
  rule: SignatureRule
  accepted: number
  toDecide: number
  met: boolean
}

export const genderOfCivility = (civility: string | null) => (civility === 'Mme' ? 'f' : 'm')

/** « Représentant légal · Président », « Signataire autorisée · délégataire » (v216 states 3, 6). */
export function roleWords(s: Signatory, w: Words): string {
  const g = genderOfCivility(s.civility)
  const kind = w.say(`bo.pow.role.${s.role}.${g}`)
  const after = s.delegate ? w.say(`bo.pow.delegate.${g}`) : s.roleTitle
  return after ? `${kind}${w.say('bo.pow.dot')}${after}` : kind
}

/** « Deux signataires, conjointement », « Délégation : la délégataire signe seule jusqu'à … ». */
export function ruleWords(p: Pick<Powers, 'rule' | 'limit' | 'signatories'>, w: Words): string {
  if (p.rule !== 'delegation') return w.say(`bo.pow.rule.${p.rule}`)
  const delegate = p.signatories.find((s) => s.delegate)
  const g = genderOfCivility(delegate?.civility ?? null)
  return w.say(`bo.pow.rule.delegation.${g}`, { limit: w.money(p.limit ?? 0, 'EUR', 0) })
}

/**
 * The block's state after its title (v216): « n à accepter » while powers wait, « À compléter »
 * with no signatory, « Règle non satisfaite » when the accepted ones fall short, else « Fait »
 * with the number accepted. Out of review, no badge but « Fait » when nothing was left undecided.
 */
export function powersState(
  p: Powers,
):
  | { badge: 'toDecide'; n: number; client: number }
  | { badge: 'empty' }
  | { badge: 'unmet' }
  | { badge: 'client'; n: number; accepted: number }
  | { badge: 'done'; accepted: number }
  | { badge: null } {
  const toDecide = p.signatories.filter((s) => s.decision === 'to_decide').length
  const accepted = p.signatories.filter((s) => s.decision === 'accepted').length
  // A declared representative refused waits on the team, never « Fait » (D3 v228 2).
  const client = p.withClient ?? p.signatories.filter((s) => s.declared?.withClient).length
  if (!p.decidable) {
    return p.signatories.length > 0 && toDecide === 0 && p.ruleMet
      ? { badge: 'done', accepted }
      : { badge: null }
  }
  if (p.signatories.length === 0) return { badge: 'empty' }
  if (toDecide > 0) return { badge: 'toDecide', n: toDecide, client }
  if (client > 0) return { badge: 'client', n: client, accepted }
  if (!p.ruleMet) return { badge: 'unmet' }
  return { badge: 'done', accepted }
}

/** How many accepted powers the rule asks for (v216 state 8's sentence). */
export const needed = (rule: SignatureRule) => (rule === 'two_of_n' ? 2 : 1)

/**
 * « La règle demande deux signataires ; un seul pouvoir est accepté. » (v216 state 8): said in the
 * block's banner and, after « Pouvoirs : », before the decision. Null when nothing is missing.
 */
export function unmetWords(
  s: Pick<SignatureSummary, 'rule' | 'accepted'>,
  w: Words,
  form: 'banner' | 'line',
): string | null {
  if (s.accepted >= needed(s.rule)) return null
  const asks = w.say(`bo.pow.asks.${s.rule === 'two_of_n' ? 'two' : 'one'}`)
  const has = w.say(`bo.pow.has.${Math.min(s.accepted, 2)}`)
  return w.say(`bo.pow.unmet.${form}`, { asks, has })
}

/** BO-41's line for block 4 (« Avant la décision »): the sentence of the rule, or the count. */
export function powersTodo(s: SignatureSummary | null | undefined, w: Words): string | null {
  if (!s) return null
  if (s.toDecide > 0) {
    return w.say(`bo.file.todo.powers.${s.toDecide === 1 ? 'one' : 'many'}`, { n: s.toDecide })
  }
  if (s.met) return null
  return unmetWords(s, w, 'line') ?? w.say('bo.file.todo.powers.unmet')
}
