import type { HolderLine, Subscription, TimelineLine } from './core'

/** The origins of the funds INV-53's group 5 offers, `core`'s codes in its order. */
export const SOURCES = [
  'professional_income',
  'savings',
  'inheritance_or_gift',
  'business_sale',
  'property_sale',
  'financial_gains',
  'other',
] as const

/**
 * « Origine de la pièce » (partner PRD, PAR-24, `document.source`): handed over at a meeting,
 * received by e-mail, by post, or left by the client. The codes are the ones asked of `core`
 * for a document the adviser files (#183).
 */
export const ORIGINS = ['meeting', 'email', 'post', 'dropped_off'] as const
export type Origin = (typeof ORIGINS)[number]

/** The category of the evidence the adviser drops on « Remplir pour le client ». */
export const EVIDENCE_CATEGORY = 'source_of_funds'

/**
 * The amount from which evidence of the origin of the funds is asked (investor PRD, INV-53,
 * rule 2: 100,000 euros in the demonstration), in cents: used only when `core` gives no
 * `sourceOfFundsEvidence` (an older read).
 */
export const SOURCE_EVIDENCE_FROM = 10_000_000

/**
 * Whether evidence is asked for this order, and from which amount, as `core` reads it (the
 * threshold, or the holder's file under enhanced vigilance): the footnote of group 5 says so.
 */
export function evidenceAsked(sub: Pick<Subscription, 'amount' | 'sourceOfFundsEvidence'>) {
  const read = sub.sourceOfFundsEvidence
  return read
    ? { asked: read.asked, threshold: read.threshold }
    : { asked: (sub.amount ?? 0) >= SOURCE_EVIDENCE_FROM, threshold: SOURCE_EVIDENCE_FROM }
}

/** At most this many characters in « Précisions », as `core` holds them. */
export const DETAIL_MAX = 2000

type Answers = { sourceOfFunds?: unknown; sourceOfFundsDetail?: unknown }

const answersOf = (side: Record<string, unknown> | null): Answers =>
  ((side?.answers as Answers | undefined) ?? {}) as Answers

const sameList = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/**
 * « Remplir pour le client » (D2 PAR-33-remplir): offered on an advised order that waits for its
 * client, while the client has not accepted the group « Origine des fonds ». The other groups,
 * the key information document and the signature stay the client's.
 */
export function mayFillForClient(sub: Subscription): boolean {
  return (
    sub.channel === 'advised' &&
    sub.status === 'awaiting_investor' &&
    !(sub.declarationsAccepted ?? []).some((d) => d.key === 'source_of_funds')
  )
}

const changesGroup = (l: TimelineLine) => {
  const before = answersOf(l.before)
  const after = answersOf(l.after)
  return (
    !sameList(before.sourceOfFunds, after.sourceOfFunds) ||
    (before.sourceOfFundsDetail ?? '') !== (after.sourceOfFundsDetail ?? '')
  )
}

/**
 * The fillings of the origin of the funds for the client (an adviser's writes on the holder's
 * behalf) since the client's own last change of those answers, newest first. A saving that kept
 * the answers the order held counts too: the adviser entered them (core writes the line all the
 * same). A change the client made since is theirs, and the list is then empty. With `by`, the
 * newest filling must be that user's (« Saisi par vous »), or the list is empty.
 */
export function fillingsForClient(lines: TimelineLine[], by?: string): TimelineLine[] {
  const relevant = lines
    .filter((l) => l.action === 'subscription.filled')
    .filter(
      (l) =>
        changesGroup(l) ||
        (l.onBehalfOfHolderId !== null && answersOf(l.after).sourceOfFunds !== undefined),
    )
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
  const run: TimelineLine[] = []
  for (const l of relevant) {
    if (!l.onBehalfOfHolderId) break
    run.push(l)
  }
  if (by !== undefined && run[0]?.actorUserId !== by) return []
  return run
}

/** The newest of those fillings: the one the order shows as « Saisi par vous ». */
export function filledForClient(lines: TimelineLine[], by?: string): TimelineLine | undefined {
  return fillingsForClient(lines, by)[0]
}

/** The send for confirmation that followed that filling, if one did. */
export function sentAfter(lines: TimelineLine[], fill: TimelineLine): TimelineLine | undefined {
  return lines
    .filter(
      (l) => l.action === 'subscription.sent_for_confirmation' && l.occurredAt >= fill.occurredAt,
    )
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]
}

/** D2 PAR-33 state 10: the send that followed this user's filling for the client, if one did. */
export function sentToClient(lines: TimelineLine[], by: string): TimelineLine | undefined {
  const filled = filledForClient(lines, by)
  return filled ? sentAfter(lines, filled) : undefined
}

/**
 * The document the answers rest on: since #239 the filling names the document it gave an origin
 * to (`after.evidence`). An older filling names none: its document is the newest evidence with an
 * origin outside the app published in the two minutes before it (« Enregistrer » then filed it
 * first). A saving without a new document keeps the one an earlier filling came with.
 */
export function evidenceOf<
  T extends {
    id: string
    category: string
    subscriptionId: string | null
    publishedAt?: string | null
    source?: string
  },
>(documents: T[], subscriptionId: string, fills: TimelineLine[]): T | undefined {
  const evidence = documents.filter(
    (d) =>
      d.subscriptionId === subscriptionId &&
      d.category === EVIDENCE_CATEGORY &&
      (ORIGINS as readonly string[]).includes(d.source ?? ''),
  )
  for (const fill of fills) {
    // Since #239 the filling names the document it gave an origin to: no guess from the time.
    const named = givenOn(fill)
    if (named) {
      const found = evidence.find((d) => d.id === named)
      if (found) return found
      continue
    }
    const at = Date.parse(fill.occurredAt)
    const found = evidence
      .filter((d) => {
        const filed = Date.parse(d.publishedAt ?? '')
        return filed <= at && at - filed <= 120_000
      })
      .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))[0]
    if (found) return found
  }
  return undefined
}

/**
 * « Confirmé le … » on « Son dossier »: the newest `file.submitted` of that file on the holder's
 * timeline (the client's own confirmation, as the partner reads it).
 */
export function confirmedOn(lines: HolderLine[], fileId: string): string | undefined {
  return lines
    .filter(
      (l) =>
        l.action === 'file.submitted' &&
        l.subject.type === 'investor_file' &&
        l.subject.id === fileId,
    )
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]?.occurredAt
}

/** The file statuses at which the client has confirmed their file (`submitted` and after). */
export const FILE_CONFIRMED = ['submitted', 'in_review', 'info_requested', 'approved', 'update_due']

/**
 * What « Remplir pour le client » shows for this user: their filling still standing, the send
 * that followed it, the document the answers rest on, and whether `core` offers the send.
 */
export function fillState<T extends Parameters<typeof evidenceOf>[0][number]>(
  sub: Pick<Subscription, 'id' | 'actions'>,
  lines: TimelineLine[],
  documents: T[],
  by: string,
) {
  const fills = fillingsForClient(lines, by)
  const filled = fills[0]
  const evidence = evidenceOf(documents, sub.id, fills)
  // The marks stand only for the document the filling names: a reading of another document
  // dropped and let go does not speak for this one.
  const read = readingOf(filled)
  return {
    filled,
    reading: read && evidence && read.documentId === evidence.id ? read : null,
    sent: filled ? sentAfter(lines, filled) : undefined,
    evidence,
    origin: evidence?.source as Origin | undefined,
    canSend: sub.actions.includes('send_for_confirmation'),
  }
}

/** The document a filling gave its origin to (`after.evidence`, #239), if it named one. */
function givenOn(fill: TimelineLine): string | undefined {
  const given = (fill.after as { evidence?: { documentId?: unknown } } | null)?.evidence
  return typeof given?.documentId === 'string' ? given.documentId : undefined
}

/** How an answer stands against the reading: as read, or corrected by the adviser. */
export type ReadMark = 'read' | 'corrected'

/** What the automatic reading of the evidence proposed (#239), as the form keeps it. */
export type Proposal = {
  kind: string | null
  sourceOfFunds: string[]
  sourceOfFundsDetail: string | null
}

/**
 * The marks of the answers against the reading (D2 PAR-33-remplir: « Lu sur … », « Corrigé
 * par vous »), as `core` compares them at the filling: the origins as a set, the details trimmed.
 * An answer the reading did not give carries no mark.
 */
export function marksOf(
  proposal: Proposal | null,
  answers: { sourceOfFunds: string[]; sourceOfFundsDetail: string },
): { sourceOfFunds?: ReadMark; sourceOfFundsDetail?: ReadMark } {
  if (!proposal) return {}
  const set = (list: string[]) => [...new Set(list)].sort().join()
  return {
    ...(proposal.sourceOfFunds.length > 0
      ? {
          sourceOfFunds:
            set(answers.sourceOfFunds) === set(proposal.sourceOfFunds) ? 'read' : 'corrected',
        }
      : {}),
    ...(proposal.sourceOfFundsDetail
      ? {
          sourceOfFundsDetail:
            answers.sourceOfFundsDetail.trim() === proposal.sourceOfFundsDetail.trim()
              ? 'read'
              : 'corrected',
        }
      : {}),
  }
}

/**
 * The marks a filling kept (`after.reading`, core #280): the kind read and each answer `read` or
 * `corrected`, for the card of state 9.
 */
export function readingOf(fill: TimelineLine | undefined): {
  documentId: string | null
  kind: string | null
  fields: { sourceOfFunds?: ReadMark; sourceOfFundsDetail?: ReadMark }
} | null {
  const reading = (fill?.after as { reading?: unknown } | null | undefined)?.reading as
    | { documentId?: unknown; kind?: unknown; fields?: Record<string, unknown> }
    | undefined
  if (!reading || typeof reading !== 'object') return null
  const mark = (v: unknown): ReadMark | undefined =>
    v === 'read' || v === 'corrected' ? v : undefined
  const fields = {
    sourceOfFunds: mark(reading.fields?.sourceOfFunds),
    sourceOfFundsDetail: mark(reading.fields?.sourceOfFundsDetail),
  }
  return {
    documentId: typeof reading.documentId === 'string' ? reading.documentId : null,
    kind: knownKind(reading.kind),
    fields: Object.fromEntries(Object.entries(fields).filter(([, v]) => v)) as typeof fields,
  }
}

/**
 * The kinds of evidence (`partner.evidence.kind.*`) a French sentence says in the feminine:
 * « l’attestation de vente reçue par e-mail », but « le relevé bancaire reçu par e-mail ». A
 * reading that names no kind says « la pièce ».
 */
export const FEMININE_KINDS: readonly (string | null)[] = ['sale_certificate', null]

/** The kinds a reading names, `core`'s closed list (#239): the portal says each. */
export const EVIDENCE_KINDS = [
  'sale_certificate',
  'sale_deed',
  'notarial_deed',
  'business_sale_deed',
  'gift_or_inheritance_deed',
  'bank_statement',
  'payslip',
  'tax_notice',
  'other',
] as const

/** A kind the portal knows, or null: an unknown code reads as « la pièce ». */
export const knownKind = (kind: unknown): string | null =>
  typeof kind === 'string' && (EVIDENCE_KINDS as readonly string[]).includes(kind) ? kind : null

/**
 * The key of the origin in « Saisi par vous le …, d’après … {origin} » (state 9): it agrees with
 * the kind of document read when there is one (« l’acte notarié reçu par e-mail »), with the
 * feminine « pièce » otherwise; « déposée par la cliente » for a client.
 */
export function originKey(origin: Origin, kind: string | null | undefined, female: boolean) {
  const agreed = kind !== undefined && !FEMININE_KINDS.includes(kind) ? '.m' : ''
  return `partner.fill.by.origin${agreed}.${origin}${origin === 'dropped_off' && female ? '.f' : ''}`
}
