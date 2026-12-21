import { and, desc, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { prepareUpload, registerUpload } from '../documents/service'
import { saveBlock } from '../files/blocks'
import { getFile, getSubscription, holderNames } from '../reads'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, refusal, value } from '../test-kit'
import type { Tx } from '../write'
import { expectedOf, expectedPeople } from './expected-people'
import { PAPER_FILED, PAPER_FORM } from './paper'
import type { FormRead } from './paper-checks'
import { type PaperEngine, readForFiling } from './paper-reading'
import { act, createDraft, orderFingerprint, type Subscription } from './service'

/**
 * BO-21 « Autres actions » (D3 v114): the middle office cancels with two reasons, reads its own
 * scan of a form signed on paper before it records the signature, enters what reached it for the
 * holder with how, when and why, and names whom the order waits on.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')

/** An advised order of client 1, attested by the adviser: it waits on the signature. */
async function toSign(): Promise<string> {
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_000_000,
      entryFeeBp: 150,
    }),
  )
  value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
  value(await act(kit.db, await kit.client(), draft.id, 'complete'))
  value(
    await act(kit.db, await kit.adviser(), draft.id, 'attest', {
      reportDocumentId: await kit.personalDocument(),
    }),
  )
  return draft.id
}

it('cancels for the middle office with a reason of its own and one it shares (BO-21-annuler)', async () => {
  const id = await toSign()
  const middle = await kit.middle()
  expect(
    refusal(await act(kit.db, middle, id, 'cancel', { reason: 'Doublon de SOUS-2026-00040.' })),
  ).toMatchObject({ status: 400, fields: { sharedReason: 'required' } })
  // The shared reason is read in two spaces: as short as any other reason.
  expect(
    refusal(
      await act(kit.db, middle, id, 'cancel', {
        reason: 'Doublon.',
        sharedReason: 'x'.repeat(1001),
      }),
    ),
  ).toMatchObject({ status: 400, fields: { sharedReason: 'too_long' } })
  // Its own reason too, as `ask_change`'s (#202).
  expect(
    refusal(
      await act(kit.db, middle, id, 'cancel', {
        reason: 'x'.repeat(1001),
        sharedReason: 'Une autre souscription identique est déjà en cours.',
      }),
    ),
  ).toMatchObject({ status: 400, fields: { reason: 'too_long' } })
  // A client's reason, the one her adviser reads (#202, D1 v176 `SuiviAnnulerLong`).
  expect(
    refusal(await act(kit.db, await kit.client(), id, 'cancel', { reason: 'x'.repeat(1001) })),
  ).toMatchObject({ status: 400, fields: { reason: 'too_long' } })
  value(
    await act(kit.db, middle, id, 'cancel', {
      reason: 'Doublon de SOUS-2026-00040.',
      sharedReason: 'Une autre souscription identique est déjà en cours.',
    }),
  )
  const [row] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, id))
  expect([row?.status, row?.rejectionReasonInternal, row?.rejectionReasonShared]).toEqual([
    'cancelled',
    'Doublon de SOUS-2026-00040.',
    'Une autre souscription identique est déjà en cours.',
  ])
  // The client reads the shared one, never the internal one.
  const read = value(await getSubscription(kit.db, (await kit.client()).rights, id))
  expect('rejectionReasonInternal' in read).toBe(false)
  expect(read.rejectionReasonShared).toBe('Une autre souscription identique est déjà en cours.')
  // A client's own cancellation still takes one reason, hers to share.
  const own = await toSign()
  await kit.db
    .update(t.subscription)
    .set({ status: 'awaiting_investor' })
    .where(eq(t.subscription.id, own))
  value(await act(kit.db, await kit.client(), own, 'cancel', { reason: 'Je change d’avis.' }))
  const [mine] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, own))
  expect([mine?.rejectionReasonInternal, mine?.rejectionReasonShared]).toEqual([
    null,
    'Je change d’avis.',
  ])
})

it('reads the scan the middle office files itself, where it may record the signature', async () => {
  const id = await toSign()
  const middle = await kit.middle()
  const w = { ...middle, onBehalfOfHolderId: CLIENT_HOLDER }
  const prepared = value(
    await prepareUpload(kit.db, w, kit.storage, {
      holderId: CLIENT_HOLDER,
      subscriptionId: id,
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  await kit.storage.write?.(prepared.key, PDF)
  const documentId = value(
    await registerUpload(kit.db, w, kit.storage, {
      holderId: CLIENT_HOLDER,
      subscriptionId: id,
      key: prepared.key,
      category: PAPER_FORM,
      title: 'Bulletin signé sur papier',
      mimeType: 'application/pdf',
      source: 'post',
    }),
  ).id
  const name = (await holderNames(kit.db, [CLIENT_HOLDER])).get(CLIENT_HOLDER) as string
  const today = parisDay(new Date())
  const form: FormRead = {
    subscriber: name.toUpperCase(),
    fund: 'VCE 3',
    shareClass: 'A',
    amount: 2_000_000,
    entryFeeBp: 150,
    signed: true,
    signedOn: today,
    receivedOn: today,
  }
  const engine: PaperEngine = {
    form: async () => form,
    mandate: async () => {
      throw new Error('no mandate')
    },
  }
  const read = value(await readForFiling(kit.db, middle, kit.storage, engine, id, { documentId }))
  expect([read.form.amount, read.receivedOn]).toEqual([2_000_000, today])
  // Compliance may not record a signature; nor is an order not yet to sign read.
  expect(
    refusal(
      await readForFiling(kit.db, await kit.compliance(), kit.storage, engine, id, { documentId }),
    ),
  ).toMatchObject({ status: 403 })
  // While a form the adviser filed waits on the recording, the middle office reads none of its
  // own, nor hands the order to another party.
  const [sub] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, id))
  await kit.db.insert(t.timelineEvent).values({
    subjectType: 'subscription',
    subjectId: id,
    holderId: CLIENT_HOLDER,
    actorUserId: (await kit.adviser()).rights.userId,
    source: 'in_app',
    action: PAPER_FILED,
    after: {
      formDocumentId: documentId,
      receivedAt: today,
      fingerprint: orderFingerprint(sub as Subscription),
    },
  })
  expect(
    refusal(await readForFiling(kit.db, middle, kit.storage, engine, id, { documentId })),
  ).toMatchObject({ status: 409, error: 'gate', gate: 'paper_waiting' })
  expect(
    refusal(
      await act(kit.db, middle, id, 'take_over', { reason: 'Rappel.', owner: 'middle_office' }),
    ),
  ).toMatchObject({ status: 409, error: 'gate', gate: 'paper_waiting' })
  await kit.db
    .update(t.subscription)
    .set({ status: 'awaiting_investor' })
    .where(eq(t.subscription.id, id))
  expect(
    refusal(await readForFiling(kit.db, middle, kit.storage, engine, id, { documentId })),
  ).toMatchObject({ status: 409, error: 'wrong_status' })
})

/** The client's current file, its status for the test, then put back. */
async function withFile<T>(status: string, run: (fileId: string) => Promise<T>) {
  const [file] = await kit.db
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) throw new Error('no file')
  const set = (s: string) =>
    kit.db
      .update(t.investorFile)
      .set({ status: s as typeof file.status })
      .where(eq(t.investorFile.id, file.id))
  await set(status)
  try {
    return await run(file.id)
  } finally {
    await set(file.status)
  }
}

it('enters a block for the holder with how and when it came and why (BO-21-saisir-envoye)', async () => {
  await withFile('in_review', async (fileId) => {
    const middle = await kit.middle()
    const contact = { kind: 'contact' as const, data: { phone: '+33 1 00 00 00 02' } }
    // How, when and why are the back office's to say; the app is never how it came.
    expect(refusal(await saveBlock(kit.db, middle, fileId, contact))).toMatchObject({
      status: 400,
      fields: { source: 'required', receivedAt: 'required', reason: 'required' },
    })
    const today = parisDay(new Date())
    const byPhone = { ...middle, source: 'phone' as const }
    expect(
      refusal(
        await saveBlock(kit.db, byPhone, fileId, {
          ...contact,
          receivedAt: '2999-01-01',
          reason: '  ',
        }),
      ),
    ).toMatchObject({ fields: { receivedAt: 'future', reason: 'required' } })
    expect(
      refusal(
        await saveBlock(kit.db, byPhone, fileId, {
          ...contact,
          receivedAt: '2026-02-30',
          reason: 'x'.repeat(1001),
        }),
      ),
    ).toMatchObject({ fields: { receivedAt: 'invalid', reason: 'too_long' } })
    value(
      await saveBlock(kit.db, byPhone, fileId, {
        ...contact,
        receivedAt: today,
        reason: 'La cliente a appelé pour son nouveau numéro.',
      }),
    )
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, fileId), eq(t.timelineEvent.action, 'file.block_saved')),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    expect([line?.source, line?.after?.receivedAt, line?.reason]).toEqual([
      'phone',
      today,
      'La cliente a appelé pour son nouveau numéro.',
    ])
    // The block says how it came, as its line does.
    const [block] = await kit.db
      .select({ source: t.fileBlock.source })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, 'contact'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    expect(block?.source).toBe('backoffice_from_phone')
    // D3 v127: by phone, whom it called and when, both optional, kept on the line.
    const call = { ...contact, receivedAt: '2026-11-30', reason: 'Appel sortant.' }
    const at10 = { ...byPhone, now: new Date('2026-11-30T09:00:00Z') }
    expect(
      refusal(
        await saveBlock(kit.db, { ...at10, source: 'post' }, fileId, {
          ...call,
          callee: 'client',
          calledAt: '09:30',
        }),
      ),
    ).toMatchObject({ fields: { callee: 'phone_only', calledAt: 'phone_only' } })
    expect(
      refusal(
        await saveBlock(kit.db, at10, fileId, { ...call, callee: 'neighbour', calledAt: '24:00' }),
      ),
    ).toMatchObject({ fields: { callee: 'invalid', calledAt: 'invalid' } })
    // 09:00 UTC is 10:00 in Paris: 10:30 is yet to come, 09:45 is past.
    expect(
      refusal(await saveBlock(kit.db, at10, fileId, { ...call, calledAt: '10:30' })),
    ).toMatchObject({ fields: { calledAt: 'future' } })
    value(await saveBlock(kit.db, at10, fileId, { ...call, callee: 'adviser', calledAt: '09:45' }))
    const [called] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, fileId), eq(t.timelineEvent.action, 'file.block_saved')),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    expect([called?.after?.callee, called?.after?.calledAt]).toEqual(['adviser', '09:45'])
    // The hour is one of the day received: a late call of the day before is taken.
    value(
      await saveBlock(kit.db, at10, fileId, {
        ...call,
        receivedAt: '2026-11-29',
        calledAt: '23:00',
      }),
    )
    // « Ce que vous saisissez »: the blocks it may enter now, never the PEP block (BO-31).
    const enters = value(await getFile(kit.db, middle.rights, fileId)).staffEnters
    expect([enters.includes('contact'), enters.includes('pep_status')]).toEqual([true, false])
    expect(value(await getFile(kit.db, (await kit.client()).rights, fileId)).staffEnters).toEqual(
      [],
    )
  })
  // An approved file (D3): what reached the middle office is entered; the file keeps its
  // approval, the version waits on her confirmation, and nothing goes to compliance.
  // Any other session's save ignores the call: nothing of it on the line.
  await withFile('draft', async (fileId) => {
    value(
      await saveBlock(kit.db, { ...(await kit.client()), source: 'phone' as const }, fileId, {
        kind: 'contact',
        data: { phone: '+33 1 00 00 00 04' },
        callee: 'client',
        calledAt: '09:00',
      }),
    )
    const [own] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, fileId), eq(t.timelineEvent.action, 'file.block_saved')),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    expect([
      own?.after?.source,
      'callee' in (own?.after ?? {}),
      'calledAt' in (own?.after ?? {}),
    ]).toEqual(['holder', false, false])
  })
  await withFile('approved', async (fileId) => {
    const middle = await kit.middle()
    const enters = value(await getFile(kit.db, middle.rights, fileId)).staffEnters
    expect(enters.includes('contact')).toBe(true)
    const tasks = async () =>
      (
        await kit.db
          .select({ id: t.task.id })
          .from(t.task)
          .where(
            and(
              eq(t.task.investorFileId, fileId),
              eq(t.task.kind, 'review_file'),
              eq(t.task.status, 'open'),
            ),
          )
      ).length
    const open = await tasks()
    const saved = value(
      await saveBlock(kit.db, { ...middle, source: 'post' }, fileId, {
        kind: 'contact',
        data: { phone: '+33 1 00 00 00 03' },
        receivedAt: parisDay(new Date()),
        reason: 'Courrier de la cliente.',
      }),
    )
    expect([saved.source, saved.confirmedByHolderAt]).toEqual(['backoffice_from_post', null])
    const [file] = await kit.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
    expect(file?.status).toBe('approved')
    expect(await tasks()).toBe(open)
  })
  // A file closed to staff, or an entity's: nothing to enter.
  await withFile('rejected', async (fileId) => {
    expect(value(await getFile(kit.db, (await kit.middle()).rights, fileId)).staffEnters).toEqual(
      [],
    )
  })
  const entity = seedId('investor_file', 'lp3-entity')
  const [was] = await kit.db
    .select({ status: t.investorFile.status })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, entity))
  await kit.db
    .update(t.investorFile)
    .set({ status: 'in_review' })
    .where(eq(t.investorFile.id, entity))
  try {
    expect(value(await getFile(kit.db, (await kit.middle()).rights, entity)).staffEnters).toEqual(
      [],
    )
  } finally {
    await kit.db
      .update(t.investorFile)
      .set({ status: was?.status })
      .where(eq(t.investorFile.id, entity))
  }
})

it('names whom the order waits on, its status unchanged (BO-21-reprise-personne)', async () => {
  const id = await toSign()
  const middle = await kit.middle()
  const people = value(await expectedPeople(kit.db, middle.rights, id)).people
  expect(people.map((p) => [p.role, p.current])).toEqual([
    ['middle_office', false],
    ['adviser', false],
    ['investor', true],
  ])
  const adviser = people.find((p) => p.role === 'adviser')
  expect([adviser?.userId, typeof adviser?.firmName]).toEqual([
    (await kit.adviser()).rights.userId,
    'string',
  ])
  // Only whoever may take it over reads them; another firm does not learn the order exists.
  expect(refusal(await expectedPeople(kit.db, (await kit.adviser()).rights, id))).toMatchObject({
    status: 403,
  })
  const outsider = await kit.as(seedId('user', 'other-adviser'), 'partner')
  expect(refusal(await expectedPeople(kit.db, outsider.rights, id))).toEqual({
    ok: false,
    status: 404,
  })
  const reason = 'Le conseiller doit rappeler la cliente.'
  // Its status stays; a party it may not wait on is refused.
  expect(
    refusal(await act(kit.db, middle, id, 'take_over', { reason, owner: 'adviser' })),
  ).toMatchObject({ status: 400, fields: { owner: 'not_expected' } })
  // The team and the client are named as a whole, never one of their users.
  for (const owner of ['middle_office', 'investor'] as const) {
    expect(
      refusal(
        await act(kit.db, middle, id, 'take_over', {
          reason,
          owner,
          ownerUserId: middle.rights.userId,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { owner: 'not_expected' } })
  }
  expect(
    refusal(
      await act(kit.db, middle, id, 'take_over', {
        reason,
        owner: 'investor',
        to: 'awaiting_investor',
      }),
    ),
  ).toMatchObject({ status: 400, fields: { owner: 'status_unchanged' } })
  const notices = () =>
    kit.db
      .select({
        id: t.notification.id,
        userId: t.notification.recipientUserId,
        code: t.notification.code,
      })
      .from(t.notification)
      .where(eq(t.notification.subjectId, id))
  const before = new Set((await notices()).map((n) => n.id))
  const moved = value(
    await act(kit.db, middle, id, 'take_over', {
      reason,
      owner: 'adviser',
      ownerUserId: adviser?.userId,
    }),
  )
  expect([moved.status, moved.ownerRole, moved.ownerUserId]).toEqual([
    'awaiting_signature',
    'adviser',
    adviser?.userId,
  ])
  const [handed] = await kit.db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, 'subscription.taken_over')),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  expect(handed?.after).toMatchObject({ ownerRole: 'adviser', ownerUserId: adviser?.userId })
  // The adviser named is told an action waits (not « ready to sign », the client's), and no one
  // else; never the reason.
  expect((await notices()).filter((n) => !before.has(n.id)).map((n) => [n.userId, n.code])).toEqual(
    [[adviser?.userId, 'OWNER']],
  )
  const now = value(await expectedPeople(kit.db, middle.rights, id)).people
  expect(now.filter((p) => p.current).map((p) => p.role)).toEqual(['adviser'])
  // Back to the team.
  const team = value(await act(kit.db, middle, id, 'take_over', { reason, owner: 'middle_office' }))
  expect([team.status, team.ownerRole, team.ownerUserId]).toEqual([
    'awaiting_signature',
    'middle_office',
    null,
  ])
  // A takeover that hands the order to one person tells that person, not the party's users.
  const told = new Set((await notices()).map((n) => n.id))
  value(
    await act(kit.db, middle, id, 'take_over', {
      reason,
      to: 'awaiting_signature',
      ownerUserId: adviser?.userId,
    }),
  )
  expect((await notices()).filter((n) => !told.has(n.id)).map((n) => n.userId)).toEqual([
    adviser?.userId,
  ])
  // A draft waits on its initiator alone; an institutional or ended order on no listed party.
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_000_000,
      entryFeeBp: 150,
    }),
  )
  await kit.db
    .update(t.subscription)
    .set({ initiatorUserId: middle.rights.userId })
    .where(eq(t.subscription.id, draft.id))
  expect(value(await expectedPeople(kit.db, middle.rights, draft.id)).people).toEqual([])
  expect(
    refusal(await act(kit.db, middle, draft.id, 'take_over', { reason, owner: 'investor' })),
  ).toMatchObject({ status: 400, fields: { owner: 'not_expected' } })
  // An institutional order waits on the roles of its path, read on this order as if it were.
  const [sent] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, id))
  expect(
    await expectedOf(kit.db as unknown as Tx, {
      ...(sent as Subscription),
      channel: 'institutional',
    }),
  ).toEqual([])
  value(await act(kit.db, middle, id, 'cancel', { reason: 'Doublon.', sharedReason: 'Doublon.' }))
  expect(value(await expectedPeople(kit.db, middle.rights, id)).people).toEqual([])
})

it('never takes an order over to « Complément demandé », nor a direct one to the adviser (#323)', async () => {
  const id = await toSign()
  const middle = await kit.middle()
  const reason = 'Reprise de démonstration.'
  expect(
    refusal(await act(kit.db, middle, id, 'take_over', { reason, to: 'info_requested' })),
  ).toMatchObject({ status: 400, fields: { to: 'not_on_the_path' } })
  await kit.db.update(t.subscription).set({ channel: 'direct' }).where(eq(t.subscription.id, id))
  expect(
    refusal(await act(kit.db, middle, id, 'take_over', { reason, to: 'awaiting_adviser' })),
  ).toMatchObject({ status: 400, fields: { to: 'not_on_the_path' } })
})
