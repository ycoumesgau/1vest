import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm'
import { authorize, holderScope, type Rights, redactFile } from '../access/authorize'
import type { Database } from '../db/client'
import type { Address } from '../db/schema'
import * as t from '../db/schema'
import { ENTITY_KINDS, type EntityKind } from '../files/requirements'
import { atomically, invalid, notFound, type Outcome, ok } from '../outcome'
import { act, askEntityItems } from '../subscriptions/service'
import { record, type Tx, type Writer } from '../write'
import { TEAM_OPEN } from './entity-update'
import { fundDecided } from './fund-decision'
import { mayAddEntity } from './vehicle-companies'

/**
 * INV-60 « Entité qui souscrit » (investor PRD 10, D1 v236 `Vehicule`): phase 1 of an
 * institutional subscription. The entities of the group the reader's grants reach, each with what
 * the register holds of it (form, number, registration day, seat, officers), its file's status,
 * and the kind of entity the file declares or the register proposes; then the choice of one,
 * with its kind, which drives the file's requirements (10.2). A company searched in the public
 * register, and a foreign entity, are added by `vehicle-companies.ts` (step 3b of #573).
 */
export type VehicleEntity = {
  holderId: string
  name: string
  legalForm: string | null
  /** `siren` when it has a SIREN's nine digits, printed « SIREN (fictif) » (rule 9). */
  registration: { number: string; siren: boolean } | null
  /** « immatriculée le 14/05/2014 »: the register's day, when the file holds it. */
  registeredOn: string | null
  address: Address | null
  /** « Hugues Montclar, président »: the officers the register names, in its order. */
  officers: { name: string; civility: string | null; role: string }[]
  /**
   * The current file, as `GroupEntity` gives it (`file.status`, #643); null for none. `sentAt`:
   * when it last went to 1vest's review (« Dossier envoyé le 24/11/2026 », D1 v271
   * `VehiculeEtats`), for a file submitted or in review; null otherwise. `rejectedAt`: when
   * compliance refused it (« La conformité de 1vest a refusé le dossier de cette entité le
   * 18/11/2026 », D1 v276), never why; null for any other status.
   */
  file: {
    status: string
    approvedAt: Date | null
    nextReviewAt: string | null
    sentAt: Date | null
    rejectedAt: Date | null
  } | null
  /**
   * A current file exists whose status the reader may not see (no `file.status`): `file` is null
   * then, and does not mean « Dossier à constituer ».
   */
  withheld: boolean
  /**
   * The kind the file declares (INV-60, confirmed by a user); null when none is. A reader of the
   * file reads it; a reader of its status alone, only once the file is validated or in review
   * (D1 v271 `VehiculeEtats`, « pour toute personne qui lit l'étape »): a draft's is its content.
   */
  kind: EntityKind | null
  /**
   * « Quel type de fonds ? » (D1 v278 `VehiculeEtats`, #790 point 5): what an investment fund
   * declared, read as the kind is; null for any other kind or unanswered.
   */
  fundType: FundType | null
  /** Compliance confirmed the AIF (`regulated_status` `aif`, BO-42 block 5): « Confirmée ». */
  fundConfirmed: boolean
  /**
   * The kind the register's data proposes (« Proposé à partir du registre : activité de
   * holding »), and what it was read from: a regulated status, a holding's activity code, or
   * nothing (an operating company by default).
   */
  proposed: { kind: EntityKind; from: 'regulated' | 'holding_activity' | null }
  /**
   * The file is open to its preparer and the reader fills it (`file.fill`): a kind chosen is
   * written to it (draft, asked, update). Never for a refused file, which is not chosen (D1
   * v276), nor for a reader of its state alone, whose kind would not be written.
   */
  open: boolean
}

export type Vehicle = {
  subscriptionId: string
  /** The entity chosen once phase 1 is done; null before. */
  chosen: string | null
  /**
   * When it was chosen, and by whom (the display name other members see): « Choix enregistré à
   * 09:52 », « Lionel Faverolle a choisi … à 09:52, juste avant vous » (D1 v271 `VehiculeEtats`).
   * Null before the choice.
   */
  chosenAt: Date | null
  chosenBy: string | null
  /** The reader chose it themself (another tab, a retry): never « juste avant vous ». */
  chosenByYou: boolean
  /** The reader may still choose: the subscription waits for its vehicle (`invited`). */
  choosing: boolean
  /**
   * The reader may add an entity to the group, « Une autre société » (#721 point 27): a grant on
   * the group itself, which reaches the entity added (`vehicle-companies.ts`, `mayAddEntity`).
   */
  adding: boolean
  entities: VehicleEntity[]
}

const SIREN = /^\d{9}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** NAF rev. 2, 64.20Z « Activités des sociétés holding ». */
const HOLDING_ACTIVITY = /^64\.?20Z?$/i

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)

/** What the register's data proposes for a kind of entity (INV-60, « proposé … confirmé »). */
export function proposedKind(
  activityCode: string | null,
  regulatedStatus: string | null,
): VehicleEntity['proposed'] {
  if (regulatedStatus) return { kind: 'regulated', from: 'regulated' }
  if (activityCode && HOLDING_ACTIVITY.test(activityCode.replace(/\s/g, ''))) {
    return { kind: 'holding', from: 'holding_activity' }
  }
  return { kind: 'operating', from: null }
}

/**
 * `GET /v1/investor/subscriptions/{id}/vehicle`: phase 1 as its reader reads it. The investor
 * audience, a session that reads the subscription; 404 otherwise and for a retail order. The
 * entities are the group's legal entities the reader's grants reach: none for a grant on one
 * subscription (PRD 10.1: « that card and its documents, and nothing else »).
 */
export async function getVehicle(
  db: Database,
  rights: Rights,
  id: string,
): Promise<Outcome<Vehicle>> {
  if (rights.audience !== 'investor') return notFound()
  const read = await authorize(db, rights, 'subscription.read', { kind: 'subscription', id })
  if (!read.allowed) return notFound()
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (sub?.channel !== 'institutional' || !sub.clientGroupId) return notFound()
  const fill = await authorize(db, rights, 'subscription.fill', { kind: 'subscription', id })
  const holders = await db
    .select({
      id: t.holder.id,
      name: t.organisation.legalName,
      legalForm: t.organisation.legalForm,
      number: t.organisation.registrationNumber,
      address: t.organisation.address,
      regulated: t.organisation.regulatedStatus,
    })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(
      and(
        eq(t.holder.clientGroupId, sub.clientGroupId),
        eq(t.holder.type, 'legal_entity'),
        holderScope(rights, 'holder.read'),
      ),
    )
    .orderBy(asc(t.organisation.legalName))
  const ids = holders.map((h) => h.id)
  const files =
    ids.length > 0
      ? await db
          .select()
          .from(t.investorFile)
          .where(and(inArray(t.investorFile.holderId, ids), eq(t.investorFile.isCurrent, 'yes')))
      : []
  // Every identity block of these files, newest first: the register's facts are read from the
  // latest block the register gave (public data, « Repris du registre public »), never from what
  // a user entered since; the kind declared from the current block, for a reader of the file.
  const identities =
    files.length > 0
      ? await db
          .select({
            fileId: t.fileBlock.investorFileId,
            data: t.fileBlock.data,
            source: t.fileBlock.source,
            current: isNull(t.fileBlock.supersededAt),
          })
          .from(t.fileBlock)
          .where(
            and(
              inArray(
                t.fileBlock.investorFileId,
                files.map((f) => f.id),
              ),
              eq(t.fileBlock.kind, 'identity'),
            ),
          )
          .orderBy(desc(t.fileBlock.version))
      : []
  const registryOf = new Map<string, Record<string, unknown>>()
  const currentOf = new Map<string, Record<string, unknown>>()
  for (const b of identities) {
    const data = (b.data as Record<string, unknown> | null) ?? {}
    if (b.source === 'registry' && !registryOf.has(b.fileId)) registryOf.set(b.fileId, data)
    if (b.current && !currentOf.has(b.fileId)) currentOf.set(b.fileId, data)
  }
  const officerIds = [
    ...new Set([...registryOf.values()].flatMap((d) => officersIn(d).map((o) => o.personId))),
  ]
  const persons =
    officerIds.length > 0
      ? await db
          .select({
            id: t.person.id,
            first: t.person.firstNames,
            last: t.person.lastName,
            civility: t.person.civility,
          })
          .from(t.person)
          .where(inArray(t.person.id, officerIds))
      : []
  const personOf = new Map(persons.map((p) => [p.id, p]))
  const entities: VehicleEntity[] = []
  for (const h of holders) {
    const f = files.find((file) => file.holderId === h.id)
    const identity = f ? (registryOf.get(f.id) ?? {}) : {}
    let file: VehicleEntity['file'] = null
    let statusShown = false
    let fills = false
    let declared: unknown = null
    let declaredFund: unknown = null
    if (f) {
      const target = { kind: 'investor_file', id: f.id } as const
      const status = await authorize(db, rights, 'file.status', target)
      // The kind the file declares is its content (`file.read`); the step shows it in line to any
      // reader of the state once 1vest validated or reviews the file (#721 point 10 b).
      if (
        (await authorize(db, rights, 'file.read', target)).allowed ||
        (status.allowed && KIND_SHOWN.includes(f.status))
      ) {
        declared = currentOf.get(f.id)?.entityKind
        declaredFund = currentOf.get(f.id)?.fundType
      }
      statusShown = status.allowed
      fills = (await authorize(db, rights, 'file.fill', target)).allowed
      if (status.allowed) {
        const shown = redactFile(rights, f)
        file = {
          status: f.status,
          approvedAt: shown.approvedAt ?? null,
          nextReviewAt: f.nextReviewAt,
          sentAt: SENT.includes(f.status) ? await sentAt(db, f.id) : null,
          rejectedAt: f.status === 'rejected' ? await rejectedAt(db, f.id) : null,
        }
      }
    }
    const number = h.number ?? text(identity.registrationNumber)
    entities.push({
      holderId: h.id,
      name: h.name,
      legalForm: h.legalForm,
      registration: number ? { number, siren: SIREN.test(number.replace(/\s/g, '')) } : null,
      registeredOn: text(identity.registeredOn),
      address: h.address ?? null,
      officers: officersIn(identity).flatMap((o) => {
        const p = personOf.get(o.personId)
        return p
          ? [{ name: `${p.first} ${p.last}`.trim(), civility: p.civility ?? null, role: o.role }]
          : []
      }),
      file,
      withheld: Boolean(f) && !statusShown,
      kind: (ENTITY_KINDS as readonly unknown[]).includes(declared)
        ? (declared as EntityKind)
        : null,
      fundType:
        declared === 'investment_fund' && (FUND_TYPES as readonly unknown[]).includes(declaredFund)
          ? (declaredFund as FundType)
          : null,
      fundConfirmed: h.regulated === 'aif',
      proposed: proposedKind(text(identity.activityCode), h.regulated),
      open: !f || (fills && TEAM_OPEN.includes(f.status)),
    })
  }
  const chosen = sub.holderId ? await choiceOf(db, sub.id) : null
  const adding = fill.allowed && (await mayAddEntity(db, rights, sub))
  return ok({
    subscriptionId: sub.id,
    chosen: sub.holderId,
    chosenAt: chosen?.at ?? null,
    chosenBy: chosen?.by ?? null,
    chosenByYou: Boolean(chosen?.actor) && chosen?.actor === rights.userId,
    // A step the reader can complete: someone who reaches no entity has none to choose.
    choosing: sub.status === 'invited' && fill.allowed && entities.length > 0,
    adding,
    entities,
  })
}

/** A file 1vest reviews: it went to the review on a day the step prints. */
const SENT: readonly string[] = ['submitted', 'in_review']
/** A file whose kind the step shows in line to a reader of its state: validated, or in review. */
const KIND_SHOWN: readonly string[] = ['approved', ...SENT]

/** The day compliance refused the file: its decision's line (`file.rejected`), the latest. */
export async function rejectedAt(db: Database | Tx, fileId: string) {
  const [row] = await db
    .select({ at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        eq(t.timelineEvent.action, 'file.rejected'),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  return row?.at ?? null
}

/**
 * When the file last went to the review: its submission, first or of an update, or the answers
 * to 1vest's requests that sent it back (`file.info_received`). A review 1vest
 * reopened itself (`file.review_reopened`, staff only) is not a sending: no day then, and nothing
 * of that line is shown.
 */
export async function sentAt(db: Database | Tx, fileId: string) {
  const [row] = await db
    .select({ at: t.timelineEvent.occurredAt, action: t.timelineEvent.action })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        inArray(t.timelineEvent.action, [
          'file.submitted',
          'file.update_submitted',
          'file.info_received',
          'file.review_reopened',
        ]),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  return row && row.action !== 'file.review_reopened' ? row.at : null
}

/** When the vehicle was chosen, and the display name of who chose it (its timeline line). */
async function choiceOf(db: Database, subscriptionId: string) {
  const [row] = await db
    .select({
      at: t.timelineEvent.occurredAt,
      by: t.appUser.displayName,
      actor: t.timelineEvent.actorUserId,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'subscription'),
        eq(t.timelineEvent.subjectId, subscriptionId),
        eq(t.timelineEvent.action, 'subscription.vehicle_selected'),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  return row ? { at: row.at, by: row.by ?? null, actor: row.actor } : null
}

/** The officers an identity block names (`{ personId, role }`), in its order. */
function officersIn(data: unknown): { personId: string; role: string }[] {
  const officers = (data as { officers?: unknown } | null)?.officers
  if (!Array.isArray(officers)) return []
  return officers.flatMap((o) =>
    o && typeof o.personId === 'string' && typeof o.role === 'string'
      ? [{ personId: o.personId, role: o.role }]
      : [],
  )
}

/**
 * `POST /v1/investor/subscriptions/{id}/vehicle`: INV-60's « Continuer ». The entity chosen
 * becomes the subscription's vehicle (`select_vehicle`, with the class 1vest indicated), then
 * its kind is written to its file, when the file is open to its preparer and declares another:
 * a new version of its identity block, which the requirements read (10.2). A file 1vest
 * approved, or one in review, keeps its own: the choice changes nothing there. The kind is
 * required (INV-60 `vehicle.kind`); a refused choice writes nothing.
 */
export async function chooseVehicle(
  db: Database,
  w: Writer,
  id: string,
  input: { holderId?: unknown; entityKind?: unknown; fundType?: unknown },
): Promise<Outcome<{ holderId: string }>> {
  if (w.rights.audience !== 'investor') return notFound()
  const fields: Record<string, string> = {}
  const fund = fundTypeOf(input)
  if (fund === 'required' || fund === 'invalid') fields.fundType = fund
  if (typeof input.holderId !== 'string' || !input.holderId) fields.holderId = 'required'
  else if (!UUID.test(input.holderId)) fields.holderId = 'invalid'
  if (!(ENTITY_KINDS as readonly unknown[]).includes(input.entityKind)) {
    fields.entityKind = input.entityKind == null ? 'required' : 'invalid'
  }
  if (Object.keys(fields).length > 0) return invalid(fields)
  const holderId = input.holderId as string
  const kind = input.entityKind as EntityKind
  // An order the reader no longer reads (a grant revoked) is not found, before any entity.
  const read = await authorize(db, w.rights, 'subscription.read', { kind: 'subscription', id })
  if (!read.allowed) return notFound()
  // The reader must reach the entity as the list does: a grant on one order lists none.
  const [reached] = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(
      and(
        eq(t.holder.id, holderId),
        // An entity, as the list shows: never a person of the group.
        eq(t.holder.type, 'legal_entity'),
        holderScope(w.rights, 'holder.read'),
      ),
    )
  if (!reached) return invalid({ holderId: 'not_in_the_group' })
  // A restricted or refused file is refused by the act itself (`select_vehicle`, 409
  // `file_restricted` or `file_rejected`), after the reader's right to fill the order.
  const [sub] = await db
    .select({ shareClassId: t.subscription.shareClassId })
    .from(t.subscription)
    .where(eq(t.subscription.id, id))
  const chosen = await act(db, w, id, 'select_vehicle', {
    holderId,
    shareClassId: sub?.shareClassId ?? undefined,
  })
  if (!chosen.ok) return chosen
  const written = await atomically(db, async (tx) => {
    await declareKind(tx, w, holderId, kind, fund as FundType | null)
    // INV-61: the file's items follow the kind just written (rules by kind, PRD 10.2).
    await askEntityItems(tx, w, id)
    return ok({ holderId })
  })
  return written
}

/**
 * The kind written to the entity's current file, open to its preparer, when it declares another
 * and the reader may fill that file.
 */
export async function declareKind(
  tx: Tx,
  w: Writer,
  holderId: string,
  kind: EntityKind,
  fund: FundType | null = null,
) {
  const [file] = await tx
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
    .for('update')
  if (!file || !TEAM_OPEN.includes(file.status)) return
  // Only a person who may fill the file declares its kind (`file.fill`, as `saveBlock` asks):
  // a team administrator or a viewer chooses the vehicle, and the file keeps its own.
  const fill = await authorize(tx, w.rights, 'file.fill', { kind: 'investor_file', id: file.id })
  if (!fill.allowed) return
  const [current] = await tx
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, file.id),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  const data = (current?.data as Record<string, unknown> | undefined) ?? {}
  if (data.entityKind === kind && (data.fundType ?? null) === fund) return
  // The fund's type goes with its kind: none for any other kind.
  const { fundType: _was, ...rest } = data
  if (current) {
    await tx.update(t.fileBlock).set({ supersededAt: w.now }).where(eq(t.fileBlock.id, current.id))
  }
  const [block] = await tx
    .insert(t.fileBlock)
    .values({
      investorFileId: file.id,
      kind: 'identity',
      version: (current?.version ?? 0) + 1,
      data: { ...rest, entityKind: kind, ...(fund ? { fundType: fund } : {}) },
      status: 'pending_validation',
      source: 'holder',
      enteredBy: w.rights.userId,
      confirmedByHolderAt: w.now,
      createdAt: w.now,
    })
    .returning({ version: t.fileBlock.version })
  // The timeline names the block and the kind, as INV-60 transmits it (foundations 7.2).
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId,
    action: 'file.block_saved',
    after: {
      kind: 'identity',
      version: block?.version,
      source: 'holder',
      entityKind: kind,
      ...(fund ? { fundType: fund } : {}),
    },
  })
  await declareFundStatus(tx, w, holderId, fund)
}

/** « Quel type de fonds ? » (D1 v278): an AIF, a UCITS, or another fund. */
export const FUND_TYPES = ['aif', 'ucits', 'other'] as const
export type FundType = (typeof FUND_TYPES)[number]

/**
 * The fund type a choice carries: asked of an investment fund only (« Sans réponse, Continuer
 * ramène à la question »), ignored for any other kind.
 */
export function fundTypeOf(input: {
  entityKind?: unknown
  fundType?: unknown
}): FundType | null | 'required' | 'invalid' {
  if (input.entityKind !== 'investment_fund') return null
  if (input.fundType == null || input.fundType === '') return 'required'
  return (FUND_TYPES as readonly unknown[]).includes(input.fundType)
    ? (input.fundType as FundType)
    : 'invalid'
}

/**
 * The status the entity declares (#790 point 5, D3 v186): an AIF declared is
 * `declared_regulated_status` `aif`, which compliance confirms or sets aside in BO-42's block 5;
 * any other answer clears it. A status compliance confirmed, or a declaration it decided on, is
 * never changed here.
 */
export async function declareFundStatus(
  tx: Tx,
  w: Writer,
  holderId: string,
  fund: FundType | null,
) {
  const [org] = await tx
    .select({
      id: t.organisation.id,
      confirmed: t.organisation.regulatedStatus,
      declared: t.organisation.declaredRegulatedStatus,
    })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, holderId))
  if (!org || org.confirmed === 'aif') return
  // Once compliance decided on it (confirmed or set aside), the declaration it read stays: the
  // column is never erased under its decision (`category.ts`).
  // A request 1vest made since on the fund's pieces reopens it (#1298 1 c, `fund-decision.ts`).
  if (org.declared !== null && (await fundDecided(tx, holderId))) return
  const next = fund === 'aif' ? 'aif' : null
  if (org.declared === next) return
  await tx
    .update(t.organisation)
    .set({ declaredRegulatedStatus: next, updatedAt: w.now })
    .where(eq(t.organisation.id, org.id))
}
