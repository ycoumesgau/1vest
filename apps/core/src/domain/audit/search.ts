import { keys, t as text } from '@1vest/i18n'
import { and, desc, eq, gte, ilike, inArray, lt, or, type SQL, sql } from 'drizzle-orm'
import { authorize, COMPLIANCE_ONLY_BLOCKS, type Rights, readsSensitive } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { instantOf, type Recipient, recipientsOf } from '../outbox/log'
import { forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { COMPLIANCE_ONLY_LINES, holderNames } from '../reads'
import { CMS_SUBJECT } from '../register/cms'

/**
 * BO-91 « Journal d'audit » (D3 `BO-91-journal`; back-office PRD, BO-91): a search in the
 * timeline, newest first, for the users who read the audit log (`audit.read`: compliance and the
 * administrator). Each line says who acted, on whose behalf, when, on what, what changed and why.
 *
 * It reads what the register's export gives the same users (`exportRegister`), every line of
 * every subject, with two cuts. The register's own entries (`register.*`) are left out: nothing
 * of the register is shown on a screen (foundations 8.5), whether the search lists them is asked
 * (foundations, open point 23). And a line's `before` and `after` are never served as written:
 * only the fields named in `CHANGED`, each an enumerated code (a status, a level, a role, a
 * block's kind), so that no address, amount or answer a line holds reaches the screen, and no
 * `basis` (`linesOf`). The export stays the place where the whole line is read.
 */

/** The kinds of the filter « Action » (D3 `BO-91-journal`), in its order. */
export const AUDIT_KINDS = [
  'decision',
  'change',
  'on_behalf',
  'access',
  'payment',
  'parameter',
] as const
export type AuditKind = (typeof AUDIT_KINDS)[number]
/**
 * A line's kind: one of the filter's, or `other` for an action the screen has no words for (D3
 * v168 `BO-91-etats`, state 7: « Autre action », in no family, listed with « Toutes les actions »
 * alone).
 */
export type LineKind = AuditKind | 'other'

/** The actions the screen has words for (`bo.audit.action.*`); any other is `other`. */
const ACTION_KEY = 'bo.audit.action.'
export const WORDED: readonly string[] = keys.flatMap((k) =>
  k.startsWith(ACTION_KEY) && k !== `${ACTION_KEY}other` && k !== `${ACTION_KEY}on_behalf_block`
    ? [k.slice(ACTION_KEY.length)]
    : [],
)

/**
 * The services an actor may be, by the words the screen names them with (`bo.audit.service.*`,
 * French and English): « Sujet » finds a connector's lines by them (D3 v168 `BO-91-etats`, 6).
 */
const SERVICE_KEY = 'bo.audit.service.'
const SERVICE_WORDS = keys.flatMap((k) => {
  const service = k.slice(SERVICE_KEY.length)
  if (!k.startsWith(SERVICE_KEY) || ['simulated', 'connector'].includes(service)) return []
  return [{ service, words: [text(k, 'fr'), text(k, 'en')].map((w) => w.toLocaleLowerCase('fr')) }]
})
export const servicesNamed = (typed: string) => {
  const q = typed.toLocaleLowerCase('fr')
  return SERVICE_WORDS.filter((s) => s.words.some((w) => w.includes(q))).map((s) => s.service)
}

/**
 * The lines that are a decision: a check of the middle office or of compliance, a screening
 * hit's, a refusal or an approval of a firm's account, statement or invoice.
 */
export const DECISIONS: readonly string[] = [
  'subscription.checked',
  'subscription.rejected',
  'subscription.approved',
  'subscription.compliance_approved',
  'subscription.check_reopened',
  'subscription.debit_exception_decided',
  'file.approved',
  'file.rejected',
  'file.first_approval',
  'file.review_reopened',
  'file.restricted',
  'file.restriction_lifted',
  'file.restriction_proposed',
  'file.block_validated',
  'file.bank_account_validated',
  'file.bank_account_refused',
  'file.bank_account_refused_internal',
  'requirement.accepted',
  'requirement.rejected',
  'retro_statement.approved',
  'retro_statement.invoice_validated',
  'retro_statement.invoice_refused',
  'firm.billing_account_verified',
  'firm.billing_account_refused',
]
const DECISION_PREFIXES: readonly string[] = ['screening.']

/**
 * The lines about access: who may act (a team's roles, a staff account's roles, an invitation, a
 * firm's member, a session, a device, an account's address) and a staff user's read of a
 * personal record.
 */
export const ACCESS: readonly string[] = [
  'staff.read',
  'firm.member_removed',
  'user.email_change_asked',
  'user.email_changed',
]
const ACCESS_PREFIXES: readonly string[] = ['team.', 'invitation.', 'auth.', 'device.', 'access.']

/**
 * The fields of a line's `before` and `after` that BO-91 says in « Ce qui a changé », each an
 * enumerated code: the subject's status, an order's payment method, a file's escalation and
 * vigilance level, a team role, a staff account's roles (codes, space-separated) and its second
 * approval (`yes` or `no`, BO-90 « Modifier »), and the kind of a file's block.
 */
export const CHANGED = [
  'status',
  'paymentMethod',
  'escalation',
  'vigilance',
  'role',
  'roles',
  'secondApproval',
  'kind',
] as const
export type ChangedField = (typeof CHANGED)[number]
const CODE = /^[a-z][a-z0-9_]{0,63}$/

const sqlList = (values: readonly string[]) =>
  sql`array[${sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  )}]::text[]`

const prefixed = (prefixes: readonly string[]) =>
  or(...prefixes.map((p) => sql`starts_with(${t.timelineEvent.action}, ${p})`)) as SQL

/**
 * A line's kind, first that applies: an action with no words (`other`), entered on a holder's
 * behalf, a payment's, a parameter's, access, a decision, and any other a change. One expression
 * for the column and the filter.
 */
const KIND = sql<LineKind>`case
  when ${t.timelineEvent.action} <> all(${sqlList(WORDED)}) then 'other'
  when ${t.timelineEvent.onBehalfOfHolderId} is not null then 'on_behalf'
  when ${t.timelineEvent.subjectType} = 'payment' or starts_with(${t.timelineEvent.action}, 'payment.') then 'payment'
  when ${t.timelineEvent.subjectType} = 'parameter' or ${t.timelineEvent.action} = 'parameter.changed' then 'parameter'
  when ${inArray(t.timelineEvent.action, [...ACCESS])} or ${prefixed(ACCESS_PREFIXES)} then 'access'
  when ${inArray(t.timelineEvent.action, [...DECISIONS])} or ${prefixed(DECISION_PREFIXES)} then 'decision'
  else 'change' end`

/** A name or a reference typed in « Sujet », its wildcards taken as letters. */
const likeOf = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`

export type AuditActor =
  | ({ type: 'user'; id: string } & Recipient)
  | { type: 'service'; service: string }
  | { type: 'system' }

export type AuditLine = {
  id: string
  occurredAt: Date
  action: string
  kind: LineKind
  source: string
  actor: AuditActor
  onBehalfOf: { id: string; name: string } | null
  /** What the line is about: its type, and the reference and the name it is known by. */
  subject: { type: string; id: string; reference: string | null; name: string | null }
  changes: { field: ChangedField; from: string | null; to: string | null }[]
  reason: string | null
  /** A coded reason the line wrote (a payment's mismatch: `payer`, `amount`), said by the screen. */
  why: string | null
  /** The piece a change of access by 1vest was made on (D3 « Justificatif »). */
  evidence: { id: string; title: string } | null
}

export type AuditPage = {
  items: AuditLine[]
  /** The lines the filters keep, on every page. */
  total: number
  page: number
  perPage: number
  /** The staff users of the filter « Utilisateur », by name; a disabled one says so. */
  users: { id: string; name: string; disabled: boolean }[]
}

export type AuditInput = {
  /** A user's id: the lines they wrote. */
  user?: string | null
  /** Part of a subject's reference or name, any case. */
  subject?: string | null
  kind?: string | null
  /** ISO times: the lines from the one, and before the other. */
  since?: string | null
  until?: string | null
  /** From 1. */
  page?: string | null
  perPage?: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const PER_PAGE = 25
const MOST_PER_PAGE = 100

/**
 * The fields a line changed, as codes: a field the line sets, with what it held before. `kind`
 * names a file's block only on a block's own lines; elsewhere it is another thing's kind.
 */
const code = (v: unknown) => (typeof v === 'string' && CODE.test(v) ? v : null)
/** A list of codes as one value, `middle_office sales`; null if one of them is not a code. */
const codes = (v: unknown) =>
  Array.isArray(v) && v.length > 0 && v.every((x) => code(x) !== null) ? v.join(' ') : null
const yesNo = (v: unknown) => (v === true ? 'yes' : v === false ? 'no' : null)
const changedValue = (field: ChangedField, v: unknown) =>
  field === 'roles' ? codes(v) : field === 'secondApproval' ? yesNo(v) : code(v)

export function changesOf(
  action: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): AuditLine['changes'] {
  return CHANGED.flatMap((field) => {
    if (field === 'kind' && !action.startsWith('file.block_')) return []
    const to = changedValue(field, after?.[field])
    const from = changedValue(field, before?.[field])
    if (!to || to === from) return []
    return [{ field, from, to }]
  })
}

/**
 * The coded reason of a line the screen says, or null: a payment's mismatch (D3 « Payeur
 * différent du porteur »), a piece's refusal (D3 v168 `BO-91-etats`, state 8: a reason chosen
 * from a list, said without quotes). A refusal for `other` has its typed reason alone.
 */
export function whyOf(action: string, after: Record<string, unknown> | null) {
  if (action === 'payment.mismatch') return code(after?.reason)
  if (action === 'requirement.rejected' && after?.code !== 'other') return code(after?.code)
  return null
}

/** The lines the filters keep, before the page is cut. */
function filters(
  db: Database,
  input: {
    user: string | null
    subject: string | null
    kind: AuditKind | null
    since: Date | null
    until: Date | null
    sensitive: boolean
  },
) {
  const q = input.subject ? likeOf(input.subject) : null
  const e = t.timelineEvent
  return and(
    sql`not starts_with(${e.action}, 'register.')`,
    // What tells the vigilance level is compliance's (auth ADR; BO-30, BO-31): a screening, the
    // vigilance, a first approval, a review reopened, a line naming the PEP block. Left out for
    // a reader without `file.sensitive.read`, as the subject's history leaves them out.
    input.sensitive
      ? undefined
      : and(
          sql`not starts_with(${e.action}, 'screening.')`,
          sql`${e.action} <> all(${sqlList(COMPLIANCE_ONLY_LINES)})`,
          sql`coalesce(${e.after}->>'kind', '') <> all(${sqlList(COMPLIANCE_ONLY_BLOCKS)})`,
        ),
    input.user ? eq(e.actorUserId, input.user) : undefined,
    input.kind ? sql`(${KIND}) = ${input.kind}` : undefined,
    input.since ? gte(e.occurredAt, input.since) : undefined,
    input.until ? lt(e.occurredAt, input.until) : undefined,
    input.subject && q ? subjectMatches(db, q, input.subject) : undefined,
  )
}

/**
 * « Sujet »: a line whose holder, or the holder it was written for, goes by the name typed; or
 * whose subject is an order of that reference (or its payment, request or piece asked), a
 * document of that title, a fund (or its class), a firm or a user of that name; or written by an
 * account (an investor, an adviser) or a connector of that name (D3 v168 `BO-91-etats`, state
 * 6: « Investisseurs, conseillers et connecteurs se cherchent par « Sujet » »).
 */
function subjectMatches(db: Database, q: string, typed: string) {
  const e = t.timelineEvent
  const holders = db
    .select({ id: t.holder.id })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(
      sql`coalesce(${t.organisation.legalName}, concat_ws(' ', ${t.person.firstNames}, ${t.person.lastName})) ilike ${q}`,
    )
  const orders = db
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(ilike(t.subscription.reference, q))
  const ofOrders = (table: typeof t.payment | typeof t.request | typeof t.requirement) =>
    inArray(
      e.subjectId,
      db.select({ id: table.id }).from(table).where(inArray(table.subscriptionId, orders)),
    )
  const funds = db
    .select({ id: t.fund.id })
    .from(t.fund)
    .where(or(ilike(t.fund.name, q), ilike(t.fund.shortName, q)))
  return or(
    inArray(e.holderId, holders),
    inArray(e.onBehalfOfHolderId, holders),
    inArray(e.subjectId, orders),
    ofOrders(t.payment),
    ofOrders(t.request),
    ofOrders(t.requirement),
    inArray(
      e.subjectId,
      db.select({ id: t.document.id }).from(t.document).where(ilike(t.document.title, q)),
    ),
    inArray(e.subjectId, funds),
    inArray(
      e.subjectId,
      db
        .select({ id: t.shareClass.id })
        .from(t.shareClass)
        .where(inArray(t.shareClass.fundId, funds)),
    ),
    inArray(
      e.subjectId,
      db
        .select({ id: t.organisation.id })
        .from(t.organisation)
        .where(ilike(t.organisation.legalName, q)),
    ),
    inArray(
      e.subjectId,
      db.select({ id: t.appUser.id }).from(t.appUser).where(ilike(t.appUser.displayName, q)),
    ),
    inArray(
      e.actorUserId,
      db.select({ id: t.appUser.id }).from(t.appUser).where(ilike(t.appUser.displayName, q)),
    ),
    servicesNamed(typed).length > 0 ? inArray(e.actorServiceKind, servicesNamed(typed)) : undefined,
    // An access, by its person (the name it was sent under, or the account that took it) or its
    // group, never by its address.
    inArray(
      e.subjectId,
      db
        .select({ id: t.invitation.id })
        .from(t.invitation)
        .leftJoin(t.appUser, eq(t.appUser.id, t.invitation.acceptedBy))
        .leftJoin(t.organisation, eq(t.organisation.id, t.invitation.clientGroupId))
        .where(
          or(
            sql`${t.invitation.payload}->>'name' ilike ${q}`,
            ilike(t.appUser.displayName, q),
            ilike(t.organisation.legalName, q),
          ),
        ),
    ),
  )
}

/**
 * A document of the CMS by its collection and its key (#152): the line holds both, and the CMS
 * is no table of the domain to read them from.
 */
function cmsReference(r: { subjectType: string; after: unknown }): string | null {
  if (r.subjectType !== CMS_SUBJECT) return null
  const after = (r.after ?? {}) as { collection?: unknown; key?: unknown; document?: unknown }
  const key = typeof after.key === 'string' ? after.key : after.document
  return typeof after.collection === 'string' ? `${after.collection} / ${String(key)}` : null
}

/** The references and names a page's subjects are known by, one query per kind of subject. */
async function subjectsOf(db: Database, rows: { subjectType: string; subjectId: string }[]) {
  const ids = (...types: string[]) => [
    ...new Set(rows.filter((r) => types.includes(r.subjectType)).map((r) => r.subjectId)),
  ]
  const reference = new Map<string, string>()
  const name = new Map<string, string>()
  const ordersOf = async (
    table: typeof t.payment | typeof t.request | typeof t.requirement | typeof t.document,
    of: string[],
  ) =>
    of.length === 0
      ? []
      : db
          .select({ id: table.id, reference: t.subscription.reference })
          .from(table)
          .innerJoin(t.subscription, eq(t.subscription.id, table.subscriptionId))
          .where(inArray(table.id, of))
  const subs = ids('subscription')
  for (const r of subs.length
    ? await db
        .select({ id: t.subscription.id, reference: t.subscription.reference })
        .from(t.subscription)
        .where(inArray(t.subscription.id, subs))
    : [])
    reference.set(r.id, r.reference)
  for (const [table, type] of [
    [t.payment, 'payment'],
    [t.request, 'request'],
    [t.requirement, 'requirement'],
    [t.document, 'document'],
  ] as const) {
    for (const r of await ordersOf(table, ids(type))) reference.set(r.id, r.reference)
  }
  const docs = ids('document')
  for (const d of docs.length
    ? await db
        .select({ id: t.document.id, title: t.document.title })
        .from(t.document)
        .where(inArray(t.document.id, docs))
    : [])
    name.set(d.id, d.title)
  const funds = ids('fund')
  for (const f of funds.length
    ? await db
        .select({ id: t.fund.id, name: t.fund.name, shortName: t.fund.shortName })
        .from(t.fund)
        .where(inArray(t.fund.id, funds))
    : [])
    name.set(f.id, f.shortName ?? f.name)
  const classes = ids('share_class')
  for (const c of classes.length
    ? await db
        .select({
          id: t.shareClass.id,
          code: t.shareClass.code,
          fund: t.fund.shortName,
          full: t.fund.name,
        })
        .from(t.shareClass)
        .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
        .where(inArray(t.shareClass.id, classes))
    : [])
    name.set(c.id, `${c.fund ?? c.full} ${c.code}`)
  const orgs = ids('organisation', 'adviser_firm')
  for (const o of orgs.length
    ? await db
        .select({ id: t.organisation.id, name: t.organisation.legalName })
        .from(t.organisation)
        .where(inArray(t.organisation.id, orgs))
    : [])
    name.set(o.id, o.name)
  const users = ids('user')
  for (const u of users.length
    ? await db
        .select({ id: t.appUser.id, name: t.appUser.displayName })
        .from(t.appUser)
        .where(inArray(t.appUser.id, users))
    : [])
    name.set(u.id, u.name)
  // An access (an LP team's invitation, BO-91 « Accès »): the person, by the account that took
  // it or the name it was sent under, and the group; never the address it was sent to.
  const invited = ids('invitation')
  for (const i of invited.length
    ? await db
        .select({
          id: t.invitation.id,
          person: t.appUser.displayName,
          invitee: sql<string | null>`${t.invitation.payload}->>'name'`,
          group: t.organisation.legalName,
        })
        .from(t.invitation)
        .leftJoin(t.appUser, eq(t.appUser.id, t.invitation.acceptedBy))
        .leftJoin(t.organisation, eq(t.organisation.id, t.invitation.clientGroupId))
        .where(inArray(t.invitation.id, invited))
    : []) {
    const said = [i.person ?? i.invitee, i.group].filter(Boolean).join(', ')
    if (said) name.set(i.id, said)
  }
  return { reference, name }
}

/** The pieces a page's changes of access were made on (`evidenceDocumentId`), by id. */
async function evidenceOf(db: Database, ids: string[]) {
  const found = new Map<string, string>()
  if (ids.length === 0) return found
  for (const d of await db
    .select({ id: t.document.id, title: t.document.title })
    .from(t.document)
    .where(inArray(t.document.id, [...new Set(ids)])))
    found.set(d.id, d.title)
  return found
}

/** The highest page asked for: far past any timeline, and an offset Postgres takes. */
const MOST_PAGES = 1_000_000

/**
 * The lines whose typed reason is never served: a client's message to the middle office, a task's
 * closing note and the reason it was given on with (BO-26, read by the middle office alone). The register's export, the whole
 * chain, stays where all of it is read.
 */
export const PRIVATE_REASONS: readonly string[] = [
  'holder.contact_requested',
  'task.done',
  'task.assigned',
]

/**
 * The staff users of the filter « Utilisateur »: every staff account, a disabled one too, which
 * the screen follows with « , désactivé » (D3 v168 `BO-91-etats`, state 6).
 */
async function staffUsers(db: Database) {
  const rows = await db
    .select({ id: t.appUser.id, name: t.appUser.displayName, disabledAt: t.appUser.disabledAt })
    .from(t.appUser)
    .where(eq(t.appUser.audience, 'backoffice'))
    .orderBy(t.appUser.displayName)
  return rows.map(({ id, name, disabledAt }) => ({ id, name, disabled: disabledAt !== null }))
}

export async function searchAudit(
  db: Database,
  rights: Rights,
  input: AuditInput = {},
): Promise<Outcome<AuditPage>> {
  const decision = await authorize(db, rights, 'audit.read', { kind: 'house' })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const user = input.user?.trim() || null
  if (user && !UUID.test(user)) return invalid({ user: 'unknown' })
  const kind = input.kind?.trim() || null
  if (kind && !(AUDIT_KINDS as readonly string[]).includes(kind))
    return invalid({ kind: 'unknown' })
  const since = input.since ? instantOf(input.since) : null
  if (since === undefined) return invalid({ since: 'date' })
  const until = input.until ? instantOf(input.until) : null
  if (until === undefined) return invalid({ until: 'date' })
  const page = input.page ? Number(input.page) : 1
  if (!Number.isInteger(page) || page < 1 || page > MOST_PAGES) return invalid({ page: 'number' })
  const perPage = input.perPage ? Number(input.perPage) : PER_PAGE
  if (!Number.isInteger(perPage) || perPage < 1 || perPage > MOST_PER_PAGE) {
    return invalid({ perPage: 'number' })
  }
  const where = filters(db, {
    user,
    subject: input.subject?.replaceAll('\0', '').trim().slice(0, 100) || null,
    kind: kind as AuditKind | null,
    since,
    until,
    sensitive: readsSensitive(rights),
  })
  const e = t.timelineEvent
  const [counted] = await db.select({ n: sql<number>`count(*)::int` }).from(e).where(where)
  const rows = await db
    .select({
      id: e.id,
      occurredAt: e.occurredAt,
      action: e.action,
      kind: KIND,
      source: e.source,
      actorUserId: e.actorUserId,
      actorServiceKind: e.actorServiceKind,
      onBehalfOfHolderId: e.onBehalfOfHolderId,
      holderId: e.holderId,
      subjectType: e.subjectType,
      subjectId: e.subjectId,
      before: e.before,
      after: e.after,
      reason: e.reason,
    })
    .from(e)
    .where(where)
    .orderBy(desc(e.occurredAt), desc(e.seq))
    .limit(perPage)
    .offset((page - 1) * perPage)
  const actors = await recipientsOf(
    db,
    rows.flatMap((r) => (r.actorUserId ? [r.actorUserId] : [])),
  )
  const holders = await holderNames(db, [
    ...new Set(
      rows.flatMap((r) => [
        ...(r.holderId ? [r.holderId] : []),
        ...(r.onBehalfOfHolderId ? [r.onBehalfOfHolderId] : []),
        ...(r.subjectType === 'holder' ? [r.subjectId] : []),
      ]),
    ),
  ])
  const subjects = await subjectsOf(db, rows)
  const pieceOf = (r: (typeof rows)[number]) => {
    const id = r.after?.evidenceDocumentId
    return typeof id === 'string' && UUID.test(id) ? id : null
  }
  const pieces = await evidenceOf(
    db,
    rows.flatMap((r) => {
      const id = pieceOf(r)
      return id ? [id] : []
    }),
  )
  const items = rows.map((r): AuditLine => {
    const actor = r.actorUserId ? actors.get(r.actorUserId) : undefined
    const holder = r.subjectType === 'holder' ? r.subjectId : r.holderId
    const piece = pieceOf(r)
    return {
      id: r.id,
      occurredAt: r.occurredAt,
      action: r.action,
      kind: r.kind,
      source: r.source,
      actor:
        r.actorUserId && actor
          ? { type: 'user', id: r.actorUserId, ...actor }
          : r.actorServiceKind
            ? { type: 'service', service: r.actorServiceKind }
            : { type: 'system' },
      onBehalfOf: r.onBehalfOfHolderId
        ? { id: r.onBehalfOfHolderId, name: holders.get(r.onBehalfOfHolderId) ?? '' }
        : null,
      subject: {
        type: r.subjectType,
        id: r.subjectId,
        reference: subjects.reference.get(r.subjectId) ?? cmsReference(r) ?? null,
        name: subjects.name.get(r.subjectId) ?? (holder ? (holders.get(holder) ?? null) : null),
      },
      changes: changesOf(r.action, r.before, r.after),
      reason: PRIVATE_REASONS.includes(r.action) ? null : r.reason,
      why: whyOf(r.action, r.after),
      evidence:
        piece && pieces.has(piece) ? { id: piece, title: pieces.get(piece) as string } : null,
    }
  })
  return ok({
    items,
    total: counted?.n ?? 0,
    page,
    perPage,
    users: await staffUsers(db),
  })
}
