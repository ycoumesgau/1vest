import { and, eq, isNull, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { restoreCheckpoint } from '../demo/checkpoints'
import { MONTCLAR } from '../demo/montclar'
import { getFile, getRequest, timeline } from '../reads'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { REASON_MAX } from '../work/tasks'
import { write } from '../write'
import { retainCategory } from './category'
import { closeRegisterGap, consultRegisters, latestCheck, registersOf } from './registers'
import { approveFile, requestFileInfo } from './service'

/**
 * BO-42 « 3. Registres » (D3 v187 `BO-42-registres-etats`, `BO-42-clore-point`): at its sending,
 * Corbélie Participations SAS's declaration is compared with the company register (the demo's own
 * answer) and the simulated register of beneficial owners, which names Hugues Montclar alone:
 * one gap, a point compliance closes before the decision.
 */
let kit: Kit
const env = {
  DEMO_MAILBOX: 'demo.mailbox@example.test',
  AUTH_SECRET: TEST_SECRET,
  DEMO_PRESENTER_CODE: 'presenter-code-of-the-test',
}
const FILE = MONTCLAR.file
const { hugues, aurelie } = MONTCLAR.persons

beforeAll(async () => {
  kit = await openKit()
  value(
    await restoreCheckpoint(
      kit.db,
      await kit.as(PEOPLE.admin, 'backoffice'),
      'institutional_in_progress',
      { confirm: 'institutional_in_progress', code: env.DEMO_PRESENTER_CODE },
      env,
      kit.storage,
    ),
  )
}, 180_000)
afterAll(async () => kit?.close())

const read = async (userId: string, audience: 'backoffice' | 'investor') =>
  value(await getFile(kit.db, await kit.rights(userId, audience), FILE))

describe('the registers consulted at the sending of an entity’s file', () => {
  it('keeps the six rows of BO-42 as they were, and opens a point for the owners’ gap', async () => {
    const registers = (await read(PEOPLE.compliance, 'backoffice')).registers
    expect([registers?.found, registers?.registrationNumber, registers?.open]).toEqual([
      true,
      '900000017',
      1,
    ])
    expect(registers?.rows.map((r) => [r.element, r.result])).toEqual([
      ['legal_name', 'same'],
      ['legal_form', 'same'],
      ['seat', 'same'],
      ['officers', 'same'],
      ['share_capital', 'same'],
      ['beneficial_owners', 'gap'],
    ])
    const owners = registers?.rows.find((r) => r.element === 'beneficial_owners')
    expect(owners?.declared).toEqual([
      { personId: hugues, name: 'Hugues Montclar' },
      { personId: aurelie, name: 'Aurélie Montclar' },
    ])
    expect(owners?.registered).toEqual([{ personId: hugues, name: 'Hugues Montclar' }])
    expect(registers?.rows.find((r) => r.element === 'share_capital')?.registered).toBe(200_000_000)
    expect(registers?.gaps.map((g) => [g.element, g.closedAt])).toEqual([
      ['beneficial_owners', null],
    ])
  })

  it('is compliance’s alone: the middle office and the preparer read none of it', async () => {
    expect('registers' in (await read(PEOPLE.middle, 'backoffice'))).toBe(false)
    expect('registers' in (await read(MONTCLAR.preparer, 'investor'))).toBe(false)
    expect('registryReports' in (await read(PEOPLE.middle, 'backoffice'))).toBe(false)
    expect('registryReports' in (await read(MONTCLAR.preparer, 'investor'))).toBe(false)
    const [line] = await kit.db
      .select({ visible: t.timelineEvent.visibleToClient, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, FILE),
          eq(t.timelineEvent.action, 'file.registers_consulted'),
        ),
      )
    expect([line?.visible, line?.after]).toEqual(['no', { found: true, gaps: 1 }])
  })

  it('holds the approval while a point is open', async () => {
    // Block 5 closed first: its gate comes before the registers' (#889).
    value(
      await retainCategory(kit.db, await kit.compliance(), FILE, {
        value: 'elective_professional',
      }),
    )
    expect(refusal(await approveFile(kit.db, await kit.compliance(), FILE))).toMatchObject({
      error: 'invalid',
      fields: { register: 'gaps_open' },
    })
  })

  it('ties a request to the point, which stays open', async () => {
    const gap = (await read(PEOPLE.compliance, 'backoffice')).registers?.gaps[0]
    expect(
      refusal(
        await requestFileInfo(kit.db, await kit.compliance(), FILE, {
          subject: 'Acte de donation',
          registerGapId: seedId('register_gap', 'none'),
        }),
      ),
    ).toMatchObject({ error: 'invalid', fields: { registerGapId: 'unknown' } })
    value(
      await requestFileInfo(kit.db, await kit.compliance(), FILE, {
        subject: 'Acte de donation',
        message: 'Pouvez-vous déposer l’acte de donation ?',
        registerGapId: gap?.id,
        addresseeUserId: MONTCLAR.preparer,
      }),
    )
    const after = (await read(PEOPLE.compliance, 'backoffice')).registers?.gaps[0]
    expect([after?.requestStatus, after?.closedAt, Boolean(after?.requestId)]).toEqual([
      'open',
      null,
      true,
    ])
    // « Demande envoyée … à Paul Estève, préparateur » (v187 state 5): the addressee's part.
    const thread = value(
      await getRequest(kit.db, (await kit.compliance()).rights, after?.requestId as string),
    )
    expect([thread.addressee?.userId, thread.addressee?.role]).toEqual([
      MONTCLAR.preparer,
      'preparer',
    ])
    // The back office's alone: the entity's own reader gets the addressee as before.
    const own = value(
      await getRequest(
        kit.db,
        await kit.rights(MONTCLAR.preparer, 'investor'),
        after?.requestId as string,
      ),
    )
    expect(own.addressee !== null && 'role' in own.addressee).toBe(false)
  })

  it('names a signatory as such, and a preparer who also signs as the preparer', async () => {
    const signer = seedId('user', 'registers-signatory')
    await kit.db.insert(t.appUser).values({
      id: signer,
      email: 'demo.mailbox+registers-signatory@example.test',
      audience: 'investor',
      displayName: 'Démo signataire',
    })
    for (const userId of [signer, MONTCLAR.preparer]) {
      await kit.db.insert(t.accessGrant).values({
        userId,
        scope: 'holder',
        holderId: MONTCLAR.holder,
        role: 'signatory',
        startsAt: new Date('2026-01-01'),
      })
    }
    const roleOf = async (addresseeUserId: string) => {
      value(
        await requestFileInfo(kit.db, await kit.compliance(), FILE, {
          subject: 'Pièce d’identité',
          addresseeUserId,
        }),
      )
      const [req] = await kit.db
        .select({ id: t.request.id })
        .from(t.request)
        .where(
          and(eq(t.request.investorFileId, FILE), eq(t.request.addresseeUserId, addresseeUserId)),
        )
        .orderBy(sql`${t.request.createdAt} desc`)
        .limit(1)
      return value(await getRequest(kit.db, (await kit.compliance()).rights, req?.id as string))
        .addressee?.role
    }
    expect([await roleOf(signer), await roleOf(MONTCLAR.preparer)]).toEqual([
      'signatory',
      'preparer',
    ])
  })

  it('closes the point with one outcome and a reason, simulated when reported to the registry', async () => {
    const gap = (await read(PEOPLE.compliance, 'backoffice')).registers?.gaps[0]
    const close = async (input: Record<string, unknown>) =>
      closeRegisterGap(kit.db, await kit.compliance(), FILE, { gapId: gap?.id, ...input })
    expect(refusal(await close({ outcome: 'reported_to_registry' }))).toMatchObject({
      fields: { reason: 'required' },
    })
    expect(refusal(await close({ outcome: 'ignored', reason: 'x' }))).toMatchObject({
      fields: { outcome: 'required' },
    })
    expect(
      refusal(
        await closeRegisterGap(kit.db, await kit.middle(), FILE, {
          gapId: gap?.id,
          outcome: 'explained',
          reason: 'x',
        }),
      ),
    ).toMatchObject({ status: 403 })
    expect(
      refusal(await close({ outcome: 'explained', reason: 'x'.repeat(REASON_MAX + 1) })),
    ).toMatchObject({ fields: { reason: 'too_long' } })
    const reason =
      'Aurélie Montclar détient 48 % par la nue-propriété des parts de SC Montclar Patrimoine.'
    value(await close({ outcome: 'reported_to_registry', reason }))
    expect(refusal(await close({ outcome: 'explained', reason }))).toMatchObject({
      fields: { gap: 'closed' },
    })
    const registers = (await read(PEOPLE.compliance, 'backoffice')).registers
    expect([registers?.open, registers?.gaps[0]?.outcome, registers?.gaps[0]?.reason]).toEqual([
      0,
      'reported_to_registry',
      reason,
    ])
    const [line] = await kit.db
      .select({ visible: t.timelineEvent.visibleToClient, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, FILE),
          eq(t.timelineEvent.action, 'file.register_gap_closed'),
        ),
      )
    expect([line?.visible, line?.after?.simulated]).toEqual(['no', true])
  })

  it('shows both lines in compliance’s history alone', async () => {
    const lines = ['file.registers_consulted', 'file.register_gap_closed']
    const subject = { kind: 'investor_file' as const, id: FILE }
    const history = async (userId: string, audience: 'backoffice' | 'investor') =>
      value(await timeline(kit.db, await kit.rights(userId, audience), subject)).map(
        (l) => l.action,
      )
    const compliance = await history(PEOPLE.compliance, 'backoffice')
    expect(lines.map((a) => compliance.includes(a))).toEqual([true, true])
    for (const [userId, audience] of [
      [PEOPLE.middle, 'backoffice'],
      [MONTCLAR.preparer, 'investor'],
    ] as const) {
      const seen = await history(userId, audience)
      expect(lines.filter((a) => seen.includes(a))).toEqual([])
    }
  })
})

describe('a company the register does not hold', () => {
  /** Corbélie's file declaring another number, then consulted again. */
  async function declare(registrationNumber: string) {
    const [identity] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(eq(t.fileBlock.id, seedId('file_block', 'montclar-sas:identity:2')))
    await kit.db
      .update(t.fileBlock)
      .set({ data: { ...identity?.data, registrationNumber } })
      .where(eq(t.fileBlock.id, seedId('file_block', 'montclar-sas:identity:2')))
    const w = await kit.compliance()
    return write(kit.db, (tx) => consultRegisters(tx, w, { id: FILE, holderId: MONTCLAR.holder }))
  }

  it('answers a company of the demo the register holds no block of from its organisation', async () => {
    // SC Montclar Patrimoine: a fictitious number, no file block from the register.
    expect(await declare('900 000 025')).toMatchObject({ found: true })
    const registers = (await read(PEOPLE.compliance, 'backoffice')).registers
    const name = registers?.rows.find((r) => r.element === 'legal_name')
    expect([name?.registered, name?.result]).toEqual(['SC Montclar Patrimoine', 'gap'])
  })

  it('never looks a real number up, even one an organisation of the demo holds', async () => {
    // SC Montclar Patrimoine given a number that passes the check digit: « non trouvée ».
    const digits = sql`regexp_replace(coalesce(${t.organisation.registrationNumber}, ''), '[^0-9]', '', 'g')`
    await kit.db
      .update(t.organisation)
      .set({ registrationNumber: '900 000 043' })
      .where(sql`${digits} = '900000025'`)
    expect(await declare('900 000 043')).toMatchObject({ found: false, gaps: 1 })
    await kit.db
      .update(t.organisation)
      .set({ registrationNumber: '900 000 025' })
      .where(sql`${digits} = '900000043'`)
  })

  it('finds no company at a fictitious number the demo does not hold', async () => {
    expect(await declare('900 000 033')).toMatchObject({ found: false, gaps: 1 })
  })

  it('finds no company when the entity declares no SIREN', async () => {
    // A Luxembourg number: no SIREN, which no register looked up here can find.
    expect(await declare('B 123456')).toMatchObject({ found: false, gaps: 1 })
    const registers = (await read(PEOPLE.compliance, 'backoffice')).registers
    expect([registers?.registrationNumber, registers?.gaps.map((g) => g.element)]).toEqual([
      null,
      ['company'],
    ])
  })

  it('is one point for the six rows, never reported to the registry', async () => {
    // A real number is never asked of the public register for a file: « non trouvée ».
    expect(await declare('000 000 000')).toMatchObject({ found: false, gaps: 1 })
    const w = await kit.compliance()
    const check = await latestCheck(kit.db, FILE)
    const rows = (check?.rows ?? []) as { result: string }[]
    expect(rows.length > 0 && rows.every((r) => r.result === 'gap')).toBe(true)
    const registers = (await read(PEOPLE.compliance, 'backoffice')).registers
    expect(registers?.gaps.map((g) => g.element)).toEqual(['company'])
    const gapId = registers?.gaps[0]?.id
    expect(
      refusal(
        await closeRegisterGap(kit.db, w, FILE, {
          gapId,
          outcome: 'reported_to_registry',
          reason: 'x',
        }),
      ),
    ).toMatchObject({ fields: { outcome: 'beneficial_owners_only' } })
    value(
      await closeRegisterGap(kit.db, w, FILE, {
        gapId,
        outcome: 'corrected',
        reason: 'Numéro mal saisi, corrigé par l’entité.',
      }),
    )
  })

  it('closes no point of an older consultation, nor one of a file out of review', async () => {
    const check = await latestCheck(kit.db, FILE)
    const [older] = await kit.db
      .select({ id: t.registerGap.id })
      .from(t.registerGap)
      .where(and(eq(t.registerGap.investorFileId, FILE), isNull(t.registerGap.closedAt)))
    expect(Boolean(older) && check !== null).toBe(true)
    const w = await kit.compliance()
    const close = (gapId: string | undefined) =>
      closeRegisterGap(kit.db, w, FILE, { gapId, outcome: 'explained', reason: 'Vu' })
    // The SC Montclar consultation's points: open, but no longer the latest.
    expect(refusal(await close(older?.id))).toMatchObject({ status: 404 })
    await write(kit.db, (tx) => consultRegisters(tx, w, { id: FILE, holderId: MONTCLAR.holder }))
    const [open] = (await read(PEOPLE.compliance, 'backoffice')).registers?.gaps ?? []
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved' })
      .where(eq(t.investorFile.id, FILE))
    expect(refusal(await close(open?.id))).toMatchObject({ status: 409, error: 'wrong_status' })
    await kit.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, FILE))
  })

  it('keeps in the database what a point closed holds, and the registry’s outcome to the owners', async () => {
    const [open] = (await read(PEOPLE.compliance, 'backoffice')).registers?.gaps ?? []
    const failed = async (run: () => Promise<unknown>) => {
      try {
        await run()
        return null
      } catch (error) {
        return String((error as { cause?: { constraint?: string } }).cause?.constraint ?? error)
      }
    }
    const set = (values: Partial<typeof t.registerGap.$inferInsert>) => () =>
      kit.db
        .update(t.registerGap)
        .set(values)
        .where(eq(t.registerGap.id, open?.id as string))
    const closed = {
      outcome: 'explained' as const,
      reason: 'x',
      closedBy: PEOPLE.compliance,
      closedAt: new Date(),
    }
    // One failing update per clause of `register_gap_closed`, the other columns set.
    for (const missing of ['outcome', 'reason', 'closedBy', 'closedAt'] as const) {
      expect([missing, await failed(set({ ...closed, [missing]: null }))]).toEqual([
        missing,
        'register_gap_closed',
      ])
    }
    expect(
      (await failed(set({ ...closed, outcome: 'reported_to_registry' }))) ===
        'register_gap_reported',
    ).toBe(true)
    // One point per element of a consultation.
    const [gap] = await kit.db
      .select()
      .from(t.registerGap)
      .where(eq(t.registerGap.id, open?.id as string))
    const twice = () =>
      kit.db.insert(t.registerGap).values({
        checkId: gap?.checkId as string,
        investorFileId: FILE,
        element: gap?.element as 'company',
      })
    expect((await failed(twice)) === 'register_gap_element_key').toBe(true)
  })

  it('ties a request to no closed point, nor to another file’s', async () => {
    const [closed] = await kit.db
      .select({ id: t.registerGap.id })
      .from(t.registerGap)
      .where(and(eq(t.registerGap.investorFileId, FILE), eq(t.registerGap.outcome, 'corrected')))
    const [other] = await kit.db
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, seedId('holder', 'client-1')))
    const [check] = await kit.db
      .insert(t.registerCheck)
      .values({
        investorFileId: other?.id as string,
        organisationId: MONTCLAR.entity,
        registrationNumber: '900000017',
        consultedAt: new Date(),
        found: false,
        rows: [],
      })
      .returning()
    const [foreign] = await kit.db
      .insert(t.registerGap)
      .values({
        checkId: check?.id as string,
        investorFileId: other?.id as string,
        element: 'company',
      })
      .returning()
    for (const registerGapId of [closed?.id, foreign?.id, 'pas-un-identifiant']) {
      expect(
        refusal(
          await requestFileInfo(kit.db, await kit.compliance(), FILE, {
            subject: 'Pièce',
            registerGapId,
          }),
        ),
      ).toMatchObject({ fields: { registerGapId: 'unknown' } })
    }
    const w = await kit.compliance()
    expect(
      refusal(
        await closeRegisterGap(kit.db, w, FILE, {
          gapId: foreign?.id,
          outcome: 'explained',
          reason: 'x',
        }),
      ),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(
        await closeRegisterGap(kit.db, w, FILE, { gapId: 'x', outcome: 'explained', reason: 'x' }),
      ),
    ).toMatchObject({ fields: { gapId: 'unknown' } })
  })

  it('names in its rows no one the graph does not tie to the entity', async () => {
    const [identity] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(eq(t.fileBlock.id, seedId('file_block', 'montclar-sas:identity:2')))
    const officers = (identity?.data.officers ?? []) as unknown[]
    await kit.db
      .update(t.fileBlock)
      .set({
        data: {
          ...identity?.data,
          registrationNumber: '900000017',
          officers: [
            ...officers,
            { personId: 'pas-un-identifiant', role: 'president' },
            { personId: seedId('person', 'client-1'), role: 'manager' },
          ],
        },
      })
      .where(eq(t.fileBlock.id, seedId('file_block', 'montclar-sas:identity:2')))
    const [ownersBlock] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, FILE),
          eq(t.fileBlock.kind, 'beneficial_owners'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    const owners = (ownersBlock?.data.owners ?? []) as Record<string, unknown>[]
    await kit.db
      .update(t.fileBlock)
      .set({
        data: {
          ...ownersBlock?.data,
          owners: [
            ...owners,
            { ...owners[0], personId: 'pas-un-identifiant' },
            { ...owners[0], personId: seedId('person', 'client-1') },
          ],
        },
      })
      .where(eq(t.fileBlock.id, ownersBlock?.id as string))
    const w = await kit.compliance()
    expect(
      await write(kit.db, (tx) => consultRegisters(tx, w, { id: FILE, holderId: MONTCLAR.holder })),
    ).toMatchObject({ found: true })
    const rows = (await read(PEOPLE.compliance, 'backoffice')).registers?.rows
    const ids = (element: string) =>
      ((rows?.find((r) => r.element === element)?.declared ?? []) as { personId: string }[]).map(
        (o) => o.personId,
      )
    // One row per list the graph filters, each given an untied id and a person of another client.
    expect([ids('officers'), ids('beneficial_owners')]).toEqual([
      (officers as { personId: string }[]).map((o) => o.personId),
      [hugues, aurelie],
    ])
  })

  it('shows before the sending what the entity declares, the registers not asked yet', async () => {
    // D3 v187 `BO-42-registres-etats` state 2: a draft with no consultation stored.
    const draft = { id: seedId('investor_file', 'registers-draft'), holderId: MONTCLAR.holder }
    const preview = await registersOf(kit.db, { ...draft, status: 'draft' }, new Date())
    expect([preview?.consultedAt, preview?.found, preview?.open]).toEqual([null, null, 0])
    expect(
      preview?.rows.every((r) => r.registered === null && r.result === null) &&
        preview.rows.length === 6,
    ).toBe(true)
    expect(Boolean(preview?.rows.find((r) => r.element === 'legal_name')?.declared)).toBe(true)
    // « Le dossier est en préparation par … »: the file's preparers, by name. Hugues Montclar
    // prepares for his group too (the owner, 7 December 2026).
    const [preparer] = await kit.db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, MONTCLAR.preparer))
    expect(preview?.preparedBy).toEqual(['Hugues Montclar', preparer?.name])
    // Sent and never consulted (a file older than the check), or a person’s: nothing.
    expect(await registersOf(kit.db, { ...draft, status: 'submitted' }, new Date())).toBe(null)
    const person = { id: draft.id, holderId: seedId('holder', 'client-1'), status: 'draft' }
    expect(await registersOf(kit.db, person, new Date())).toBe(null)
    // Once consulted, the consultation stored, whatever the status.
    const stored = await registersOf(
      kit.db,
      { id: FILE, holderId: MONTCLAR.holder, status: 'draft' },
      new Date(),
    )
    expect(stored?.consultedAt instanceof Date).toBe(true)
  })

  it('is not consulted for a person’s file', async () => {
    const w = await kit.compliance()
    const [file] = await kit.db
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, seedId('holder', 'client-1')))
    expect(
      await write(kit.db, (tx) =>
        consultRegisters(tx, w, file as typeof t.investorFile.$inferSelect),
      ),
    ).toBe(null)
  })
})
