import { countryOf } from '@1vest/places'
import { and, desc, eq, inArray, isNull, lte, ne, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { closeTasks, notify, openTask, record, type Tx, type Writer } from '../write'
import { parisDay } from './fields'
import type { InvestorFile } from './service'

/**
 * Keeping the file up to date, scenario S-E (foundations 8.4; investor PRD 9.7, INV-106): a
 * change the holder declares in the app opens the update of an approved file, as the review
 * date does. A new country of residence asks two things of the update before it is sent: a
 * proof of address at the new address, and a new tax self-certification, signed by the holder
 * with the update's code (8.4, rule 3). The answer is expected within the escalation's
 * restriction delay (60 days by default), counted from the declaration as from a review date.
 */

/** The middle office's task to review an account changed on an approved file (BO-41-compte). */
export const ACCOUNT_TASK = 'validate_bank_account'
/** The rule that asks the update's items, for the explanation shown to staff. */
export const CHANGE_RULE = 'update.residence_change'
/** The item of a new self-certification, received once the holder certifies the new block. */
export const SELF_CERTIFICATION = 'tax_self_certification'
/** The items a declared change asks: a new country, its proof and a new self-certification
 * (8.4, rule 3); a new address in the same country, its proof (INV-42). */
const CHANGE_ITEMS = {
  country: ['proof_of_address', SELF_CERTIFICATION],
  address: ['proof_of_address'],
} as const
/** What the holder declares: another country, or another address in the same one. */
export type ChangeKind = keyof typeof CHANGE_ITEMS
/** Where a declaration is taken: an approved file, or one whose update is already owed. */
export const DECLARABLE: readonly string[] = ['approved', 'update_due', 'restricted']
/** The holder's days to answer a change of tax residence (foundations 8.4, rule 3). */
export const CHANGE_ANSWER_DAYS = 60
/**
 * The line of an update the holder cancelled (`cancel-update.ts`): the file approved again as it
 * was, never an approval by compliance (`approvalBefore`).
 */
export const UPDATE_CANCELLED = 'file.update_cancelled'
/** The items still owed by the holder, which keep the update from being sent. */
const OWED = ['requested', 'rejected'] as const
/** An item of the change still open: asked, answered or refused, not decided. */
const OPEN = ['requested', 'received', 'in_review', 'rejected', 'waiver_requested'] as const

/** The country of a contact block's address, or null. */
export const residenceOf = (data: unknown): string | null => {
  const address = (data as { address?: { country?: unknown } } | undefined)?.address
  return typeof address?.country === 'string' ? address.country : null
}

/**
 * The holder declares a new country of residence (S-E, step 1; D1 v228 `ProfilCoordonnees`,
 * « Je m'installe dans un autre pays », « Continuer »), or a new address in the same country
 * (« Mon adresse, en France »: `change: 'address'`, its proof asked). In the investor portal, the holder in person, never a preparer or another
 * account with a grant (`holderOnly`); the adviser on behalf may enter it too (8.4, rule 2), and
 * the holder certifies the tax block; the back office enters it by the contact block. A person's
 * file only.
 */
export async function declareChange(
  db: Database,
  w: Writer,
  fileId: string,
  input: { change?: unknown; residenceCountry?: unknown },
): Promise<Outcome<InvestorFile>> {
  const kind: ChangeKind = input.change === undefined ? 'country' : (input.change as ChangeKind)
  if (typeof kind !== 'string' || !Object.hasOwn(CHANGE_ITEMS, kind)) {
    return invalid({ change: 'unknown' })
  }
  const decision = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: fileId })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  // In the investor portal, the holder in person: a preparer, or another account with a grant,
  // never declares for them (as `holderOnly` holds the file's code).
  if (w.rights.audience === 'investor') {
    if (w.onBehalfOfHolderId || !(await holderInPerson(db, fileId, w.rights.userId))) {
      return forbidden()
    }
  }
  // The back office enters it by the contact block, with how it reached it, the day and why
  // (BO-21); no D3 frame draws a declaration of its own.
  if (w.rights.audience === 'backoffice') return forbidden()
  const country = input.residenceCountry
  if (kind === 'country' && (typeof country !== 'string' || !countryOf(country))) {
    return invalid({ residenceCountry: 'unknown_country' })
  }
  return atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
      .for('update')
    if (!file) return notFound()
    const [holder] = await tx
      .select({ type: t.holder.type })
      .from(t.holder)
      .where(eq(t.holder.id, file.holderId))
    // An entity's residence is its seat, declared in its own steps (S-C).
    if (holder?.type !== 'person') return forbidden()
    if (file.isCurrent !== 'yes' || !DECLARABLE.includes(file.status)) {
      return wrongStatus(file.status)
    }
    const [contact] = await tx
      .select({ data: t.fileBlock.data })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, 'contact'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    const previous = residenceOf(contact?.data)
    if (kind === 'address') {
      // A new address where she lives now: the country stays the contact block's.
      if (!previous) return invalid({ change: 'no_address' })
    } else if (previous === country) return invalid({ residenceCountry: 'unchanged' })
    const after = await openChange(
      tx,
      w,
      file,
      previous,
      kind === 'address' ? (previous as string) : (country as string),
      kind,
    )
    // Entered by the adviser on their behalf: the holder is told, as of a block (N16).
    if (w.rights.audience === 'partner') {
      const place = await holderPlace(tx, file.holderId)
      await notify(tx, w, await clientUsers(tx, place, ['preparer', 'signatory']), {
        code: 'N16',
        subjectType: 'investor_file',
        subjectId: fileId,
        target: '/file',
      })
    }
    return ok(after)
  })
}

/**
 * A new country of residence, declared or entered (the contact block saved with another
 * country, by its holder or on their behalf): the trigger « a change of tax residence » (8.4).
 * From `approved`, the file moves to `update_due` from today (Paris), its escalation at `none`;
 * an update already open keeps its dates, its escalation and its restriction, which are
 * compliance's. The change asks a proof of address and the tax block certified anew: the block
 * is reopened (`certificationDue`, INV-44 rule 6) until the holder certifies it.
 */
export async function openChange(
  tx: Tx,
  w: Writer,
  file: InvestorFile,
  previous: string | null,
  country: string,
  kind: ChangeKind = 'country',
): Promise<InvestorFile> {
  const today = parisDay(w.now)
  const open = file.status === 'approved' ? null : await openUpdate(tx, file)
  // The same change as the one already declared in this update: nothing new. A new address
  // inside an open change adds nothing either, since every change asks its proof (a country
  // declared after a new address is a change of its own).
  if (open?.change && (kind === 'address' || open.change.residenceCountry === country)) {
    return file
  }
  let after = file
  if (file.status === 'approved') {
    const [moved] = await tx
      .update(t.investorFile)
      .set({ status: 'update_due', escalationState: 'none', nextReviewAt: today })
      .where(eq(t.investorFile.id, file.id))
      .returning()
    after = moved as InvestorFile
    // An account awaiting the middle office is reviewed with the update, as at a review date.
    await closeTasks(tx, w, { investorFileId: file.id, kind: ACCOUNT_TASK })
  }
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId: file.holderId,
    action: 'file.change_declared',
    before: { status: file.status, residenceCountry: previous },
    after: {
      status: after.status,
      residenceCountry: country,
      declaredOn: today,
      ...(kind === 'address' ? { change: kind } : {}),
    },
  })
  // The items the change asks, once each while one of its own is open.
  const present = await tx
    .select({ kind: t.requirement.kind })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, file.id),
        eq(t.requirement.ruleCode, CHANGE_RULE),
        inArray(t.requirement.status, [...OPEN]),
      ),
    )
  // Asked of the holder in person, whose code sends the update; else of whoever fills it.
  const [own] = await tx
    .select({ id: t.appUser.id })
    .from(t.holder)
    .innerJoin(t.appUser, eq(t.appUser.personId, t.holder.personId))
    .where(eq(t.holder.id, file.holderId))
    .limit(1)
  const investor =
    own?.id ??
    (await clientUsers(tx, await holderPlace(tx, file.holderId), ['preparer', 'signatory']))[0]
  for (const item of CHANGE_ITEMS[kind]) {
    if (present.some((p) => p.kind === item)) continue
    const [added] = await tx
      .insert(t.requirement)
      .values({
        investorFileId: file.id,
        kind: item,
        ruleCode: CHANGE_RULE,
        addresseeUserId: investor ?? null,
        addresseeRole: 'investor',
        createdAt: w.now,
      })
      .returning({ id: t.requirement.id })
    await record(tx, w, {
      subjectType: 'requirement',
      subjectId: added?.id as string,
      holderId: file.holderId,
      action: 'requirement.added',
      after: { kind: item, rule: CHANGE_RULE },
    })
  }
  if (kind === 'country') await reopenTax(tx, w, file)
  return after
}

/** The tax block certified before the change asks its certification again (INV-44, rule 6). */
async function reopenTax(tx: Tx, w: Writer, file: Pick<InvestorFile, 'id' | 'holderId'>) {
  const [tax] = await tx
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, file.id),
        eq(t.fileBlock.kind, 'tax_residence'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  if (!tax) return
  const data = { ...(tax.data as Record<string, unknown>) }
  if (data.certificationDue === true && data.selfCertification !== true) return
  delete data.selfCertification
  data.certificationDue = true
  await tx.update(t.fileBlock).set({ supersededAt: w.now }).where(eq(t.fileBlock.id, tax.id))
  const [block] = await tx
    .insert(t.fileBlock)
    .values({
      investorFileId: file.id,
      kind: 'tax_residence',
      version: tax.version + 1,
      data,
      validUntil: tax.validUntil,
      status: tax.status,
      source: tax.source,
      enteredBy: tax.enteredBy,
      // The data the holder confirmed stays confirmed: only the certification is asked again.
      confirmedByHolderAt: tax.confirmedByHolderAt,
      createdAt: w.now,
    })
    .returning({ version: t.fileBlock.version })
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId: file.holderId,
    action: 'file.certification_asked',
    after: { kind: 'tax_residence', version: block?.version },
  })
}

export type OpenUpdate = {
  /** When the update opened: the file left its approval, at the review date or a declaration. */
  since: Date
  /** The change the holder declared in it, if one. */
  change: {
    /** Another country (its self-certification asked), or another address in the same one. */
    kind: ChangeKind
    residenceCountry: string
    previousCountry: string | null
    declaredOn: string
  } | null
  /** The block the holder opened it to change from INV-101 (`open_update`), else null. */
  edit: string | null
}

/**
 * The update the file is in (`update_due` or `restricted`), read from its lines: when it left
 * its approval, and the latest change declared since. Null on any other status.
 */
export async function openUpdate(
  db: Pick<Database, 'select'> | Tx,
  file: Pick<InvestorFile, 'id' | 'status'>,
): Promise<OpenUpdate | null> {
  if (file.status !== 'update_due' && file.status !== 'restricted') return null
  const read = await updateLines(db, file.id)
  return read && { since: read.since, change: read.change, edit: read.edit }
}

/**
 * The update the holder sent (D1 v228 `MiseAJourEnvoyee`, `AccueilRevue`): on a file in review
 * after it, when it opened, its change and the day she sent it with her code. Null otherwise.
 */
export async function sentUpdate(
  db: Pick<Database, 'select'> | Tx,
  file: Pick<InvestorFile, 'id' | 'status'>,
  /** Staff's BO-41 also reads it while an item it asked is awaited (`info_requested`). */
  statuses: readonly InvestorFile['status'][] = ['submitted', 'in_review'],
): Promise<(OpenUpdate & { sentAt: Date }) | null> {
  if (!statuses.includes(file.status)) return null
  const read = await updateLines(db, file.id)
  if (!read?.sentAt) return null
  // An update approved since is closed: a later review of the file is not it.
  const [approval] = await db
    .select({ at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, file.id),
        sql`${t.timelineEvent.after}->>'status' = 'approved'`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  if (approval && approval.at.getTime() >= read.sentAt.getTime()) return null
  return { since: read.since, change: read.change, edit: read.edit, sentAt: read.sentAt }
}

async function updateLines(db: Pick<Database, 'select'> | Tx, fileId: string) {
  const lines = await db
    .select({
      action: t.timelineEvent.action,
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        inArray(t.timelineEvent.action, [
          'file.update_due',
          'file.change_declared',
          'file.confirmed_by_holder',
        ]),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  const opened = lines.find(
    (l) => l.action !== 'file.confirmed_by_holder' && l.before?.status === 'approved',
  )
  if (!opened) return null
  const since = (l: { at: Date }) => l.at.getTime() >= opened.at.getTime()
  const declared = lines.find((l) => l.action === 'file.change_declared' && since(l))
  const sent = lines.find((l) => l.action === 'file.confirmed_by_holder' && since(l))
  const residenceCountry = declared?.after?.residenceCountry
  const declaredOn = declared?.after?.declaredOn
  const change: OpenUpdate['change'] =
    typeof residenceCountry === 'string' && typeof declaredOn === 'string'
      ? {
          kind: declared?.after?.change === 'address' ? 'address' : 'country',
          residenceCountry,
          previousCountry:
            typeof declared?.before?.residenceCountry === 'string'
              ? declared.before.residenceCountry
              : null,
          declaredOn,
        }
      : null
  const edit = opened.after?.edit
  return {
    since: opened.at,
    change,
    edit: typeof edit === 'string' ? edit : null,
    sentAt: sent?.at ?? null,
  }
}

/**
 * The update the last approval closed (D1 (suite) v70 6 c, « Mise à jour validée »): on an approved
 * file whose latest update was sent before it was approved, when it opened. Null otherwise.
 */
export async function approvedUpdate(
  db: Pick<Database, 'select'> | Tx,
  file: Pick<InvestorFile, 'id' | 'status' | 'approvedAt'>,
): Promise<{ since: Date; sentAt: Date } | null> {
  if (file.status !== 'approved' || !file.approvedAt) return null
  const read = await updateLines(db, file.id)
  if (!read?.sentAt || read.sentAt.getTime() > file.approvedAt.getTime()) return null
  return { since: read.since, sentAt: read.sentAt }
}

/**
 * What a declared change still asks of the holder before the update is sent, as a refusal's
 * fields: the proof of address and the self-certification owed. Null when nothing.
 */
export async function changeOwed(tx: Tx, fileId: string): Promise<Record<string, string> | null> {
  const owed = await tx
    .select({ kind: t.requirement.kind })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, fileId),
        eq(t.requirement.ruleCode, CHANGE_RULE),
        inArray(t.requirement.status, [...OWED]),
      ),
    )
  if (owed.length === 0) return null
  return Object.fromEntries(owed.map((o) => [`requirement.${o.kind}`, 'required']))
}

/**
 * The holder certifies the tax block anew for the declared country (INV-106, « Je certifie ces
 * informations »): the change's self-certification is received, for compliance to accept. Only
 * from the holder in person, a save that gives the certification (a block saved without it is
 * not certified), and residences that name the declared country; while the item is owed, so a
 * certification for another country, given first by another account, or refused by compliance,
 * is answered by the holder's next certified save. No other door answers it: an upload
 * against the item is refused (`documents/service.ts`).
 */
export async function selfCertified(
  tx: Tx,
  w: Writer,
  file: Pick<InvestorFile, 'id' | 'holderId' | 'status'>,
  data: Record<string, unknown>,
): Promise<void> {
  if (data.selfCertification !== true || data.certificationDue === true) return
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return
  if (!(await holderInPerson(tx, file.id, w.rights.userId))) return
  const country = (await openUpdate(tx, file))?.change?.residenceCountry
  const residences = Array.isArray(data.residences) ? (data.residences as unknown[]) : []
  if (!country || !residences.some((r) => (r as { country?: unknown })?.country === country)) {
    return
  }
  const [item] = await tx
    .update(t.requirement)
    .set({ status: 'received', updatedAt: w.now })
    .where(
      and(
        eq(t.requirement.investorFileId, file.id),
        eq(t.requirement.ruleCode, CHANGE_RULE),
        eq(t.requirement.kind, SELF_CERTIFICATION),
        inArray(t.requirement.status, [...OWED]),
      ),
    )
    .returning({ id: t.requirement.id })
  if (!item) return
  await record(tx, w, {
    subjectType: 'requirement',
    subjectId: item.id,
    holderId: file.holderId,
    action: 'requirement.received',
    after: { kind: SELF_CERTIFICATION },
  })
  await openTask(tx, w, {
    kind: 'requirement_received',
    role: 'compliance',
    investorFileId: file.id,
  })
}

/** Whether the user is the file's holder in person (a person holder's own account). */
export async function holderInPerson(
  db: Pick<Database, 'select'> | Tx,
  fileId: string,
  userId: string,
): Promise<boolean> {
  const [own] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
    .innerJoin(t.appUser, eq(t.appUser.personId, t.holder.personId))
    .where(and(eq(t.investorFile.id, fileId), eq(t.appUser.id, userId)))
  return Boolean(own)
}

/** When the file was last approved before a date: its latest line that set it `approved`. */
export async function approvalBefore(
  db: Pick<Database, 'select'> | Tx,
  fileId: string,
  at: Date,
): Promise<Date | null> {
  const [line] = await db
    .select({ at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        sql`${t.timelineEvent.after}->>'status' = 'approved'`,
        ne(t.timelineEvent.action, UPDATE_CANCELLED),
        lte(t.timelineEvent.occurredAt, at),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.seq))
    .limit(1)
  return line?.at ?? null
}
