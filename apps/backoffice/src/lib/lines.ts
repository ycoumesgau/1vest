/**
 * The lines a record's history leaves out (BO-21 « Historique », BO-31 « Historique »): a read is
 * in the register of reads, not in the record's story (D3 draws none), and the draft of her
 * appropriateness test is saved at each of her choices (core #294), one line per click, with no
 * answer: what counts is her attempt, which has its own line. The adviser's draft of « Aider le
 * client » (D2 v184) is theirs until sent: the sending has its line.
 */
const LEFT_OUT = ['suitability.draft_saved', 'file.aid_draft_saved', 'file.aid_draft_dropped']
export const shownInHistory = (action: string) =>
  !action.endsWith('.read') && !LEFT_OUT.includes(action)
