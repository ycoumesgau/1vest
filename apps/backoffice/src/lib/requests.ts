import type { DocumentRow, Request, Requirement } from './core'
import { short } from './say'

/**
 * BO-21 « Demandes » (D3 v112 `BO-21-papier-demande-close`, v120 `BO-21-demandes`,
 * `-repondue`, `BO-21-demande-ordre-change`): the requests of a subscription as threads, those
 * waiting first, newest first, then those ended, folded while any waits.
 */

/** A message of a request, as `GET requests/{id}` serves it. */
export type RequestMessage = {
  id: string
  authorUserId: string | null
  authorName: string | null
  /** Written by someone else for the holder asked (« pour le compte de », 7.4). */
  onBehalfOfHolderId: string | null
  body: string
  documentIds: string[]
  createdAt: string
}

/** One request and its thread (`GET requests/{id}`): when it stopped waiting, and why. */
export type RequestThreadRead = Request & {
  /** Who opened it; its first message, when it has one, is theirs. */
  createdBy?: string | null
  /** Who it waits on, named; null while it names only a role. */
  addressee?: {
    userId: string
    name: string
    firm: string | null
    /** An entity's person a file's request went to: preparing the file, or signing for it. */
    role?: 'preparer' | 'signatory' | null
  } | null
  messages: RequestMessage[]
  /** When it stopped waiting; null while it waits. */
  closedAt: string | null
  /**
   * Why: `answered`, or the cause its cancellation says (`signature_recorded`, `filing_voided`,
   * `order_moved`); null while it waits, or for a cancellation that says none.
   */
  cause: string | null
  /**
   * When an open request is reminded, the adviser told, then the middle office (N12, the
   * back office's read); null once it ended, or while it is said sent by e-mail (#968).
   */
  reminders?: { remindOn: string | null; adviserOn: string | null; officeOn: string | null } | null
}

/** The causes BO-21 says in words; any other ending is said plainly (« Demande close le … »). */
const CAUSES = ['signature_recorded', 'filing_voided', 'order_moved', 'file_rejected'] as const

export const waits = (r: Pick<Request, 'status'>) => r.status === 'open'

/** The cause of a request closed by its paper form or its order: only one opened while a form waited. */
const paperCause = (r: Pick<RequestThreadRead, 'cause'>) =>
  (CAUSES as readonly string[]).includes(r.cause ?? '')
    ? (r.cause as (typeof CAUSES)[number])
    : null

/**
 * What the tab « Demandes » adds to its entry (D3 v120, v123): the requests still waiting and the
 * pieces the viewer has to decide, counted and said; nothing on another tab, or when there is
 * neither.
 */
export function requestsTab(
  tab: string,
  requests: Pick<Request, 'status'>[],
  say: (key: string, values: { n: number }) => string,
  pieces = 0,
) {
  const n = requests.filter(waits).length
  if (tab !== 'demandes' || n + pieces === 0) return {}
  const open = n > 0 ? say(n === 1 ? 'bo.req.tab.said.one' : 'bo.req.tab.said', { n }) : ''
  const toDecide =
    pieces > 0
      ? say(`bo.req.tab.pieces${n > 0 ? '.and' : ''}${pieces === 1 ? '.one' : ''}`, { n: pieces })
      : ''
  return { count: n + pieces, todo: true, said: `${open}${toDecide}` }
}

/** Those waiting, newest first; those ended, the latest ended first. */
export function board(requests: RequestThreadRead[]) {
  const at = (r: RequestThreadRead) => r.closedAt ?? r.createdAt
  return {
    open: requests.filter(waits).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    ended: requests.filter((r) => !waits(r)).sort((a, b) => at(b).localeCompare(at(a))),
  }
}

/** The badge: « En attente de réponse » (amber), « Répondue » (green), « Close » (grey). */
export function badgeOf(r: Pick<Request, 'status'>) {
  if (waits(r)) return { tone: 'warning' as const, key: 'bo.req.state.open' }
  if (r.status === 'answered') return { tone: 'success' as const, key: 'bo.req.state.answered' }
  return { tone: 'plain' as const, key: 'bo.req.state.closed' }
}

/**
 * The line that ends a request: its answer, the paper form recorded or voided, the order moved
 * (naming its status), or a plain closing; one with no date when `core` knows none; none while it
 * waits.
 */
export function endOf(
  r: Pick<RequestThreadRead, 'status' | 'cause' | 'closedAt'>,
  /** When the order last changed status: once it moved again, its status now is not the one. */
  orderChangedAt?: string | null,
) {
  if (waits(r)) return null
  if (!r.closedAt) return 'bo.req.end.undated'
  if (r.status === 'answered') return 'bo.req.end.answered'
  const cause = paperCause(r)
  if (cause === 'order_moved' && movedSince(r.closedAt, orderChangedAt))
    return 'bo.req.end.order_moved_since'
  return `bo.req.end.${cause ?? 'other'}`
}

/** The order changed status after the request closed (a minute's grace for the same write). */
const movedSince = (closedAt: string, changedAt: string | null | undefined) =>
  !!changedAt && Date.parse(changedAt) - Date.parse(closedAt) > 60_000

/** The ending under a folded request's title: « Répondue le … par … », « Close le … », « Close ». */
export function endedKey(r: Pick<RequestThreadRead, 'status' | 'closedAt'>) {
  if (!r.closedAt) return 'bo.req.ended.undated'
  return r.status === 'answered' ? 'bo.req.ended.answered' : 'bo.req.ended.closed'
}

/**
 * How the tab lays out its requests (D3 v112, v120). Those waiting, open; those ended, folded while
 * any waits (by the list, so a read that failed does not unfold them), shown open when none does.
 * What could not be read is said. The frame beside them: while a request waits, the paper version
 * when one was opened while the form waits (core closes it by itself, `endPaperRequests`), the
 * ordinary one otherwise; once none waits, the paper version for the request its form or its order
 * closed last, else the ordinary.
 */
export function layoutOf(
  list: Pick<Request, 'status'>[] | null,
  reads: (RequestThreadRead | null)[],
  /** While a paper form waits: since when (the order's last change); core closes those opened since. */
  paperSince: string | null,
) {
  const threads = reads.filter((r): r is RequestThreadRead => r !== null)
  const { open, ended } = board(threads)
  const anyWaits = open.length > 0 || (list ?? []).some(waits)
  const missing =
    list === null || (list.length > 0 && threads.length === 0)
      ? ('all' as const)
      : threads.length < list.length
        ? ('some' as const)
        : null
  const closed = ended.find((r) => paperCause(r) !== null)
  const cause = closed ? paperCause(closed) : null
  const frame = anyWaits
    ? {
        kind: open.some((r) => paperSince !== null && r.createdAt >= paperSince)
          ? ('waiting' as const)
          : ('ordinary' as const),
      }
    : closed && cause
      ? { kind: 'paper' as const, cause, request: closed }
      : { kind: 'ordinary' as const }
  return {
    open,
    ended,
    folded: anyWaits,
    missing,
    none: list !== null && list.length === 0,
    frame: threads.length > 0 ? frame : null,
  }
}

/** The message that asked: the first, when its author opened the request (core makes it optional). */
export function askOf(r: Pick<RequestThreadRead, 'messages' | 'createdBy'>) {
  const first = r.messages[0]
  return first && r.createdBy && first.authorUserId === r.createdBy ? first : null
}

/** The message that answered a request: its last, since the answer closes it, unless it is the ask. */
export function answerOf(r: RequestThreadRead) {
  if (r.status !== 'answered') return null
  const last = r.messages.at(-1)
  return last && last !== askOf(r) ? last : null
}

/** The people a thread names: the viewer, the holder, the order's adviser, the known names. */
export type People = {
  me: { id: string; name: string } | null
  holder: string
  /** The order's adviser and their firm (`adviserOf`). */
  adviser: { id: string | null; name: string | null; firm: string | null }
  /** Advisers by user id (the partner's profiles), and the back office's staff by user id. */
  advisers: Map<string, { name: string; firm: string | null }>
  staff: Map<string, { name: string }>
}

type SayFn = (key: string, values?: Record<string, string | number>) => string

/**
 * Who wrote a message: the viewer « (vous) », the ask's author shortened as the canvas names a
 * colleague (« Sarah B. »), the order's adviser with their firm, or the name core serves; « pour
 * le compte de » the holder when written for them.
 */
export function authorOf(m: RequestMessage, p: People, say: SayFn, asked = false) {
  const adviser = p.adviser
  const name =
    p.me && m.authorUserId === p.me.id
      ? say('bo.req.me', { name: short(m.authorName ?? p.me.name) })
      : asked && m.authorName
        ? short(m.authorName)
        : m.authorUserId && m.authorUserId === adviser.id && adviser.name
          ? adviser.firm
            ? say('bo.req.with.firm', { name: adviser.name, firm: adviser.firm })
            : adviser.name
          : m.authorName || say('bo.req.unknown')
  return m.onBehalfOfHolderId ? say('bo.req.for', { name, holder: p.holder }) : name
}

/** Who sent a request: its ask's author, else its opener by name (core makes the ask optional). */
export function senderOf(r: RequestThreadRead, p: People, say: SayFn) {
  const ask = askOf(r)
  if (ask) return authorOf(ask, p, say, true)
  if (r.createdBy && p.me && r.createdBy === p.me.id)
    return say('bo.req.me', { name: short(p.me.name) })
  const known = r.createdBy ? p.staff.get(r.createdBy)?.name : undefined
  return known ? short(known) : say('bo.req.unknown')
}

/**
 * Who a request was sent to, as a sentence names them (`to`, `them` mid-sentence) and as its line
 * says it (« À Benoît Lormel, Cabinet Lormel Conseil. », « Au porteur. »).
 */
export function addresseeOf(
  r: Pick<Request, 'addresseeRole' | 'addresseeUserId'>,
  p: People,
  say: SayFn,
) {
  const role = r.addresseeRole ?? 'other'
  const known =
    role === 'investor'
      ? { name: p.holder || null, firm: null }
      : role === 'adviser'
        ? r.addresseeUserId && r.addresseeUserId !== p.adviser.id
          ? (p.advisers.get(r.addresseeUserId) ?? { name: null, firm: null })
          : { name: p.adviser.name, firm: p.adviser.firm }
        : { name: null, firm: null }
  const { name, firm } = known
  return {
    to: name || say(`bo.req.to.${role}`) || say('bo.req.to.other'),
    them: name || say(`bo.req.to.mid.${role}`) || say('bo.req.to.mid.other'),
    line: name
      ? say('bo.req.to', { to: firm ? say('bo.req.with.firm', { name, firm }) : name })
      : say(`bo.req.to.role.${role}`) || say('bo.req.to.role.other'),
  }
}

/** An item asked of the holder or the order, as its piece is decided (`core`'s requirement). */
export type PieceItem = Pick<
  Requirement,
  'id' | 'status' | 'documentId' | 'decidedAt' | 'rejectionReason' | 'investorFileId' | 'held'
> & { decidedBy?: string | null }

/**
 * Whether the viewer may decide an item's piece, as `core` lets them: one asked of the holder's
 * file is compliance's (`file.decide`), one asked of the order the middle office's
 * (`subscription.check`). Others see the piece and no button.
 */
export const mayDecide = (
  item: Pick<PieceItem, 'investorFileId'>,
  roles: readonly string[],
): boolean => roles.includes(item.investorFileId ? 'compliance' : 'middle_office')

/**
 * An item whose piece is still to decide: received, or being reviewed; not one of INV-66's section
 * « à revoir », its review withdrawn until the client sends it again (`core` refuses it, v46 2).
 */
const toDecide = (item: Pick<PieceItem, 'status' | 'held'>) =>
  (item.status === 'received' || item.status === 'in_review') && !item.held

/**
 * The item whose refusal panel the page opens (« Refuser », D3 v121): one of this subscription's
 * items, still to decide, and the viewer's to decide. Any other id opens nothing.
 */
export function refusable<T extends PieceItem>(
  items: readonly T[],
  id: string | undefined,
  roles: readonly string[],
): T | undefined {
  return id ? items.find((i) => i.id === id && toDecide(i) && mayDecide(i, roles)) : undefined
}

/**
 * The items whose pieces the messages carry: the holder's file's, then the order's. `null` when
 * one could not be read (a holder with a file whose read failed, or the order's items), so the
 * tab says so rather than drop verdicts or buttons.
 */
export function itemsOf<T extends PieceItem>(
  file: { requirements: T[] } | null,
  hasFile: boolean,
  order: T[] | null,
): T[] | null {
  if (!order || (hasFile && !file)) return null
  return [...(file?.requirements ?? []), ...order]
}

/** Pieces were sent, and their names (the holder's documents) or their items could not be read. */
export function piecesMissing(
  reads: (Pick<RequestThreadRead, 'messages'> | null)[],
  docs: unknown[] | null,
  items: PieceItem[] | null,
) {
  const sent = reads.some((r) => r?.messages.some((m) => m.documentIds.length > 0))
  return sent && (docs === null || items === null)
}

/**
 * The items whose pieces, sent with a request's message, the viewer has to decide (D3 v123: the
 * tab counts them, and a closed request says « 1 pièce à décider »).
 */
export function piecesToDecide(
  reads: (Pick<RequestThreadRead, 'messages'> | null)[],
  items: readonly PieceItem[],
  roles: readonly string[],
): PieceItem[] {
  const sent = new Set(reads.flatMap((r) => r?.messages.flatMap((m) => m.documentIds) ?? []))
  return items.filter(
    (i) => !!i.documentId && sent.has(i.documentId) && toDecide(i) && mayDecide(i, roles),
  )
}

/**
 * Where a piece's decision leads, built on the server from the ids alone: back to the tab
 * « Demandes », or to its refusal panel there.
 */
export function pieceLinks(subscription: string, item: string) {
  const back = `/souscriptions/${encodeURIComponent(subscription)}?onglet=demandes`
  return { back, refuse: `${back}&refuser-piece=${encodeURIComponent(item)}` }
}

/** A piece sent with a message (D3 v121 `iv-pieces`): its verdict, or the item still to decide. */
export type Piece = {
  id: string
  name: string
  href: string
  verdict?: { refused: boolean; reason?: string; time: string }
  /** The item to accept or refuse, while its piece waits for a decision. */
  decide?: string
  /** While it waits on someone else's decision (D3 v123): who decides it, and where. */
  wait?: { label: string; detail: string }
}

/**
 * The pieces of a message, by the names of the holder's documents: each one's verdict (« Acceptée
 * le … par … », « Refusée : … »), or « Accepter » and « Refuser » while its item is to decide by the viewer. A
 * piece the viewer cannot read is left out; one no item asks has neither.
 */
export function piecesOf(
  m: Pick<RequestMessage, 'documentIds'>,
  docs: Pick<DocumentRow, 'id' | 'title'>[],
  items: PieceItem[],
  p: People,
  say: SayFn,
  at: (iso: string) => string,
  roles: readonly string[] = [],
  /** Who decided the holder's file, the staff member named as deciding its pieces. */
  fileBy?: string | null,
): Piece[] {
  return m.documentIds.flatMap((id) => {
    const doc = docs.find((d) => d.id === id)
    if (!doc) return []
    const item = items.find((i) => i.documentId === id)
    const piece: Piece = { id, name: doc.title, href: `/piece/${encodeURIComponent(id)}` }
    if (!item) return [piece]
    if ((item.status === 'accepted' || item.status === 'rejected') && item.decidedAt) {
      const by =
        item.decidedBy && p.me && item.decidedBy === p.me.id
          ? say('bo.req.me', { name: short(p.me.name) })
          : item.decidedBy
            ? short(p.staff.get(item.decidedBy)?.name)
            : ''
      const time = by
        ? say('bo.req.piece.when.by', { at: at(item.decidedAt), by })
        : at(item.decidedAt)
      return [
        {
          ...piece,
          verdict: {
            refused: item.status === 'rejected',
            ...(item.rejectionReason ? { reason: item.rejectionReason } : {}),
            time,
          },
        },
      ]
    }
    if (!toDecide(item)) return [piece]
    if (mayDecide(item, roles)) return [{ ...piece, decide: item.id }]
    const who = fileBy ? short(p.staff.get(fileBy)?.name) : ''
    return [
      {
        ...piece,
        wait: item.investorFileId
          ? {
              label: say('bo.req.piece.wait.compliance'),
              detail: who
                ? say('bo.req.piece.wait.file', { who })
                : say('bo.req.piece.wait.file.anyone'),
            }
          : {
              label: say('bo.req.piece.wait.middle_office'),
              detail: say('bo.req.piece.wait.order'),
            },
      },
    ]
  })
}

/** The reasons « Refuser la pièce » offers (D3 v123 `BO-41-refus-piece`, `BO-21-demandes-refus`). */
export const REFUSAL_REASONS = [
  'illegible',
  'incomplete',
  'expired',
  'too_old',
  'not_the_person',
  'not_as_declared',
  'wrong_type',
  'other',
] as const

/**
 * What the refusal panel says of the piece (D3 v123): its name, who sent it and when, and to whom
 * the message goes. The sender is the author of the message that carried it; with none, the
 * message is for « le client ».
 */
export function refusalWords(
  item: Pick<PieceItem, 'documentId'> & { kind: string },
  reads: (Pick<RequestThreadRead, 'messages'> | null)[],
  docs: Pick<DocumentRow, 'id' | 'title'>[],
  say: SayFn,
  date: (iso: string) => string,
  adviser: string | null = null,
) {
  const sent = reads
    .flatMap((r) => r?.messages ?? [])
    .filter((m) => !!item.documentId && m.documentIds.includes(item.documentId))
    .at(-1)
  const name = docs.find((d) => d.id === item.documentId)?.title || say(`bo.req.kind.${item.kind}`)
  const who = sent?.authorName
  return {
    sub: who
      ? say('bo.req.refuse.sub', { name, who, date: date(sent.createdAt) })
      : say('bo.req.refuse.sub.name', { name }),
    // « Message au client », or « Message à {adviser} » when the order's adviser sent it (D3 v123).
    to:
      who && adviser && sent.authorUserId === adviser
        ? say('bo.req.refuse.to', { name: who })
        : say('bo.req.refuse.to.client'),
  }
}

/**
 * The body of a decision on a piece (`POST requirements/{id}/actions/{action}`): a refusal names
 * its reason by `core`'s code and gives the words the sender reads as its message (D3 v123,
 * `docs/adr/2026-11-30-piece-refusal.md`); a refusal typed freely (BO-41) is « Autre », its words
 * the message. A waiver keeps its reason as typed (#689, #322).
 */
export function requirementBody(action: string, code: string, said: string) {
  if (action !== 'reject') return { reason: said || undefined }
  return { reason: code || 'other', message: said || undefined }
}
