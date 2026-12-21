type Note = readonly [icon: 'person' | 'mail' | 'refresh' | 'lock' | 'clock', key: string]

/**
 * What BO-24's composer offers on an order (D3 v92 BO-24). While a paper form waits (#243), core
 * takes a request to the adviser only (400 `addressee: adviser_only` otherwise) and keeps the
 * order « À signer » (D3 v112 `BO-24-papier`): the adviser is the fixed addressee, and the notes
 * say the order stays, the task stays open and the request closes with the filing.
 */
export function composeFor(
  target: 'subscription' | 'file',
  adviserOnly: boolean,
  adviser: boolean,
) {
  const paper = target === 'subscription' && adviserOnly && adviser
  const when: Note[] = paper
    ? [
        ['person', 'bo.compose.paper.when.status'],
        ['mail', 'bo.compose.paper.when.notice'],
        ['refresh', 'bo.compose.paper.when.answer'],
        ['lock', 'bo.compose.paper.when.closes'],
        ['clock', 'bo.compose.paper.when.silence'],
      ]
    : [
        ['person', target === 'subscription' ? 'bo.compose.when.status' : 'bo.compose.when.file'],
        ['mail', 'bo.compose.when.notice'],
        ['refresh', 'bo.compose.when.answer'],
        ['clock', 'bo.compose.when.silence'],
      ]
  return {
    /** The adviser alone, without a choice (`BO-24-papier`). */
    paper,
    investor: target === 'subscription' && !paper,
    adviser: target === 'subscription' && adviser && !paper,
    when,
  }
}

/** The pieces of a person's file a request may ask for (`compliance.requirement_rules`). */
export const REQUEST_PIECES = [
  'identity_document',
  'second_identity_document',
  'proof_of_address',
  'bank_statement_header',
  'tax_self_certification',
  'source_of_funds_statement',
  'wealth_origin_evidence',
] as const

/**
 * The piece a subject chosen among BO-24's pieces names (#969): the composer posts, beside the
 * subject, each piece's label as the session reads it with its kind (`pieces`, JSON), so that a
 * file's request names the item `core` opens. A control line or a free subject names none.
 */
export function pieceKindOf(subject: string, pieces: string): string | null {
  let labels: unknown
  try {
    labels = JSON.parse(pieces || '{}')
  } catch {
    return null
  }
  if (typeof labels !== 'object' || labels === null) return null
  const kind = (labels as Record<string, unknown>)[subject]
  return typeof kind === 'string' && (REQUEST_PIECES as readonly string[]).includes(kind)
    ? kind
    : null
}
