import type { PreviewLine } from './events'

/**
 * A call's preview against what is already called (D3 v153 `BO-82-confirmation-appel` and
 * `BO-82-echeance-etats` 1), in basis points of the commitments:
 * - `before`: what earlier calls asked of all the commitments, « Déjà appelés : 45 % »;
 * - `after`: with this call too, « 60 % appelés après cet appel »;
 * - `reach`: the most any one commitment would reach, « appelé à 105 % de son engagement »;
 * - `left`: the least any one commitment has left to call, « 55 % au plus restent à appeler ».
 * `left` rounds down and `reach` up, so a call the server refuses never reads « 100 % ».
 */
export function callShares(lines: PreviewLine[]) {
  const own = lines.filter((l) => (l.commitmentAmount ?? 0) > 0)
  const committed = own.reduce((s, l) => s + (l.commitmentAmount ?? 0), 0)
  const before = own.reduce((s, l) => s + (l.calledBefore ?? 0), 0)
  const called = own.reduce((s, l) => s + l.amount, 0)
  const bp = (part: number, whole: number) => (whole > 0 ? (part * 10_000) / whole : 0)
  const reach = Math.max(
    0,
    ...own.map((l) => bp((l.calledBefore ?? 0) + l.amount, l.commitmentAmount ?? 0)),
  )
  const left = Math.min(
    ...own.map((l) =>
      bp(Math.max(0, (l.commitmentAmount ?? 0) - (l.calledBefore ?? 0)), l.commitmentAmount ?? 0),
    ),
  )
  return {
    committed,
    before: Math.round(bp(before, committed)),
    after: Math.round(bp(before + called, committed)),
    reach: Math.ceil(reach),
    left: own.length > 0 ? Math.floor(left) : 0,
  }
}

/** « Mutuelle Arvène, Arvène Vie et Financière Tessandier ». */
export function namesOf(names: string[], locale: string) {
  return new Intl.ListFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    style: 'long',
    type: 'conjunction',
  }).format(names)
}
