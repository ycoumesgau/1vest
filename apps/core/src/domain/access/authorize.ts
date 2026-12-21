import { and, eq, gt, inArray, isNull, lte, or, type SQL, sql } from 'drizzle-orm'
import type { Executor, Session } from '../auth/signIn'
import * as t from '../db/schema'
import { registerRepresentative } from '../files/early-signatory'
import { lockRegister } from '../register/lock'
import {
  ACTION_TARGETS,
  type Action,
  APPROVAL_FILE_FIELDS,
  APPROVED_FILE_STATUSES,
  FIRM_RIGHTS,
  type FirmRole,
  GRANT_RIGHTS,
  type GrantRole,
  SENSITIVE_FILE_FIELDS,
  STAFF_ONLY_FILE_FIELDS,
  STAFF_RIGHTS,
  STAFF_TARGETS,
  type StaffRole,
  type TargetKind,
} from './policy'
import { readsFundReport } from './report-readers'

/**
 * The rights of a session, read from the grant, membership and role rows at each request (auth
 * ADR): revoking is one row, and the next request already sees it. Only the rows of the session's
 * audience count: a partner session never uses an investor grant.
 */
export type Rights = Session & {
  grants: {
    scope: 'client_group' | 'holder' | 'subscription'
    targetId: string
    role: GrantRole
    /** A firm's company whose powers compliance has not accepted yet: its file only (#1245). */
    early?: true
  }[]
  firms: { adviserFirmId: string; role: FirmRole }[]
  staffRoles: StaffRole[]
}

export async function loadRights(db: Executor, session: Session, now = new Date()) {
  const rights: Rights = { ...session, grants: [], firms: [], staffRoles: [] }
  if (session.audience === 'investor') {
    const rows = await db
      .select()
      .from(t.accessGrant)
      .where(
        and(
          eq(t.accessGrant.userId, session.userId),
          isNull(t.accessGrant.revokedAt),
          lte(t.accessGrant.startsAt, now),
          or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
        ),
      )
    const early = await earlyHolders(
      db,
      session.userId,
      rows.flatMap((g) => (g.scope === 'holder' && g.holderId ? [g.holderId] : [])),
      now,
    )
    rights.grants = rows.map((g) => ({
      scope: g.scope,
      targetId: (g.clientGroupId ?? g.holderId ?? g.subscriptionId) as string,
      role: g.role,
      ...(g.scope === 'holder' && g.holderId && early.has(g.holderId)
        ? { early: true as const }
        : {}),
    }))
  } else if (session.audience === 'partner') {
    const rows = await db
      .select()
      .from(t.firmMembership)
      .where(and(eq(t.firmMembership.userId, session.userId), isNull(t.firmMembership.revokedAt)))
    rights.firms = rows.map((m) => ({ adviserFirmId: m.adviserFirmId, role: m.role }))
  } else {
    const rows = await db
      .select()
      .from(t.staffRole)
      .where(and(eq(t.staffRole.userId, session.userId), isNull(t.staffRole.revokedAt)))
    rights.staffRoles = rows.map((r) => r.role)
  }
  return rights
}

export type Target = { kind: Exclude<TargetKind, 'house'>; id: string } | { kind: 'house' }

/** Where a target sits: what a grant or a membership is matched against. */
type Place = {
  holderId: string | null
  clientGroupId: string | null
  adviserFirmId: string | null
  subscriptionId: string | null
  /** A direct order, or a document of one: its firm, when it reads it, only reads it (#253). */
  readOnly?: boolean
}

type Located =
  | { kind: 'house' }
  | { kind: Exclude<TargetKind, 'document' | 'house' | 'subscription'>; place: Place }
  | {
      kind: 'subscription'
      place: Place
      /** A draft is its initiator's alone (foundations 7.1); staff see a draft staff started. */
      draft: { initiatorUserId: string | null; byStaff: boolean } | null
    }
  | {
      kind: 'document'
      place: Place
      class: 'generic' | 'personal' | 'kyc'
      visibility: string
      fundId: string | null
      /** A report on one share class is read by that class's holders only (#868). */
      shareClassId: string | null
    }

const nowhere: Place = {
  holderId: null,
  clientGroupId: null,
  adviserFirmId: null,
  subscriptionId: null,
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Finds the target and where it sits; null when it does not exist (or is deleted). */
async function locate(db: Executor, target: Target): Promise<Located | null> {
  if (target.kind === 'house') return { kind: 'house' }
  if (!uuidPattern.test(target.id)) return null
  const holderPlace = {
    holderId: t.holder.id,
    clientGroupId: t.holder.clientGroupId,
    adviserFirmId: t.holder.adviserFirmId,
  }
  switch (target.kind) {
    case 'holder': {
      const [row] = await db.select(holderPlace).from(t.holder).where(eq(t.holder.id, target.id))
      return row ? { kind: 'holder', place: { ...row, subscriptionId: null } } : null
    }
    case 'investor_file': {
      const [row] = await db
        .select(holderPlace)
        .from(t.investorFile)
        .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
        .where(eq(t.investorFile.id, target.id))
      return row ? { kind: 'investor_file', place: { ...row, subscriptionId: null } } : null
    }
    case 'subscription': {
      const [row] = await db
        .select({
          holderId: t.subscription.holderId,
          // The holder's group and firm, whatever the subscription names; the subscription's own
          // only while it has no holder (an institutional order before its vehicle). A direct
          // order is her firm's to read only while she shows it her direct orders (#253).
          clientGroupId: sql<string | null>`CASE WHEN ${t.subscription.holderId} IS NULL
            THEN ${t.subscription.clientGroupId} ELSE ${t.holder.clientGroupId} END`,
          adviserFirmId: sql<string | null>`CASE WHEN ${t.subscription.channel} = 'direct'
            THEN CASE WHEN ${t.holder.directOrdersShown} THEN ${t.holder.adviserFirmId} END
            WHEN ${t.subscription.holderId} IS NULL
            THEN ${t.subscription.adviserFirmId} ELSE ${t.holder.adviserFirmId} END`,
          readOnly: sql<boolean>`${t.subscription.channel} = 'direct'`,
          subscriptionId: t.subscription.id,
          status: t.subscription.status,
          initiatorUserId: t.subscription.initiatorUserId,
          initiatorAudience: t.appUser.audience,
        })
        .from(t.subscription)
        .leftJoin(t.holder, eq(t.holder.id, t.subscription.holderId))
        .leftJoin(t.appUser, eq(t.appUser.id, t.subscription.initiatorUserId))
        .where(eq(t.subscription.id, target.id))
      if (!row) return null
      const { status, initiatorUserId, initiatorAudience, ...place } = row
      return {
        kind: 'subscription',
        place,
        draft:
          status === 'draft'
            ? { initiatorUserId, byStaff: initiatorAudience === 'backoffice' }
            : null,
      }
    }
    case 'document': {
      const [row] = await db
        .select({
          class: t.document.class,
          visibility: t.document.visibility,
          fundId: t.document.fundId,
          shareClassId: t.document.shareClassId,
          // A document's subscription counts only when it belongs to the document's holder.
          subscriptionId: t.subscription.id,
          ...holderPlace,
          direct: sql<boolean>`${t.subscription.channel} IS NOT DISTINCT FROM 'direct'`,
          shown: t.holder.directOrdersShown,
          // A redemption's notice: the firm that prepared the request it notifies.
          notice: sql<boolean>`${t.document.redemptionRequestId} IS NOT NULL`,
          noticeFirmId: t.redemptionRequest.adviserFirmId,
          noticeHidden: t.document.holdsHiddenUnits,
          // A subscription's notice (#919): the firm of the order it notifies.
          orderNotice: sql<boolean>`${t.document.category} = 'contract_note' AND ${t.subscription.id} IS NOT NULL`,
          orderFirmId: t.subscription.adviserFirmId,
          // A holder's statement (`periodEnd`) counts the units of every order valued by its
          // date: one of her direct orders among them, read now, not when it was filed (#253).
          countsDirect: sql<boolean>`${t.document.periodEnd} IS NOT NULL AND ${t.document.class} = 'personal' AND EXISTS (
            SELECT 1 FROM ${t.operation} o
            JOIN ${t.subscription} s ON s.id = o.subscription_id
            WHERE o.holder_id = ${t.document.holderId}
              AND o.value_date <= ${t.document.periodEnd}
              AND s.channel = 'direct'
          )`,
        })
        .from(t.document)
        .leftJoin(t.holder, eq(t.holder.id, t.document.holderId))
        .leftJoin(
          t.redemptionRequest,
          and(
            eq(t.redemptionRequest.id, t.document.redemptionRequestId),
            eq(t.redemptionRequest.holderId, t.document.holderId),
          ),
        )
        .leftJoin(
          t.subscription,
          and(
            eq(t.subscription.id, t.document.subscriptionId),
            sql`${t.subscription.holderId} IS NOT DISTINCT FROM ${t.document.holderId}`,
          ),
        )
        .where(and(eq(t.document.id, target.id), isNull(t.document.deletedAt)))
      // A firm's own file (its invoice, its RIB) answers no rule here: its head reads it through
      // `downloadUrl`, every other path finds nothing.
      if (!row || row.class === 'firm') return null
      const {
        class: documentClass,
        visibility,
        fundId,
        shareClassId,
        direct,
        shown,
        notice,
        noticeFirmId,
        noticeHidden,
        orderNotice,
        orderFirmId,
        countsDirect,
        ...place
      } = row
      return {
        kind: 'document',
        class: documentClass,
        visibility,
        fundId,
        shareClassId,
        // A KYC document sits where its holder's file sits: a grant on one subscription does not
        // reach it. Nor does it reach a subscription's notice, whose balance counts her other
        // orders of the class, as a redemption's notice (tied to no subscription) never is.
        place: {
          ...nowhere,
          ...place,
          ...(documentClass === 'kyc' || orderNotice ? { subscriptionId: null } : {}),
          // A document of a direct order is the firm's as the order is (#253): read only, while
          // she shows it her direct orders. A KYC piece follows the file, which opens to the firm.
          ...(direct && documentClass !== 'kyc'
            ? { readOnly: true, ...(shown ? {} : { adviserFirmId: null }) }
            : {}),
          // A redemption's notice is read as its request is (#841, `getRedemptionRequest`): by
          // the firm that prepared it while she is its client, never one she asked herself, and
          // never changed by a firm; nor while its balance counts direct units she hides from
          // the firm (#253).
          ...(notice
            ? {
                readOnly: true,
                ...(noticeFirmId !== null &&
                noticeFirmId === place.adviserFirmId &&
                (!noticeHidden || shown === true)
                  ? {}
                  : { adviserFirmId: null }),
              }
            : // Any other document that counts direct units she hides (a portfolio statement):
              // not her firm's while she hides them (#253).
              (noticeHidden || countsDirect) && shown !== true
              ? { adviserFirmId: null }
              : {}),
          // A subscription's notice (#919) is read as its order is: by the firm of an advised
          // order while she is its client, or of a direct one she shows it; never changed by a
          // firm; nor while its balance counts direct units she hides from the firm (#253).
          ...(orderNotice
            ? {
                readOnly: true,
                ...((direct ? shown === true : orderFirmId === place.adviserFirmId) &&
                (!noticeHidden || shown === true)
                  ? {}
                  : { adviserFirmId: null }),
              }
            : {}),
        },
      }
    }
    case 'client_group':
    case 'adviser_firm': {
      const [row] = await db
        .select({ id: t.organisation.id })
        .from(t.organisation)
        .where(and(eq(t.organisation.id, target.id), eq(t.organisation.kind, target.kind)))
      if (!row) return null
      const place =
        target.kind === 'client_group'
          ? { ...nowhere, clientGroupId: row.id }
          : { ...nowhere, adviserFirmId: row.id }
      return { kind: target.kind, place }
    }
  }
}

/** Whether one of the session's rows allows `action` on something at `place`. Starts from no. */
function allows(rights: Rights, action: Action, place: Place | null, kind?: TargetKind): boolean {
  if (rights.audience === 'backoffice') {
    return rights.staffRoles.some(
      (role) =>
        STAFF_RIGHTS[role].includes(action) &&
        // A role's right may apply to fewer kinds of target than the action (`STAFF_TARGETS`).
        (!kind || (STAFF_TARGETS[role]?.[action]?.includes(kind) ?? true)),
    )
  }
  if (!place) return false
  if (rights.audience === 'partner') {
    if (place.readOnly && !READS.includes(action)) return false
    return rights.firms.some(
      (m) =>
        place.adviserFirmId !== null &&
        m.adviserFirmId === place.adviserFirmId &&
        FIRM_RIGHTS[m.role].includes(action),
    )
  }
  return rights.grants.some((g) => {
    const covers =
      (g.scope === 'client_group' && place.clientGroupId === g.targetId) ||
      (g.scope === 'holder' && place.holderId === g.targetId) ||
      (g.scope === 'subscription' && place.subscriptionId === g.targetId)
    return (
      covers && GRANT_RIGHTS[g.role].includes(action) && (!g.early || earlyAllows(action, kind))
    )
  })
}

/** Whether any row of the session reaches `place`, whatever its role. */
function covers(rights: Rights, place: Place): boolean {
  if (rights.audience === 'backoffice') return rights.staffRoles.length > 0
  if (rights.audience === 'partner') {
    return rights.firms.some((m) => m.adviserFirmId === place.adviserFirmId)
  }
  return rights.grants.some(
    (g) =>
      (g.scope === 'client_group' && place.clientGroupId === g.targetId) ||
      (g.scope === 'holder' && place.holderId === g.targetId) ||
      (g.scope === 'subscription' && place.subscriptionId === g.targetId),
  )
}

/**
 * Generic documents follow the fund (foundations 10): catalogue documents for every session;
 * reports for the holders of the fund and their advisers; staff-only ones for staff.
 */
async function allowsGenericDocument(
  db: Executor,
  rights: Rights,
  visibility: string,
  fundId: string | null,
  shareClassId: string | null,
): Promise<boolean> {
  if (rights.audience === 'backoffice') return allows(rights, 'document.read', null)
  if (visibility === 'catalogue') return true
  if (visibility !== 'fund_holders' || !fundId) return false
  const scope = holderScope(rights, 'document.read')
  const [held] = await db
    .select({ n: sql<number>`1` })
    .from(t.holder)
    .where(
      and(scope, readsFundReport(t.holder.id, fundId, shareClassId, rights.audience === 'partner')),
    )
    .limit(1)
  return Boolean(held)
}

async function decide(
  db: Executor,
  rights: Rights,
  action: Action,
  located: Located,
): Promise<boolean> {
  if (!ACTION_TARGETS[action].includes(located.kind)) return false
  if (located.kind === 'house') {
    return rights.audience === 'backoffice' && allows(rights, action, null)
  }
  if (located.kind === 'subscription' && located.draft) {
    const mine = located.draft.initiatorUserId === rights.userId
    const staffDraft = located.draft.byStaff && rights.audience === 'backoffice'
    if (!mine && !staffDraft) return false
  }
  if (located.kind !== 'document') {
    return allows(rights, action, located.place, located.kind)
  }
  if (located.visibility === 'staff_only' && rights.audience !== 'backoffice') return false
  if (action !== 'document.read') return allows(rights, action, located.place)
  if (located.class === 'generic') {
    return allowsGenericDocument(
      db,
      rights,
      located.visibility,
      located.fundId,
      located.shareClassId,
    )
  }
  // KYC documents follow the stricter rights of the file (foundations 10).
  return allows(rights, located.class === 'kyc' ? 'file.read' : 'document.read', located.place)
}

/**
 * What a grant on a firm's company carries before compliance accepted its holder's powers (the
 * core on #1245, strict reading): the company's file, its items and its pieces, nothing else.
 * Its holdings, statements, orders, redemptions and votes answer 404, as for a stranger.
 */
const EARLY: readonly Action[] = ['file.read', 'file.status', 'file.fill', 'request.answer']
/** The file's pieces go by `file.fill` on the file (`mayAttach`), never `document.upload`. */
const earlyAllows = (action: Action, kind?: TargetKind) =>
  EARLY.includes(action) && (action !== 'request.answer' || kind === 'investor_file')

/**
 * The firm's companies among `holderIds` whose grant rests on the narrow rule alone: the user's
 * person is the register's representative `registerRepresentative` names, his powers not decided
 * yet. A grant compliance's validation founds, a person's holding, an LP entity (BO-34): never.
 */
async function earlyHolders(
  db: Executor,
  userId: string,
  holderIds: string[],
  now: Date,
): Promise<Set<string>> {
  if (holderIds.length === 0) return new Set()
  const companies = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(
      and(
        inArray(t.holder.id, holderIds),
        eq(t.holder.type, 'legal_entity'),
        sql`${t.holder.adviserFirmId} is not null`,
        isNull(t.holder.clientGroupId),
        // The narrow rule's file, first, so an ordinary company costs this one query.
        sql`exists (select 1 from ${t.investorFile} f where f.holder_id = ${t.holder.id}
          and f.is_current = 'yes' and f.sent_to_holder_at is not null)`,
        sql`not exists (select 1 from ${t.investorFile} f where f.holder_id = ${t.holder.id}
          and f.approved_at is not null)`,
      ),
    )
  if (companies.length === 0) return new Set()
  const [user] = await db
    .select({ personId: t.appUser.personId })
    .from(t.appUser)
    .where(eq(t.appUser.id, userId))
  if (!user?.personId) return new Set()
  const early = new Set<string>()
  for (const c of companies) {
    if ((await registerRepresentative(db, c.id, now)) === user.personId) early.add(c.id)
  }
  return early
}

const READS: readonly Action[] = ['holder.read', 'subscription.read', 'document.read', 'file.read']
const readOf = (kind: Located['kind']): Action =>
  kind === 'subscription'
    ? 'subscription.read'
    : kind === 'document'
      ? 'document.read'
      : kind === 'investor_file'
        ? 'file.read'
        : 'holder.read'

export type Decision = { allowed: true } | { allowed: false; status: 403 | 404 }

/**
 * The one access function of the domain: may this session do `action` on `target`? A target
 * the session cannot read answers 404, exactly as a missing one does (auth ADR: refusals are
 * identical); a target it reads but may not act on answers 403. A staff read of a personal
 * document or an investor file writes a timeline row, in the caller's transaction.
 */
export async function authorize(
  db: Executor,
  rights: Rights,
  action: Action,
  target: Target,
): Promise<Decision> {
  const located = await locate(db, target)
  if (!located) return { allowed: false, status: 404 }
  if (await decide(db, rights, action, located)) {
    await traceStaffRead(db, rights, action, located, target)
    return { allowed: true }
  }
  if (located.kind === 'house') return { allowed: false, status: 404 }
  const canRead =
    located.kind === 'client_group' || located.kind === 'adviser_firm'
      ? covers(rights, located.place)
      : await decide(db, rights, readOf(located.kind), located)
  return { allowed: false, status: !READS.includes(action) && canRead ? 403 : 404 }
}

async function traceStaffRead(
  db: Executor,
  rights: Rights,
  action: Action,
  located: Located,
  target: Target,
) {
  if (rights.audience !== 'backoffice' || target.kind === 'house') return
  const personal =
    (located.kind === 'document' && located.class !== 'generic' && action === 'document.read') ||
    (located.kind === 'investor_file' && action === 'file.read')
  if (!personal) return
  // In a transaction of its own (a savepoint inside another), the chain's lock first: an insert
  // outside one would hold the table while it waits for the chain (register ADR).
  await db.transaction(async (tx) => {
    await lockRegister(tx)
    await tx.insert(t.timelineEvent).values({
      subjectType: target.kind,
      subjectId: target.id,
      holderId: located.place.holderId,
      actorUserId: rights.userId,
      source: 'in_app',
      action: 'staff.read',
      visibleToClient: 'no',
    })
  })
}

/**
 * The holders a session may act on with `action`, as a condition on `app.holder`, for lists.
 * The same rows as `authorize` for one holder; starts from false.
 */
export function holderScope(rights: Rights, action: Action = 'holder.read'): SQL {
  const none = sql`false`
  if (rights.audience === 'backoffice') return allows(rights, action, null) ? sql`true` : none
  if (rights.audience === 'partner') {
    const firms = rights.firms
      .filter((m) => FIRM_RIGHTS[m.role].includes(action))
      .map((m) => m.adviserFirmId)
    return firms.length > 0 ? (inArray(t.holder.adviserFirmId, firms) as SQL) : none
  }
  const of = (scope: 'client_group' | 'holder') =>
    rights.grants
      .filter(
        (g) =>
          g.scope === scope &&
          GRANT_RIGHTS[g.role].includes(action) &&
          (!g.early || earlyAllows(action, scope)),
      )
      .map((g) => g.targetId)
  const groups = of('client_group')
  const holders = of('holder')
  const parts: SQL[] = []
  if (groups.length > 0) parts.push(inArray(t.holder.clientGroupId, groups) as SQL)
  if (holders.length > 0) parts.push(inArray(t.holder.id, holders) as SQL)
  return parts.length > 0 ? (or(...parts) as SQL) : none
}

/**
 * Whether the session reads what only compliance reads of a file: the vigilance level, and what
 * tells it (the second look, the screening lines of its history, the rule that asked an item).
 */
export const readsSensitive = (rights: Rights): boolean =>
  rights.audience === 'backoffice' && allows(rights, 'file.sensitive.read', null)

/**
 * The blocks of a file only compliance reads among staff (BO-31 « Fiche investisseur, vue du
 * middle office »: the politically-exposed-person block is hidden). Only the holder and the
 * adviser enter it (owner, 30 November 2026, option a): staff write none of it, and the middle
 * office asks the holder for it on a paper file.
 */
export const COMPLIANCE_ONLY_BLOCKS: readonly string[] = ['pep_status']
/** The blocks no staff user enters (the same owner's choice): a rule of its own, not of the read. */
export const NOT_ENTERED_BY_STAFF: readonly string[] = ['pep_status']
/** Whether the session reads a block of a file. */
export const readsBlock = (rights: Rights, kind: string): boolean =>
  rights.audience !== 'backoffice' ||
  readsSensitive(rights) ||
  !COMPLIANCE_ONLY_BLOCKS.includes(kind)

/**
 * An investor file as this session may see it: the compliance fields for compliance only, the
 * internal reason of a refusal for staff only (foundations 7.1: the client gets the shared one).
 */
export function redactFile<T extends Record<string, unknown>>(rights: Rights, file: T): Partial<T> {
  if (readsSensitive(rights)) return file
  const copy: Record<string, unknown> = { ...file }
  // The approval the others read is the one that approved the file: at the enhanced level the
  // second, as the history's line says, so that the two never differ.
  if (file.secondLookBy) {
    copy.approvedBy = file.secondLookBy
    copy.approvedAt = file.secondLookAt
  }
  for (const field of SENSITIVE_FILE_FIELDS) delete copy[field]
  // An approval on a file not approved yet is the first of two: it tells the enhanced level.
  if (!APPROVED_FILE_STATUSES.includes(String(file.status))) {
    for (const field of APPROVAL_FILE_FIELDS) delete copy[field]
  }
  if (rights.audience !== 'backoffice') {
    for (const field of STAFF_ONLY_FILE_FIELDS) delete copy[field]
  }
  return copy as Partial<T>
}
