import { randomUUID } from 'node:crypto'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { bornDirect } from '../auth/signIn'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { verifyRegister } from '../register/chain'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { createDraft } from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { ERASED, erasedAddress, eraseOwnAccount, erasureView } from './erase'

/**
 * « Supprimer mon compte » (#1105, Google Play): an account born of the sign-up is erased at
 * once, the log kept (the owner, 14 December 2026; ADR 2026-12-14-account-erasure).
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

/** A direct sign-up's account, its person, holder and file, as the code's use makes them. */
const signUp = async (email: string) => {
  const userId = (await kit.db.transaction((tx) =>
    bornDirect(
      tx,
      {
        email,
        firstNames: 'Léa',
        lastName: 'Martel',
        phone: '+33612345678',
        consentAt: new Date().toISOString(),
      },
      new Date(),
    ),
  )) as string
  const [user] = await kit.db.select().from(t.appUser).where(eq(t.appUser.id, userId))
  const personId = user?.personId as string
  const [holder] = await kit.db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(eq(t.holder.personId, personId))
  return { userId, personId, holderId: holder?.id as string }
}

const sent = async (values: Partial<typeof t.outboxMessage.$inferInsert>) => {
  const [row] = await kit.db
    .insert(t.outboxMessage)
    .values({
      channel: 'email',
      recipientAddress: 'someone@example.test',
      template: 'E5',
      persona: 'client',
      sendingApp: 'investor',
      params: { firstName: 'Léa' },
      status: 'sent',
      createdAt: new Date(),
      ...values,
    })
    .returning({ id: t.outboxMessage.id })
  return row?.id as string
}

const piece = (holderId: string, storageKey: string) =>
  kit.db.insert(t.document).values({
    class: 'personal',
    category: 'identity',
    title: 'Pièce de Léa Martel',
    fileName: 'cni-lea-martel.pdf',
    storageKey,
    mimeType: 'application/pdf',
    sizeBytes: 1,
    sha256: '0'.repeat(64),
    source: 'test',
    holderId,
    visibility: 'holder',
  })

const markBornOfSignUp = (userId: string) =>
  kit.db.insert(t.timelineEvent).values({
    subjectType: 'user',
    subjectId: userId,
    actorUserId: userId,
    source: 'in_app',
    action: 'auth.account_created',
    after: { by: 'sign_up' },
    visibleToClient: 'no',
    occurredAt: new Date(),
  })

describe('erasing one’s own account', () => {
  it('refuses a demo profile, which every visitor shares', async () => {
    const w = await kit.as(seedId('user', 'lp2-signatory-1'), 'investor')
    expect(refusal(await eraseOwnAccount(kit.db, w, null))).toMatchObject({
      status: 409,
      current: 'not_own_account',
    })
  })

  it('refuses an account whose holder an adviser’s firm made: its file is not hers alone', async () => {
    await markBornOfSignUp(PEOPLE.client)
    const w = await kit.as(PEOPLE.client, 'investor')
    expect(refusal(await eraseOwnAccount(kit.db, w, null))).toMatchObject({
      status: 409,
      current: 'linked_account',
    })
    const [kept] = await kit.db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.fileBlock)
      .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
      .where(
        and(eq(t.investorFile.holderId, CLIENT_HOLDER), sql`${t.fileBlock.data} <> '{}'::jsonb`),
      )
    expect((kept?.n ?? 0) > 0).toBe(true)
  })

  it('erases the person, the file, the pieces and the ways in, keeps the log, and ends', async () => {
    const email = 'lea.martel@outside.example'
    const { userId, personId, holderId } = await signUp(email)
    const w = await kit.as(userId, 'investor')
    // What she typed into her file: a sign-up's file is born without blocks.
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, holderId))
    await kit.db.insert(t.fileBlock).values({
      investorFileId: file?.id as string,
      kind: 'identity',
      version: 1,
      data: { civility: 'Mme', birthPlace: 'Lyon' },
      source: 'holder',
    })
    // Her sustainability preferences, changed from her file (#1110).
    await kit.db.insert(t.sustainabilityPreference).values({
      holderId,
      answers: { S1: 'yes', S2: ['sfdr'], S2_sfdr: '10' },
      recordedBy: userId,
      recordedAt: new Date(),
    })
    // Her first code, sent before any account named her, and messages to her account.
    const first = await sent({ recipientAddress: email, params: { origin: 'sign_up' } })
    const later = await sent({ recipientUserId: userId, recipientAddress: email })
    const pending = await sent({
      recipientUserId: userId,
      recipientAddress: email,
      status: 'pending',
    })
    // Her own piece, and a notice whose object the fund's other holders share.
    const own = `test/own-${randomUUID()}.pdf`
    const shared = `test/notice-${randomUUID()}.pdf`
    await piece(holderId, own)
    await piece(holderId, shared)
    await piece(CLIENT_HOLDER, shared)
    const attachment = `test/contact-${randomUUID()}.pdf`
    await kit.db.insert(t.contactRequest).values({
      reference: 'DEM-2026-90001',
      userId,
      subject: 'investor_file',
      message: 'Je m’appelle Léa Martel',
      attachmentKey: attachment,
      attachmentName: 'lettre.pdf',
      attachmentMime: 'application/pdf',
      attachmentSize: 1,
      attachmentSha256: '0'.repeat(64),
    })
    const [device] = await kit.db
      .insert(t.device)
      .values({ userId, platform: 'ios', label: 'iPhone de Léa', signingKey: 'sealed' })
      .returning({ id: t.device.id })
    // A report of one of Claire's answers (#1106): it keeps an answer about her.
    const [talk] = await kit.db
      .insert(t.aiConversation)
      .values({ userId })
      .returning({ id: t.aiConversation.id })
    await kit.db.insert(t.aiReport).values({
      userId,
      conversationId: talk?.id,
      audience: 'investor',
      answer: 'Votre dossier, Léa, est complet.',
      reason: 'wrong',
    })
    const storage = memoryStorage()
    for (const k of [own, shared, attachment]) storage.objects.set(k, Buffer.from('x'))
    const draft = value(
      await createDraft(kit.db, w, {
        holderId,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 2_500_000,
      }),
    )

    value(await eraseOwnAccount(kit.db, w, storage))

    const [user] = await kit.db.select().from(t.appUser).where(eq(t.appUser.id, userId))
    expect([user?.email, user?.displayName, user?.disabledAt instanceof Date]).toEqual([
      erasedAddress(userId),
      ERASED,
      true,
    ])
    const [person] = await kit.db.select().from(t.person).where(eq(t.person.id, personId))
    expect([person?.firstNames, person?.lastName, person?.phone, person?.email]).toEqual([
      ERASED,
      ERASED,
      null,
      null,
    ])
    const blocks = await kit.db
      .select({ data: t.fileBlock.data })
      .from(t.fileBlock)
      .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
      .where(eq(t.investorFile.holderId, holderId))
    expect(blocks.length > 0).toBe(true)
    expect(blocks.every((b) => JSON.stringify(b.data) === '{}')).toBe(true)
    const names = await kit.db
      .select({ holderId: t.document.holderId, fileName: t.document.fileName })
      .from(t.document)
      .where(eq(t.document.storageKey, shared))
    expect(names.find((d) => d.holderId === holderId)?.fileName).toBe(ERASED)
    expect(names.find((d) => d.holderId === CLIENT_HOLDER)?.fileName).toBe('cni-lea-martel.pdf')
    // Her own objects go; the one other holders share stays.
    expect([storage.objects.has(own), storage.objects.has(attachment)]).toEqual([false, false])
    expect(storage.objects.has(shared)).toBe(true)
    const [contact] = await kit.db
      .select()
      .from(t.contactRequest)
      .where(eq(t.contactRequest.userId, userId))
    expect([contact?.message, contact?.attachmentKey, contact?.attachmentSha256]).toEqual([
      ERASED,
      null,
      null,
    ])
    const [phone] = await kit.db
      .select()
      .from(t.device)
      .where(eq(t.device.id, device?.id as string))
    expect([phone?.signingKey, phone?.label, phone?.revokedAt instanceof Date]).toEqual([
      null,
      null,
      true,
    ])
    const live = await kit.db
      .select({ id: t.session.id })
      .from(t.session)
      .where(and(eq(t.session.userId, userId), sql`${t.session.revokedAt} is null`))
    expect(live.length).toBe(0)
    const reports = await kit.db.select().from(t.aiReport).where(eq(t.aiReport.userId, userId))
    expect(reports.length).toBe(0)
    const preferences = await kit.db
      .select({ id: t.sustainabilityPreference.id })
      .from(t.sustainabilityPreference)
      .where(eq(t.sustainabilityPreference.holderId, holderId))
    expect(preferences.length).toBe(0)
    const [order] = await kit.db
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, draft.id))
    expect(order?.status).toBe('cancelled')
    // Sent messages keep their rows, without her address or their parameters; a pending one goes.
    const messages = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(inArray(t.outboxMessage.id, [first, later, pending]))
    expect(
      messages.map((m) => `${m.id} ${m.recipientAddress} ${JSON.stringify(m.params)}`).sort(),
    ).toEqual(
      [`${first} ${erasedAddress(userId)} {}`, `${later} ${erasedAddress(userId)} {}`].sort(),
    )
    // The log is whole, and says the account was erased.
    expect((await verifyRegister(kit.db)).broken).toBe(null)
    const [erased] = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, userId),
          eq(t.timelineEvent.action, 'user.account_erased'),
        ),
      )
    expect(Boolean(erased)).toBe(true)
    // Done once: a second ask finds the account closed.
    expect(refusal(await eraseOwnAccount(kit.db, w, null))).toMatchObject({
      status: 409,
      current: 'closed',
    })
  })

  it('erases a sign-up a firm follows since, the firm keeping her holder, emptied (owner, 14/12)', async () => {
    const { userId, holderId } = await signUp('followed@outside.example')
    const [firm] = await kit.db
      .select({ id: t.holder.adviserFirmId })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    await kit.db
      .update(t.holder)
      .set({ adviserFirmId: firm?.id as string })
      .where(eq(t.holder.id, holderId))
    value(await eraseOwnAccount(kit.db, await kit.as(userId, 'investor'), null))
    const [kept] = await kit.db
      .select({ firm: t.holder.adviserFirmId })
      .from(t.holder)
      .where(eq(t.holder.id, holderId))
    expect(kept?.firm).toBe(firm?.id)
  })

  it('refuses an account tied to another tenant: a right on its team, a link in its graph', async () => {
    const group = seedId('organisation', 'lp2-group')
    const granted = await signUp('granted@outside.example')
    await kit.db.insert(t.accessGrant).values({
      userId: granted.userId,
      scope: 'client_group',
      clientGroupId: group,
      role: 'team_admin',
      startsAt: new Date(Date.now() - 60_000),
    })
    const linked = await signUp('linked@outside.example')
    await kit.db.insert(t.relationship).values({
      fromPersonId: linked.personId,
      toOrganisationId: group,
      type: 'owns_capital',
      percentageBp: 2500,
    })
    for (const { userId } of [granted, linked]) {
      expect(
        refusal(await eraseOwnAccount(kit.db, await kit.as(userId, 'investor'), null)),
      ).toMatchObject({ status: 409, current: 'linked_account' })
    }
  })

  it('readdresses the first code to the address she held before a change', async () => {
    const { userId } = await signUp('before.change@outside.example')
    const first = await sent({
      recipientAddress: 'before.change@outside.example',
      params: { origin: 'sign_up' },
    })
    await sent({ recipientUserId: userId, recipientAddress: 'before.change@outside.example' })
    await kit.db
      .update(t.appUser)
      .set({ email: 'after.change@outside.example' })
      .where(eq(t.appUser.id, userId))
    value(await eraseOwnAccount(kit.db, await kit.as(userId, 'investor'), null))
    const [row] = await kit.db
      .select({ to: t.outboxMessage.recipientAddress })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.id, first))
    expect(row?.to).toBe(erasedAddress(userId))
  })

  it('tells INV-103 before the click: the reason, or the orders cancelled and kept', async () => {
    // Only an investor's own session: not an adviser's, nor one on a client's behalf.
    expect(
      refusal(await erasureView(kit.db, await kit.as(PEOPLE.adviser, 'partner'))),
    ).toMatchObject({ status: 403 })
    const onBehalf = {
      ...(await kit.as(PEOPLE.client, 'investor')),
      onBehalfOfHolderId: CLIENT_HOLDER,
    }
    expect(refusal(await erasureView(kit.db, onBehalf))).toMatchObject({ status: 403 })
    const demo = await kit.as(seedId('user', 'lp2-signatory-1'), 'investor')
    expect(value(await erasureView(kit.db, demo))).toEqual({ state: 'demo', orders: [] })
    const linked = await signUp('view.linked@outside.example')
    await kit.db.insert(t.relationship).values({
      fromPersonId: linked.personId,
      toOrganisationId: seedId('organisation', 'lp2-group'),
      type: 'owns_capital',
      percentageBp: 1000,
    })
    expect(value(await erasureView(kit.db, await kit.as(linked.userId, 'investor'))).state).toBe(
      'linked',
    )
    const { userId, holderId } = await signUp('view.open@outside.example')
    const w = await kit.as(userId, 'investor')
    const draft = (id: string) =>
      createDraft(kit.db, w, {
        holderId: id,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 2_500_000,
      })
    const started = value(await draft(holderId)) as { id: string }
    const signed = value(await draft(holderId)) as { id: string }
    const signedAt = new Date('2026-12-12T10:00:00Z')
    await kit.db.update(t.subscription).set({ signedAt }).where(eq(t.subscription.id, signed.id))
    // Corrected after its signature (its signature withdrawn) and past its withdrawal period: no
    // longer hers to cancel, so the erasure keeps it, and the dialog says so.
    const held = value(await draft(holderId)) as { id: string }
    await kit.db
      .update(t.subscription)
      .set({ status: 'under_review', signedAt: null, withdrawalEndsAt: null })
      .where(eq(t.subscription.id, held.id))
    const view = value(await erasureView(kit.db, w))
    expect(view.state).toBe('open')
    expect(view.orders.map((o) => o.fate)).toEqual(['cancelled', 'kept', 'held'])
    // As told: the one not signed is cancelled, the signed one stays.
    value(await eraseOwnAccount(kit.db, w, null))
    const after = await kit.db
      .select({ id: t.subscription.id, status: t.subscription.status })
      .from(t.subscription)
      .where(inArray(t.subscription.id, [started.id, signed.id, held.id]))
    expect(after.find((o) => o.id === started.id)?.status).toBe('cancelled')
    expect(after.find((o) => o.id === signed.id)?.status).not.toBe('cancelled')
    expect(after.find((o) => o.id === held.id)?.status).toBe('under_review')
  })

  it('writes down for staff a file the store kept', async () => {
    const { userId, holderId } = await signUp('kept.file@outside.example')
    const key = `test/kept-${randomUUID()}.pdf`
    await piece(holderId, key)
    const refusing = {
      ...memoryStorage(),
      remove: () => Promise.reject(new Error('down')),
    }
    value(await eraseOwnAccount(kit.db, await kit.as(userId, 'investor'), refusing))
    const [left] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, userId),
          eq(t.timelineEvent.action, 'user.account_erase_files_left'),
        ),
      )
    expect(left?.after).toEqual({ keys: [key] })
  })

  it('keeps a sent message append-only outside the erasure of its own recipient', async () => {
    const other = PEOPLE.adviser
    const id = await sent({ recipientUserId: other, recipientAddress: 'adviser@example.test' })
    const orphan = await sent({ recipientAddress: 'orphan@example.test' })
    const change = (
      row: string,
      erase: string | null,
      set: Partial<typeof t.outboxMessage.$inferInsert>,
      address = '',
    ) =>
      kit.db
        .transaction(async (tx) => {
          if (erase) await tx.execute(sql`SELECT set_config('app.erase', ${erase}, true)`)
          if (address)
            await tx.execute(sql`SELECT set_config('app.erase_address', ${address}, true)`)
          await tx.update(t.outboxMessage).set(set).where(eq(t.outboxMessage.id, row))
        })
        .then(
          () => 'accepted',
          (e: { cause?: { message?: string } }) =>
            /append-only/.test(e.cause?.message ?? '') ? 'refused' : String(e),
        )
    const erasing = { recipientAddress: erasedAddress(other), params: {} }
    expect(await change(id, null, erasing)).toBe('refused')
    expect(
      await change(id, PEOPLE.client, {
        ...erasing,
        recipientAddress: erasedAddress(PEOPLE.client),
      }),
    ).toBe('refused')
    expect(await change(id, other, { ...erasing, recipientAddress: 'x@example.test' })).toBe(
      'refused',
    )
    expect(await change(id, other, { ...erasing, params: { kept: 'yes' } })).toBe('refused')
    expect(await change(id, other, { ...erasing, template: 'E6' })).toBe('refused')
    // A message no account named: only under its own address.
    expect(await change(orphan, other, erasing, 'another@example.test')).toBe('refused')
    // Another account's row, even at an address of the list, is not the erased one's.
    expect(
      await change(
        id,
        PEOPLE.client,
        { ...erasing, recipientAddress: erasedAddress(PEOPLE.client) },
        'adviser@example.test',
      ),
    ).toBe('refused')
    expect(await change(orphan, other, erasing, 'orphan@example.test')).toBe('accepted')
    expect(await change(id, other, erasing)).toBe('accepted')
  })
})
