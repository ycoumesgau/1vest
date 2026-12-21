import type { FundDocument, TimelineLine } from './core'

/** Who filled a group of declarations for the client, and when (INV-53, D1 `DeclarationsConseiller`). */
export type FilledBy = { name: string; at: string }

/** The answers of each group a filling can set (core's `GROUP_OF`; `taxRegime` is the holder's alone). */
const KEYS_OF: Record<string, readonly string[]> = {
  source_of_funds: ['sourceOfFunds', 'sourceOfFundsDetail'],
  advice: ['solicited'],
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const answersOf = (side: Record<string, unknown> | null) =>
  (side?.answers ?? {}) as Record<string, unknown>
const names = (line: TimelineLine, group: string) =>
  Array.isArray(line.after?.groups) && (line.after.groups as unknown[]).includes(group)

/**
 * A group the adviser filled for the client, to confirm (#183, D2 PAR-33 states 9 and 10), read
 * as `core` decides it (`groupsToConfirm`): for an answer of the group, the newest filling that
 * changed it was a partner account's, for the holder, the answer is set, and that filling came
 * after the client last accepted the group. The name and the day are that filling's, the newest
 * one when the group's answers came from several. Null once the client accepted the group, or
 * changed the answer since.
 */
export function filledByAdviser(timeline: TimelineLine[], group: string): FilledBy | null {
  const newestFirst = [...timeline].reverse()
  const settled = newestFirst.find(
    (line) => line.action === 'subscription.declarations_accepted' && names(line, group),
  )
  let by: TimelineLine | undefined
  for (const key of KEYS_OF[group] ?? []) {
    const newest = newestFirst.find(
      (line) =>
        line.action === 'subscription.filled' &&
        line.after !== null &&
        'answers' in line.after &&
        !same(answersOf(line.before)[key], answersOf(line.after)[key]),
    )
    if (newest?.actorSide !== 'partner' || newest.onBehalfOfHolderId === null) continue
    const value = answersOf(newest.after)[key]
    if (value === undefined || value === null) continue
    if (settled && timeline.indexOf(settled) > timeline.indexOf(newest)) continue
    if (!by || timeline.indexOf(newest) > timeline.indexOf(by)) by = newest
  }
  return by?.actorName ? { name: by.actorName, at: by.occurredAt } : null
}

/**
 * The evidence of the origin of the funds the adviser filed on this order (D1
 * `DeclarationsConseiller`, « Déposée par votre conseiller »), under the category `core`'s own
 * test files it (`source_of_funds`): `core` says which side filed a piece (#257), never who.
 */
export const adviserPiecesOf = (documents: FundDocument[], subscriptionId: string) =>
  documents.filter(
    (d) =>
      d.subscriptionId === subscriptionId &&
      d.category === 'source_of_funds' &&
      d.uploadedBySide === 'partner',
  )

/** At or above it, evidence of the origin of the funds is asked (INV-53, rule 2), in cents. */
export const SOURCE_EVIDENCE_FROM = 10_000_000

/**
 * The note of group 5 (D1 `DeclarationsConseiller`): under the threshold nothing is asked, above
 * it the evidence is asked after the signature, unless the adviser already filed one, which
 * the note then says.
 */
export function sourceNoteKey(amount: number, filedByAdviser: boolean) {
  if (amount >= SOURCE_EVIDENCE_FROM)
    return filedByAdviser ? 'inv.decl.sof.over.filed' : 'inv.decl.sof.over'
  return filedByAdviser ? 'inv.decl.sof.under.filed' : 'inv.decl.sof.under'
}
