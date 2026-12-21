import { and, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { prepareUpload, registerUpload } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import { getFile } from '../reads'
import { expectedActions } from '../reads/expected'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { requestSignatureCode } from '../signing/service'
import { act, availableActions, createDraft } from '../subscriptions/service'
import {
  CLIENT_HOLDER,
  type Kit,
  openKit,
  PEOPLE,
  refusal,
  TEST_SECRET,
  user,
  value,
} from '../test-kit'
import { type Tx, type Writer, writer } from '../write'
import { confirmBlock, saveBlock } from './blocks'
import { confirmUnchanged } from './reviews'
import { incomplete } from './service'
import { CHANGE_RULE, declareChange, SELF_CERTIFICATION } from './update'

/**
 * S-E (foundations 8.4; investor PRD 9.7, INV-106): Camille Vasseur declares a move to Belgium
 * on her approved file. The update opens from the declaration, asks a proof of address and a
 * new self-certification, and its answer is expected 60 days later (the escalation's restriction
 * delay); her tax block asks its certification again, and the blocks she confirmed before are
 * asked again, once each.
 */
let kit: Kit
let fileId: string
const declaredAt = new Date('2026-11-25T09:00:00Z')
const storage = memoryStorage()
const PDF = Buffer.from('%PDF-1.7\n')

beforeAll(async () => {
  kit = await openKit()
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  fileId = file?.id as string
  // Her blocks as she last confirmed them, at her file's review (D1 v222 `MiseAJour`).
  await kit.db
    .update(t.fileBlock)
    .set({ confirmedByHolderAt: new Date('2026-03-12T10:00:00Z') })
    .where(eq(t.fileBlock.investorFileId, fileId))
}, 180_000)
afterAll(async () => kit?.close())

const file = async () => {
  const [row] = await kit.db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId))
  return row as typeof t.investorFile.$inferSelect
}
const items = async () =>
  kit.db
    .select({
      kind: t.requirement.kind,
      status: t.requirement.status,
      to: t.requirement.addresseeUserId,
      role: t.requirement.addresseeRole,
    })
    .from(t.requirement)
    .where(and(eq(t.requirement.investorFileId, fileId), eq(t.requirement.ruleCode, CHANGE_RULE)))
const block = async (kind: (typeof t.fileBlockKind.enumValues)[number]) => {
  const [row] = await kit.db
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, kind),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  return row as typeof t.fileBlock.$inferSelect
}
const client = (now = declaredAt) => kit.as(PEOPLE.client, 'investor', now)

describe('a change of residence declared in the app (S-E, step 1)', () => {
  it('is the holder’s own on a person’s file, for a country that exists and differs', async () => {
    // Another account with a grant on her file, which fills it but is not her.
    await kit.db.insert(t.accessGrant).values({
      userId: user('lp3-contact'),
      scope: 'holder',
      holderId: CLIENT_HOLDER,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
    })
    const preparer = await kit.as(user('lp3-contact'), 'investor', declaredAt)
    expect(
      refusal(await declareChange(kit.db, preparer, fileId, { residenceCountry: 'BE' })),
    ).toMatchObject({ status: 403 })
    // An entity's seat is not declared here, whoever enters it.
    expect(
      refusal(
        await declareChange(kit.db, await kit.middle(), seedId('investor_file', 'lp3-entity'), {
          residenceCountry: 'BE',
        }),
      ),
    ).toMatchObject({ status: 403 })
    // The back office enters it by the contact block, with its day and its reason (BO-21).
    expect(
      refusal(await declareChange(kit.db, await kit.middle(), fileId, { residenceCountry: 'BE' })),
    ).toMatchObject({ status: 403 })
    expect(
      refusal(await declareChange(kit.db, await client(), fileId, { residenceCountry: 'XX' })),
    ).toMatchObject({ status: 400, fields: { residenceCountry: 'unknown_country' } })
    expect(
      refusal(await declareChange(kit.db, await client(), fileId, { residenceCountry: 'FR' })),
    ).toMatchObject({ status: 400, fields: { residenceCountry: 'unchanged' } })
    expect((await file()).status).toBe('approved')
  })

  it('opens the update from today, asks its two items of her, and says when the answer is due', async () => {
    // A new account the middle office was to check is checked with the update, as at a review date.
    const [account] = await kit.db
      .insert(t.task)
      .values({ kind: 'validate_bank_account', role: 'middle_office', investorFileId: fileId })
      .returning({ id: t.task.id })
    const after = value(
      await declareChange(kit.db, await client(), fileId, { residenceCountry: 'BE' }),
    )
    const [task] = await kit.db
      .select({ status: t.task.status })
      .from(t.task)
      .where(eq(t.task.id, account?.id as string))
    expect(task?.status === 'open').toBe(false)
    expect([after.status, after.escalationState, after.nextReviewAt]).toEqual([
      'update_due',
      'none',
      '2026-11-25',
    ])
    expect((await items()).map((i) => [i.kind, i.status, i.to, i.role])).toEqual([
      ['proof_of_address', 'requested', PEOPLE.client, 'investor'],
      [SELF_CERTIFICATION, 'requested', PEOPLE.client, 'investor'],
    ])
    // Her tax block asks its certification again (INV-44, rule 6).
    const reopened = (await block('tax_residence')).data as Record<string, unknown>
    expect([reopened.certificationDue, 'selfCertification' in reopened]).toEqual([true, false])
    // What she confirmed stays confirmed: only the certification is asked again.
    expect((await block('tax_residence')).confirmedByHolderAt?.toISOString()).toBe(
      '2026-03-12T10:00:00.000Z',
    )
    const read = value(await getFile(kit.db, (await client()).rights, fileId))
    expect(read.update).toMatchObject({
      change: { residenceCountry: 'BE', previousCountry: 'FR', declaredOn: '2026-11-25' },
      answerBy: '2027-01-24',
    })
    expect(read.update?.since).toBe(declaredAt.toISOString())
  })

  it('asks each item once, and leaves an update under way as compliance left it', async () => {
    // Escalated, then restricted: a new declaration resets neither.
    for (const state of [
      { status: 'update_due', escalationState: 'adviser_notified' },
      { status: 'restricted', escalationState: 'operations_restricted' },
    ] as const) {
      await kit.db
        .update(t.investorFile)
        .set({ ...state, nextReviewAt: '2026-11-25' })
        .where(eq(t.investorFile.id, fileId))
      value(await declareChange(kit.db, await client(), fileId, { residenceCountry: 'LU' }))
      const now = await file()
      expect([now.status, now.escalationState, now.nextReviewAt]).toEqual([
        state.status,
        state.escalationState,
        '2026-11-25',
      ])
    }
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due', escalationState: 'none' })
      .where(eq(t.investorFile.id, fileId))
    expect((await items()).length).toBe(2)
    const read = value(await getFile(kit.db, (await client()).rights, fileId))
    // The latest declaration is the one read; the update keeps its start.
    expect(read.update?.change?.residenceCountry).toBe('LU')
    expect(read.update?.since).toBe(declaredAt.toISOString())
    // Declared late in an update already under way: still her 60 days from the declaration.
    value(
      await declareChange(kit.db, await client(new Date('2026-12-20T09:00:00Z')), fileId, {
        residenceCountry: 'NL',
      }),
    )
    const late = value(await getFile(kit.db, (await client()).rights, fileId))
    expect(late.update?.answerBy).toBe('2027-02-18')
  })

  it('is not sent while a proof or the self-certification is owed, nor as « nothing has changed »', async () => {
    const owed = await incomplete(kit.db as unknown as Tx, await file(), declaredAt)
    expect(owed).toMatchObject({
      'requirement.proof_of_address': 'required',
      [`requirement.${SELF_CERTIFICATION}`]: 'required',
      'tax_residence.selfCertification': 'certification_due',
    })
    expect(refusal(await confirmUnchanged(kit.db, await client(), fileId))).toMatchObject({
      status: 409,
      gate: 'holder_confirmation',
    })
    expect((await file()).status).toBe('update_due')
    // Restricted, sixty days on: still not sent without them.
    await kit.db
      .update(t.investorFile)
      .set({ status: 'restricted' })
      .where(eq(t.investorFile.id, fileId))
    try {
      const late = await incomplete(kit.db as unknown as Tx, await file(), declaredAt)
      expect(late).toMatchObject({
        'requirement.proof_of_address': 'required',
        [`requirement.${SELF_CERTIFICATION}`]: 'required',
      })
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ status: 'update_due' })
        .where(eq(t.investorFile.id, fileId))
    }
  })

  it('receives the self-certification from her tax block certified for the declared country', async () => {
    // An item of the same kind asked by compliance itself is not the change's.
    await kit.db
      .insert(t.requirement)
      .values({ investorFileId: fileId, kind: SELF_CERTIFICATION, ruleCode: 'manual' })
    const before = (await block('tax_residence')).data as Record<string, unknown>
    const certify = async (w: Writer, residences: unknown[]) =>
      saveBlock(kit.db, w, fileId, {
        kind: 'tax_residence',
        data: { ...before, residences, selfCertification: true },
      })
    const pending = async () =>
      kit.db
        .select({
          id: t.requirement.id,
          rule: t.requirement.ruleCode,
          status: t.requirement.status,
        })
        .from(t.requirement)
        .where(
          and(eq(t.requirement.investorFileId, fileId), eq(t.requirement.kind, SELF_CERTIFICATION)),
        )
    const change = async () => (await pending()).find((i) => i.rule === CHANGE_RULE)
    // Declared for the Netherlands. Another account with a grant certifies it for her: not hers.
    const preparer = await kit.as(user('lp3-contact'), 'investor', declaredAt)
    value(await certify(preparer, [{ country: 'NL', tin: '00000000017' }]))
    expect((await change())?.status).toBe('requested')
    // Certified by her for a country she did not declare: not the self-certification asked.
    value(await certify(await client(), [{ country: 'BE', tin: '00000000017' }]))
    expect((await pending()).every((i) => i.status === 'requested')).toBe(true)
    // A file uploaded against the item does not answer it: she certifies her block.
    const prepared = value(
      await prepareUpload(kit.db, await client(), storage, {
        holderId: CLIENT_HOLDER,
        investorFileId: fileId,
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    await storage.write?.(prepared.key, PDF)
    expect(
      refusal(
        await registerUpload(kit.db, await client(), storage, {
          holderId: CLIENT_HOLDER,
          investorFileId: fileId,
          requirementId: (await change())?.id as string,
          key: prepared.key,
          category: 'evidence',
          title: 'Auto-certification',
          mimeType: 'application/pdf',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { requirementId: 'certified_in_the_file' } })
    // Certified by her for the Netherlands, though her block no longer asked it: received.
    value(await certify(await client(), [{ country: 'NL', tin: '00000000017' }]))
    expect((await change())?.status).toBe('received')
    expect((await pending()).find((i) => i.rule === 'manual')?.status).toBe('requested')
    const owed = await incomplete(kit.db as unknown as Tx, await file(), declaredAt)
    expect(Object.keys(owed ?? {}).includes(`requirement.${SELF_CERTIFICATION}`)).toBe(false)
    expect(Object.keys(owed ?? {}).includes('requirement.proof_of_address')).toBe(true)
    // Refused by compliance, it is asked again of her: her block saved without the
    // certification is not it; certified again, it is received again.
    await kit.db
      .update(t.requirement)
      .set({ status: 'rejected', rejectionReason: 'Signature illisible.' })
      .where(and(eq(t.requirement.investorFileId, fileId), eq(t.requirement.ruleCode, CHANGE_RULE)))
    const { selfCertification: _, ...uncertified } = (await block('tax_residence')).data as Record<
      string,
      unknown
    >
    value(
      await saveBlock(kit.db, await client(), fileId, { kind: 'tax_residence', data: uncertified }),
    )
    expect((await change())?.status).toBe('rejected')
    value(await certify(await client(), [{ country: 'NL', tin: '00000000017' }]))
    expect((await change())?.status).toBe('received')
    await kit.db
      .update(t.requirement)
      .set({ status: 'requested', rejectionReason: null })
      .where(
        and(
          eq(t.requirement.investorFileId, fileId),
          eq(t.requirement.ruleCode, CHANGE_RULE),
          eq(t.requirement.kind, 'proof_of_address'),
        ),
      )
    const [task] = await kit.db
      .select({ role: t.task.role })
      .from(t.task)
      .where(and(eq(t.task.investorFileId, fileId), eq(t.task.kind, 'requirement_received')))
    expect(task?.role).toBe('compliance')
  })

  it('asks again, once, a block confirmed before the update opened', async () => {
    const identity = await block('identity')
    expect(identity.confirmedByHolderAt && identity.confirmedByHolderAt < declaredAt).toBe(true)
    const later = new Date('2026-11-26T09:00:00Z')
    const confirmed = value(await confirmBlock(kit.db, await client(later), identity.id))
    expect(confirmed.confirmedByHolderAt?.toISOString()).toBe(later.toISOString())
    expect(refusal(await confirmBlock(kit.db, await client(later), identity.id))).toMatchObject({
      status: 409,
    })
    // Another account with a grant does not confirm for her.
    const situation = await block('wealth_and_source_of_funds')
    expect(
      refusal(
        await confirmBlock(
          kit.db,
          await kit.as(user('lp3-contact'), 'investor', later),
          situation.id,
        ),
      ),
    ).toMatchObject({ status: 403 })
    // Aged by the schedule and confirmed unchanged at standard risk: up to date again (PRD 1.2).
    await kit.db
      .update(t.fileBlock)
      .set({ status: 'overdue', validUntil: null })
      .where(eq(t.fileBlock.id, situation.id))
    expect(value(await confirmBlock(kit.db, await client(later), situation.id)).status).toBe(
      'up_to_date',
    )
  })

  it('opens from a new country entered in her contact block, by her or for her', async () => {
    const declared = async () =>
      kit.db
        .select({ after: t.timelineEvent.after })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectId, fileId),
            eq(t.timelineEvent.action, 'file.change_declared'),
          ),
        )
    const contact = (await block('contact')).data as Record<string, unknown>
    const at = (country: string) => ({
      ...contact,
      address: { ...(contact.address as Record<string, unknown>), country },
    })
    // Her new address in the country she declared: the same change, nothing new.
    const lines = (await declared()).length
    value(await saveBlock(kit.db, await client(), fileId, { kind: 'contact', data: at('NL') }))
    expect((await declared()).length).toBe(lines)
    // Another account with a grant saves her address elsewhere: no change declared for her.
    const preparer = await kit.as(user('lp3-contact'), 'investor', declaredAt)
    value(await saveBlock(kit.db, preparer, fileId, { kind: 'contact', data: at('LU') }))
    expect((await declared()).length).toBe(lines)
    // The back office enters another country for her, on her approved file (8.4, rule 2).
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved', nextReviewAt: '2029-03-12' })
      .where(eq(t.investorFile.id, fileId))
    value(
      await saveBlock(kit.db, writer((await kit.middle()).rights, { source: 'email' }), fileId, {
        kind: 'contact',
        data: at('DE'),
        receivedAt: '2026-11-25',
        reason: 'Reçu par e-mail.',
      }),
    )
    expect((await file()).status).toBe('update_due')
    expect((await declared()).at(-1)?.after).toMatchObject({ residenceCountry: 'DE' })
    expect((await block('tax_residence')).data).toMatchObject({ certificationDue: true })
  })

  it('takes no signature of an order prepared before, once 1vest refused the file (#981)', async () => {
    const order = value(
      await createDraft(kit.db, await client(), {
        holderId: CLIENT_HOLDER,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 2_500_000,
      }),
    )
    await kit.db
      .update(t.subscription)
      .set({ status: 'awaiting_signature' })
      .where(eq(t.subscription.id, order.id))
    await kit.db
      .update(t.investorFile)
      .set({ status: 'rejected' })
      .where(eq(t.investorFile.id, fileId))
    const refused = { status: 409, error: 'wrong_status', current: 'file_rejected' }
    expect(
      refusal(await requestSignatureCode(kit.db, await client(), order.id, 'sign', TEST_SECRET)),
    ).toMatchObject(refused)
    const device = await kit.faceIdDevice(PEOPLE.client)
    expect(
      refusal(
        await act(
          kit.db,
          await client(),
          order.id,
          'sign',
          await kit.faceId(await client(), device, 'sign', order.id),
        ),
      ),
    ).toMatchObject(refused)
    // Nor a paper one the middle office records.
    expect(
      refusal(
        await act(kit.db, await kit.middle(), order.id, 'record_offline_signature', {
          method: 'face_id' as const,
          deviceId: device.id,
          documentId: await kit.personalDocument(CLIENT_HOLDER, 'subscription_form'),
          receivedAt: '2026-11-25',
          reason: 'Bulletin reçu par courrier.',
        }),
      ),
    ).toMatchObject(refused)
    // No screen offers what leads it to a signature: hers, the middle office's (#981, #920).
    const offered = async (writer: Awaited<ReturnType<typeof client>>) => {
      const [row] = await kit.db
        .select()
        .from(t.subscription)
        .where(eq(t.subscription.id, order.id))
      return availableActions(kit.db, writer.rights, row as never)
    }
    expect((await offered(await client())).includes('sign')).toBe(false)
    expect((await offered(await kit.middle())).includes('record_offline_signature')).toBe(false)
    // Nor is it counted among what INV-10 expects of her (the push's badge): it waits on no one.
    const rights = await client()
    const waiting = await expectedActions(kit.db, rights.rights, new Date())
    // Nor to complete, sent back to her.
    await kit.db
      .update(t.subscription)
      .set({ status: 'awaiting_investor' })
      .where(eq(t.subscription.id, order.id))
    expect(await expectedActions(kit.db, rights.rights, new Date())).toBe(waiting)
    expect((await offered(await client())).includes('complete')).toBe(false)
    expect(refusal(await act(kit.db, await client(), order.id, 'complete'))).toMatchObject(refused)
    expect((await offered(await client())).includes('cancel')).toBe(true)
    // Her unsigned order is still hers to cancel.
    value(await act(kit.db, rights, order.id, 'cancel', { reason: 'Je change d’avis.' }))
    expect(await expectedActions(kit.db, (await client()).rights, new Date())).toBe(waiting)
  })

  it('suspends, once restricted, the signature of an order prepared before', async () => {
    // Prepared while the file was approved: no order starts on a file 1vest refused (#1009).
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved', escalationState: 'none' })
      .where(eq(t.investorFile.id, fileId))
    const order = value(
      await createDraft(kit.db, await client(), {
        holderId: CLIENT_HOLDER,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 2_500_000,
      }),
    )
    await kit.db
      .update(t.subscription)
      .set({ status: 'awaiting_signature' })
      .where(eq(t.subscription.id, order.id))
    await kit.db
      .update(t.investorFile)
      .set({ status: 'restricted', escalationState: 'operations_restricted' })
      .where(eq(t.investorFile.id, fileId))
    const suspended = { status: 409, error: 'wrong_status', current: 'file_restricted' }
    expect(
      refusal(await requestSignatureCode(kit.db, await client(), order.id, 'sign', TEST_SECRET)),
    ).toMatchObject(suspended)
    // Face ID asks no code: the act holds it too.
    const device = await kit.faceIdDevice(PEOPLE.client)
    expect(
      refusal(
        await act(
          kit.db,
          await client(),
          order.id,
          'sign',
          await kit.faceId(await client(), device, 'sign', order.id),
        ),
      ),
    ).toMatchObject(suspended)
    // Nor a paper one the middle office records, nor an LP team's (its order as an LP's).
    for (const [w, action] of [
      [await kit.middle(), 'record_offline_signature'],
      [await client(), 'sign_institutional'],
    ] as const) {
      if (action === 'sign_institutional') {
        await kit.db
          .update(t.subscription)
          .set({ channel: 'institutional', status: 'compliance_approved' })
          .where(eq(t.subscription.id, order.id))
      }
      expect(
        refusal(
          await act(kit.db, w, order.id, action, {
            // The act's other checks pass, so the refusal is the file's.
            ...(action === 'sign_institutional'
              ? await kit.faceId(w, device, 'sign', order.id)
              : { method: 'face_id' as const, deviceId: device.id }),
            documentId: await kit.personalDocument(CLIENT_HOLDER, 'subscription_form'),
            receivedAt: '2026-11-25',
            reason: 'Bulletin reçu par courrier.',
          }),
        ),
      ).toMatchObject(suspended)
    }
    // No new order either (6.3).
    expect(
      refusal(
        await createDraft(kit.db, await client(), {
          holderId: CLIENT_HOLDER,
          shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
          amount: 2_500_000,
        }),
      ),
    ).toMatchObject(suspended)
  })

  it('stays open to its holder once restricted', async () => {
    await kit.db
      .update(t.investorFile)
      .set({ status: 'restricted', escalationState: 'operations_restricted' })
      .where(eq(t.investorFile.id, fileId))
    const contact = await block('contact')
    value(
      await saveBlock(kit.db, await client(), fileId, {
        kind: 'contact',
        data: contact.data as Record<string, unknown>,
      }),
    )
    const read = value(await getFile(kit.db, (await client()).rights, fileId))
    expect(read.update?.change?.residenceCountry).toBe('DE')
    // And to the back office, which enters what reached it (BO-21).
    value(
      await saveBlock(kit.db, writer((await kit.middle()).rights, { source: 'post' }), fileId, {
        kind: 'contact',
        data: contact.data as Record<string, unknown>,
        receivedAt: '2026-11-25',
        reason: 'Reçu par courrier.',
      }),
    )
  })
})
