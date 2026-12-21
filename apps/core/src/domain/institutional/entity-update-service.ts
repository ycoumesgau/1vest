import { and, desc, eq, gt, gte, inArray, isNull, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { digest, newCode, seal } from '../auth/secrets'
import { personaOf } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../files/fields'
import { askedOutside, DEMO_PROVIDER, type ScreeningProvider } from '../files/screening'
import { type InvestorFile, lock, submitLocked } from '../files/service'
import { ACCOUNT_TASK, openUpdate } from '../files/update'
import {
  atomically,
  forbidden,
  gateClosed,
  notFound,
  type Outcome,
  ok,
  tooMany,
  wrongStatus,
} from '../outcome'
import {
  CODE_VALID_MINUTES,
  CODES_PER_ORDER_PER_HOUR,
  type Confirmation,
  checkConfirmation,
  consumeConfirmation,
  maskAddress,
  spendCodes,
} from '../signing/service'
import { closeTasks, record, type Tx, type Writer } from '../write'
import { currentFile, sectionOf } from './entity-file'
import { ownershipPending } from './entity-ownership-view'
import { entityPersons, peoplePending, personsOnFile } from './entity-persons'
import {
  ACTION_CARD,
  BLOCK_CARD,
  CARD_CONFIRMED,
  CARDS,
  type Card,
  type CardState,
  cardState,
  PIECE_RENEWED,
  sendable,
  UPDATE_ACT,
  UPDATE_SENT,
  updateOpen,
} from './entity-update'
import {
  changesOf,
  EDIT_CANCELLED,
  EDIT_SAVED,
  EDIT_STARTED,
  type Edit,
  type EditChange,
  editsOf,
  reacceptItems,
  reopenItems,
  restoreSnapshot,
  type Snapshot,
  snapshotOf,
} from './entity-update-edit'
import { COMPANY_REVIEW_GATE, firmCompanySent } from './firm-company'
import { fundsPending } from './funds-pending'
import { identityPending } from './identity-pending'
import { controllingOf, taxPending } from './tax-pending'

/**
 * INV-71 « Mettre à jour » (D1 v249 `EntitesMiseAJour`, D1 (suite) v52 12 a-c), by the entity
 * (`/v1/investor/holders/{id}/entity-file/update`), outside any order (#1176): a member of the
 * group who reads the entity (`holder.read`) reads the cards; one who may fill its file
 * (`file.fill`) opens the update, confirms a card, asks the code and sends. An outside adviser,
 * whose right is one order's, reads nothing here (404), as anyone outside the group. Never on
 * behalf: the team's own act, as a person's update is hers.
 */

/** An item the card still owes: an item asked, expired or refused, or a person's expired piece. */
export type OwedItem =
  | { kind: 'item'; id: string; itemKind: string; status: string; expiresOn: string | null }
  | { kind: 'person_id_document'; personId: string; name: string; expiresOn: string }

type EntityAddress = { line1?: string; postalCode?: string; city?: string; country?: string }

/** What a card shows of the file (the frame's lines), read from its current blocks. */
export type CardSummary =
  | {
      card: 'identity'
      legalName: string | null
      address: EntityAddress | null
      purpose: string | null
    }
  | { card: 'ownership'; owners: { name: string; shareBp: number | null; basis: string }[] | null }
  | { card: 'people'; persons: number }
  | { card: 'tax'; country: string | null; crs: string | null; fatca: string | null }
  | { card: 'funds_and_account'; iban: string | null }

/** A piece filed since the update opened, which confirms its card (v52 12 a). */
export type RenewedPiece = {
  at: Date
  byYou: boolean
  what: { kind: 'item'; itemKind: string } | { kind: 'person_piece'; name: string }
}

export type UpdateCard = {
  key: Card
  state: CardState
  /** When it was confirmed or last changed; null for a card to confirm. */
  at: Date | null
  /** Confirmed or changed by the reader (« par vous »). */
  byYou: boolean
  owed: OwedItem[]
  /** The pieces filed since the update opened, newest first. */
  renewed: RenewedPiece[]
  /**
   * The card's section opened from the update and not yet saved or cancelled ((suite) v61 4):
   * when, by whom, and what changed in it since (none: « Aucun changement pour le moment »).
   */
  edit: { startedAt: Date; byYou: boolean; changes: EditChange[] } | null
  summary: CardSummary
}

export type EntityUpdate = {
  holderId: string
  fileId: string
  name: string
  status: InvestorFile['status']
  openedAt: Date
  /** The reader may confirm, change and send (`file.fill`); a viewer reads the cards. */
  mayAct: boolean
  cards: UpdateCard[]
  canSend: boolean
}

type Reached = { holderId: string; file: InvestorFile; name: string }

/** The entity, its current file and the reader's reach, or a refusal (404 as a missing one). */
async function reachHolder(
  db: Database | Tx,
  rights: Rights,
  holderId: string,
): Promise<Outcome<Reached>> {
  if (rights.audience !== 'investor') return notFound()
  if (!/^[0-9a-f-]{36}$/i.test(holderId)) return notFound()
  const read = await authorize(db, rights, 'holder.read', { kind: 'holder', id: holderId })
  if (!read.allowed) return notFound()
  const [holder] = await db
    .select({ type: t.holder.type, name: t.organisation.legalName })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, holderId))
  if (holder?.type !== 'legal_entity') return notFound()
  const file = await currentFile(db, holderId)
  if (!file) return notFound()
  return ok({ holderId, file, name: holder.name })
}

/** Whether the writer may act on the entity's file: `file.fill`, in the investor app, in person. */
async function mayFill(
  db: Database | Tx,
  w: Pick<Writer, 'rights' | 'onBehalfOfHolderId'>,
  fileId: string,
) {
  if (w.onBehalfOfHolderId) return false
  return (await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: fileId })).allowed
}

/** When the update opened: its line, else the file's last change (a seeded update has none). */
async function openedAtOf(db: Database | Tx, file: InvestorFile): Promise<Date> {
  const open = await openUpdate(db, file)
  return open?.since ?? file.updatedAt
}

/** Whether `at` falls inside one of the card's edits: open, or until it was closed. */
const within = (edits: Edit[], card: Card, at: Date) =>
  edits.some(
    (e) =>
      e.card === card &&
      at.getTime() >= e.startedAt.getTime() &&
      (!e.closedAt || at.getTime() <= e.closedAt.getTime()),
  )

/** The cards of an open update, as the reader sees them. */
async function cardsOf(
  db: Database | Tx,
  rights: Rights,
  reached: Reached,
  since: Date,
  now: Date,
): Promise<UpdateCard[]> {
  const { file, holderId } = reached
  const edits = await editsOf(db, file.id, since)
  const open = new Map(edits.filter((e) => !e.closedAt).map((e) => [e.card, e]))
  const changes = new Map<Card, EditChange[]>()
  for (const e of open.values())
    changes.set(e.card, await changesOf(db, file, e.card, e.snapshot, now))
  const inProgress = (card: Card) => (changes.get(card)?.length ?? 0) > 0
  const blocks = await db
    .select({ id: t.fileBlock.id, kind: t.fileBlock.kind, data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(and(eq(t.fileBlock.investorFileId, file.id), isNull(t.fileBlock.supersededAt)))
  // A card in progress shows its section as it stands for 1vest: as the edit found it (4 e).
  const kept = [...open.values()]
    .filter((e) => inProgress(e.card))
    .flatMap((e) => e.snapshot.blocks.flatMap((b) => (b.id ? [b.id] : [])))
  const former = kept.length
    ? await db
        .select({ id: t.fileBlock.id, kind: t.fileBlock.kind, data: t.fileBlock.data })
        .from(t.fileBlock)
        .where(inArray(t.fileBlock.id, kept))
    : []
  const data = (kind: string) => {
    const card = BLOCK_CARD[kind]
    const edit = card && inProgress(card) ? open.get(card) : undefined
    const mark = edit?.snapshot.blocks.find((b) => b.kind === kind)
    const row = mark ? former.find((b) => b.id === mark.id) : blocks.find((b) => b.kind === kind)
    return (row?.data as Record<string, unknown> | undefined) ?? {}
  }
  // The team's lines since the update opened: a staff member's entry is not the team's change.
  const lines = await db
    .select({
      action: t.timelineEvent.action,
      subjectId: t.timelineEvent.subjectId,
      after: t.timelineEvent.after,
      at: t.timelineEvent.occurredAt,
      actor: t.timelineEvent.actorUserId,
    })
    .from(t.timelineEvent)
    .innerJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.holderId, holderId),
        gte(t.timelineEvent.occurredAt, since),
        eq(t.appUser.audience, 'investor'),
        inArray(t.timelineEvent.action, [
          ...Object.keys(ACTION_CARD),
          'file.block_saved',
          CARD_CONFIRMED,
          PIECE_RENEWED,
        ]),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  type Mark = { at: Date; byYou: boolean }
  const changed = new Map<Card, Mark>()
  const confirmed = new Map<Card, Mark>()
  const mark = (to: Map<Card, Mark>, card: Card | undefined, at: Date, actor: string | null) => {
    const had = card ? to.get(card) : undefined
    if (card && (!had || had.at < at)) to.set(card, { at, byYou: actor === rights.userId })
  }
  const renewed = new Map<Card, RenewedPiece[]>(CARDS.map((c) => [c, []]))
  const personIds = lines.flatMap((l) =>
    l.action === PIECE_RENEWED &&
    typeof (l.after as { personId?: unknown } | null)?.personId === 'string'
      ? [(l.after as { personId: string }).personId]
      : [],
  )
  const named = personIds.length
    ? await db
        .select({ id: t.person.id, first: t.person.firstNames, last: t.person.lastName })
        .from(t.person)
        .where(inArray(t.person.id, personIds))
    : []
  for (const l of lines) {
    const after = (l.after ?? {}) as Record<string, unknown>
    const card =
      l.action === PIECE_RENEWED
        ? 'people'
        : l.action === CARD_CONFIRMED
          ? (after.section as Card)
          : l.action === 'file.block_saved'
            ? BLOCK_CARD[String(after.kind)]
            : ACTION_CARD[l.action]
    // A line inside an edit is the edit's: saved, it changed the card when saved; cancelled, it
    // was undone; open, the card is in progress.
    if (card && l.action !== CARD_CONFIRMED && within(edits, card, l.at)) continue
    if (l.action === PIECE_RENEWED) {
      const who = named.find((p) => p.id === after.personId)
      if (l.subjectId === file.id && who)
        renewed.get('people')?.push({
          at: l.at,
          byYou: l.actor === rights.userId,
          what: { kind: 'person_piece', name: `${who.first} ${who.last}`.trim() },
        })
    } else if (l.action === CARD_CONFIRMED) {
      if (l.subjectId === file.id) mark(confirmed, after.section as Card, l.at, l.actor)
    } else if (l.action === 'file.block_saved') {
      if (l.subjectId === file.id) mark(changed, BLOCK_CARD[String(after.kind)], l.at, l.actor)
    } else mark(changed, ACTION_CARD[l.action], l.at, l.actor)
  }
  // « Enregistrer » changes the card when it saves (« Modifié par vous le … », 4 d), newest first.
  for (const e of [...edits].reverse())
    if (e.outcome === 'saved' && e.closedAt) mark(changed, e.card, e.closedAt, e.closedBy)
  const items = await db
    .select({
      id: t.requirement.id,
      kind: t.requirement.kind,
      status: t.requirement.status,
      expiresOn: t.requirement.expiresOn,
    })
    .from(t.requirement)
    .where(eq(t.requirement.investorFileId, file.id))
  // An item's piece the team filed since the update opened renews its card (« Fournir »); one a
  // rule carried over, or the back office filed, is not the team's.
  const filed = await db
    .select({
      kind: t.requirement.kind,
      at: t.document.createdAt,
      by: t.document.uploadedBy,
    })
    .from(t.requirement)
    .innerJoin(t.document, eq(t.document.id, t.requirement.documentId))
    .innerJoin(t.appUser, eq(t.appUser.id, t.document.uploadedBy))
    .where(
      and(
        eq(t.requirement.investorFileId, file.id),
        inArray(t.requirement.status, ['received', 'in_review', 'accepted']),
        gte(t.document.createdAt, since),
        eq(t.appUser.audience, 'investor'),
      ),
    )
    .orderBy(desc(t.document.createdAt))
  for (const f of filed)
    renewed.get(sectionOf(f.kind) as Card)?.push({
      at: f.at,
      byYou: f.by === rights.userId,
      what: { kind: 'item', itemKind: f.kind },
    })
  const owed = new Map<Card, OwedItem[]>(CARDS.map((c) => [c, []]))
  for (const r of items) {
    if (!['requested', 'expired', 'rejected'].includes(r.status)) continue
    owed.get(sectionOf(r.kind) as Card)?.push({
      kind: 'item',
      id: r.id,
      itemKind: r.kind,
      status: r.status,
      expiresOn: r.expiresOn,
    })
  }
  // A person's identity piece past its end « s'ouvre de lui-même » (v249, « Personnes »).
  const today = parisDay(now)
  const { persons } = await entityPersons(db, holderId, now)
  const onFile = await personsOnFile(
    db,
    file.id,
    persons.map((p) => p.personId),
  )
  for (const p of onFile.values()) {
    const end = p.idDocument?.expiresOn
    if (end && end < today)
      owed.get('people')?.push({
        kind: 'person_id_document',
        personId: p.id,
        name: `${p.firstNames} ${p.lastName}`.trim(),
        expiresOn: end,
      })
  }
  const identity = data('identity')
  const tax = data('tax_residence')
  const [org] = await db
    .select({ address: t.organisation.address })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, holderId))
  const controlling = await controllingOf(db, holderId, file.id, now)
  const text = (v: unknown) => (typeof v === 'string' && v ? v : null)
  const summaryOf = (card: Card): CardSummary => {
    switch (card) {
      case 'identity':
        return {
          card,
          legalName: text(identity.legalName) ?? reached.name,
          address: (org?.address as EntityAddress | null | undefined) ?? null,
          purpose: text((identity.answers as Record<string, unknown> | undefined)?.purpose),
        }
      case 'ownership':
        return {
          card,
          owners:
            controlling.state === 'list'
              ? controlling.persons.map((p) => ({
                  name: p.name,
                  shareBp: p.shareBp,
                  basis: p.basis,
                }))
              : null,
        }
      case 'people':
        return { card, persons: persons.length }
      case 'tax':
        return { card, country: text(tax.country), crs: text(tax.crs), fatca: text(tax.fatca) }
      case 'funds_and_account':
        return { card, iban: text(data('bank_details').iban) }
    }
  }
  return CARDS.map((key) => {
    const own = owed.get(key) ?? []
    const change = changed.get(key)
    const confirm = confirmed.get(key)
    const pieces = (renewed.get(key) ?? []).sort((a, b) => b.at.getTime() - a.at.getTime())
    const edit = open.get(key)
    const state = cardState({
      confirmed: !!confirm,
      changed: !!change,
      renewed: pieces.length > 0,
      owed: own.length,
      inProgress: inProgress(key),
    })
    const shown =
      state === 'in_progress' && edit
        ? { at: edit.startedAt, byYou: edit.startedBy === rights.userId }
        : state === 'changed'
          ? change
          : state === 'confirmed'
            ? (confirm ?? pieces[0])
            : undefined
    return {
      key,
      state,
      at: shown?.at ?? null,
      byYou: shown?.byYou ?? false,
      owed: own,
      renewed: state === 'to_confirm' || state === 'in_progress' ? [] : pieces,
      edit: edit
        ? {
            startedAt: edit.startedAt,
            byYou: edit.startedBy === rights.userId,
            changes: changes.get(key) ?? [],
          }
        : null,
      summary: summaryOf(key),
    }
  })
}

/**
 * `GET /v1/investor/holders/{id}/entity-file/update`: the cards of the open update. 409
 * `wrong_status` on a file whose update is not open (approved: « Mettre à jour » opens it first).
 */
export async function getEntityUpdate(
  db: Database,
  rights: Rights,
  holderId: string,
  now = new Date(),
): Promise<Outcome<EntityUpdate>> {
  const reached = await reachHolder(db, rights, holderId)
  if (!reached.ok) return reached
  const { file, name } = reached.value
  if (!updateOpen(file)) return wrongStatus(file.status)
  const openedAt = await openedAtOf(db, file)
  const cards = await cardsOf(db, rights, reached.value, openedAt, now)
  const mayAct = await mayFill(db, { rights, onBehalfOfHolderId: null }, file.id)
  return ok({
    holderId,
    fileId: file.id,
    name,
    status: file.status,
    openedAt,
    mayAct,
    cards,
    canSend: sendable(cards.map((c) => c.state)),
  })
}

/** The writer may act on the entity's file, or the refusal: 404 outside its reach, else 403. */
async function actor(db: Database, w: Writer, holderId: string): Promise<Outcome<Reached>> {
  const reached = await reachHolder(db, w.rights, holderId)
  if (!reached.ok) return reached
  if (!(await mayFill(db, w, reached.value.file.id))) return forbidden()
  // A firm's company's update is its adviser's to prepare and its representative's to confirm in
  // its review (#1247, D1 suite v64 5), not INV-71's cards.
  if (w.rights.audience === 'investor' && (await firmCompanySent(db, holderId)))
    return gateClosed(COMPANY_REVIEW_GATE)
  return reached
}

/**
 * `POST /v1/investor/holders/{id}/entity-file/update` « Mettre à jour » (D1 v52 11 a, e): the
 * team opens the update of the entity's approved file (`approved` → `update_due`), as a person
 * opens hers (`files/reviews.ts`); an update already open is answered as it is.
 */
export async function openEntityUpdate(
  db: Database,
  w: Writer,
  holderId: string,
): Promise<Outcome<EntityUpdate>> {
  const reached = await actor(db, w, holderId)
  if (!reached.ok) return reached
  const opened = await atomically(db, async (tx) => {
    const file = await lock(tx, reached.value.file.id)
    if (file.isCurrent !== 'yes') return wrongStatus(file.status)
    if (updateOpen(file)) return ok(null)
    if (file.status !== 'approved') return wrongStatus(file.status)
    await tx
      .update(t.investorFile)
      .set({ status: 'update_due', escalationState: 'none' })
      .where(eq(t.investorFile.id, file.id))
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: 'file.update_due',
      before: { status: file.status, escalation: file.escalationState },
      after: { status: 'update_due', escalation: 'none', by: 'team' },
    })
    // An account awaiting the middle office is reviewed with the update, as at a review date.
    await closeTasks(tx, w, { investorFileId: file.id, kind: ACCOUNT_TASK })
    return ok(null)
  })
  if (!opened.ok) return opened
  return getEntityUpdate(db, w.rights, holderId, w.now)
}

/**
 * `POST …/update/sections/{key}/confirm` « C'est toujours exact »: the card is confirmed as it is.
 * 409 `gate: items_missing` while its section owes an item (an expired piece is provided, not
 * confirmed); a card already confirmed or changed is answered as it is.
 */
export async function confirmEntityCard(
  db: Database,
  w: Writer,
  holderId: string,
  key: string,
): Promise<Outcome<EntityUpdate>> {
  const card = CARDS.find((c) => c === key)
  if (!card) return notFound()
  const reached = await actor(db, w, holderId)
  if (!reached.ok) return reached
  const done = await atomically(db, async (tx) => {
    const file = await lock(tx, reached.value.file.id)
    if (file.isCurrent !== 'yes' || !updateOpen(file)) return wrongStatus(file.status)
    const since = await openedAtOf(tx, file)
    const cards = await cardsOf(tx, w.rights, { ...reached.value, file }, since, w.now)
    const now = cards.find((c) => c.key === card)
    if (!now) return notFound()
    if (now.owed.length > 0) return gateClosed('items_missing')
    // A change begun is saved or cancelled first (« Modification en cours », (suite) v61 4 e).
    if (now.state === 'in_progress') return gateClosed('in_progress')
    if (now.state === 'confirmed' || now.state === 'changed') return ok(null)
    // A change opened that changed nothing goes: the section is as 1vest last read it.
    const edit = await openEdit(tx, file, card)
    if (edit) await closeCancelled(tx, w, file, card, edit)
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: CARD_CONFIRMED,
      after: { section: card },
    })
    return ok(null)
  })
  if (!done.ok) return done
  return getEntityUpdate(db, w.rights, holderId, w.now)
}

/** The open edit of a card in the file's update now open, locked for the write. */
async function openEdit(tx: Tx, file: InvestorFile, card: Card) {
  const since = await openedAtOf(tx, file)
  const [row] = await tx
    .select()
    .from(t.entityUpdateEdit)
    .where(
      and(
        eq(t.entityUpdateEdit.investorFileId, file.id),
        eq(t.entityUpdateEdit.card, card),
        isNull(t.entityUpdateEdit.closedAt),
        gte(t.entityUpdateEdit.startedAt, since),
      ),
    )
    .for('update')
  return row ?? null
}

/**
 * Closes a card's open change as cancelled, its section put back: « Annuler la modification »,
 * and a change that changed nothing when its card is confirmed or the update leaves.
 */
async function closeCancelled(
  tx: Tx,
  w: Writer,
  file: InvestorFile,
  card: Card,
  edit: typeof t.entityUpdateEdit.$inferSelect,
) {
  await restoreSnapshot(tx, w, file, card, edit.snapshot as unknown as Snapshot, edit.startedAt)
  await tx
    .update(t.entityUpdateEdit)
    .set({ closedAt: w.now, closedBy: w.rights.userId, outcome: 'cancelled' })
    .where(eq(t.entityUpdateEdit.id, edit.id))
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId: file.holderId,
    action: EDIT_CANCELLED,
    after: { section: card },
  })
}

/** The card named by the route, or null. */
const cardOf = (key: string): Card | null => CARDS.find((c) => c === key) ?? null

/**
 * `POST …/update/sections/{key}/start` « Modifier », « Fournir » or « Reprendre » ((suite) v61
 * 4): opens the change of a card, its section kept as it stands for « Annuler la modification »
 * (`entity-update-edit.ts`); a change already open is answered as it is (« Reprendre »). Its line
 * names the card. Then the section is written as anywhere else.
 */
export async function startEntityEdit(
  db: Database,
  w: Writer,
  holderId: string,
  key: string,
): Promise<Outcome<EntityUpdate>> {
  const card = cardOf(key)
  if (!card) return notFound()
  const reached = await actor(db, w, holderId)
  if (!reached.ok) return reached
  const done = await atomically(db, async (tx) => {
    const file = await lock(tx, reached.value.file.id)
    if (file.isCurrent !== 'yes' || !updateOpen(file)) return wrongStatus(file.status)
    if (await openEdit(tx, file, card)) return ok(null)
    // A change left open by an update that ended another way (the file confirmed unchanged, or
    // filed by the back office) closes: this update starts its own.
    await tx
      .update(t.entityUpdateEdit)
      .set({ closedAt: w.now, closedBy: w.rights.userId, outcome: 'cancelled' })
      .where(
        and(
          eq(t.entityUpdateEdit.investorFileId, file.id),
          eq(t.entityUpdateEdit.card, card),
          isNull(t.entityUpdateEdit.closedAt),
        ),
      )
    const snapshot = await snapshotOf(tx, file, card, w.now)
    await tx.insert(t.entityUpdateEdit).values({
      investorFileId: file.id,
      card,
      startedBy: w.rights.userId,
      startedAt: w.now,
      snapshot: snapshot as unknown as Record<string, unknown>,
    })
    await reopenItems(tx, w, file, card)
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: EDIT_STARTED,
      after: { section: card },
    })
    return ok(null)
  })
  if (!done.ok) return done
  return getEntityUpdate(db, w.rights, holderId, w.now)
}

/**
 * Whether the card's section still owes an answer or an item, as its own bar says (« Encore 1
 * réponse : … », (suite) v61 4 c): the item asked, refused or expired, or the answers its pending
 * read names owed.
 */
async function sectionOwes(tx: Tx, file: InvestorFile, card: Card, now: Date) {
  const items = await tx
    .select({ kind: t.requirement.kind, status: t.requirement.status })
    .from(t.requirement)
    .where(eq(t.requirement.investorFileId, file.id))
  if (
    items.some(
      (r) => sectionOf(r.kind) === card && ['requested', 'expired', 'rejected'].includes(r.status),
    )
  )
    return true
  switch (card) {
    case 'identity':
      return (await identityPending(tx, file)).owed
    case 'people':
      return peoplePending(tx, file, now)
    case 'ownership':
      return (await ownershipPending(tx, file, now)).owed
    case 'tax':
      return (await taxPending(tx, file, now)).owed
    case 'funds_and_account':
      return (await fundsPending(tx, file, null, now)).owed
  }
}

/**
 * `POST …/update/sections/{key}/save` « Enregistrer » ((suite) v61 4 a, d): the change ends and the
 * card is « Modifié » (it leaves with the update). 409 `gate: no_change` without one open,
 * `nothing_changed` while the section is as it was (4 b), `answers_missing` while it owes an
 * answer or an item (4 c).
 */
export async function saveEntityEdit(
  db: Database,
  w: Writer,
  holderId: string,
  key: string,
): Promise<Outcome<EntityUpdate>> {
  const card = cardOf(key)
  if (!card) return notFound()
  const reached = await actor(db, w, holderId)
  if (!reached.ok) return reached
  const done = await atomically(db, async (tx) => {
    const file = await lock(tx, reached.value.file.id)
    if (file.isCurrent !== 'yes' || !updateOpen(file)) return wrongStatus(file.status)
    const edit = await openEdit(tx, file, card)
    if (!edit) return gateClosed('no_change')
    const snapshot = edit.snapshot as unknown as Snapshot
    const changes = await changesOf(tx, file, card, snapshot, w.now)
    if (changes.length === 0) return gateClosed('nothing_changed')
    if (await sectionOwes(tx, file, card, w.now)) return gateClosed('answers_missing')
    await reacceptItems(tx, w, file, card, snapshot, changes)
    await tx
      .update(t.entityUpdateEdit)
      .set({ closedAt: w.now, closedBy: w.rights.userId, outcome: 'saved' })
      .where(eq(t.entityUpdateEdit.id, edit.id))
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: EDIT_SAVED,
      after: { section: card, changes: changes.length },
    })
    return ok(null)
  })
  if (!done.ok) return done
  return getEntityUpdate(db, w.rights, holderId, w.now)
}

/**
 * `POST …/update/sections/{key}/cancel` « Annuler la modification » ((suite) v61 4 f): the section
 * goes back as the change found it, and the card to what it was (« À confirmer », confirmed or
 * « Modifié » by an earlier save). 409 `gate: no_change` without one open.
 */
export async function cancelEntityEdit(
  db: Database,
  w: Writer,
  holderId: string,
  key: string,
): Promise<Outcome<EntityUpdate>> {
  const card = cardOf(key)
  if (!card) return notFound()
  const reached = await actor(db, w, holderId)
  if (!reached.ok) return reached
  const done = await atomically(db, async (tx) => {
    const file = await lock(tx, reached.value.file.id)
    if (file.isCurrent !== 'yes' || !updateOpen(file)) return wrongStatus(file.status)
    const edit = await openEdit(tx, file, card)
    if (!edit) return gateClosed('no_change')
    await closeCancelled(tx, w, file, card, edit)
    return ok(null)
  })
  if (!done.ok) return done
  return getEntityUpdate(db, w.rights, holderId, w.now)
}

/** The update can go: open, every card confirmed or changed. */
async function sendRefusal(tx: Tx, w: Writer, reached: Reached, file: InvestorFile) {
  if (!updateOpen(file)) return wrongStatus(file.status)
  const since = await openedAtOf(tx, file)
  const cards = await cardsOf(tx, w.rights, { ...reached, file }, since, w.now)
  return sendable(cards.map((c) => c.state)) ? null : gateClosed('cards_to_confirm')
}

/**
 * `POST …/update/code` (v52 12 a'): the code that signs the update's sending, by e-mail to the
 * sender, ten minutes, three attempts, as a person's file (`files/confirmation.ts`, purpose
 * `file`, sealed for `entity_update`). Never sent while a card is left to confirm. Answers the
 * masked address and the end of validity; the code leaves only sealed in the outbox.
 */
export async function requestEntityUpdateCode(
  db: Database,
  w: Writer,
  holderId: string,
  secret: string,
): Promise<Outcome<{ to: string; expiresAt: Date; code: string }>> {
  const reached = await actor(db, w, holderId)
  if (!reached.ok) return reached
  return atomically(db, async (tx) => {
    const file = await lock(tx, reached.value.file.id)
    const refused = await sendRefusal(tx, w, reached.value, file)
    if (refused) return refused
    const [asked] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.signatureCode)
      .where(
        and(
          eq(t.signatureCode.investorFileId, file.id),
          eq(t.signatureCode.userId, w.rights.userId),
          gt(t.signatureCode.createdAt, new Date(w.now.getTime() - 3_600_000)),
        ),
      )
    if ((asked?.n ?? 0) >= CODES_PER_ORDER_PER_HOUR) return tooMany()
    const [user] = await tx
      .select({ email: t.appUser.email, locale: t.appUser.locale })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    if (!user) return notFound()
    const id = crypto.randomUUID()
    const code = newCode()
    const expiresAt = new Date(w.now.getTime() + CODE_VALID_MINUTES * 60_000)
    await spendCodes(tx, w.now, { investorFileId: file.id }, 'file', w.rights.userId)
    await tx.insert(t.signatureCode).values({
      id,
      investorFileId: file.id,
      userId: w.rights.userId,
      purpose: 'file',
      codeHash: digest(secret, 'code', `${UPDATE_ACT}:${id}:${code}`),
      expiresAt,
      createdAt: w.now,
    })
    // Its own words (« signer l'envoi d'une mise à jour »), naming neither the entity nor its file.
    await tx.insert(t.outboxMessage).values({
      channel: 'email',
      recipientUserId: w.rights.userId,
      recipientAddress: user.email,
      template: 'signature-code',
      persona: personaOf(user.email),
      sendingApp: 'investor',
      params: {
        locale: user.locale,
        requestedAt: w.now.toISOString(),
        validMinutes: String(CODE_VALID_MINUTES),
        mode: 'entity_update',
        sealed: seal(secret, { code }),
      },
      createdAt: w.now,
    })
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: 'file.confirmation_code_sent',
      after: { expiresAt: expiresAt.toISOString(), act: UPDATE_ACT },
      staffOnly: true,
    })
    return ok({ to: maskAddress(user.email), expiresAt, code })
  })
}

/**
 * `POST …/update/send` « Envoyer à 1vest » `{ code }` (v52 12 b, c): checks the code (a wrong
 * one counts an attempt, kept), then uses it and sends the update in one transaction
 * (`update_due`/`restricted` → `in_review`, `submitLocked`, which screens and opens compliance's
 * review), with its own line (`entity_update.sent`, by its sender), which the team's review of
 * access follows (BO-34 rule 4). Answers the file's new status and the day.
 */
export async function sendEntityUpdate(
  db: Database,
  w: Writer,
  holderId: string,
  how: Confirmation,
  secret: string,
  provider: ScreeningProvider = DEMO_PROVIDER,
): Promise<Outcome<{ status: InvestorFile['status']; sentAt: Date }>> {
  const reached = await actor(db, w, holderId)
  if (!reached.ok) return reached
  const fileId = reached.value.file.id
  // The e-mail code only, as the frame draws it (v52 12 a').
  if (how.method === 'face_id') return gateClosed('email_code_only')
  // Refused before the code is checked: a wrong code spends no attempt on a send that cannot go.
  const ready = await atomically(db, async (tx) =>
    ok(await sendRefusal(tx, w, reached.value, await lock(tx, fileId))),
  )
  if (!ready.ok) return ready
  if (ready.value) return ready.value
  const checked = await checkConfirmation(
    db,
    w,
    { investorFileId: fileId },
    'file',
    how,
    secret,
    UPDATE_ACT,
  )
  if (!checked.ok) return checked
  return askedOutside(provider, (asked) =>
    atomically(db, async (tx) => {
      const file = await lock(tx, fileId)
      const refused = await sendRefusal(tx, w, reached.value, file)
      if (refused) return refused
      // A change opened that changed nothing does not outlive the update (every card is
      // confirmed or saved here, so none is in progress).
      for (const card of CARDS) {
        const edit = await openEdit(tx, file, card)
        if (edit) await closeCancelled(tx, w, file, card, edit)
      }
      await consumeConfirmation(tx, checked.value, w.now)
      const submitted = await submitLocked(tx, w, file, asked)
      if (!submitted.ok) return submitted
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: file.id,
        holderId: file.holderId,
        action: UPDATE_SENT,
        after: { method: 'email_code' },
      })
      return ok({ status: submitted.value.status, sentAt: w.now })
    }),
  )
}
