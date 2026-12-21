import { and, desc, eq, inArray, isNull, lte, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import { directUnits, firmUnits } from '../access/firm-units'
import { digest, newCode, seal } from '../auth/secrets'
import { personaOf } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { adviserUsersOf, investorUsersOf } from '../events/service'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  tooMany,
  wrongStatus,
} from '../outcome'
import { deviceRefusal, issueChallenge, signedWith } from '../signing/face-id'
import {
  CODE_VALID_MINUTES,
  CODES_PER_ORDER_PER_HOUR,
  type Confirmation,
  checkConfirmation,
  consumeConfirmation,
  maskAddress,
  spendCodes,
} from '../signing/service'
import { notify, record, type Tx, type Writer } from '../write'
import { amountOf, centralisationFor, cutOffAt, type Rounding, unitsForAmount } from './compute'

/**
 * Redemption requests (foundations 6.6, 7.5; INV-26, PAR-21): asked by a signatory of the holder
 * on her direct units, or prepared by her firm on the firm's units and confirmed by her code
 * (#262, #562). A request is received on the day it is confirmed, taken by the centralisation of
 * the last business day of the following month, and cancelled by her until 5 pm that day. The
 * runs of the back office (BO-83) are in `run.ts`.
 */

export type RedemptionRequest = typeof t.redemptionRequest.$inferSelect

/** What a request asks: everything, a number of units in the class's fraction, or an amount. */
export type RedemptionAsk = {
  shareClassId?: unknown
  kind?: unknown
  /** In the smallest fraction of the class (units × 10^`unitDecimals`). */
  unitsScaled?: unknown
  /** In cents. */
  amount?: unknown
}

/** Where a notice about a request opens: INV-26, and the client's page on the partner side. */
export const REDEMPTION_TARGETS = {
  investor: (id: string) => `/portefeuille/rachats/${id}`,
  partner: (holderId: string) => `/clients/${holderId}`,
} as const

/** Units a request still holds back until it is executed or cancelled. */
/**
 * The requests that hold units until they end: a firm's draft too (D2 v166 `PAR-21-rachat-suite`
 * 8 bis: « un brouillon retiré les rend disponibles »).
 */
const HOLDING = ['draft', 'awaiting_confirmation', 'requested', 'centralised'] as const

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

/** Whose units a request takes: hers bought directly, or those her firm advised. */
export type Origin = 'direct' | 'firm'

/** The facts of a class a request needs: its fund's terms, its fraction, its last NAV. */
export async function classTerms(tx: Tx | Database, shareClassId: string, today: string) {
  const [row] = await tx
    .select({
      classId: t.shareClass.id,
      unitDecimals: t.shareClass.unitDecimals,
      rounding: t.shareClass.redemptionRounding,
      fundId: t.fund.id,
      fundType: t.fund.fundType,
      redemptionFrequency: t.fund.redemptionFrequency,
      redemptionsFrom: t.fund.redemptionsFrom,
    })
    .from(t.shareClass)
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(eq(t.shareClass.id, shareClassId))
  if (!row) return null
  const [nav] = await tx
    .select({ id: t.nav.id, date: t.nav.date, value: t.nav.value })
    .from(t.nav)
    .where(and(eq(t.nav.shareClassId, shareClassId), lte(t.nav.date, today)))
    .orderBy(desc(t.nav.date))
    .limit(1)
  // An evergreen fund whose rules open redemptions (6.6); none before the day they open.
  const open =
    row.fundType === 'evergreen' &&
    row.redemptionFrequency !== null &&
    (row.redemptionsFrom === null || row.redemptionsFrom <= today)
  // No rounding in the fund's rules: no request by amount until the owner settles it (open
  // point 18, asked on #439); in units only.
  return { ...row, rounding: row.rounding as Rounding | null, nav: nav ?? null, open }
}

/**
 * The units of an origin she may still ask back: hers directly bought (the walk of
 * `directUnits`), or the rest for her firm, less what her open requests of that origin hold
 * (`inRequests`, oldest first: « Déjà dans une demande », D2 v166 8 bis).
 */
export async function availableUnits(
  tx: Tx | Database,
  holderId: string,
  shareClassId: string,
  origin: Origin,
  /** A request being edited or confirmed: what it holds is its own. */
  except?: string,
): Promise<{
  held: number
  ofOrigin: number
  available: number
  firmHeld: number
  inRequests: {
    id: string
    reference: string | null
    status: string
    unitsScaled: number
    adviserFirmId: string | null
  }[]
}> {
  const [position] = await tx
    .select({
      held: t.position.unitsScaled,
      direct: sql<number>`${directUnits(t.position.holderId, t.position.shareClassId)}`.mapWith(
        Number,
      ),
      // What her firm reads of the position: without her direct units while she hides them.
      firm: firmUnits,
    })
    .from(t.position)
    .where(and(eq(t.position.holderId, holderId), eq(t.position.shareClassId, shareClassId)))
  const held = position?.held ?? 0
  const direct = Math.min(position?.direct ?? 0, held)
  const ofOrigin = origin === 'direct' ? direct : held - direct
  const open = await tx
    .select({
      id: t.redemptionRequest.id,
      reference: t.redemptionRequest.reference,
      status: t.redemptionRequest.status,
      adviserFirmId: t.redemptionRequest.adviserFirmId,
      units:
        sql<number>`coalesce(${t.redemptionRequest.servedScaled}, ${t.redemptionRequest.unitsScaled}, 0)`.mapWith(
          Number,
        ),
    })
    .from(t.redemptionRequest)
    .where(
      and(
        eq(t.redemptionRequest.holderId, holderId),
        eq(t.redemptionRequest.shareClassId, shareClassId),
        inArray(t.redemptionRequest.status, [...HOLDING]),
        origin === 'direct'
          ? isNull(t.redemptionRequest.adviserFirmId)
          : sql`${t.redemptionRequest.adviserFirmId} IS NOT NULL`,
        except ? sql`${t.redemptionRequest.id} <> ${except}` : undefined,
      ),
    )
    .orderBy(t.redemptionRequest.requestedAt, t.redemptionRequest.reference)
  const holding = open.reduce((sum, r) => sum + r.units, 0)
  return {
    held,
    ofOrigin,
    available: Math.max(ofOrigin - holding, 0),
    firmHeld: position?.firm ?? 0,
    inRequests: open.map((r) => ({
      id: r.id,
      reference: r.reference,
      status: r.status,
      unitsScaled: r.units,
      adviserFirmId: r.adviserFirmId,
    })),
  }
}

type Figures = Pick<
  typeof t.redemptionRequest.$inferInsert,
  'shareClassId' | 'kind' | 'unitsScaled' | 'amount' | 'allUnits'
>

/**
 * A request's figures checked against what the origin may redeem: « Tout racheter », a number
 * of units up to it, or an amount up to its value at the last NAV, turned into units the
 * fund's way (`unitsForAmount`).
 */
async function figuresOf(
  tx: Tx | Database,
  w: Writer,
  holderId: string,
  ask: RedemptionAsk,
  origin: Origin,
  except?: string,
): Promise<Outcome<Figures>> {
  if (!isId(ask.shareClassId)) return invalid({ shareClassId: 'unknown' })
  const terms = await classTerms(tx, ask.shareClassId, parisDay(w.now))
  if (!terms) return invalid({ shareClassId: 'unknown' })
  if (!terms.open) return invalid({ shareClassId: 'no_redemption' })
  if (!terms.nav) return invalid({ shareClassId: 'no_nav' })
  const { available } = await availableUnits(tx, holderId, terms.classId, origin, except)
  // #262: her direct units are hers to ask back; a firm prepares none on them.
  if (available === 0) return invalid({ shareClassId: origin === 'direct' ? 'advised' : 'none' })
  const base = { shareClassId: terms.classId, amount: null, allUnits: false }
  if (ask.kind === 'all')
    return ok({ ...base, kind: 'units', unitsScaled: available, allUnits: true })
  if (ask.kind === 'units') {
    if (!isCount(ask.unitsScaled)) return invalid({ unitsScaled: 'invalid' })
    if (ask.unitsScaled > available) return invalid({ unitsScaled: 'above_held' })
    return ok({ ...base, kind: 'units', unitsScaled: ask.unitsScaled })
  }
  if (ask.kind === 'amount') {
    if (!isCount(ask.amount)) return invalid({ amount: 'invalid' })
    if (!terms.rounding) return invalid({ amount: 'no_rounding' })
    // PAR-21: « 52 466,81 € au plus, à la valeur du 13/11/2026 ».
    if (ask.amount > amountOf(available, terms.unitDecimals, terms.nav.value))
      return invalid({ amount: 'above_held' })
    const units = unitsForAmount(
      ask.amount,
      terms.unitDecimals,
      terms.nav.value,
      terms.rounding,
      available,
    )
    if (units === 0) return invalid({ amount: 'below_one_fraction' })
    return ok({ ...base, kind: 'amount', amount: ask.amount, unitsScaled: units })
  }
  return invalid({ kind: 'invalid' })
}

/** « RACH-2026-00007 »: the next number of the year, under the unique index. */
async function nextReference(tx: Tx, now: Date) {
  const year = parisDay(now).slice(0, 4)
  // One numbering at a time: the transaction holds it until it commits.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`redemption_reference:${year}`}))`)
  const [last] = await tx
    .select({
      n: sql<number>`coalesce(max(substring(${t.redemptionRequest.reference} from 11)::int), 0)`.mapWith(
        Number,
      ),
    })
    .from(t.redemptionRequest)
    .where(sql`${t.redemptionRequest.reference} LIKE ${`RACH-${year}-%`}`)
  return `RACH-${year}-${String((last?.n ?? 0) + 1).padStart(5, '0')}`
}

/** Locks a request for a change, or null. */
async function lockRequest(tx: Tx, id: string) {
  if (!isId(id)) return null
  const [row] = await tx
    .select()
    .from(t.redemptionRequest)
    .where(eq(t.redemptionRequest.id, id))
    .for('update')
  return row ?? null
}

/**
 * The firm's advisers of a holder, told when the firm prepared the request and she is still its
 * client: the firm reads only the requests it prepared. One she asked herself, a firm she has left
 * and the firm she joined since are told nothing: none of them reads it.
 */
async function advisersToTell(tx: Tx, r: RedemptionRequest) {
  const [h] = await tx
    .select({ firmId: t.holder.adviserFirmId })
    .from(t.holder)
    .where(eq(t.holder.id, r.holderId))
  if (!h?.firmId || h.firmId !== r.adviserFirmId) return []
  return adviserUsersOf(tx, [r.holderId])
}

/** N19 (E10, push): a request centralised or executed, to her users and to her firm (#561). */
export async function tellOutcome(tx: Tx, w: Writer, r: RedemptionRequest) {
  const notice = { code: 'N19', subjectType: 'redemption_request', subjectId: r.id } as const
  await notify(tx, w, await investorUsersOf(tx, [r.holderId], w.now), {
    ...notice,
    target: REDEMPTION_TARGETS.investor(r.id),
  })
  await notify(tx, w, await advisersToTell(tx, r), {
    ...notice,
    target: REDEMPTION_TARGETS.partner(r.holderId),
  })
}

/** The holder's signatory, in her own session: never on behalf, never an adviser (#560). */
async function signatory(db: Database, w: Writer, holderId: string) {
  if (!isId(holderId)) return notFound()
  const decision = await authorize(db, w.rights, 'redemption.request', {
    kind: 'holder',
    id: holderId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  return null
}

/** The firm's adviser of the holder (PAR-21), and the firm. */
async function preparer(
  db: Database,
  w: Writer,
  holderId: string,
): Promise<Outcome<{ firmId: string }>> {
  if (!isId(holderId)) return notFound()
  const decision = await authorize(db, w.rights, 'redemption.prepare', {
    kind: 'holder',
    id: holderId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'partner') return forbidden()
  const [h] = await db
    .select({ firmId: t.holder.adviserFirmId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!h?.firmId) return forbidden()
  return ok({ firmId: h.firmId })
}

/**
 * What a code of a redemption is sealed for (#563): a request her adviser prepared, by its id; her
 * own, by its class, kind and figure. A code asked for 50 units never confirms 60.
 */
export function redemptionAct(target: RedemptionAsk & { requestId?: unknown }): string {
  if (target.requestId != null) return `redemption:${String(target.requestId)}`
  const figure =
    target.kind === 'units'
      ? String(target.unitsScaled)
      : target.kind === 'amount'
        ? String(target.amount)
        : 'all'
  return `redemption:ask:${String(target.shareClassId)}:${String(target.kind)}:${figure}`
}

/**
 * POST …/holders/{id}/redemption-code (INV-26): the code that confirms a redemption, by e-mail to
 * the signatory, ten minutes, three attempts, as an order's; sealed for one act: the request her
 * adviser prepared (`requestId`), or her own as she fills it in. No code goes for a request that
 * cannot: the refusal names what is wrong. Answers the masked address and the end of validity; the
 * code leaves only sealed in the outbox, and to the domain's own caller (`code`).
 */
export async function requestRedemptionCode(
  db: Database,
  w: Writer,
  holderId: string,
  input: RedemptionAsk & { requestId?: unknown },
  secret: string,
): Promise<Outcome<{ to: string; expiresAt: Date; code: string }>> {
  const asked = await actToConfirm(db, w, holderId, input)
  if (!asked.ok) return asked
  const { act, subject } = asked.value
  return atomically(db, async (tx) => {
    // Each code brings three attempts and an e-mail: the asks are bounded, as an order's.
    const [asked] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.signatureCode)
      .where(
        and(
          eq(t.signatureCode.holderId, holderId),
          eq(t.signatureCode.userId, w.rights.userId),
          sql`${t.signatureCode.createdAt} > ${new Date(w.now.getTime() - 3_600_000).toISOString()}::timestamptz`,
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
    // A new code replaces the earlier ones of this holder: they end now and are spent.
    await spendCodes(tx, w.now, { holderId }, 'redemption', w.rights.userId)
    await tx.insert(t.signatureCode).values({
      id,
      holderId,
      userId: w.rights.userId,
      purpose: 'redemption',
      codeHash: digest(secret, 'code', `${act}:${id}:${code}`),
      expiresAt,
      createdAt: w.now,
    })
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
        mode: 'redemption',
        // The code confirms a redemption: never in clear outside the sender.
        sealed: seal(secret, { code }),
      },
      createdAt: w.now,
    })
    await record(tx, w, {
      subjectType: subject.type,
      subjectId: subject.id,
      holderId,
      action: 'redemption.code_sent',
      after: { expiresAt: expiresAt.toISOString() },
      staffOnly: true,
    })
    // « c•••••@exemple.fr », as D1 v250 draws it before and after the code is asked.
    return ok({ to: maskAddress(user.email, 5), expiresAt, code })
  })
}

/**
 * The act a code or a Face ID challenge confirms (#563, #439): the request her adviser prepared
 * (`requestId`), waiting for her, or her own as she fills it in, on her direct units. No code nor
 * challenge goes for a request that cannot be confirmed: the refusal names what is wrong.
 */
async function actToConfirm(
  db: Database,
  w: Writer,
  holderId: string,
  input: RedemptionAsk & { requestId?: unknown },
): Promise<
  Outcome<{ act: string; subject: { type: 'redemption_request' | 'holder'; id: string } }>
> {
  const refused = await signatory(db, w, holderId)
  if (refused) return refused
  if (input.requestId !== undefined && input.requestId !== null) {
    if (!isId(input.requestId)) return notFound()
    const [r] = await db
      .select({ holderId: t.redemptionRequest.holderId, status: t.redemptionRequest.status })
      .from(t.redemptionRequest)
      .where(eq(t.redemptionRequest.id, input.requestId))
    // Another holder's request, or a draft she never reads.
    if (!r || r.holderId !== holderId || r.status === 'draft') return notFound()
    if (r.status !== 'awaiting_confirmation') return wrongStatus(r.status)
    return ok({
      act: redemptionAct({ requestId: input.requestId }),
      subject: { type: 'redemption_request', id: input.requestId },
    })
  }
  const figures = await figuresOf(db, w, holderId, input, 'direct')
  if (!figures.ok) return figures
  return ok({ act: redemptionAct(input), subject: { type: 'holder', id: holderId } })
}

/**
 * POST …/me/devices/{id}/challenges `{ purpose: 'redemption', holderId, requestId? | ask }`
 * (#439): Face ID's challenge for the act the code would confirm, asked by the phone of her own
 * session; its proof then confirms that act, and no other, in place of the code.
 */
export async function requestRedemptionChallenge(
  db: Database,
  w: Writer,
  deviceId: string,
  input: RedemptionAsk & { requestId?: unknown; holderId?: unknown },
  secret: string,
): Promise<Outcome<{ challenge: string; message: string; expiresAt: Date }>> {
  if (w.rights.audience !== 'investor') return notFound()
  // The device first, as for the other acts: another phone is a 404 whatever the figures.
  const device = await deviceRefusal(db, w, deviceId)
  if (device) return device
  if (!isId(input.holderId)) return invalid({ holderId: 'invalid' })
  const asked = await actToConfirm(db, w, input.holderId, input)
  if (!asked.ok) return asked
  return issueChallenge(
    db,
    w,
    deviceId,
    { purpose: 'redemption', holderId: input.holderId, act: asked.value.act },
    secret,
  )
}

/**
 * INV-26 « Confirmer votre demande », her own request on her direct units, confirmed by the code
 * sent for it (#563): received now, with its reference and the centralisation that takes it. A
 * refused request leaves the code unused.
 */
export async function askRedemption(
  db: Database,
  w: Writer,
  holderId: string,
  ask: RedemptionAsk,
  how: Confirmation,
  secret: string,
): Promise<Outcome<RedemptionRequest>> {
  const refused = await signatory(db, w, holderId)
  if (refused) return refused
  const checked = await checkConfirmation(
    db,
    w,
    { holderId },
    'redemption',
    how,
    secret,
    redemptionAct(ask),
  )
  if (!checked.ok) return checked
  return atomically(db, async (tx) => {
    await lockHolding(tx, holderId)
    const figures = await figuresOf(tx, w, holderId, ask, 'direct')
    if (!figures.ok) return figures
    await consumeConfirmation(tx, checked.value, w.now)
    const received = parisDay(w.now)
    const [row] = await tx
      .insert(t.redemptionRequest)
      .values({
        holderId,
        ...figures.value,
        status: 'requested',
        requestedBy: w.rights.userId,
        requestedAt: w.now,
        confirmedAt: w.now,
        cutOffDate: centralisationFor(received).centralisation,
        reference: await nextReference(tx, w.now),
        createdAt: w.now,
        updatedAt: w.now,
      })
      .returning()
    const r = row as RedemptionRequest
    await record(tx, w, {
      subjectType: 'redemption_request',
      subjectId: r.id,
      holderId,
      action: 'redemption.requested',
      // How she confirmed it (#439): the code by e-mail, or Face ID on her phone, as a signature.
      after: {
        ...snapshot(r),
        confirmedWith: await signedWith(
          tx,
          how.method === 'face_id' ? 'face_id' : 'email_code',
          how.method === 'face_id' ? (how.deviceId ?? null) : null,
        ),
      },
    })
    return ok(r)
  })
}

/** One change at a time on a holder's requests of a class: what they hold back adds up. */
async function lockHolding(tx: Tx, holderId: string) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`redemption:${holderId}`}))`)
}

const snapshot = (r: RedemptionRequest) => ({
  status: r.status,
  kind: r.kind,
  unitsScaled: r.unitsScaled,
  amount: r.amount,
  allUnits: r.allUnits,
  reference: r.reference,
  cutOffDate: r.cutOffDate,
})

/** PAR-21: the adviser's draft, saved as it is entered (« Enregistré à 11:02 »). */
export async function prepareRedemption(
  db: Database,
  w: Writer,
  holderId: string,
  ask: RedemptionAsk,
): Promise<Outcome<RedemptionRequest>> {
  const firm = await preparer(db, w, holderId)
  if (!firm.ok) return firm
  return atomically(db, async (tx) => {
    await lockHolding(tx, holderId)
    const figures = await figuresOf(tx, w, holderId, ask, 'firm')
    if (!figures.ok) return figures
    const [row] = await tx
      .insert(t.redemptionRequest)
      .values({
        holderId,
        ...figures.value,
        status: 'draft',
        requestedBy: w.rights.userId,
        requestedAt: w.now,
        adviserFirmId: firm.value.firmId,
        createdAt: w.now,
        updatedAt: w.now,
      })
      .returning()
    const r = row as RedemptionRequest
    await record(tx, w, {
      subjectType: 'redemption_request',
      subjectId: r.id,
      holderId,
      action: 'redemption.drafted',
      after: snapshot(r),
      staffOnly: true,
    })
    return ok(r)
  })
}

/** A draft the firm prepared, for its advisers only. */
async function firmDraft(db: Database, w: Writer, id: string) {
  if (!isId(id)) return notFound()
  const [r] = await db
    .select({ holderId: t.redemptionRequest.holderId })
    .from(t.redemptionRequest)
    .where(eq(t.redemptionRequest.id, id))
  if (!r) return notFound()
  return preparer(db, w, r.holderId)
}

/** PAR-21: the draft changed before it is sent. */
export async function updateRedemptionDraft(
  db: Database,
  w: Writer,
  id: string,
  ask: RedemptionAsk,
): Promise<Outcome<RedemptionRequest>> {
  const firm = await firmDraft(db, w, id)
  if (!firm.ok) return firm
  return atomically(db, async (tx) => {
    const r = await lockRequest(tx, id)
    if (!r || r.adviserFirmId !== firm.value.firmId) return notFound()
    if (r.status !== 'draft') return wrongStatus(r.status)
    await lockHolding(tx, r.holderId)
    const figures = await figuresOf(tx, w, r.holderId, ask, 'firm', r.id)
    if (!figures.ok) return figures
    const [row] = await tx
      .update(t.redemptionRequest)
      .set({ ...figures.value, updatedAt: w.now })
      .where(eq(t.redemptionRequest.id, r.id))
      .returning()
    const after = row as RedemptionRequest
    // Rule 7: a draft saved again keeps its row of the timeline, the firm's and staff's only.
    await record(tx, w, {
      subjectType: 'redemption_request',
      subjectId: r.id,
      holderId: r.holderId,
      action: 'redemption.draft_saved',
      before: snapshot(r),
      after: snapshot(after),
      staffOnly: true,
    })
    return ok(after)
  })
}

/**
 * PAR-21 « Envoyer à la cliente »: the request waits for her code (« En attente du client »), with
 * its reference; she is told by N1 (#561), which opens it.
 */
export async function sendRedemptionDraft(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<RedemptionRequest>> {
  const firm = await firmDraft(db, w, id)
  if (!firm.ok) return firm
  return atomically(db, async (tx) => {
    const r = await lockRequest(tx, id)
    if (!r || r.adviserFirmId !== firm.value.firmId) return notFound()
    if (r.status !== 'draft') return wrongStatus(r.status)
    await lockHolding(tx, r.holderId)
    // What the draft asks still fits what the firm may redeem today.
    const again = await figuresOf(tx, w, r.holderId, askOf(r), 'firm', r.id)
    if (!again.ok) return again
    const [row] = await tx
      .update(t.redemptionRequest)
      .set({
        ...again.value,
        status: 'awaiting_confirmation',
        requestedAt: w.now,
        reference: r.reference ?? (await nextReference(tx, w.now)),
        updatedAt: w.now,
      })
      .where(eq(t.redemptionRequest.id, r.id))
      .returning()
    const after = row as RedemptionRequest
    await record(tx, w, {
      subjectType: 'redemption_request',
      subjectId: r.id,
      holderId: r.holderId,
      action: 'redemption.prepared',
      before: { status: 'draft' },
      after: snapshot(after),
    })
    await notify(tx, w, await investorUsersOf(tx, [r.holderId], w.now), {
      code: 'N1',
      subjectType: 'redemption_request',
      subjectId: r.id,
      target: REDEMPTION_TARGETS.investor(r.id),
    })
    return ok(after)
  })
}

/** What a request asked, as an ask, to check it again. */
const askOf = (r: RedemptionRequest): RedemptionAsk =>
  r.allUnits
    ? { shareClassId: r.shareClassId, kind: 'all' }
    : r.kind === 'amount'
      ? { shareClassId: r.shareClassId, kind: 'amount', amount: r.amount }
      : { shareClassId: r.shareClassId, kind: 'units', unitsScaled: r.unitsScaled }

/**
 * INV-26 « Confirmer ma demande »: the code sent for this request (#563) confirms what her
 * adviser prepared; received today, taken by the centralisation that follows.
 */
export async function confirmRedemption(
  db: Database,
  w: Writer,
  id: string,
  how: Confirmation,
  secret: string,
): Promise<Outcome<RedemptionRequest>> {
  if (!isId(id)) return notFound()
  const [own] = await db
    .select({ holderId: t.redemptionRequest.holderId, status: t.redemptionRequest.status })
    .from(t.redemptionRequest)
    .where(eq(t.redemptionRequest.id, id))
  // A draft is the firm's alone: she never reads one.
  if (!own || own.status === 'draft') return notFound()
  const refused = await signatory(db, w, own.holderId)
  if (refused) return refused
  if (own.status !== 'awaiting_confirmation') return wrongStatus(own.status)
  const checked = await checkConfirmation(
    db,
    w,
    { holderId: own.holderId },
    'redemption',
    how,
    secret,
    redemptionAct({ requestId: id }),
  )
  if (!checked.ok) return checked
  return atomically(db, async (tx) => {
    const r = await lockRequest(tx, id)
    if (!r) return notFound()
    if (r.status !== 'awaiting_confirmation') return wrongStatus(r.status)
    await lockHolding(tx, r.holderId)
    const again = await figuresOf(tx, w, r.holderId, askOf(r), 'firm', r.id)
    if (!again.ok) return again
    await consumeConfirmation(tx, checked.value, w.now)
    const [row] = await tx
      .update(t.redemptionRequest)
      .set({
        ...again.value,
        status: 'requested',
        confirmedAt: w.now,
        cutOffDate: centralisationFor(parisDay(w.now)).centralisation,
        updatedAt: w.now,
      })
      .where(eq(t.redemptionRequest.id, r.id))
      .returning()
    const after = row as RedemptionRequest
    await record(tx, w, {
      subjectType: 'redemption_request',
      subjectId: r.id,
      holderId: r.holderId,
      action: 'redemption.confirmed',
      before: { status: r.status },
      after: {
        ...snapshot(after),
        confirmedWith: await signedWith(
          tx,
          how.method === 'face_id' ? 'face_id' : 'email_code',
          how.method === 'face_id' ? (how.deviceId ?? null) : null,
        ),
      },
    })
    return ok(after)
  })
}

/**
 * Whether a side may still withdraw a request: she one she has not confirmed or one received,
 * until 5 pm on its centralisation day (« Annuler ma demande », 6.6: « by the holder, before
 * centralisation »); the firm only its draft, which she never saw. Once sent, the request is hers
 * to confirm or cancel: PAR-21 draws no withdrawal by the firm.
 */
export function cancellable(
  r: Pick<RedemptionRequest, 'status' | 'cutOffDate'>,
  side: 'firm' | 'holder',
  now: Date,
): 'yes' | 'status' | 'cut_off' {
  const open = side === 'firm' ? ['draft'] : ['awaiting_confirmation', 'requested']
  if (!open.includes(r.status)) return 'status'
  if (r.status === 'requested' && r.cutOffDate && now >= cutOffAt(r.cutOffDate)) return 'cut_off'
  return 'yes'
}

export async function cancelRedemption(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<RedemptionRequest>> {
  if (!isId(id)) return notFound()
  const [own] = await db
    .select({
      holderId: t.redemptionRequest.holderId,
      status: t.redemptionRequest.status,
      firmId: t.redemptionRequest.adviserFirmId,
    })
    .from(t.redemptionRequest)
    .where(eq(t.redemptionRequest.id, id))
  if (!own) return notFound()
  let byFirm = false
  if (w.rights.audience === 'partner') {
    const firm = await preparer(db, w, own.holderId)
    if (!firm.ok) return firm
    if (own.firmId !== firm.value.firmId) return notFound()
    byFirm = true
  } else {
    if (own.status === 'draft') return notFound()
    const refused = await signatory(db, w, own.holderId)
    if (refused) return refused
  }
  return atomically(db, async (tx) => {
    const r = await lockRequest(tx, id)
    if (!r) return notFound()
    const may = cancellable(r, byFirm ? 'firm' : 'holder', w.now)
    if (may === 'status') return wrongStatus(r.status)
    if (may === 'cut_off') return wrongStatus('cut_off')
    const [row] = await tx
      .update(t.redemptionRequest)
      .set({
        status: 'cancelled',
        cancelledAt: w.now,
        cancelledBy: w.rights.userId,
        updatedAt: w.now,
      })
      .where(eq(t.redemptionRequest.id, r.id))
      .returning()
    const after = row as RedemptionRequest
    await record(tx, w, {
      subjectType: 'redemption_request',
      subjectId: r.id,
      holderId: r.holderId,
      action: 'redemption.cancelled',
      before: { status: r.status },
      after: { status: 'cancelled' },
      staffOnly: r.status === 'draft',
    })
    return ok(after)
  })
}
