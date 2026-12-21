import type { Block, Subscription, TimelineLine } from './core'
import type { HolderLine, PositionLine } from './records'
import { ofName } from './relations'
import { ENDED } from './states'

/**
 * The rules of the investor records' screens (BO-30, BO-31; issue #213), apart from the reads so
 * that they are tested without a server.
 */

/** The file statuses a review date belongs to: before approval, the date is not set yet. */
export const REVIEWED = ['approved', 'update_due', 'restricted']

/** BO-30's short status of a file (« Validé », « En revue », …) and its tone. */
export const FILE_TONE: Record<string, 'success' | 'info' | 'warning' | 'error' | 'plain'> = {
  draft: 'plain',
  submitted: 'info',
  in_review: 'info',
  info_requested: 'warning',
  approved: 'success',
  update_due: 'warning',
  restricted: 'error',
  rejected: 'error',
}

/** The day of Paris, `YYYY-MM-DD`. */
export const parisDay = (at: Date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(at)

/** The hour in Paris (`HH:MM`), as `core` reads a call's (`calledAt`). */
export const parisHour = (at: Date = new Date()) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at)

/** The review filter of BO-30: within 90 days, or overdue. */
export function reviewIs(line: HolderLine, filter: string, today: string = parisDay()): boolean {
  if (!filter) return true
  const file = line.file
  if (!file) return false
  if (filter === 'retard') return file.overdue
  if (filter === '90') {
    if (!file.nextReviewAt || !REVIEWED.includes(file.status)) return false
    const limit = new Date(`${today}T12:00:00Z`)
    limit.setUTCDate(limit.getUTCDate() + 90)
    return file.nextReviewAt.slice(0, 10) <= limit.toISOString().slice(0, 10)
  }
  return true
}

/** The blocks in the order of the canvas; the public-function block is compliance's. */
export const BLOCK_ORDER = [
  'identity',
  'contact',
  'wealth_and_source_of_funds',
  'suitability',
  'tax_residence',
  'bank_details',
  'beneficial_owners',
  'pep_status',
] as const

/** A block as `core` serves it, with the name of whoever entered it (#210). */
export type RecordBlock = Block & { enteredByName?: string | null }

/** The staff roles of a session (`me.staffRoles`), as the pages read them. */
export type StaffRoles = readonly string[] | null | undefined

/** Compliance reads what only compliance reads: a session holding the role, among others or not. */
export const readsAsCompliance = (roles: StaffRoles) => Boolean(roles?.includes('compliance'))

/**
 * The blocks a session is shown, in the canvas's order: the public-function block to compliance
 * only (BO-31). `core` serves every block to whoever reads the file, so this is where the middle
 * office's view loses it.
 */
export function shownBlocks(blocks: RecordBlock[], roles: StaffRoles): RecordBlock[] {
  const compliance = readsAsCompliance(roles)
  const kept = blocks.filter((b) => compliance || b.kind !== 'pep_status')
  const rank = (k: string) => {
    const i = (BLOCK_ORDER as readonly string[]).indexOf(k)
    return i < 0 ? BLOCK_ORDER.length : i
  }
  return [...kept].sort((a, b) => rank(a.kind) - rank(b.kind))
}

/** What BO-31 reads of a holder's order. */
export type RecordOrder = Pick<
  Subscription,
  | 'id'
  | 'reference'
  | 'status'
  | 'ownerRole'
  | 'ownerUserId'
  | 'amount'
  | 'currency'
  | 'entryFeeBp'
  | 'kidOpenedAt'
  | 'declarationsAccepted'
  | 'signedAt'
  | 'createdAt'
>

/**
 * An order taken from the history before the platform (D3 v94, `BO-31-souscriptions`, « Reprise
 * de l'historique »): its units issued, though no one opened its key information document nor
 * accepted its declarations. On the platform, an order is signed only once both are done (INV-54).
 */
export const fromHistory = (s: RecordOrder) =>
  s.status === 'units_issued' && !s.kidOpenedAt && (s.declarationsAccepted ?? []).length === 0

/** The orders still under way: neither ended nor a draft (a draft is its initiator's alone). */
export const openOrders = <T extends RecordOrder>(orders: T[]) =>
  orders.filter((s) => s.status !== 'draft' && !ENDED.includes(s.status))

/** What an order paid in: its amount with its entry fee, as the positions count it. */
export const paidIn = (s: RecordOrder) =>
  s.amount === null ? null : s.amount + Math.round((s.amount * (s.entryFeeBp ?? 0)) / 10_000)

/**
 * The count of a record's tab « Souscriptions » (D3 v94): the orders under way, amber when one
 * waits for the viewer's team, blue when they are someone else's.
 */
export function ordersMark(orders: RecordOrder[], me: { userId?: string; roles: string[] }) {
  const open = openOrders(orders)
  if (open.length === 0) return null
  const mine = open.filter((s) =>
    s.ownerUserId ? s.ownerUserId === me.userId : me.roles.includes(s.ownerRole),
  )
  return mine.length > 0
    ? { mine: true as const, count: mine.length }
    : { mine: false as const, count: open.length }
}

/** « Client depuis »: the first investment of the positions, and its fund. */
export function clientSince(positions: PositionLine[]) {
  const first = positions
    .filter((p) => p.firstInvestedOn)
    .sort((a, b) => (a.firstInvestedOn as string).localeCompare(b.firstInvestedOn as string))[0]
  return first ? { on: first.firstInvestedOn as string, fund: first.fund.name } : null
}

const latest = (timeline: TimelineLine[] | null, keep: (l: TimelineLine) => boolean) =>
  (timeline ?? []).filter(keep).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]

/**
 * The adviser's latest sending of the file to the client (PAR-24): the line that holds the
 * meeting statement and the note, which `core` takes from the partner's side only (`sending.ts`).
 * A sending by the middle office is not it.
 */
export const adviserSending = (timeline: TimelineLine[] | null) =>
  latest(timeline, (l) => l.action === 'file.sent_to_holder' && l.actorSide === 'partner') ?? null

/**
 * BO-41's « Dossier déposé le » (D3 v100): the adviser's sending, « par son conseiller »;
 * else the latest submission, by the client or the middle office (the date alone).
 */
export function depositOf(
  timeline: TimelineLine[] | null,
): { at: string; byAdviser: boolean } | null {
  const sent = adviserSending(timeline)
  if (sent) return { at: sent.occurredAt, byAdviser: true }
  const line = latest(
    timeline,
    (l) => l.action === 'file.submitted' || l.action === 'file.update_submitted',
  )
  return line ? { at: line.occurredAt, byAdviser: false } : null
}

/**
 * BO-41's « Note du conseiller » (D3 v100): compliance's alone, once the adviser sent the file to
 * the client. `core` withholds the note's text from other roles; this keeps them from reading a
 * « no note » that is not true.
 */
export const adviserNoteShown = (roles: StaffRoles, file: { sentToHolderAt?: string | null }) =>
  readsAsCompliance(roles) && Boolean(file.sentToHolderAt)

/**
 * Who decided a screening match, and when (D3 v104 `BO-43-ecartee`): the file's history line
 * `screening.cleared` or `screening.confirmed` that names the match.
 */
export function hitDecider(timeline: TimelineLine[] | null, hitId: string) {
  const line = latest(
    timeline,
    (l) =>
      (l.action === 'screening.cleared' || l.action === 'screening.confirmed') &&
      l.after?.hitId === hitId,
  )
  return line ? { name: line.actorName, at: line.occurredAt } : null
}

/** What a line of the record's history is about (`GET holders/{id}/timeline`, after #278). */
export type HistorySubject =
  | { type: 'investor_file'; id: string; version: number }
  /** A task of hers closed by staff: her contact request (BO-26, core #294). */
  | { type: 'task'; id: string; kind: string }
  | {
      type: 'subscription'
      id: string
      reference: string
      fund: { name: string; shortName: string | null }
    }
  | {
      /** Her « Être mis en relation » requests, closed ones included (#253). */
      type: 'adviser_introduction'
      id: string
      status: string
      /** Null when asked from « Mon conseiller » (INV-102). */
      fund: { name: string; shortName: string | null } | null
      /** The class of the fund's page she asked from; null with no fund (core, after #344). */
      shareClass?: { code: string } | null
    }

/**
 * The row of an adviser proposed to her (D3 v129 `BO-31-historique-relation`): « Conseiller
 * proposé : Benoît Lormel », then « Mise en relation », a link to the request, and the firm told.
 * The link needs only the request's id, served today; the names are those of the line, as `core`
 * reads them (after #344): without them, `event` is null and the row keeps the event's own words.
 * Only sales open a request (`core`'s `introductionForStaff`): for any other reader, no link.
 */
export function proposedRow(
  line: { action: string; after: Record<string, unknown> | null; subject: HistorySubject },
  say: (key: string, vars?: Record<string, string | number>) => string,
  canOpen: boolean,
) {
  if (line.subject.type !== 'adviser_introduction' || line.action !== 'introduction.proposed')
    return null
  const adviser = line.after?.adviserName
  const firm = line.after?.firmName
  return {
    event:
      typeof adviser === 'string' && adviser
        ? say('bo.rec.history.proposed', { name: adviser })
        : null,
    href: canOpen ? `/mises-en-relation/${encodeURIComponent(line.subject.id)}` : null,
    link: say('bo.rec.history.request'),
    told: typeof firm === 'string' && firm ? say('bo.rec.history.told', { firm }) : null,
  }
}

/**
 * The notes under the history (D3 BO-31-historique): who acted, and what compliance keeps to
 * itself. A history that holds her requests says instead where a request comes from, and that
 * she never sees it (D3 v129 `BO-31-historique-relation`). Keys.
 */
export function historyNotes(
  lines: { subject: HistorySubject }[],
  she: boolean,
  compliance: boolean,
) {
  if (lines.some((l) => l.subject.type === 'adviser_introduction'))
    return {
      info: 'bo.rec.history.note.relation',
      lock: she ? 'bo.rec.history.hidden.f' : 'bo.rec.history.hidden.m',
    }
  return { info: 'bo.rec.history.note', lock: compliance ? null : 'bo.rec.history.reserved' }
}

/** The second line of a history row: the order, her request, or the file (D3 BO-31-historique). */
export function historyDetail(
  subject: HistorySubject,
  say: (key: string, vars?: Record<string, string | number>) => string,
) {
  if (subject.type === 'subscription')
    return `${subject.reference}, ${subject.fund.shortName ?? subject.fund.name}`
  // D3 v129 `BO-31-historique-relation`: the line of a request says where it comes from.
  if (subject.type === 'adviser_introduction') {
    if (!subject.fund) return say('bo.rel.subject.adviser')
    const of = ofName(subject.fund.shortName ?? subject.fund.name, say)
    return subject.shareClass?.code
      ? say('bo.rec.history.from.fund', { of, code: subject.shareClass.code })
      : say('bo.rec.history.from.page', { of })
  }
  // Her contact request closed by the middle office (core #294, BO-26): the task's kind.
  if (subject.type === 'task') return say(`bo.task.${subject.kind}`) || say('bo.rec.history.file')
  return say('bo.rec.history.file')
}

/** Her latest request « Être mis en relation », as core serves it to staff (`latestRequestOf`). */
export type LatestRequest = {
  status: string
  requestedAt: string
  proposedAt: string | null
  /** The day of its current status, and the proposal's adviser and firm, null before it. */
  statusAt: string | null
  adviserName: string | null
  firmName: string | null
}

/**
 * BO-31's header « Conseiller » of a direct client with no firm (D3 v137 `BO-31-conseiller-etats`):
 * « Aucun », and under it her latest request's sentence with the day of its status. A state whose
 * day or names are not served says « Aucun » alone, as no request; an accepted one too, since
 * with no firm now she has no adviser (`adviserRow` says hers when she has one).
 */
export function adviserLine(
  request: LatestRequest | null | undefined,
  she: boolean,
): { adviser: string | null; key?: string; vars?: Record<string, string> } {
  const none = { adviser: null }
  if (!request) return none
  const at = request.statusAt
  if (!at) return none
  const adviser = request.adviserName
  switch (request.status) {
    case 'requested':
    case 'proposed':
    case 'declined':
    case 'closed':
      return { adviser: null, key: `bo.rec.adviser.${request.status}`, vars: { date: at } }
    case 'invited':
      return adviser
        ? {
            adviser: null,
            key: `bo.rec.adviser.invited${she ? '.f' : ''}`,
            vars: { date: at, name: adviser },
          }
        : none
    default:
      return none
  }
}

/**
 * BO-31's « Conseiller » row: a direct client's only (D3 v137); a client of a firm has « Suivi
 * par ». Once she has a firm (« Acceptée »), the row says her adviser now, not the request's: her
 * referent, and « {firm}, depuis le {day she joined} »; with no referent (the adviser who invited
 * her left the firm), « Aucun » over the same line, as the design thread rules for v140. Her latest
 * request can be another one, closed when she accepted. Without her joining day, the firm alone
 * when she has no referent, so the row never hides that she has one.
 */
export function adviserRow(
  holder: {
    channelOfOrigin: string
    adviserRequest?: LatestRequest | null
    adviserFirm?: { name: string } | null
    referent?: { name: string | null } | null
    adviserSince?: string | null
  },
  she: boolean,
): ReturnType<typeof adviserLine> | null {
  if (holder.channelOfOrigin !== 'direct') return null
  const firm = holder.adviserFirm
  if (!firm) return adviserLine(holder.adviserRequest, she)
  const referent = holder.referent?.name ?? null
  if (!holder.adviserSince) return { adviser: referent ?? firm.name }
  return {
    adviser: referent,
    key: 'bo.rec.adviser.accepted',
    vars: { date: holder.adviserSince, firm: firm.name },
  }
}

/**
 * BO-31's « Canal » (D3 v140 `BO-31-conseiller-etats`, « Acceptée »): a direct client who joined a
 * firm reads « Conseillé », with « Directe jusqu'au {day she joined} » under it; core keeps her
 * channel of origin, the row says what she is now.
 */
export function channelRow(
  holder: { channelOfOrigin: string; adviserFirm?: unknown; adviserSince?: string | null },
  she: boolean,
): { channel: string; key?: string; date?: string } {
  if (holder.channelOfOrigin !== 'direct' || !holder.adviserFirm) {
    return { channel: holder.channelOfOrigin }
  }
  return holder.adviserSince
    ? {
        channel: 'advised',
        key: `bo.rec.channel.direct.until${she ? '.f' : ''}`,
        date: holder.adviserSince,
      }
    : { channel: 'advised' }
}
