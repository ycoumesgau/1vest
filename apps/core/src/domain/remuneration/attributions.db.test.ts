import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getHolder } from '../reads'
import { holderHistory } from '../reads/history'
import { listPositions } from '../reads/positions'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { record } from '../write'
import {
  ATTRIBUTION_CHANGED,
  changeAttribution,
  getAttributionHistory,
  getAttributions,
  type InstructionRead,
  keepWithoutFirm,
  NO_INSTRUCTION,
  prepareInstructionUpload,
  readInstruction,
} from './attributions'
import { previewRun, runChoices } from './run'

/**
 * BO-85 « Attributions » (D3 v145): what is to attribute, the changes of firm, the history of a
 * holding, a change on the client's instruction and « Sans cabinet », and BO-84's next preview
 * following them. The seed issues 2026 Q1 and Q2; Q3 is open.
 */
let kit: Kit
const NOW = new Date('2026-12-01T10:00:00.000Z')
const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const HELIANTHE = seedId('organisation', 'firm-helianthe')
const LORMEL = seedId('organisation', 'firm-lormel')
const TESSIER = seedId('organisation', 'firm-tessier')
const VAUCLAIR = seedId('organisation', 'firm-vauclair')
const VCE_A = shareClassId('onevest-capital-europe-3', 'A')
const IEC_A = shareClassId('qorval-founders-club', 'A')
const ANTOINE = seedId('holder', 'client-antoine-mercadier')
const PAILLARD = seedId('holder', 'client-tessier-1')
const ROUVIERE = seedId('holder', 'client-tessier-2')
const CASTEL = seedId('holder', 'client-castel')
const DELCOURT = seedId('holder', 'client-delcourt')
const VASSEUR = seedId('holder', 'client-1')
const MARSAC = seedId('holder', 'client-vauclair-1')
const TESSIER_HEAD = seedId('user', 'tessier-head')
const VAUCLAIR_HEAD = seedId('user', 'vauclair-head')
const op = (key: string) => seedId('operation', `${key}:qorval-founders-club`)
const GIVER_CASTEL = seedId('holder', 'giver-castel')
/** Whether a firm's adviser reads the holder (`holder.read`). */
const reads = async (user: string, holderId: string) =>
  (await getHolder(kit.db, (await kit.as(user, 'partner', NOW)).rights, holderId)).ok

let read: InstructionRead = NO_INSTRUCTION
const engine = { instruction: async () => read }
const middle = () => kit.as(PEOPLE.middle, 'backoffice', NOW)

async function drop() {
  const w = await middle()
  const { key } = value(
    await prepareInstructionUpload(kit.db, w, kit.storage, {
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  kit.storage.objects.set(key, PDF)
  return { key, mimeType: 'application/pdf', title: 'instruction.pdf' }
}

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

describe('BO-85 « Attributions »', () => {
  it('is the middle office’s only', async () => {
    // One instruction dropped by the middle office: no one else reads it or files it.
    const dropped = await drop()
    for (const [who, audience] of [
      [PEOPLE.compliance, 'backoffice'],
      [PEOPLE.sales, 'backoffice'],
      [seedId('user', 'adviser-admin'), 'partner'],
      [PEOPLE.client, 'investor'],
    ] as const) {
      const w = await kit.as(who, audience, NOW)
      const got = [
        await getAttributions(kit.db, w.rights, NOW),
        await getAttributionHistory(kit.db, w.rights, {
          holderId: ANTOINE,
          shareClassId: VCE_A,
        }),
        await prepareInstructionUpload(kit.db, w, kit.storage, {
          mimeType: 'application/pdf',
          sizeBytes: 10,
        }),
        await keepWithoutFirm(kit.db, w, { operationId: op('client-delcourt'), reason: 'x' }),
        await readInstruction(kit.db, w, kit.storage, engine, dropped),
        await changeAttribution(kit.db, w, kit.storage, {
          holderId: PAILLARD,
          shareClassId: IEC_A,
          firmId: VAUCLAIR,
          effectiveOn: '2026-09-01',
          reason: 'x',
          ...dropped,
        }),
      ].map((o) => (o.ok ? 'ok' : o.status))
      expect(got.every((s) => s === 403 || s === 404)).toBe(true)
    }
  })

  it('lists the transfers no firm carries and the holdings of a firm whose agreement ended', async () => {
    const view = value(await getAttributions(kit.db, (await middle()).rights, NOW))
    expect(view.earliestOn).toBe('2026-07-01')
    const rows = view.toAttribute.map((x) => [x.holderName, x.kind, x.firm?.name ?? null])
    expect(rows).toEqual(
      expect.arrayContaining([
        ['Honorine Castel', 'transfer', null],
        ['Firmin Delcourt', 'transfer', null],
        ['Aurore Paillard', 'agreement_ended', 'Cabinet Tessier Conseil'],
        ['Thibault Rouvière', 'agreement_ended', 'Cabinet Tessier Conseil'],
      ]),
    )
    const paillard = view.toAttribute.find((x) => x.holderId === PAILLARD)
    expect(paillard?.firm?.endedOn).toBe('2026-06-30')
    // The transfer brought 10 units of QFC A, still held; a firm's own clients are not listed.
    const castel = view.toAttribute.find((x) => x.holderId === CASTEL)
    expect(castel?.unitsScaled).toBe(10 * 10 ** (castel?.class.unitDecimals ?? 0))
    // Who gave them (D3 v172 « Donation de Maurice Castel, client d'… »), as the ledger says.
    expect(castel?.from).toEqual({
      kind: 'donation',
      name: 'Maurice Castel',
      civility: 'M.',
      firm: { id: TESSIER, name: 'Cabinet Tessier Conseil' },
    })
    expect(view.toAttribute.find((x) => x.holderId === DELCOURT)?.from).toEqual({
      kind: 'sale',
      name: 'Lucienne Delcourt',
      civility: 'Mme',
      firm: null,
    })
    expect(paillard?.from).toBe(null)
    // Only a transfer names a giver, both parts or neither, never its own holder.
    const refused = (set: Partial<typeof t.operation.$inferInsert>, id: string) =>
      kit.db
        .update(t.operation)
        .set(set)
        .where(eq(t.operation.id, id))
        .then(
          () => 'updated',
          (error) => (error as { cause?: { constraint?: string } }).cause?.constraint,
        )
    const [bought] = await kit.db
      .select({ id: t.operation.id })
      .from(t.operation)
      .where(and(eq(t.operation.holderId, VASSEUR), eq(t.operation.type, 'subscription')))
      .limit(1)
    const subscription = bought?.id ?? ''
    expect([
      await refused({ transferKind: 'donation' }, subscription),
      await refused({ counterpartyHolderId: CASTEL }, subscription),
      await refused({ counterpartyHolderId: null }, op('client-castel')),
      await refused({ transferKind: null }, op('client-castel')),
      await refused({ counterpartyHolderId: CASTEL }, op('client-castel')),
    ]).toEqual(Array(5).fill('operation_transfer_parts'))
    // The link between the two holders reaches no partner: the receiver's firm reads her
    // holding, never who gave it.
    const vauclair = (await kit.as(VAUCLAIR_HEAD, 'partner', NOW)).rights
    const served = JSON.stringify([
      value(await getHolder(kit.db, vauclair, CASTEL)),
      value(await listPositions(kit.db, vauclair, CASTEL)),
    ])
    expect(served.includes('Maurice')).toBe(false)
    expect(served.includes(GIVER_CASTEL)).toBe(false)
    expect(served.includes('counterparty')).toBe(false)
    expect(view.toAttribute.some((x) => x.firm?.id === HELIANTHE)).toBe(false)
    // The Mercadiers' change of the seed: Lormel, then Hélianthe from 16/08/2026.
    const antoine = view.changes.find((c) => c.holderId === ANTOINE)
    expect(antoine).toMatchObject({
      firm: { id: HELIANTHE },
      before: { id: LORMEL },
      origin: 'change',
      effectiveOn: '2026-08-16',
    })
    // A firm whose agreement ended is not offered; one in force is, with the classes it opens.
    expect(view.firms.some((f) => f.id === TESSIER)).toBe(false)
    expect(view.firms.find((f) => f.id === VAUCLAIR)?.classes.map((c) => c.shareClassId)).toEqual([
      IEC_A,
    ])
  })

  it('tells a holding’s history and splits the quarter of its change to the day', async () => {
    const h = value(
      await getAttributionHistory(kit.db, (await middle()).rights, {
        holderId: ANTOINE,
        shareClassId: VCE_A,
      }),
    )
    expect(h.rows.map((r) => [r.firm.id, r.startsOn, r.endsOn])).toEqual([
      [LORMEL, '2026-07-01', '2026-08-15'],
      [HELIANTHE, '2026-08-16', null],
    ])
    expect(h.withoutFirm).toBeNull()
    expect(h.split).toEqual({
      year: 2026,
      q: 3,
      firms: [
        { id: LORMEL, name: 'Cabinet Lormel Conseil', days: 46 },
        { id: HELIANTHE, name: 'Hélianthe Patrimoine', days: 46 },
      ],
    })
  })

  it('reads the instruction and proposes the holding, the firm, the day and the reason', async () => {
    read = {
      holderName: 'Aurore PAILLARD',
      fund: 'Qorval Founders Club',
      classCode: 'A',
      newFirm: 'Cabinet Vauclair Finance',
      formerFirm: 'Tessier Conseil',
      effectiveOn: '2026-09-01',
      signedOn: '2026-08-20',
      reason: 'La cliente a rejoint le cabinet Vauclair Finance.',
      page: 1,
    }
    const w = await middle()
    const proposal = value(await readInstruction(kit.db, w, kit.storage, engine, await drop()))
    expect(proposal).toEqual({
      holding: { holderId: PAILLARD, shareClassId: IEC_A, firmId: TESSIER },
      firmId: VAUCLAIR,
      effectiveOn: '2026-09-01',
      signedOn: '2026-08-20',
      reason: 'La cliente a rejoint le cabinet Vauclair Finance.',
      page: 1,
      filled: 4,
    })
    // A key that is not BO-85's is refused before any reading.
    expect(
      refusal(
        await readInstruction(kit.db, w, kit.storage, engine, {
          key: `holders/${PAILLARD}/${seedId('document', 'x')}`,
          mimeType: 'application/pdf',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { key: 'not_an_instruction' } })
  })

  it('refuses a day inside an issued quarter or before the holding, a firm that does not open the class', async () => {
    const w = await middle()
    const base = {
      holderId: PAILLARD,
      shareClassId: IEC_A,
      firmId: VAUCLAIR,
      effectiveOn: '2026-09-01',
      reason: 'La cliente a rejoint le cabinet Vauclair Finance.',
    }
    const cases: [Record<string, unknown>, Record<string, string>][] = [
      [{ effectiveOn: '2026-06-30' }, { effectiveOn: 'issued_period' }],
      [{ firmId: TESSIER }, { firmId: 'not_open' }],
      [{ firmId: LORMEL }, { firmId: 'not_open' }],
      [{ reason: ' ' }, { reason: 'required' }],
      [{ key: undefined }, { key: 'required' }],
      [{ effectiveOn: '2026-07-01' }, { effectiveOn: 'before_start' }],
      [{ instructionOn: '2026-12-02' }, { instructionOn: 'future' }],
    ]
    for (const [change, fields] of cases) {
      const input = { ...base, ...(await drop()), ...change }
      expect(refusal(await changeAttribution(kit.db, w, kit.storage, input))).toMatchObject({
        status: 400,
        fields,
      })
    }
    // Nothing moved.
    const open = await kit.db
      .select()
      .from(t.distributionAttribution)
      .where(eq(t.distributionAttribution.holderId, PAILLARD))
    expect(open.map((r) => [r.adviserFirmId, r.endsOn])).toEqual([[TESSIER, null]])
  })

  it('moves a holding to another firm from its day, with its instruction, and BO-84 follows', async () => {
    // A line of her switch while Tessier advised her (#253): the firm she joins never reads it.
    const may = await kit.as(PEOPLE.middle, 'backoffice', new Date('2026-05-01T10:00:00Z'))
    await kit.db.transaction((tx) =>
      record(tx, may, {
        subjectType: 'holder',
        subjectId: PAILLARD,
        holderId: PAILLARD,
        action: 'holder.direct_orders_shown',
        before: { directOrdersShown: false },
        after: { directOrdersShown: true },
      }),
    )
    const w = await middle()
    const dropped = await drop()
    const got = value(
      await changeAttribution(kit.db, w, kit.storage, {
        holderId: PAILLARD,
        shareClassId: IEC_A,
        firmId: VAUCLAIR,
        effectiveOn: '2026-09-01',
        instructionOn: '2026-08-20',
        reason: 'La cliente a rejoint le cabinet Vauclair Finance.',
        ...dropped,
      }),
    )
    // Her last holding with Tessier moved: she is Vauclair's client (the owner, 05/12/2026), with
    // no referent until its head names one, out of Tessier's household, in one of her own.
    expect(got.clientFollows).toBe(true)
    const [holder] = await kit.db.select().from(t.holder).where(eq(t.holder.id, PAILLARD))
    expect(holder).toMatchObject({ adviserFirmId: VAUCLAIR, referentAdviserId: null })
    const [household] = await kit.db
      .select()
      .from(t.household)
      .where(eq(t.household.id, holder?.householdId ?? ''))
    expect(household?.adviserFirmId).toBe(VAUCLAIR)
    const memberships = await kit.db
      .select()
      .from(t.householdMember)
      .where(eq(t.householdMember.personId, holder?.personId ?? ''))
    expect(memberships.map((m) => [m.adviserFirmId, m.endedOn === null]).sort()).toEqual(
      [
        [TESSIER, false],
        [VAUCLAIR, true],
      ].sort(),
    )
    expect(await reads(VAUCLAIR_HEAD, PAILLARD)).toBe(true)
    expect(await reads(TESSIER_HEAD, PAILLARD)).toBe(false)
    const newFirm = (await kit.as(VAUCLAIR_HEAD, 'partner', NOW)).rights
    const lines = value(await holderHistory(kit.db, newFirm, PAILLARD, { limit: 200 }))
    expect(lines.items.some((l) => l.action === 'holder.direct_orders_shown')).toBe(false)
    const rows = await kit.db
      .select()
      .from(t.distributionAttribution)
      .where(eq(t.distributionAttribution.holderId, PAILLARD))
    const tessier = rows.find((r) => r.adviserFirmId === TESSIER)
    const vauclair = rows.find((r) => r.adviserFirmId === VAUCLAIR)
    expect(tessier?.endsOn).toBe('2026-08-31')
    expect(vauclair).toMatchObject({
      startsOn: '2026-09-01',
      endsOn: null,
      reason: 'adviser_change',
      unitsScaled: tessier?.unitsScaled,
      amount: tessier?.amount,
      evidenceDocumentId: got.documentId,
      authorUserId: PEOPLE.middle,
    })
    // The instruction is the holder's document, the staff's only.
    const [doc] = await kit.db.select().from(t.document).where(eq(t.document.id, got.documentId))
    expect(doc).toMatchObject({
      holderId: PAILLARD,
      visibility: 'staff_only',
      category: 'adviser_change_instruction',
    })
    // Its line, with the reason and the day the client signed.
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, PAILLARD),
          eq(t.timelineEvent.action, ATTRIBUTION_CHANGED),
        ),
      )
    expect(line).toMatchObject({
      reason: 'La cliente a rejoint le cabinet Vauclair Finance.',
      visibleToClient: 'no',
    })
    // Listed among the changes, and no longer to attribute.
    const view = value(await getAttributions(kit.db, w.rights, NOW))
    expect(view.changes.find((c) => c.holderId === PAILLARD)).toMatchObject({
      firm: { id: VAUCLAIR, name: 'Cabinet Vauclair Finance' },
      before: { id: TESSIER },
      origin: 'change',
      effectiveOn: '2026-09-01',
      by: expect.any(String),
      byUserId: w.rights.userId,
      documentId: got.documentId,
      instructionOn: '2026-08-20',
    })
    expect(view.toAttribute.some((x) => x.holderId === PAILLARD)).toBe(false)
    // The same instruction is not filed twice.
    expect(
      refusal(
        await changeAttribution(kit.db, w, kit.storage, {
          holderId: PAILLARD,
          shareClassId: IEC_A,
          firmId: null,
          effectiveOn: '2026-10-01',
          reason: 'x',
          ...dropped,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { key: 'already_filed' } })
    // BO-84's preview of 2026 Q3 shares the quarter between the two firms, to the day.
    const choices = value(await runChoices(kit.db, w.rights, NOW))
    const preview = value(
      await previewRun(
        kit.db,
        w.rights,
        { start: '2026-07-01', end: '2026-09-30', fundIds: choices.funds.map((f) => f.id) },
        NOW,
      ),
    )
    const shared = preview.shared.find((s) => s.holderId === PAILLARD)
    expect(shared?.firms.map((f) => [f.id, f.days])).toEqual([
      [TESSIER, 57],
      [VAUCLAIR, 30],
    ])
  })

  it('gives a transfer to a firm, or keeps one with no firm, and BO-84 no longer flags them', async () => {
    const w = await middle()
    value(
      await changeAttribution(kit.db, w, kit.storage, {
        holderId: CASTEL,
        shareClassId: IEC_A,
        // An id in capitals is the same transfer: it is settled once, below.
        operationId: op('client-castel').toUpperCase(),
        firmId: VAUCLAIR,
        effectiveOn: '2026-07-06',
        reason: 'La cliente désigne le cabinet Vauclair Finance.',
        ...(await drop()),
      }),
    )
    value(
      await keepWithoutFirm(kit.db, w, {
        operationId: op('client-delcourt').toUpperCase(),
        reason: 'Le client n’a désigné aucun cabinet.',
      }),
    )
    // A giver's own line, its units leaving, is no transfer to settle.
    expect(
      refusal(
        await keepWithoutFirm(kit.db, w, {
          operationId: seedId('operation', 'giver-castel:qorval-founders-club:out'),
          reason: 'x',
        }),
      ),
    ).toMatchObject({ status: 404 })
    // Settled once.
    expect(
      refusal(await keepWithoutFirm(kit.db, w, { operationId: op('client-castel'), reason: 'x' })),
    ).toMatchObject({ status: 409 })
    const [row] = await kit.db
      .select()
      .from(t.distributionAttribution)
      .where(eq(t.distributionAttribution.holderId, CASTEL))
    expect(row).toMatchObject({
      adviserFirmId: VAUCLAIR,
      startsOn: '2026-07-06',
      reason: 'transfer',
    })
    const view = value(await getAttributions(kit.db, w.rights, NOW))
    expect(view.toAttribute.some((x) => x.holderId === CASTEL || x.holderId === DELCOURT)).toBe(
      false,
    )
    // Each is a line of « Changements de cabinet » (D3 v172 `BO-85-etats` 11): the transfer given
    // to a firm, with no firm before, and the one kept with no firm, « Motif seul ».
    expect(view.changes.find((c) => c.holderId === CASTEL)).toMatchObject({
      firm: { id: VAUCLAIR },
      before: null,
      origin: 'transfer',
      effectiveOn: '2026-07-06',
      byUserId: w.rights.userId,
    })
    expect(view.changes.find((c) => c.holderId === DELCOURT)).toMatchObject({
      firm: null,
      before: null,
      origin: 'transfer',
      documentId: null,
      byUserId: w.rights.userId,
    })
    // Its reason, and who gave it, are read in the holding's history.
    const kept = value(
      await getAttributionHistory(kit.db, w.rights, { holderId: DELCOURT, shareClassId: IEC_A }),
    )
    expect(kept.rows).toEqual([])
    expect(kept.withoutFirm).toMatchObject({
      from: view.changes.find((c) => c.holderId === DELCOURT)?.effectiveOn,
      note: 'Le client n’a désigné aucun cabinet.',
      by: expect.any(String),
    })
    const choices = value(await runChoices(kit.db, w.rights, NOW))
    const preview = value(
      await previewRun(
        kit.db,
        w.rights,
        { start: '2026-07-01', end: '2026-09-30', fundIds: choices.funds.map((f) => f.id) },
        NOW,
      ),
    )
    expect(preview.withoutFirm).toEqual([])
  })

  it('closes with no firm a holding whose firm’s agreement ended', async () => {
    const w = await middle()
    // A firm whose agreement is in force loses a holding by a change only.
    expect(
      refusal(
        await keepWithoutFirm(kit.db, w, {
          holderId: ANTOINE,
          shareClassId: VCE_A,
          fromFirmId: HELIANTHE,
          reason: 'x',
        }),
      ),
    ).toMatchObject({ status: 409, current: 'agreement_in_force' })
    const got = value(
      await keepWithoutFirm(kit.db, w, {
        holderId: ROUVIERE,
        shareClassId: IEC_A,
        fromFirmId: TESSIER,
        reason: 'Le cabinet n’a plus de convention.',
      }),
    )
    // The later of the agreement's end (30/06), the last issued quarter's (30/06) and its start.
    expect(got.endsOn).toBe('2026-07-06')
    const view = value(await getAttributions(kit.db, w.rights, NOW))
    expect(view.toAttribute).toEqual([])
    expect(view.changes.find((c) => c.holderId === ROUVIERE)).toMatchObject({
      firm: null,
      before: { id: TESSIER, name: 'Cabinet Tessier Conseil' },
      // « Motif seul »: no instruction (D3 v172 `BO-85-etats` 11).
      origin: 'agreement_ended',
      documentId: null,
      effectiveOn: '2026-07-07',
    })
    const h = value(
      await getAttributionHistory(kit.db, w.rights, { holderId: ROUVIERE, shareClassId: IEC_A }),
    )
    expect(h.withoutFirm).toMatchObject({
      from: '2026-07-07',
      note: 'Le cabinet n’a plus de convention.',
      by: expect.any(String),
    })
  })
  it('makes the client direct when her last holding is left with no firm', async () => {
    const w = await middle()
    const got = value(
      await changeAttribution(kit.db, w, kit.storage, {
        holderId: PAILLARD,
        shareClassId: IEC_A,
        firmId: null,
        effectiveOn: '2026-11-01',
        reason: 'La cliente gère désormais seule.',
        ...(await drop()),
      }),
    )
    expect(got.clientFollows).toBe(true)
    const [holder] = await kit.db.select().from(t.holder).where(eq(t.holder.id, PAILLARD))
    expect(holder).toMatchObject({
      adviserFirmId: null,
      referentAdviserId: null,
      householdId: null,
    })
    expect(await reads(VAUCLAIR_HEAD, PAILLARD)).toBe(false)
  })

  it('keeps the client with her firm while it carries another of her holdings', async () => {
    const w = await middle()
    // The same firm is no change.
    expect(
      refusal(
        await changeAttribution(kit.db, w, kit.storage, {
          holderId: VASSEUR,
          shareClassId: IEC_A,
          firmId: HELIANTHE,
          effectiveOn: '2026-10-01',
          reason: 'x',
          ...(await drop()),
        }),
      ),
    ).toMatchObject({ status: 400, fields: { firmId: 'same_firm' } })
    const got = value(
      await changeAttribution(kit.db, w, kit.storage, {
        holderId: VASSEUR,
        shareClassId: IEC_A,
        firmId: VAUCLAIR,
        effectiveOn: '2026-10-01',
        reason: 'Sa part QFC suit le cabinet Vauclair Finance.',
        ...(await drop()),
      }),
    )
    expect(got.clientFollows).toBe(false)
    const [holder] = await kit.db.select().from(t.holder).where(eq(t.holder.id, VASSEUR))
    expect(holder?.adviserFirmId).toBe(HELIANTHE)
    expect(await reads(PEOPLE.adviser, VASSEUR)).toBe(true)
    expect(await reads(VAUCLAIR_HEAD, VASSEUR)).toBe(false)
    // Its history says who gave which reason.
    const h = value(
      await getAttributionHistory(kit.db, w.rights, { holderId: VASSEUR, shareClassId: IEC_A }),
    )
    expect(h.rows.at(-1)).toMatchObject({
      firm: { id: VAUCLAIR },
      startsOn: '2026-10-01',
      note: 'Sa part QFC suit le cabinet Vauclair Finance.',
      by: expect.any(String),
    })
  })

  it('gives a transfer once, whatever the spelling of its id', async () => {
    const w = await middle()
    // Castel's transfer was given to Vauclair above, Delcourt's kept, each by its id in capitals.
    expect(
      refusal(
        await changeAttribution(kit.db, w, kit.storage, {
          holderId: CASTEL,
          shareClassId: IEC_A,
          operationId: op('client-castel'),
          firmId: VAUCLAIR,
          effectiveOn: '2026-07-06',
          reason: 'x',
          ...(await drop()),
        }),
      ),
    ).toMatchObject({ status: 409, current: 'attributed' })
    expect(
      refusal(
        await keepWithoutFirm(kit.db, w, {
          operationId: op('client-delcourt'),
          reason: 'x',
        }),
      ),
    ).toMatchObject({ status: 409, current: 'attributed' })
  })
  it('keeps the client with her firm while it has an order of hers in progress', async () => {
    // An advised order of Vauclair for Lucien Marsac, awaiting his signature.
    const [order] = await kit.db
      .select()
      .from(t.subscription)
      .where(eq(t.subscription.channel, 'advised'))
      .limit(1)
    if (!order) throw new Error('an advised order expected')
    await kit.db.insert(t.subscription).values({
      ...order,
      id: seedId('subscription', 'bo85-in-progress'),
      reference: 'BO85-EN-COURS',
      holderId: MARSAC,
      adviserFirmId: VAUCLAIR,
      status: 'awaiting_signature',
    })
    const got = value(
      await changeAttribution(kit.db, await middle(), kit.storage, {
        holderId: MARSAC,
        shareClassId: IEC_A,
        firmId: HELIANTHE,
        effectiveOn: '2026-10-01',
        reason: 'Le client rejoint Hélianthe Patrimoine.',
        ...(await drop()),
      }),
    )
    // His units are Hélianthe's from 01/10; he stays Vauclair's client while its order runs.
    expect(got.clientFollows).toBe(false)
    expect(await reads(VAUCLAIR_HEAD, MARSAC)).toBe(true)
  })

  it('never gives again a transfer a row already carries, nor one of another holding', async () => {
    const w = await middle()
    const [carried] = await kit.db
      .select()
      .from(t.operation)
      .where(
        and(
          eq(t.operation.holderId, ANTOINE),
          eq(t.operation.shareClassId, VCE_A),
          eq(t.operation.type, 'transfer'),
        ),
      )
    if (!carried) throw new Error('the Mercadiers’ transfer expected')
    const day = carried.valueDate > '2026-07-01' ? carried.valueDate : '2026-07-01'
    expect(
      refusal(
        await changeAttribution(kit.db, w, kit.storage, {
          holderId: ANTOINE,
          shareClassId: VCE_A,
          operationId: carried.id,
          firmId: HELIANTHE,
          effectiveOn: day,
          reason: 'x',
          ...(await drop()),
        }),
      ),
    ).toMatchObject({ status: 409, current: 'attributed' })
    expect(
      refusal(await keepWithoutFirm(kit.db, w, { operationId: carried.id, reason: 'x' })),
    ).toMatchObject({ status: 409, current: 'attributed' })
    // A transfer named on another holder's line is no transfer of hers.
    expect(
      refusal(
        await changeAttribution(kit.db, w, kit.storage, {
          holderId: DELCOURT,
          shareClassId: IEC_A,
          operationId: op('client-castel'),
          firmId: VAUCLAIR,
          effectiveOn: '2026-07-06',
          reason: 'x',
          ...(await drop()),
        }),
      ),
    ).toMatchObject({ status: 404 })
  })
})
