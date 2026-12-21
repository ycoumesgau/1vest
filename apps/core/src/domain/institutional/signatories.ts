import { and, desc, eq, gt, inArray, isNull, lte, ne, or } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { restrictedRefusal } from '../files/restricted'
import { notFound, type Outcome, ok } from '../outcome'
import { FORM_CATEGORY } from '../signing/form'
import { clientUsers } from '../subscriptions/people'
import type { Tx } from '../write'
import { AMOUNT_ACTIONS } from './amount'
import {
  commitmentMissingOf,
  INSTITUTIONAL_DECLARATION_GROUPS,
  INSTITUTIONAL_DECLARATIONS_VERSION,
} from './commitment'
import { signaturesOf } from './group'
import { fileReadable } from './tunnel'

/**
 * INV-68 « Récapitulatif et signatures » (D1 v269 `SignaturesEntite`, `…Engagement`,
 * `…Acceptation`, `…Confirme`; #721 point 21): what the phase prints beside the gesture, read
 * once, for whoever reads the tunnel. The signatories and the entity's rule, the commitment's
 * summary, the entity file's summary with where each part came from, the signed form once the
 * last signature is given, and phase 5's dates. Never an address, never an account id.
 */

/** `not_needed`: the rule was met without this signatory (« 1 signature sur 1 de 2 »). */
export type SignerState = 'signed' | 'to_sign' | 'not_open' | 'not_needed'

export type Signer = {
  name: string
  /** The person's office in the entity, as its identity block names it (`president`…). */
  role: string | null
  /** The person's civility (« Mme », « M. »), so the portal can inflect the office's label. */
  civility: string | null
  you: boolean
  state: SignerState
  signedAt: Date | null
  method: 'email_code' | 'face_id' | null
  /**
   * Signed by the form signed on paper (#721 point 26.6): every signer reads « Signé sur papier
   * le {date} », `signedAt` being the day the form says it was signed.
   */
  onPaper: boolean
  /**
   * BO-22 (D3 v174 « Documents lus avant de signer », #721 point 29), to the back office only:
   * each document the signer read to its end before signing, the latest reading of each.
   */
  readings?: { category: string; publishedAt: Date | null; readAt: Date }[]
}

/**
 * Where a part of the file came from (« Repris du registre public, complété par Paul Estève »,
 * « Lu sur un document », « Saisies par Paul Estève et Bastien Montclar »): `register` or
 * `document` when it was read, else `person`; `names`, who entered it, oldest first.
 */
export type Origin = { kind: 'register' | 'document' | 'person'; names: string[] }

export type FileSummary = {
  approvedAt: Date | null
  identity: {
    legalForm: string | null
    city: string | null
    siren: string | null
    origin: Origin
  }
  control: { beneficialOwners: number; dismembered: boolean; origin: Origin }
  /**
   * `origin` (#721 point 25.3): `document` when a link to a person was read from a document, the
   * names those who dropped it, oldest first; `register` when the people are the register's
   * officers alone; else `person`. Outside `document`, the names are those of the identity
   * block's origin (its officers): a link to a person keeps no author in core.
   */
  people: { count: number; signatories: number; joint: boolean; origin: Origin }
  tax: {
    country: string | null
    kind: 'active' | 'passive' | 'financial' | null
    origin: Origin
  }
  /** The entity's account: the fictitious IBAN its file holds (rule 9). */
  account: { iban: string | null; origin: Origin }
}

export type SignatoriesView = {
  rule: { needed: number; done: number }
  signers: Signer[]
  /**
   * A form signed on paper, entered by the back office (`record_offline_signature`): it counts
   * for the whole form and names no one, so it is not among the signers.
   */
  paper: {
    signedAt: Date
    /** The day the form says it was signed (Paris), « Signé sur papier le 15/12/2026 ». */
    signedOn: string
    /**
     * The day 1vest received it, « reçu et déposé par 1vest le 17/12/2026 »: the receipt
     * `record_offline_signature` keeps as the order's `signed_at`, else when the row was recorded.
     */
    depositedAt: Date
  } | null
  /**
   * The entity's file restricted (foundations 8.4, #721 point 26.5): the signatures wait on its
   * update, by whoever prepares the entity's file (`file.fill` on the entity or its group, the
   * grant's `preparer`); `you` when that is the reader. Null otherwise.
   */
  suspended: { reason: 'file_restricted'; updateBy: { name: string; you: boolean } | null } | null
  engagement: {
    /** The last time the team set the amount (`commitment-amount`); null: as 1vest gave it. */
    amountConfirmedBy: { name: string; at: Date } | null
    /** BO-42's decision on the category (`file.category_retained`); null until it is taken. */
    categoryDecidedAt: Date | null
    /** The current version's declarations, accepted for the entity (D1 v248). */
    declarationsAcceptedAt: Date | null
    declarationsAcceptedBy: { name: string; you: boolean } | null
  }
  /** To a session allowed `file.read` on the entity's file only; left out otherwise. */
  fileSummary?: FileSummary | null
  /** The signed form, once the last signature is given: « Télécharger » reads the document. */
  signedForm: { documentId: string; pages: number | null; signedAt: Date } | null
  /** Phase 5: since when 1vest examines it, and when it confirmed it. */
  acceptance: { since: Date; confirmedAt: Date | null } | null
}

type Sub = typeof t.subscription.$inferSelect
type Block = typeof t.fileBlock.$inferSelect

const SIGNED: readonly string[] = ['signed', 'commitment_confirmed']

const TAX_KINDS: Record<string, FileSummary['tax']['kind']> = {
  active_nfe: 'active',
  passive_nfe: 'passive',
  financial_institution: 'financial',
}

/**
 * Who updates a restricted entity file (#721 point 26.5): the reader when they prepare it, else
 * the first by name of those who do. `preparer` on the entity or its group, never on the order
 * alone (an outside adviser does not update the entity's file); administrators read only (#643).
 */
async function fileUpdaterOf(
  db: Database,
  sub: Sub,
  me: string,
  now: Date,
): Promise<{ name: string; you: boolean } | null> {
  if (!sub.holderId) return null
  const [holder] = await db
    .select({ group: t.holder.clientGroupId })
    .from(t.holder)
    .where(eq(t.holder.id, sub.holderId))
  const scopes = [eq(t.accessGrant.holderId, sub.holderId)]
  if (holder?.group) scopes.push(eq(t.accessGrant.clientGroupId, holder.group))
  const rows = await db
    .selectDistinct({ userId: t.accessGrant.userId })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .where(
      and(
        or(...scopes),
        eq(t.accessGrant.role, 'preparer'),
        isNull(t.accessGrant.revokedAt),
        lte(t.accessGrant.startsAt, now),
        or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
        isNull(t.appUser.disabledAt),
      ),
    )
  const ids = rows.map((r) => r.userId)
  if (ids.length === 0) return null
  const you = ids.includes(me)
  const names = await userNames(db, you ? [me] : ids)
  const name = [...names.values()].sort((a, b) => a.localeCompare(b, 'fr'))[0]
  return name ? { name, you } : null
}

async function userNames(db: Database, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const rows = await db
    .select({ id: t.appUser.id, name: t.appUser.displayName })
    .from(t.appUser)
    .where(inArray(t.appUser.id, [...new Set(ids)]))
  return new Map(rows.map((r) => [r.id, r.name]))
}

/** Where a block's versions came from, oldest first. */
function originOf(blocks: Block[], names: Map<string, string>): Origin {
  const sorted = [...blocks].sort((a, b) => a.version - b.version)
  const register = sorted.some((b) => b.source === 'registry')
  const document = sorted.some(
    (b) => typeof (b.data as Record<string, unknown>).documentId === 'string',
  )
  const people = [
    ...new Set(
      sorted.flatMap((b) =>
        b.source !== 'registry' && b.enteredBy && names.has(b.enteredBy)
          ? [names.get(b.enteredBy) as string]
          : [],
      ),
    ),
  ]
  return { kind: register ? 'register' : document ? 'document' : 'person', names: people }
}

async function fileSummaryOf(
  db: Database,
  sub: Sub,
  signatories: number,
  needed: number,
): Promise<FileSummary | null> {
  if (!sub.holderId) return null
  const [row] = await db
    .select({ file: t.investorFile, org: t.organisation })
    .from(t.investorFile)
    .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(and(eq(t.investorFile.holderId, sub.holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!row) return null
  const blocks = await db
    .select()
    .from(t.fileBlock)
    .where(eq(t.fileBlock.investorFileId, row.file.id))
  const names = await userNames(
    db,
    blocks.flatMap((b) => (b.enteredBy ? [b.enteredBy] : [])),
  )
  const of = (kind: Block['kind']) => blocks.filter((b) => b.kind === kind)
  const latest = (kind: Block['kind']) =>
    of(kind)
      .filter((b) => b.supersededAt === null)
      .sort((a, b) => b.version - a.version)[0]?.data as Record<string, unknown> | undefined
  const identity = latest('identity')
  const owners = latest('beneficial_owners')?.owners
  const tax = latest('tax_residence')
  const bank = latest('bank_details')
  const dismembered = await db
    .select({ id: t.relationship.id })
    .from(t.relationship)
    .where(
      and(
        eq(t.relationship.toOrganisationId, row.org.id),
        inArray(t.relationship.type, ['usufruct', 'bare_ownership']),
        ne(t.relationship.status, 'rejected'),
      ),
    )
    .limit(1)
  // The people of the entity: its officers and the persons linked to it, each once.
  const linked = await db
    .select({
      person: t.relationship.fromPersonId,
      document: t.relationship.sourceDocumentId,
      at: t.relationship.createdAt,
    })
    .from(t.relationship)
    .where(
      and(eq(t.relationship.toOrganisationId, row.org.id), ne(t.relationship.status, 'rejected')),
    )
  const officers = Array.isArray(identity?.officers)
    ? (identity.officers as { personId?: unknown }[]).flatMap((o) =>
        typeof o.personId === 'string' ? [o.personId] : [],
      )
    : []
  const people = new Set([...officers, ...linked.flatMap((l) => (l.person ? [l.person] : []))])
  const str = (v: unknown) => (typeof v === 'string' ? v : null)
  return {
    approvedAt: row.file.approvedAt,
    identity: {
      legalForm: str(identity?.legalForm) ?? row.org.legalForm,
      city: str(identity?.city) ?? row.org.address?.city ?? null,
      siren: row.org.registrationNumber,
      origin: originOf(of('identity'), names),
    },
    control: {
      beneficialOwners: Array.isArray(owners) ? owners.length : 0,
      dismembered: dismembered.length > 0,
      origin: originOf(of('beneficial_owners'), names),
    },
    people: {
      count: people.size,
      signatories,
      joint: needed > 1,
      origin: await peopleOrigin(db, linked, of('identity'), names),
    },
    tax: {
      country: str(tax?.country),
      kind: TAX_KINDS[str(tax?.crs) ?? ''] ?? null,
      origin: originOf(of('tax_residence'), names),
    },
    account: { iban: str(bank?.iban), origin: originOf(of('bank_details'), names) },
  }
}

/**
 * Where the entity's people came from: the documents its links to persons were read from (who
 * dropped them, oldest first), else the register when its officers came from there.
 */
async function peopleOrigin(
  db: Database,
  linked: { person: string | null; document: string | null; at: Date }[],
  identity: Block[],
  names: Map<string, string>,
): Promise<Origin> {
  const read = linked
    .filter((l) => l.person && l.document)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .map((l) => l.document as string)
  if (read.length > 0) {
    const docs = await db
      .select({ id: t.document.id, by: t.document.uploadedBy })
      .from(t.document)
      .where(and(inArray(t.document.id, [...new Set(read)]), isNull(t.document.deletedAt)))
    const byDoc = new Map(docs.map((d) => [d.id, d.by]))
    const users = await userNames(
      db,
      docs.flatMap((d) => (d.by ? [d.by] : [])),
    )
    const people = [
      ...new Set(
        read.flatMap((id) => {
          const by = byDoc.get(id)
          return by && users.has(by) ? [users.get(by) as string] : []
        }),
      ),
    ]
    return { kind: 'document', names: people }
  }
  // The officers: who entered or completed the identity block, as its own origin names them.
  const fromIdentity = originOf(identity, names)
  return fromIdentity.kind === 'register' && !linked.some((l) => l.person)
    ? { kind: 'register', names: fromIdentity.names }
    : { kind: 'person', names: fromIdentity.names }
}

/** The person's office in the entity, from its identity block's officers. */
async function rolesOf(db: Database, sub: Sub, userIds: string[]): Promise<Map<string, string>> {
  if (!sub.holderId || userIds.length === 0) return new Map()
  const [identity] = await db
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, sub.holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const officers = (identity?.data as { officers?: { personId?: unknown; role?: unknown }[] })
    ?.officers
  if (!Array.isArray(officers)) return new Map()
  const users = await db
    .select({ id: t.appUser.id, person: t.appUser.personId })
    .from(t.appUser)
    .where(inArray(t.appUser.id, userIds))
  const out = new Map<string, string>()
  for (const u of users) {
    const office = officers.find((o) => o.personId === u.person)
    if (u.person && typeof office?.role === 'string') out.set(u.id, office.role)
  }
  return out
}

/**
 * `GET /v1/{audience}/subscriptions/{id}/signatories`: INV-68's summary, for a session that reads
 * the institutional subscription (investor and back office), 404 otherwise.
 */
export async function getSignatories(
  db: Database,
  rights: Rights,
  id: string,
  now = new Date(),
): Promise<Outcome<SignatoriesView>> {
  if (rights.audience !== 'investor' && rights.audience !== 'backoffice') return notFound()
  const read = await authorize(db, rights, 'subscription.read', { kind: 'subscription', id })
  if (!read.allowed) return notFound()
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (sub?.channel !== 'institutional') return notFound()
  const me = rights.userId

  // The signatories in force, and whoever signed the form, each once.
  const rule = await signaturesOf(db, sub, me, now)
  const signatures = await db
    .select({
      user: t.signature.signatoryUserId,
      at: t.signature.signedAt,
      method: t.signature.method,
      recordedAt: t.signature.createdAt,
    })
    .from(t.signature)
    .where(and(eq(t.signature.subscriptionId, sub.id), eq(t.signature.subject, FORM_CATEGORY)))
  const onPaper = signatures
    .filter((x) => x.user === null)
    .sort((a, b) => b.at.getTime() - a.at.getTime())[0]
  const current = await clientUsers(db as unknown as Tx, sub, ['signatory'], now)
  const ids = [...new Set([...current, ...signatures.flatMap((s) => (s.user ? [s.user] : []))])]
  const names = await userNames(db, ids)
  const roles = await rolesOf(db, sub, ids)
  const civilities = new Map(
    ids.length === 0
      ? []
      : (
          await db
            .select({ id: t.appUser.id, civility: t.person.civility })
            .from(t.appUser)
            .innerJoin(t.person, eq(t.person.id, t.appUser.personId))
            .where(inArray(t.appUser.id, ids))
        ).map((r) => [r.id, r.civility ?? null]),
  )
  // BO-22: what each signer read to its end, for the back office's « Documents lus ».
  const readRows =
    rights.audience === 'backoffice' && ids.length > 0
      ? await db
          .select({
            user: t.documentReading.userId,
            category: t.documentReading.category,
            readAt: t.documentReading.readAt,
            publishedAt: t.document.publishedAt,
            documentCreatedAt: t.document.createdAt,
          })
          .from(t.documentReading)
          .leftJoin(t.document, eq(t.document.id, t.documentReading.documentId))
          .where(
            and(
              eq(t.documentReading.subscriptionId, sub.id),
              inArray(t.documentReading.userId, ids),
            ),
          )
      : null
  const readingsOf = (userId: string, signedAt: Date | null) => {
    if (!readRows) return undefined
    const done = readRows
      .filter((r) => r.user === userId && r.readAt && (!signedAt || r.readAt <= signedAt))
      .sort((a, b) => (b.readAt as Date).getTime() - (a.readAt as Date).getTime())
    const latest = new Map<string, (typeof done)[number]>()
    for (const r of done) if (!latest.has(r.category)) latest.set(r.category, r)
    return [...latest.values()]
      .map((r) => ({
        category: r.category,
        publishedAt: r.publishedAt ?? r.documentCreatedAt ?? null,
        readAt: r.readAt as Date,
      }))
      .sort((a, b) => a.readAt.getTime() - b.readAt.getTime())
  }
  const complete = (await commitmentMissingOf(db, sub)).length === 0
  const open = sub.status === 'compliance_approved' && complete
  const passed = SIGNED.includes(sub.status)
  const signers: Signer[] = ids
    .map((userId) => {
      const own = signatures
        .filter((s) => s.user === userId)
        .sort((a, b) => b.at.getTime() - a.at.getTime())[0]
      const paper = !own && onPaper !== undefined
      const state: SignerState =
        own || paper ? 'signed' : passed ? 'not_needed' : open ? 'to_sign' : 'not_open'
      return {
        name: names.get(userId) ?? '',
        role: roles.get(userId) ?? null,
        civility: civilities.get(userId) ?? null,
        you: userId === me,
        state,
        signedAt: own?.at ?? (paper ? onPaper.at : null),
        method: own && own.method !== 'offline_paper' ? own.method : null,
        onPaper: paper || own?.method === 'offline_paper',
        ...(readRows ? { readings: readingsOf(userId, own?.at ?? null) } : {}),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))

  // The commitment: who set or confirmed the amount last, when the category was decided, who accepted the
  // declarations of the current version for the entity.
  // A confirmation withdrawn since (`amount_unconfirmed`, #721 point 26) leaves none.
  const [lastAmount] = await db
    .select({
      at: t.timelineEvent.occurredAt,
      name: t.appUser.displayName,
      action: t.timelineEvent.action,
    })
    .from(t.timelineEvent)
    .innerJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'subscription'),
        eq(t.timelineEvent.subjectId, sub.id),
        inArray(t.timelineEvent.action, [...AMOUNT_ACTIONS]),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  const amountSet =
    lastAmount?.action === 'subscription.amount_unconfirmed' ? undefined : lastAmount
  const [category] = sub.holderId
    ? await db
        .select({ at: t.timelineEvent.occurredAt })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.holderId, sub.holderId),
            eq(t.timelineEvent.action, 'file.category_retained'),
          ),
        )
        .orderBy(desc(t.timelineEvent.seq))
        .limit(1)
    : []
  // Accepted for the entity once every group is, at the current version: the time and the person
  // of the last group to be accepted (each group's earliest acceptance).
  const firstOf = INSTITUTIONAL_DECLARATION_GROUPS.map(
    (g) =>
      sub.declarationsAccepted
        .filter((d) => d.key === g && d.version === INSTITUTIONAL_DECLARATIONS_VERSION)
        .sort((a, b) => a.acceptedAt.localeCompare(b.acceptedAt))[0],
  )
  const accepted = firstOf.every((d) => d !== undefined)
    ? firstOf.sort((a, b) => (b?.acceptedAt ?? '').localeCompare(a?.acceptedAt ?? ''))[0]
    : undefined
  const [acceptedName] = accepted
    ? [(await userNames(db, [accepted.userId])).get(accepted.userId)]
    : []

  const [form] = SIGNED.includes(sub.status)
    ? await db
        .select({ id: t.document.id, pages: t.document.pageCount, at: t.document.createdAt })
        .from(t.document)
        .where(
          and(
            eq(t.document.subscriptionId, sub.id),
            eq(t.document.category, FORM_CATEGORY),
            or(eq(t.document.class, 'personal'), isNull(t.document.class)),
          ),
        )
        .orderBy(desc(t.document.createdAt))
        .limit(1)
    : []

  const restricted = sub.holderId ? (await restrictedRefusal(db, sub.holderId)) !== null : false
  return ok({
    rule: { needed: rule.needed, done: rule.done },
    signers,
    paper: onPaper
      ? {
          signedAt: onPaper.at,
          signedOn: parisDay(onPaper.at),
          depositedAt: sub.signedAt ?? onPaper.recordedAt,
        }
      : null,
    suspended: restricted
      ? { reason: 'file_restricted', updateBy: await fileUpdaterOf(db, sub, me, now) }
      : null,
    engagement: {
      amountConfirmedBy: amountSet ? { name: amountSet.name, at: amountSet.at } : null,
      categoryDecidedAt: category?.at ?? null,
      declarationsAcceptedAt: accepted ? new Date(accepted.acceptedAt) : null,
      declarationsAcceptedBy:
        accepted && acceptedName !== undefined
          ? { name: acceptedName, you: accepted.userId === me }
          : null,
    },
    ...((await fileReadable(db, rights, sub))
      ? { fileSummary: await fileSummaryOf(db, sub, current.length, rule.needed) }
      : {}),
    signedForm: form ? { documentId: form.id, pages: form.pages, signedAt: form.at } : null,
    acceptance:
      passed && sub.signedAt
        ? {
            since: sub.signedAt,
            confirmedAt: sub.status === 'commitment_confirmed' ? sub.statusChangedAt : null,
          }
        : null,
  })
}
