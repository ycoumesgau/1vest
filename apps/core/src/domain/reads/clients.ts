import { and, eq, inArray, isNotNull, isNull, or, type SQL, sql } from 'drizzle-orm'
import { authorize, holderScope, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible } from '../demo/visitors'
import { rejectedSince, restrictedSince, submittedSince } from '../files/restricted'
import { type Outcome, ok } from '../outcome'
import { limitOf, owns, type Page, type PageInput, readsRequestSubject } from '.'
import {
  CLIENT_OWNED,
  CLOSED,
  currentFiles,
  type DashboardScope,
  defaultScope,
  heldPositions,
  mineOf,
  parisDay,
  rolledValue,
} from './dashboard'

/**
 * `GET …/holders`: the holders the session reads (domain API ADR, "Reads are resources"), in the
 * lines of PAR-20, the firm's clients (lot 1, #136). In P0 each client in their own name is a
 * household of one (partner PRD, PAR-20; foundations, open point 20), so a line is a holder. In
 * the partner portal the scope is the dashboard's: the adviser's own clients (`mine`) or the whole
 * firm (`firm`); elsewhere it is every holder the session reads. Each holder is checked by
 * `authorize`, as are every order and every request a line is told from; the file by the list's
 * condition on `file.read`, which traces no staff read.
 *
 * The lines are built for the whole scope, then filtered, sorted by name and paged. In the
 * partner portal the scope is one firm's book; the back office reads the house's, which in the
 * demonstration is a few dozen holders.
 */

/**
 * Whom the client's next step waits on (« Action attendue de »), the first that applies:
 * - `me`: an order in progress the session owns now (`owns`), or a request of 1vest to the
 *   adviser, by name to the session or to no one by name;
 * - `adviser`: an adviser other than the session: an order owned by name by another adviser of
 *   the firm or that waits on the adviser, or a request to one (the firm scope of PAR-20, as the
 *   dashboard counts it; in the investor portal and the back office, the client's adviser);
 * - `client`: an order in progress that waits on the client (7.1), a request to the client, or
 *   a file the back office marked to update or restricted (PAR-26);
 * - `onevest`: an order in progress that waits on the staff or the house (a review, a payment,
 *   a centralisation), or a file submitted or in review;
 * - `null`: nothing waits (« Personne »). A draft is to finish, not awaited (PAR-10).
 */
export type Awaiting = 'me' | 'adviser' | 'client' | 'onevest'
const ORDER: readonly Awaiting[] = ['me', 'adviser', 'client', 'onevest']
export const AWAITING: readonly (Awaiting | 'none')[] = [...ORDER, 'none']
const STAFF_OWNED = ['sales', 'middle_office', 'compliance', 'none']
const CLIENT_ADDRESSEES = ['investor', 'lp_contact', 'lp_preparer', 'lp_signatory']

export type ClientsInput = PageInput & {
  /** The partner portal only; another audience reads every holder it reads. */
  scope?: DashboardScope
  /** Any part of a name or birth name, without regard to case or accents. */
  q?: string | null
  fileStatus?: string | null
  awaiting?: Awaiting | 'none' | null
  referentId?: string | null
  fundId?: string | null
}

export type ClientLine = {
  id: string
  type: 'person' | 'legal_entity'
  name: string
  referent: { id: string; name: string } | null
  /** The current file, when the session reads it; `dueOn` is what falls due first. */
  file: {
    id: string
    status: string
    nextReviewAt: string | null
    /** The day, in Paris, the current file was approved; null before (« Dossier validé le … »). */
    approvedOn: string | null
    dueOn: string | null
    due: string | null
    overdue: boolean
    /** When compliance restricted it, while it stands (D2 v197 PAR-avant-clic 1 b). */
    restrictedAt: string | null
    /** When it was sent to 1vest, while there (D2 v197 PAR-avant-clic 2 b). */
    submittedAt: string | null
    /**
     * The day, in Paris, 1vest refused it, while it stands (D2 v202 PAR-dossier-refuse,
     * #1057): « Dossier refusé le … ». Never the reason nor who decided (#981).
     */
    rejectedOn: string | null
  } | null
  awaiting: Awaiting | null
  /** An adviser's own messages from this client not opened yet (D2 v214 6 b, PAR-20's dot). */
  unreadMessages?: number
  /** `me` only because of those messages: PAR-20 says « À vous de lire » (else « À vous d'agir »). */
  awaitingRead?: true
  /** At the latest published NAV of each class held, euros only; null when nothing is held. */
  value: { amount: number; currency: 'EUR'; navTo: string } | null
  funds: { id: string; name: string; shortName: string | null }[]
  /**
   * The holder's channel now (BO-30, #370), as her record reads it (BO-31): `advised` once a
   * firm follows her, even a client who came direct; else where she came from (`direct`,
   * `institutional`). The channel of origin stays on the record (`channelOfOrigin`).
   */
  channel: 'direct' | 'advised' | 'institutional'
  /** The adviser firm that follows the holder, if one does. */
  firm: { id: string; name: string } | null
  /** An entity's client group (an LP's group), if it has one. */
  clientGroup: { id: string; name: string } | null
  /**
   * For an adviser, the household the holder belongs to in its firm, with its current members:
   * PAR-20 puts its subscribers on one line (D2 v148 « Foyer Santerre », v149 a client alone
   * « avec Rouvière Participations SAS »).
   */
  household?: {
    id: string
    name: string | null
    members: { firstNames: string | null; lastName: string | null }[]
  } | null
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
const collator = new Intl.Collator('fr', { sensitivity: 'base' })

/** A cursor is the sort key and id of the last line, opaque to the caller. */
const encodeKey = (key: string, id: string) =>
  Buffer.from(JSON.stringify([key, id])).toString('base64url')
function decodeKey(cursor: string | null | undefined): { key: string; id: string } | null {
  if (!cursor) return null
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString())
    if (!Array.isArray(value) || typeof value[0] !== 'string' || typeof value[1] !== 'string') {
      return null
    }
    return { key: value[0], id: value[1] }
  } catch {
    return null
  }
}

export async function listClients(
  db: Database,
  rights: Rights,
  input: ClientsInput & { now?: Date } = {},
): Promise<
  Outcome<
    Page<ClientLine> & {
      scope: DashboardScope | null
      inScope: number
      people: number
      households: number
      total: number
    }
  >
> {
  const partner = rights.audience === 'partner'
  const scope = partner ? (input.scope ?? defaultScope(rights)) : null
  const today = parisDay(input.now ?? new Date())
  const readable = holderScope(rights, 'holder.read')
  const rows = await db
    .select({
      id: t.holder.id,
      type: t.holder.type,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      birthName: t.person.birthName,
      legalName: t.organisation.legalName,
      referentId: t.holder.referentAdviserId,
      referentName: t.appUser.displayName,
      channel: t.holder.channelOfOrigin,
      firmId: t.holder.adviserFirmId,
      clientGroupId: t.holder.clientGroupId,
      householdId: t.holder.householdId,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .leftJoin(t.appUser, eq(t.appUser.id, t.holder.referentAdviserId))
    // The display filter of the guided journeys: another visitor's clients are hidden (PRD 50, 6.2).
    .where(
      and(
        scope === 'mine' ? (and(readable, mineOf(rights)) as SQL) : readable,
        visible([t.holder.visitorId]),
      ),
    )
  const holders: typeof rows = []
  for (const r of rows) {
    if ((await authorize(db, rights, 'holder.read', { kind: 'holder', id: r.id })).allowed) {
      holders.push(r)
    }
  }
  const ids = holders.map((h) => h.id)

  // A line tells a file's status and dates, not the file: its right is the list's condition
  // (`holderScope` on `file.read`, the same rows as `authorize`), so that a list of the house
  // does not trace a staff read of every file it builds (a read of the file itself does).
  const fileReaders =
    ids.length === 0
      ? new Set<string>()
      : new Set(
          (
            await db
              .select({ id: t.holder.id })
              .from(t.holder)
              .where(and(inArray(t.holder.id, ids), holderScope(rights, 'file.read')))
          ).map((r) => r.id),
        )
  const files = new Map<string, ClientLine['file']>()
  const current = await currentFiles(db, ids)
  const since = await restrictedSince(
    db,
    current.filter((f) => f.status === 'restricted').map((f) => f.id),
  )
  const sent = await submittedSince(
    db,
    current.filter((f) => f.status === 'submitted' || f.status === 'in_review').map((f) => f.id),
  )
  const refused = await rejectedSince(
    db,
    current.filter((f) => f.status === 'rejected').map((f) => f.id),
  )
  for (const f of current) {
    if (!fileReaders.has(f.holderId)) continue
    const refusedAt = f.status === 'rejected' ? refused.get(f.id) : undefined
    const dueOn = f.first?.dueOn ?? null
    files.set(f.holderId, {
      id: f.id,
      status: f.status,
      nextReviewAt: f.nextReviewAt,
      approvedOn: f.approvedAt ? parisDay(f.approvedAt) : null,
      dueOn,
      due: f.first?.what ?? null,
      overdue:
        f.status === 'update_due' || f.status === 'restricted' || (dueOn !== null && dueOn < today),
      restrictedAt: f.status === 'restricted' ? (since.get(f.id) ?? null) : null,
      submittedAt: sent.get(f.id) ?? null,
      rejectedOn: refusedAt ? parisDay(new Date(refusedAt)) : null,
    })
  }

  const unread = await unreadMessagesOf(db, rights, ids)
  const { awaiting, toRead } = await awaitingOf(db, rights, ids, files, fileReaders, unread)

  const values = new Map<string, { amount: number; navTo: string }>()
  const funds = new Map<string, Map<string, ClientLine['funds'][number]>>()
  for (const p of await heldPositions(db, ids, rights.audience === 'partner')) {
    const held = funds.get(p.holderId) ?? new Map()
    held.set(p.fundId, { id: p.fundId, name: p.fundName, shortName: p.fundShortName })
    funds.set(p.holderId, held)
    if (p.currency !== 'EUR' || !p.nav || !p.navDate) continue
    const v = values.get(p.holderId) ?? { amount: 0, navTo: p.navDate }
    v.amount += rolledValue({ ...p, nav: p.nav }, p.unitsScaled)
    if (p.navDate > v.navTo) v.navTo = p.navDate
    values.set(p.holderId, v)
  }

  const orgIds = [
    ...new Set(holders.flatMap((h) => [h.firmId, h.clientGroupId]).filter((v) => v !== null)),
  ]
  const orgNames = new Map(
    orgIds.length === 0
      ? []
      : (
          await db
            .select({ id: t.organisation.id, name: t.organisation.legalName })
            .from(t.organisation)
            .where(inArray(t.organisation.id, orgIds))
        ).map((o) => [o.id, o.name]),
  )
  const org = (id: string | null) => (id ? { id, name: orgNames.get(id) ?? '' } : null)
  const households = partner ? await householdsOf(db, holders) : new Map()

  const lines = holders.map((h) => {
    const name = h.legalName ?? [h.firstNames, h.lastName].filter(Boolean).join(' ')
    const key = h.legalName ?? [h.lastName, h.firstNames].filter(Boolean).join(' ')
    const value = values.get(h.id)
    const line: ClientLine = {
      id: h.id,
      type: h.type,
      name,
      referent: h.referentId ? { id: h.referentId, name: h.referentName ?? '' } : null,
      file: files.get(h.id) ?? null,
      awaiting: awaiting.get(h.id) ?? null,
      ...(unread.has(h.id) ? { unreadMessages: unread.get(h.id) } : {}),
      ...(toRead.has(h.id) ? { awaitingRead: true as const } : {}),
      value: value ? { amount: value.amount, currency: 'EUR', navTo: value.navTo } : null,
      funds: [...(funds.get(h.id)?.values() ?? [])].sort((a, b) =>
        collator.compare(a.name, b.name),
      ),
      channel: h.channel === 'direct' && h.firmId ? 'advised' : h.channel,
      firm: org(h.firmId),
      clientGroup: org(h.clientGroupId),
      ...(partner ? { household: (h.householdId && households.get(h.householdId)) || null } : {}),
    }
    const names = fold([name, h.birthName ?? ''].join(' '))
    return { key, line, names }
  })
  const q = input.q ? fold(input.q.trim()) : ''
  const matching = lines
    .filter(({ line, names }) => {
      if (q && !names.includes(q)) return false
      if (input.fileStatus && line.file?.status !== input.fileStatus) return false
      if (input.awaiting && (line.awaiting ?? 'none') !== input.awaiting) return false
      if (input.referentId && line.referent?.id !== input.referentId) return false
      if (input.fundId && !line.funds.some((f) => f.id === input.fundId)) return false
      return true
    })
    .sort((a, b) => collator.compare(a.key, b.key) || a.line.id.localeCompare(b.line.id))
  const after = decodeKey(input.cursor)
  const from = after
    ? matching.findIndex(
        (l) =>
          collator.compare(l.key, after.key) > 0 ||
          (collator.compare(l.key, after.key) === 0 && l.line.id.localeCompare(after.id) > 0),
      )
    : 0
  const limit = limitOf(input)
  const start = from < 0 ? matching.length : from
  const slice = matching.slice(start, start + limit)
  const last = slice.at(-1)
  const people = lines.filter((l) => l.line.type === 'person')
  return ok({
    scope,
    inScope: lines.length,
    /**
     * PAR-20's head (D2 v210: « 16 clients, en 14 foyers », its InfoTip): the persons in scope,
     * and their households, a person outside one being a household of one; a company is listed
     * under its client and counts in neither. Households are read for the partner only: for
     * another audience, every person counts as a household of one.
     */
    people: people.length,
    households: new Set(people.map((l) => l.line.household?.id ?? l.line.id)).size,
    total: matching.length,
    items: slice.map((l) => l.line),
    next: last && start + limit < matching.length ? encodeKey(last.key, last.line.id) : null,
  })
}

/**
 * The households of the holders, with their current members, at each holder's own firm: a
 * household is a firm's (households ADR), so one of another firm is never named.
 */
async function householdsOf(
  db: Database,
  holders: { householdId: string | null; firmId: string | null }[],
) {
  const ids = [
    ...new Set(holders.flatMap((h) => (h.householdId && h.firmId ? [h.householdId] : []))),
  ]
  const found = new Map<string, NonNullable<ClientLine['household']>>()
  if (ids.length === 0) return found
  const rows = await db
    .select({
      id: t.household.id,
      firmId: t.household.adviserFirmId,
      name: t.household.name,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      main: t.household.mainContactPersonId,
      personId: t.householdMember.personId,
    })
    .from(t.household)
    .innerJoin(
      t.householdMember,
      and(eq(t.householdMember.householdId, t.household.id), isNull(t.householdMember.endedOn)),
    )
    .innerJoin(t.person, eq(t.person.id, t.householdMember.personId))
    .where(inArray(t.household.id, ids))
  const firmOf = new Map(holders.map((h) => [h.householdId, h.firmId]))
  for (const r of rows.sort(
    (a, b) => Number(b.personId === b.main) - Number(a.personId === a.main),
  )) {
    if (firmOf.get(r.id) !== r.firmId) continue
    const h = found.get(r.id) ?? { id: r.id, name: r.name, members: [] }
    h.members.push({ firstNames: r.firstNames, lastName: r.lastName })
    found.set(r.id, h)
  }
  return found
}

/** Whom each holder's next step waits on (`Awaiting`), from what the session reads. */
/**
 * The session's own unread messages from these clients, to its firms (D2 v214 6 b): a partner
 * recipient's marks only; a head on another adviser's client has none.
 */
async function unreadMessagesOf(db: Database, rights: Rights, holderIds: string[]) {
  const out = new Map<string, number>()
  const firms = rights.firms.map((f) => f.adviserFirmId)
  if (rights.audience !== 'partner' || holderIds.length === 0 || firms.length === 0) return out
  const rows = await db
    .select({ holderId: t.contactRequest.holderId, n: sql<number>`count(*)::int` })
    .from(t.contactRequestRecipient)
    .innerJoin(
      t.contactRequest,
      eq(t.contactRequest.id, t.contactRequestRecipient.contactRequestId),
    )
    .where(
      and(
        eq(t.contactRequestRecipient.userId, rights.userId),
        isNull(t.contactRequestRecipient.readAt),
        isNotNull(t.contactRequest.holderId),
        inArray(t.contactRequest.recipientFirmId, firms),
      ),
    )
    .groupBy(t.contactRequest.holderId)
  // An entity's message dots its own line: the page that holds it adds it (D2 v217 state 8).
  const listed = new Set(holderIds)
  for (const r of rows) {
    if (r.holderId && listed.has(r.holderId)) out.set(r.holderId, r.n)
  }
  return out
}

async function awaitingOf(
  db: Database,
  rights: Rights,
  holderIds: string[],
  files: Map<string, ClientLine['file']>,
  fileReaders: Set<string>,
  unread: Map<string, number>,
) {
  const partner = rights.audience === 'partner'
  const found = new Map<string, Set<Awaiting>>()
  const add = (holderId: string | null, who: Awaiting) => {
    if (!holderId) return
    const set = found.get(holderId) ?? new Set()
    set.add(who)
    found.set(holderId, set)
  }
  if (holderIds.length === 0)
    return { awaiting: new Map<string, Awaiting>(), toRead: new Set<string>() }
  const subs = await db
    .select({ sub: t.subscription, ownerAudience: t.appUser.audience })
    .from(t.subscription)
    .leftJoin(t.appUser, eq(t.appUser.id, t.subscription.ownerUserId))
    .where(inArray(t.subscription.holderId, holderIds))
  for (const { sub, ownerAudience } of subs) {
    if ((CLOSED as readonly string[]).includes(sub.status) || sub.status === 'draft') continue
    const read = await authorize(db, rights, 'subscription.read', {
      kind: 'subscription',
      id: sub.id,
    })
    if (!read.allowed) continue
    if (await owns(db, rights, sub)) add(sub.holderId, 'me')
    else if (sub.ownerUserId) {
      // One named person owns it: the client, another adviser, or someone of the house.
      if (ownerAudience === 'investor') add(sub.holderId, 'client')
      else if (ownerAudience === 'partner') add(sub.holderId, 'adviser')
      else if (ownerAudience === 'backoffice') add(sub.holderId, 'onevest')
    } else if (sub.ownerRole === 'adviser') add(sub.holderId, 'adviser')
    else if (CLIENT_OWNED.includes(sub.ownerRole)) add(sub.holderId, 'client')
    else if (STAFF_OWNED.includes(sub.ownerRole)) add(sub.holderId, 'onevest')
  }
  const requests = await db
    .select({
      request: t.request,
      subHolder: t.subscription.holderId,
      fileHolder: t.investorFile.holderId,
    })
    .from(t.request)
    .leftJoin(t.subscription, eq(t.subscription.id, t.request.subscriptionId))
    .leftJoin(t.investorFile, eq(t.investorFile.id, t.request.investorFileId))
    .where(
      and(
        eq(t.request.status, 'open'),
        or(
          inArray(t.subscription.holderId, holderIds),
          inArray(t.investorFile.holderId, holderIds),
        ),
      ),
    )
  for (const r of requests) {
    const holderId = r.subHolder ?? r.fileHolder
    if (!holderId) continue
    // A request on a file counts where the session reads the holder's files, by the list's
    // condition: telling that a request is open is not a read of the file, and is not traced.
    const reads = r.request.subscriptionId
      ? await readsRequestSubject(db, rights, r.request)
      : fileReaders.has(holderId)
    if (!reads) continue
    const to = r.request.addresseeRole
    if (to === 'adviser') {
      const mine = r.request.addresseeUserId === null || r.request.addresseeUserId === rights.userId
      add(holderId, mine && partner ? 'me' : 'adviser')
    } else if (CLIENT_ADDRESSEES.includes(to)) {
      add(holderId, rights.audience === 'investor' ? 'me' : 'client')
    }
  }
  // A client's message the adviser has not opened: « À vous de lire » (D2 v214 6 b), when
  // nothing else waits on him there.
  const toRead = new Set<string>()
  for (const holderId of unread.keys()) {
    if (!found.get(holderId)?.has('me')) toRead.add(holderId)
    add(holderId, 'me')
  }
  for (const [holderId, file] of files) {
    if (!file) continue
    if (file.status === 'update_due' || file.status === 'restricted') add(holderId, 'client')
    if (file.status === 'submitted' || file.status === 'in_review') add(holderId, 'onevest')
  }
  const out = new Map<string, Awaiting>()
  for (const [holderId, set] of found) {
    const first = ORDER.find((w) => set.has(w))
    if (first) out.set(holderId, first)
  }
  return { awaiting: out, toRead }
}
