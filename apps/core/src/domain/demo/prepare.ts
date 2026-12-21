import { randomBytes } from 'node:crypto'
import { and, asc, count, desc, eq, isNotNull, isNull, lte, ne, sql } from 'drizzle-orm'
import { loadRights } from '../access/authorize'
import { unseal } from '../auth/secrets'
import { bornDirect, insertInvestorAccount, recordAccountCreated } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { memoryStorage, type Storage } from '../documents/storage'
import { confirmBlock, saveBlock } from '../files/blocks'
import { confirmFile, requestFileCode } from '../files/confirmation'
import { remindFileReview } from '../files/remind'
import { ageBlocks } from '../files/reviews'
import { DEMO_PROVIDER, type ScreeningProvider } from '../files/screening'
import { sendToHolder } from '../files/sending'
import { approveFile, decideHit, decideRequirement, startReview } from '../files/service'
import { proposeIntroduction, requestIntroduction } from '../introductions/service'
import { accept, createClient, type InvitationConfig } from '../invitations/service'
import { type Outcome, Refused } from '../outcome'
import { centralise } from '../payments/centralisation'
import { simulateIncoming } from '../payments/service'
import { askRedemption, requestRedemptionCode } from '../redemptions/service'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { readAndSign } from '../signing/complete'
import { seeAll } from '../subscriptions/checks'
import {
  acceptDeclarations,
  act,
  createDraft,
  DECLARATION_GROUPS,
  fill,
  openKid,
} from '../subscriptions/service'
import { acknowledgeResult, takeTest } from '../suitability/service'
import { record, type Tx, type Writer, writer } from '../write'
import { blocksOf, phoneOf, pieceClient, runPerson } from './example'
import { prepareInstitutionalRun } from './institutional-run'
import {
  PIECE_CATEGORY,
  PIECE_TITLE,
  type PieceClient,
  type PieceKind,
  pieceFile,
  renewedPiece,
} from './pieces'
import { LOOKALIKES, personOf, RESERVE, type ReservePerson } from './reserve'

/**
 * The file a journey to play starts with (PRD 50, 6.4 [P]): a client of Hélianthe Patrimoine,
 * followed by Julien Abadie, made from the reserve of names (`reserve.ts`) through `core`'s
 * services, with their history (rule 7), and brought to the state the run's entry needs. Its
 * address is the run's (`runAddress`): every e-mail of it is kept for the demo mailbox, and those
 * of its preparation are let go, as a checkpoint lets the outbox go, but the one the entry starts
 * from (the order to sign, for the client). Prepared in the start's transaction: a refusal of any
 * service rolls the run back, and « Commencer » says it failed (DL-16).
 */

/** What a start prepared: the run's client, or none yet when the visitor creates them (J2, J3). */
export type PreparedFile = { holderId: string | null }

/** The reason compliance gives when it clears J1's namesake (the middle office's payment entry). */
const NAMESAKE_CLEARED =
  'Homonyme : date et lieu de naissance différents de ceux de la personne listée.'

/** J1's order, as the adviser takes it at step 1: VCE 3, part A, under the firm's convention. */
export const J1_ORDER = {
  shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
  fund: '1vest Capital Europe 3, part A',
  /** 30 000 €, under the threshold of the evidence of the origin of the funds (BO-94). */
  amount: 3_000_000,
  entryFeeBp: 200,
} as const

const user = (key: string) => seedId('user', key)
const ADVISER = user('adviser')
const MIDDLE = user('staff-middle-office')
const SALES = user('staff-sales')
const COMPLIANCE = user('staff-compliance')
const SECOND_COMPLIANCE = user('staff-compliance-second')
/** The night's writer of the schedule's lines (`ageBlocks`): the platform's administrator. */
const ADMIN = user('staff-admin')

/** Throws the refusal, which rolls the start back. */
function need<T>(outcome: Outcome<T>): T {
  if (!outcome.ok) throw new Refused(outcome)
  return outcome.value
}

const DAY = 86_400_000
const daysBefore = (now: Date, days: number, minutes = 0) =>
  new Date(now.getTime() - days * DAY + minutes * 60_000)
const isoDay = (d: Date) => d.toISOString().slice(0, 10)

export { yearsAfter } from './example'

/** A screening of the file's submission that finds no one: the client's name is in no list. */
const NO_MATCH: ScreeningProvider = { name: 'simulated', simulated: true, match: async () => [] }

/**
 * Prepares the run's file, in the start's transaction (`startRun`), with the run's visitor and
 * run in the transaction's context so that its rows are the visitor's and its e-mails kept.
 */
export async function prepareRun(
  tx: Tx,
  run: { id: string; journey: string; entry: string; clientEmail: string },
  options: { now: Date; storage: Storage | null },
): Promise<PreparedFile> {
  const db = tx as unknown as Database
  const { now, storage } = options
  // The services open their own transactions: inside this one they are savepoints. One secret
  // of this start seals its invitation and its codes, which are used here at once.
  const secret = randomBytes(32).toString('hex')
  const config: InvitationConfig = {
    secret,
    investorUrl: 'https://investor.invalid',
    partnerUrl: 'https://partner.invalid',
    mailbox: run.clientEmail.replace(/\+parcours-[0-9a-f]+@/, '@'),
  }
  const as = async (userId: string, audience: 'investor' | 'partner' | 'backoffice', at: Date) =>
    writer(await loadRights(tx, { sessionId: 'demo', userId, audience }), { now: at })

  if (run.journey === 'J2') return typedFile(tx, db, run, { as, now, secret, config, storage })
  // J3's client signs up during the run (INV-05): nothing is made before.
  if (run.journey === 'J3') return { holderId: null }
  // J7: the Montclar group's Corbélie, its order to Scale-up IV and its file filled.
  if (run.journey === 'J7') return prepareInstitutionalRun(tx, now, storage, run.clientEmail)

  // The file's history, counted back from the start so that it never looks months old: the
  // client invited on day -20, their file sent on day -19, approved on day -15. J10's is older:
  // approved more than a year ago, with an identity document that ended two days ago.
  const renewal = run.journey === 'J10'
  const back = renewal ? 380 : 0
  const invited = daysBefore(now, back + 20)
  const client = alone(run)
    ? await directClient(tx, run, invited)
    : await newClient(tx, db, run, config, invited)
  // Counted as the night's ageing counts its day (`ageBlocks`, UTC), a day before it: in Paris's
  // first hour, a Paris day was the night's own, and the update never opened (the replay of
  // 8 December, 23:26 UTC).
  if (renewal) client.idExpiresOn = isoDay(daysBefore(now, 2))
  const holderId = client.holderId
  const me = (at: Date) => as(client.userId, 'investor', at)

  const sent = daysBefore(now, back + 19)
  const pieces = await documents(tx, await me(sent), run.id, client, sent, storage)
  for (const block of blocksOf(client, pieces, sent)) {
    need(await saveBlock(db, await me(sent), client.fileId, block))
  }
  const code = need(await requestFileCode(db, await me(sent), client.fileId, secret))
  need(
    await confirmFile(
      db,
      await me(daysBefore(now, back + 19, 5)),
      client.fileId,
      { code: code.code },
      secret,
      NO_MATCH,
    ),
  )

  // BO-40, BO-41: compliance takes the review, accepts each piece received and approves.
  const reviewed = daysBefore(now, back + 15)
  const compliance = await as(COMPLIANCE, 'backoffice', reviewed)
  need(await startReview(db, compliance, client.fileId))
  const items = await tx
    .select({ id: t.requirement.id })
    .from(t.requirement)
    .where(
      and(eq(t.requirement.investorFileId, client.fileId), ne(t.requirement.status, 'accepted')),
    )
    .orderBy(asc(t.requirement.createdAt))
  for (const item of items) need(await decideRequirement(db, compliance, item.id, 'accept'))
  const approved = need(await approveFile(db, compliance, client.fileId))
  if (approved.status !== 'approved')
    need(await approveFile(db, await as(SECOND_COMPLIANCE, 'backoffice', reviewed), client.fileId))

  if (renewal) return renew(tx, db, run, client, { as, me, now, secret, config, storage })
  if (run.journey === 'J4') return introduce(tx, db, run, client, { as, me, now, secret, storage })
  if (run.journey === 'J5') return hold(tx, db, run, client, { as, me, now, secret, storage })
  // J6: the client of an approved file, who declares their move from step 1 (INV-100).
  if (run.journey === 'J6') return finished(tx, run.id, { holderId })
  if (run.entry === 'adviser') return finished(tx, run.id, { holderId })

  // Steps 1 to 3, as Julien Abadie takes them (PAR-31, PAR-32): the order, filled, attested
  // with his suitability report, which sends it to sign (N1 to the client, the e-mail the
  // client's entry starts from: the preparation's before it are let go first).
  const taken = daysBefore(now, 0, -90)
  const adviser = await as(ADVISER, 'partner', taken)
  const order = need(
    await createDraft(db, adviser, {
      holderId,
      shareClassId: J1_ORDER.shareClassId,
      amount: J1_ORDER.amount,
      entryFeeBp: J1_ORDER.entryFeeBp,
    }),
  )
  need(
    await fill(db, adviser, order.id, {
      answers: {
        paymentMethod: 'transfer',
        taxToDiscuss: false,
        solicitation: false,
        suitabilityAssessedOn: isoDay(taken),
      },
    }),
  )
  const report = await suitabilityReport(tx, adviser, run.id, client, order.id, taken, storage)
  await letGo(tx, run.id)
  need(await act(db, adviser, order.id, 'attest', { reportDocumentId: report }))
  if (run.entry === 'client') return finished(tx, run.id, { holderId }, true)

  // Step 4, as the client takes it (INV-50 to INV-55): the key information document, the
  // declarations, the signature. Its screening finds the namesake (`files/namesakes.ts`).
  const signed = daysBefore(now, 0, -60)
  const signer = await me(signed)
  need(await openKid(db, signer, order.id, await kidVersion(tx, order.fundId, order.shareClassId)))
  need(await acceptDeclarations(db, signer, order.id, DECLARATION_GROUPS))
  need(
    await readAndSign(db, signer, order.id, {
      secret,
      storage,
      input: { screening: DEMO_PROVIDER },
    }),
  )
  if (run.entry !== 'middle') {
    // Step 5 (BO-21): the middle office checks the order; the match still holds it.
    const middle = await as(MIDDLE, 'backoffice', daysBefore(now, 0, -30))
    need(await seeAll(db, middle, order.id))
    need(await act(db, middle, order.id, 'check'))
  }
  if (run.entry === 'payment') {
    // Step 6 (BO-40, BO-43): compliance clears the namesake; the order waits for its payment.
    const [hit] = await tx
      .select({ id: t.screeningHit.id })
      .from(t.screeningHit)
      .innerJoin(t.screeningRun, eq(t.screeningRun.id, t.screeningHit.runId))
      .where(
        and(
          eq(t.screeningRun.investorFileId, client.fileId),
          eq(t.screeningHit.decision, 'pending'),
        ),
      )
    const cleared = await as(COMPLIANCE, 'backoffice', daysBefore(now, 0, -15))
    for (const h of hit ? [hit] : [])
      need(await decideHit(db, cleared, h.id, 'cleared', NAMESAKE_CLEARED))
  }
  return finished(tx, run.id, { holderId })
}

type As = (
  userId: string,
  audience: 'investor' | 'partner' | 'backoffice',
  at: Date,
) => Promise<Writer>

/**
 * J10 (foundations 8.4): the night after the identity document's end opens the file's update
 * (`ageBlocks`, as the schedule writes it). Then, for the later entries, step 1 as Julien Abadie
 * takes it (PAR-26 « Relancer »: the e-mail the client's entry starts from), and steps 2 and 3 as
 * the client takes them (INV-106): the new piece, its identity block, the rest confirmed as it
 * stands, the update sent with their code, which puts it in compliance's review.
 */
async function renew(
  tx: Tx,
  db: Database,
  run: { id: string; entry: string },
  client: Client,
  ctx: {
    as: As
    me: (at: Date) => Promise<Writer>
    now: Date
    secret: string
    config: InvitationConfig
    storage: Storage | null
  },
): Promise<PreparedFile> {
  const { as, me, now, secret, config, storage } = ctx
  const holderId = client.holderId
  // As the night writes it (`machine/scheduler.ts`): the administrator, the scheduler beside them.
  const night = daysBefore(now, 1)
  const scheduler = writer(
    await loadRights(tx, { sessionId: 'scheduler', userId: ADMIN, audience: 'backoffice' }, night),
    { source: 'system', serviceKind: 'scheduler', now: night },
  )
  await ageBlocks(tx, scheduler, { fileId: client.fileId })
  if (run.entry === 'adviser') return finished(tx, run.id, { holderId })
  await letGo(tx, run.id)
  need(
    await remindFileReview(
      db,
      await as(ADVISER, 'partner', daysBefore(now, 0, -90)),
      holderId,
      config,
    ),
  )
  if (run.entry === 'client') return finished(tx, run.id, { holderId }, true)

  const at = daysBefore(now, 0, -60)
  const w = await me(at)
  const piece = renewedPiece(pieceClient(client, at), at)
  const [doc] = await tx
    .insert(t.document)
    .values({
      class: 'kyc',
      category: PIECE_CATEGORY.identity,
      title: PIECE_TITLE.identity,
      holderId,
      investorFileId: client.fileId,
      visibility: 'holder',
      ...(await pieceFile(run.id, 'identity', piece, at, storage)),
      source: 'upload',
      uploadedBy: client.userId,
      publishedAt: at,
      createdAt: at,
    })
    .returning({ id: t.document.id })
  const documentId = doc?.id as string
  await added(tx, w, documentId, holderId, PIECE_CATEGORY.identity, null, at)
  const blocks = await tx
    .select()
    .from(t.fileBlock)
    .where(and(eq(t.fileBlock.investorFileId, client.fileId), isNull(t.fileBlock.supersededAt)))
  const identity = blocks.find((b) => b.kind === 'identity')
  const data = (identity?.data ?? {}) as Record<string, unknown>
  need(
    await saveBlock(db, w, client.fileId, {
      kind: 'identity',
      validUntil: piece.idExpiresOn,
      data: {
        ...data,
        idDocument: {
          ...(data.idDocument as Record<string, unknown>),
          number: piece.idNumber,
          issuedOn: piece.idIssuedOn,
          expiresOn: piece.idExpiresOn,
          effectiveExpiresOn: piece.idExpiresOn,
          documentId,
          backDocumentId: documentId,
          receivedOn: isoDay(at),
        },
      },
    }),
  )
  for (const block of blocks.filter((b) => b.kind !== 'identity'))
    need(await confirmBlock(db, w, block.id))
  const code = need(await requestFileCode(db, w, client.fileId, secret))
  need(
    await confirmFile(
      db,
      await me(daysBefore(now, 0, -55)),
      client.fileId,
      { code: code.code },
      secret,
      NO_MATCH,
    ),
  )
  return finished(tx, run.id, { holderId })
}

/**
 * J2 (PAR-22, PAR-24, INV-41 to INV-48). The adviser's entry starts with no client: the visitor
 * creates them. The client's starts from the invitation the adviser's sending raised (steps 1 and
 * 2 as Julien Abadie takes them: the client typed, the first page of their file filled from their
 * identity document, the file sent to them); compliance's, from the file the client completed and
 * sent with their code (steps 3 and 4). Within the last two hours: a file made today.
 */
async function typedFile(
  tx: Tx,
  db: Database,
  run: { id: string; journey: string; entry: string; clientEmail: string },
  ctx: {
    as: As
    now: Date
    secret: string
    config: InvitationConfig
    storage: Storage | null
  },
): Promise<PreparedFile> {
  if (run.entry === 'adviser') return { holderId: null }
  const { as, now, secret, config, storage } = ctx
  const typed = daysBefore(now, 0, -120)
  const client = await newClient(tx, db, run, config, typed)
  const holderId = client.holderId
  const adviser = await as(ADVISER, 'partner', typed)
  const piece = pieceClient(client, typed)
  const id = await filePiece(tx, adviser, {
    runId: run.id,
    c: client,
    kind: 'identity',
    client: piece,
    at: typed,
    storage,
    by: ADVISER,
  })
  const [identity] = blocksOf(client, { client: piece, identity: id }, typed)
  if (!identity) throw new Error('prepareRun: no identity block')
  // Seen in the meeting (PAR-24, « Origine de la pièce »), not uploaded by the client.
  const document = { ...(identity.data.idDocument as Record<string, unknown>), source: 'meeting' }
  need(
    await saveBlock(db, adviser, client.fileId, {
      ...identity,
      data: { ...identity.data, idDocument: document },
    }),
  )
  await letGo(tx, run.id)
  need(
    await sendToHolder(
      db,
      await as(ADVISER, 'partner', daysBefore(now, 0, -110)),
      client.fileId,
      { locale: 'fr' },
      config,
    ),
  )
  if (run.entry === 'client') return finished(tx, run.id, { holderId }, true)

  const userId = await enter(tx, db, client, config, daysBefore(now, 0, -90))
  const at = daysBefore(now, 0, -80)
  // The client's rights as they stood then: their grant starts with the invitation taken.
  const rightsAt = (when: Date) =>
    loadRights(tx, { sessionId: 'demo', userId, audience: 'investor' }, when)
  const w = writer(await rightsAt(at), { now: at })
  const filed = (kind: 'address' | 'bank') =>
    filePiece(tx, w, { runId: run.id, c: client, kind, client: piece, at, storage, by: userId })
  const pieces = {
    client: piece,
    identity: id,
    address: await filed('address'),
    bank: await filed('bank'),
  }
  for (const block of blocksOf(client, pieces, at).filter((b) => b.kind !== 'identity'))
    need(await saveBlock(db, w, client.fileId, block))
  // The first page, as the adviser filled it: hers to confirm (INV-48).
  const [typedBlock] = await tx
    .select({ id: t.fileBlock.id })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, client.fileId),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  if (typedBlock) need(await confirmBlock(db, w, typedBlock.id))
  const code = need(await requestFileCode(db, w, client.fileId, secret))
  need(
    await confirmFile(
      db,
      writer(await rightsAt(daysBefore(now, 0, -75)), { now: daysBefore(now, 0, -75) }),
      client.fileId,
      { code: code.code },
      secret,
      NO_MATCH,
    ),
  )
  return finished(tx, run.id, { holderId })
}

/** The preparation's e-mails, let go: the run's mailbox starts with the journey. */
async function letGo(tx: Tx, runId: string) {
  await tx.delete(t.outboxMessage).where(eq(t.outboxMessage.journeyRunId, runId))
}

async function finished(tx: Tx, runId: string, file: PreparedFile, keep = false) {
  if (!keep) await letGo(tx, runId)
  return file
}

/**
 * J4 (INV-102, BO-25, PAR-20): a client who came alone (INV-05), with an approved file and one
 * order made alone (VCE 3, part A, signed), so that step 4 has a subscription to show the firm.
 * Then, for the later entries, step 1 as she takes it (« Être mis en relation », from « Mon
 * conseiller », no fund) and step 2 as Grégoire Aubertin-Lesueur takes it (Hélianthe
 * Patrimoine, Julien Abadie): the firm's adviser is told, the e-mail to her is let go.
 */
async function introduce(
  tx: Tx,
  db: Database,
  run: { id: string; entry: string },
  client: Client,
  ctx: {
    as: As
    me: (at: Date) => Promise<Writer>
    now: Date
    secret: string
    storage: Storage | null
  },
): Promise<PreparedFile> {
  const { as, me, now, secret, storage } = ctx
  const holderId = client.holderId
  await directOrder(tx, db, holderId, { me, at: daysBefore(now, 10), secret, storage })
  if (run.entry === 'client') return finished(tx, run.id, { holderId })
  const asked = need(await requestIntroduction(db, await me(daysBefore(now, 0, -90)), {}))
  if (run.entry === 'sales') return finished(tx, run.id, { holderId })
  need(
    await proposeIntroduction(
      db,
      await as(SALES, 'backoffice', daysBefore(now, 0, -60)),
      asked.id,
      {
        adviserFirmId: seedId('organisation', 'firm-helianthe'),
        adviserUserId: ADVISER,
        message: INTRODUCTION_MESSAGE,
      },
    ),
  )
  return finished(tx, run.id, { holderId })
}

/**
 * J5 (INV-26, PAR-21, BO-83): a client of Julien Abadie who holds units of VCE 3, part A, the
 * evergreen fund whose rules open monthly redemptions: J1's order, taken two months ago,
 * signed, checked, paid and its units issued at the NAV of its cut-off, as each actor did it.
 * Then, for the middle office's entry, step 1 as the client takes it: half her units asked back,
 * confirmed with her code (INV-26).
 */
async function hold(
  tx: Tx,
  db: Database,
  run: { id: string; entry: string },
  client: Client,
  ctx: {
    as: As
    me: (at: Date) => Promise<Writer>
    now: Date
    secret: string
    storage: Storage | null
  },
): Promise<PreparedFile> {
  const { as, me, now, secret, storage } = ctx
  const holderId = client.holderId
  const order =
    run.entry === 'adviser'
      ? await advisedOrder(tx, db, run.id, client, {
          as,
          me,
          at: daysBefore(now, 60),
          secret,
          storage,
        })
      : await directOrder(tx, db, holderId, { me, at: daysBefore(now, 60), secret, storage })
  const middle = await as(MIDDLE, 'backoffice', daysBefore(now, 58))
  need(await seeAll(db, middle, order.id))
  need(await act(db, middle, order.id, 'check'))
  need(
    await simulateIncoming(
      db,
      await as(MIDDLE, 'backoffice', daysBefore(now, 57)),
      order.id,
      'exact',
    ),
  )
  // The units, at the class's last NAV a month ago: its withdrawal period long over.
  const issuedAt = daysBefore(now, 30)
  const [nav] = await tx
    .select({ date: t.nav.date })
    .from(t.nav)
    .where(and(eq(t.nav.shareClassId, J1_ORDER.shareClassId), lte(t.nav.date, isoDay(issuedAt))))
    .orderBy(desc(t.nav.date))
    .limit(1)
  const issued = need(
    await centralise(
      db,
      await as(MIDDLE, 'backoffice', issuedAt),
      // Her notice is filed with the units; without a store its bytes go nowhere, as a piece's.
      storage ?? memoryStorage(),
      { shareClassId: J1_ORDER.shareClassId, cutOffDate: nav?.date ?? isoDay(issuedAt) },
      order.id,
    ),
  )
  if (issued.issued.length !== 1) throw new Error('prepareRun: J5’s units were not issued')
  if (run.entry !== 'middle') return finished(tx, run.id, { holderId })
  // Step 1 (INV-26): half her units, asked back and confirmed with her code.
  const asking = await me(daysBefore(now, 0, -60))
  const ask = {
    shareClassId: J1_ORDER.shareClassId,
    kind: 'units',
    unitsScaled: Math.floor((issued.issued[0]?.unitsScaled ?? 0) / 2),
  }
  const code = need(await requestRedemptionCode(db, asking, holderId, ask, secret))
  need(await askRedemption(db, asking, holderId, ask, { code: code.code }, secret))
  return finished(tx, run.id, { holderId })
}

/** J4 and J5 from the client or the middle office: a client who came alone (INV-05). */
const alone = (run: { journey: string; entry: string }) =>
  run.journey === 'J4' || (run.journey === 'J5' && run.entry !== 'adviser')

/**
 * Her order made alone (INV-30 to INV-55): VCE 3, part A, 30 000 €, her test (a warning she
 * acknowledges), the key information, her declarations, then her signature.
 */
async function directOrder(
  tx: Tx,
  db: Database,
  holderId: string,
  ctx: { me: (at: Date) => Promise<Writer>; at: Date; secret: string; storage: Storage | null },
) {
  const { me, at, secret, storage } = ctx
  const signer = await me(at)
  const order = need(
    await createDraft(db, signer, {
      holderId,
      shareClassId: J1_ORDER.shareClassId,
      amount: J1_ORDER.amount,
    }),
  )
  need(await fill(db, signer, order.id, { answers: { paymentMethod: 'transfer' } }))
  // INV-46, INV-47: her test, two knowledge answers wrong, a warning she acknowledges.
  need(await takeTest(db, signer, order.id, DIRECT_TEST, storage))
  need(await acknowledgeResult(db, signer, order.id, storage))
  need(await openKid(db, signer, order.id, await kidVersion(tx, order.fundId, order.shareClassId)))
  need(await acceptDeclarations(db, signer, order.id, DECLARATION_GROUPS))
  need(await act(db, signer, order.id, 'complete'))
  need(
    await readAndSign(db, await me(new Date(at.getTime() + 300_000)), order.id, {
      secret,
      storage,
      input: { screening: NO_MATCH },
    }),
  )
  return order
}

/** J1's order as Julien Abadie takes it (PAR-31, PAR-32), then signed by the client (INV-55). */
async function advisedOrder(
  tx: Tx,
  db: Database,
  runId: string,
  client: Client,
  ctx: {
    as: As
    me: (at: Date) => Promise<Writer>
    at: Date
    secret: string
    storage: Storage | null
  },
) {
  const { as, me, at, secret, storage } = ctx
  const adviser = await as(ADVISER, 'partner', at)
  const order = need(
    await createDraft(db, adviser, {
      holderId: client.holderId,
      shareClassId: J1_ORDER.shareClassId,
      amount: J1_ORDER.amount,
      entryFeeBp: J1_ORDER.entryFeeBp,
    }),
  )
  need(
    await fill(db, adviser, order.id, {
      answers: {
        paymentMethod: 'transfer',
        taxToDiscuss: false,
        solicitation: false,
        suitabilityAssessedOn: isoDay(at),
      },
    }),
  )
  const report = await suitabilityReport(tx, adviser, runId, client, order.id, at, storage)
  need(await act(db, adviser, order.id, 'attest', { reportDocumentId: report }))
  const signer = await me(new Date(at.getTime() + DAY))
  need(await openKid(db, signer, order.id, await kidVersion(tx, order.fundId, order.shareClassId)))
  need(await acceptDeclarations(db, signer, order.id, DECLARATION_GROUPS))
  need(await readAndSign(db, signer, order.id, { secret, storage, input: { screening: NO_MATCH } }))
  return order
}

/** J4's own test (INV-46): two knowledge answers wrong, a warning to acknowledge (INV-47). */
const DIRECT_TEST = {
  K1: 'a',
  K2: 'c',
  K3: 'a',
  K4: 'b',
  K5: 'c',
  E1: ['shares', 'funds'],
  E2: '1_2',
  E3: '5k_20k',
  E4: 'no',
  O1: 'yes',
  O2: 'limited',
  O3: 'long_term_growth',
  // #35: an ELTIF's thirteenth question; left out by any other fund's test.
  S1: 'no',
}

/** Grégoire Aubertin-Lesueur's words to her (BO-25-relation): no amount, no fund name. */
const INTRODUCTION_MESSAGE =
  'Bonjour, je vous propose Julien Abadie, conseiller du cabinet Hélianthe Patrimoine, qui pourra vous accompagner. Il prendra contact avec vous.'

/**
 * INV-05: J4's client came alone, at the run's address, from the reserve's next name; their
 * account, holder and draft file are born as a direct sign-up makes them.
 */
async function directClient(
  tx: Tx,
  run: { id: string; clientEmail: string },
  at: Date,
): Promise<Client> {
  // Every creation of a client waits on the one before: the count holds.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(3, 0)`)
  const [made] = await tx
    .select({ n: count() })
    .from(t.journeyRun)
    .where(and(isNotNull(t.journeyRun.holderId), ne(t.journeyRun.journey, 'J1')))
  const n = made?.n ?? 0
  const person = personOf(RESERVE, n)
  const userId = await bornDirect(
    tx,
    {
      email: run.clientEmail,
      firstNames: person.firstNames,
      lastName: person.lastName,
      phone: phoneOf(n),
      consentAt: at.toISOString(),
    },
    at,
  )
  const [own] = userId
    ? await tx
        .select({ holderId: t.accessGrant.holderId, fileId: t.investorFile.id })
        .from(t.accessGrant)
        .innerJoin(t.investorFile, eq(t.investorFile.holderId, t.accessGrant.holderId))
        .where(and(eq(t.accessGrant.userId, userId), eq(t.accessGrant.role, 'signatory')))
    : []
  if (!userId || !own?.holderId) throw new Error('prepareRun: the direct client was not created')
  return {
    person,
    birthDate: person.birthDate,
    n,
    holderId: own.holderId,
    fileId: own.fileId,
    userId,
    email: run.clientEmail,
  }
}

/** The client made from the reserve, with their account and their draft file. */
type Client = {
  person: ReservePerson
  /** The round's date of birth and the file's own reference numbers. */
  birthDate: string
  n: number
  holderId: string
  fileId: string
  userId: string
  email: string
  /** The identity document's end, when the journey sets it (J10: two days before the start). */
  idExpiresOn?: string
}

/**
 * PAR-22 then INV-03: Julien Abadie creates the client and invites them; their account is born
 * at the run's address as `requestCode` writes it, and takes the invitation. The reserve's next
 * name (J1: the look-alikes' list, whose namesakes its step 6 clears); a name and a date of birth
 * the platform already knows (a round of the reserve not reset yet) takes the next. J2's client
 * is typed (« Saisir les informations ») under the run's own name (`runPerson`), and has no
 * account until their entry takes the invitation (`enter`).
 */
async function newClient(
  tx: Tx,
  db: Database,
  run: { id: string; journey: string; clientEmail: string },
  config: InvitationConfig,
  at: Date,
): Promise<Client> {
  // Every creation of a client waits on the one before (`createClient`): the count holds.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(3, 0)`)
  const typed = run.journey === 'J2'
  const list = run.journey === 'J1' ? LOOKALIKES : RESERVE
  const [made] = await tx
    .select({ n: count() })
    .from(t.journeyRun)
    .where(
      and(
        isNotNull(t.journeyRun.holderId),
        run.journey === 'J1' ? eq(t.journeyRun.journey, 'J1') : ne(t.journeyRun.journey, 'J1'),
      ),
    )
  const adviser = writer(
    await loadRights(tx, { sessionId: 'demo', userId: ADVISER, audience: 'partner' }),
    { now: at },
  )
  const first = typed ? runPerson(run.id).n : (made?.n ?? 0)
  for (let n = first; n < first + 2 * list.length; n++) {
    const person = personOf(list, n)
    const created = await createClient(db, adviser, config, {
      civility: person.civility,
      firstNames: person.firstNames,
      lastName: person.lastName,
      birthDate: person.birthDate,
      email: run.clientEmail,
      // J2's the run's own (`exampleOf`), whatever name a collision moved it to.
      mobilePhone: phoneOf(typed ? first : n),
      locale: 'fr',
      ...(typed
        ? { entryMode: 'type' as const }
        : {
            entryMode: 'invite' as const,
            message: `Bonjour ${person.firstNames}, voici votre accès à l’espace investisseur pour compléter votre dossier.`,
          }),
    })
    if (!created.ok) {
      const fields = 'fields' in created ? (created.fields as Record<string, string>) : {}
      if (fields.client === 'cannot_create_here' || fields.email === 'client_exists') continue
      throw new Refused(created)
    }
    const { holderId, fileId } = created.value
    const client = {
      person,
      birthDate: person.birthDate,
      n,
      holderId,
      fileId,
      userId: '',
      email: run.clientEmail,
    }
    if (typed) return client
    return {
      ...client,
      userId: await enter(tx, db, client, config, new Date(at.getTime() + 600_000)),
    }
  }
  throw new Error('prepareRun: no name of the reserve is free')
}

/**
 * INV-03, INV-04: the client's account is born at the run's address as `requestCode` writes it,
 * and takes the invitation the e-mail carries.
 */
async function enter(
  tx: Tx,
  db: Database,
  client: Pick<Client, 'person' | 'email'>,
  config: InvitationConfig,
  opened: Date,
): Promise<string> {
  const account = await insertInvestorAccount(tx, {
    email: client.email,
    name: `${client.person.firstNames} ${client.person.lastName}`,
    locale: 'fr',
    now: opened,
  })
  if (!account) throw new Error('prepareRun: the client’s account was not created')
  await recordAccountCreated(tx, account.id, opened, 'invitation')
  need(
    await accept(
      db,
      writer(
        await loadRights(tx, { sessionId: 'demo', userId: account.id, audience: 'investor' }),
        { now: new Date(opened.getTime() + 60_000) },
      ),
      config,
      { token: await sentToken(tx, config, client.email) },
    ),
  )
  return account.id
}

/** The token the invitation carries, read as the e-mail's reader would. */
async function sentToken(tx: Tx, config: InvitationConfig, email: string): Promise<string> {
  const [mail] = await tx
    .select({ params: t.outboxMessage.params })
    .from(t.outboxMessage)
    .where(eq(t.outboxMessage.recipientAddress, email))
    .orderBy(desc(t.outboxMessage.createdAt))
    .limit(1)
  const { link } = unseal(config.secret, mail?.params.sealed as string) as { link: string }
  return new URL(link).searchParams.get('token') as string
}

type Pieces = Record<Exclude<PieceKind, 'suitability'>, string> & { client: PieceClient }

/** INV-41 to INV-45 « Pièce d'abord »: the client's three pieces, deposited in their file. */
async function documents(
  tx: Tx,
  w: Writer,
  runId: string,
  c: Client,
  at: Date,
  storage: Storage | null,
): Promise<Pieces> {
  const client = pieceClient(c, at)
  const filed = (kind: Exclude<PieceKind, 'suitability'>) =>
    filePiece(tx, w, { runId, c, kind, client, at, storage, by: c.userId })
  return {
    client,
    identity: await filed('identity'),
    address: await filed('address'),
    bank: await filed('bank'),
  }
}

/** A piece of the client's file, made for them, filed as its upload files it, with its line. */
async function filePiece(
  tx: Tx,
  w: Writer,
  p: {
    runId: string
    c: Pick<Client, 'holderId' | 'fileId'>
    kind: Exclude<PieceKind, 'suitability'>
    client: PieceClient
    at: Date
    storage: Storage | null
    /** Who deposited it: the client, or the adviser who filled the file for them (PAR-24). */
    by: string
  },
) {
  const [doc] = await tx
    .insert(t.document)
    .values({
      class: 'kyc',
      category: PIECE_CATEGORY[p.kind],
      title: PIECE_TITLE[p.kind],
      holderId: p.c.holderId,
      investorFileId: p.c.fileId,
      visibility: 'holder',
      ...(await pieceFile(p.runId, p.kind, p.client, p.at, p.storage)),
      source: 'upload',
      uploadedBy: p.by,
      publishedAt: p.at,
      createdAt: p.at,
    })
    .returning({ id: t.document.id })
  await added(tx, w, doc?.id as string, p.c.holderId, PIECE_CATEGORY[p.kind], null, p.at)
  return doc?.id as string
}

/** PAR-32: the adviser's suitability report, filed on the order as the attestation files it. */
async function suitabilityReport(
  tx: Tx,
  w: Writer,
  runId: string,
  c: Client,
  orderId: string,
  at: Date,
  storage: Storage | null,
) {
  const client: PieceClient = {
    ...pieceClient(c, at),
    order: { fund: J1_ORDER.fund, amount: '30 000 €', fee: '2 %' },
  }
  const [doc] = await tx
    .insert(t.document)
    .values({
      class: 'personal',
      category: PIECE_CATEGORY.suitability,
      title: PIECE_TITLE.suitability,
      holderId: c.holderId,
      subscriptionId: orderId,
      visibility: 'holder',
      ...(await pieceFile(runId, 'suitability', client, at, storage)),
      source: 'upload',
      uploadedBy: ADVISER,
      publishedAt: at,
      createdAt: at,
    })
    .returning({ id: t.document.id })
  await added(tx, w, doc?.id as string, c.holderId, PIECE_CATEGORY.suitability, orderId, at)
  return doc?.id as string
}

/** A piece's line on the timeline, as the upload service writes it (`document.added`, rule 7). */
async function added(
  tx: Tx,
  w: Writer,
  documentId: string,
  holderId: string,
  category: string,
  subscriptionId: string | null,
  at: Date,
) {
  await record(tx, w, {
    subjectType: 'document',
    subjectId: documentId,
    holderId,
    action: 'document.added',
    after: { category, subscriptionId, receivedAt: isoDay(at) },
  })
}

/** The version of the class's key information document, as INV-51 opens it. */
async function kidVersion(tx: Tx, fundId: string | null, classId: string | null) {
  const docs = fundId
    ? await tx
        .select({
          id: t.document.id,
          shareClassId: t.document.shareClassId,
          publishedAt: t.document.publishedAt,
        })
        .from(t.document)
        .where(
          and(
            eq(t.document.fundId, fundId),
            eq(t.document.category, 'kid'),
            isNull(t.document.deletedAt),
          ),
        )
    : []
  const kid = docs.find((d) => d.shareClassId === classId) ?? docs.find((d) => !d.shareClassId)
  return kid ? (kid.publishedAt?.toISOString() ?? kid.id) : 'demo'
}
