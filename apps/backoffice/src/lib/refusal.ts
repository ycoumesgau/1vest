// A piece's refusal (D3 v123 `BO-21-demandes-refus`): pure, so the panel (a client part) and
// its tests share it.

/**
 * A reason the person picks: its label on screen, its words for `core` (in the investors'
 * language), and the message it writes for whoever sent the piece (empty for « Autre »).
 */
export type RefusalReason = { value: string; label: string; shared: string; message: string }

/** What `core` keeps of a refusal, its one text: the reason, then the message when there is one. */
export function refusalText(reason: RefusalReason, message: string, compose: string) {
  const said = message.trim()
  if (!said) return reason.shared
  return compose.replace(/\{\{(reason|message)\}\}/g, (_, k) =>
    k === 'reason' ? reason.shared : said,
  )
}
