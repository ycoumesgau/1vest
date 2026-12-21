import { and, desc, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { submitFile } from '../files/service'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { createInstitutional } from '../subscriptions/service'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, user, value } from '../test-kit'
import { record } from '../write'
import { SECTIONS } from './entity-file'
import { getEntityFiles } from './entity-files'
import { UPDATE_SENT } from './entity-update'
import {
  confirmEntityCard,
  getEntityUpdate,
  openEntityUpdate,
  requestEntityUpdateCode,
  sendEntityUpdate,
  startEntityEdit,
} from './entity-update-service'
import { SECTION_SENT } from './identity-pending'
import { confirmReview, getTeam } from './team'

/**
 * INV-71 « Mettre à jour » (D1 v249 `EntitesMiseAJour`, D1 suite v52 12): SC Montclar
 * Patrimoine's approved file, its update opened by the team, its cards confirmed or changed, sent
 * with a code to compliance, and the review of access it asks of the team's administrator.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const SC = seedId('holder', 'montclar-sc')
const SAS = seedId('holder', 'montclar-sas')
const GROUP = seedId('organisation', 'montclar-group')
const HUGUES = user('montclar-hugues')
const NADEGE = user('montclar-nadege')
const ADVISER = '00000000-0000-4000-8000-0000000071ad'
const hugues = (now?: Date) => kit.as(HUGUES, 'investor', now)

async function fileOf(holderId: string) {
  const [file] = await kit.db
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) throw new Error('no file')
  return file
}
const scFile = () => fileOf(SC)

/** A timeline line written at `at`, as the services write it. */
async function line(
  at: Date,
  e: { holderId: string; subjectId: string; action: string; after?: Record<string, unknown> },
) {
  const w = await hugues(at)
  await kit.db.transaction((tx) => record(tx, w, { subjectType: 'investor_file', ...e }))
}

const states = async () =>
  Object.fromEntries(
    value(await getEntityUpdate(kit.db, await kit.rights(HUGUES, 'investor'), SC)).cards.map(
      (c) => [c.key, c.state],
    ),
  )

describe('INV-71 the update of an entity file', () => {
  it('reads nothing outside the group, and lets a reader open nothing', async () => {
    // A client outside the group: as a missing entity.
    expect(
      refusal(await getEntityUpdate(kit.db, await kit.rights(PEOPLE.client, 'investor'), SC)),
    ).toMatchObject({ status: 404 })
    expect(refusal(await openEntityUpdate(kit.db, await kit.client(), SC))).toMatchObject({
      status: 404,
    })
    // An outside adviser, whose right is one order of the entity's: as a missing entity too.
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    const order = value(
      await createInstitutional(kit.db, sales, {
        clientGroupId: GROUP,
        fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
        shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
        amount: 500_000_000,
      }),
    )
    await kit.db.update(t.subscription).set({ holderId: SC }).where(eq(t.subscription.id, order.id))
    const entity = SC
    await kit.db.insert(t.appUser).values({
      id: ADVISER,
      email: 'demo.mailbox+conseil-externe-sc@example.test',
      displayName: 'Conseil externe',
      audience: 'investor',
      locale: 'fr',
    })
    await kit.db.insert(t.accessGrant).values({
      userId: ADVISER,
      scope: 'subscription',
      subscriptionId: order.id,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
      endsAt: new Date('2027-03-31T22:00:00Z'),
    })
    expect(
      refusal(await getEntityUpdate(kit.db, await kit.rights(ADVISER, 'investor'), entity)),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(await openEntityUpdate(kit.db, await kit.as(ADVISER, 'investor'), entity)),
    ).toMatchObject({ status: 404 })
    // The back office does not write the team's update.
    expect(refusal(await openEntityUpdate(kit.db, await kit.middle(), SC))).toMatchObject({
      status: 404,
    })
    // Nadège Fournel reads SC Montclar Patrimoine and may not fill its file.
    expect(
      refusal(await openEntityUpdate(kit.db, await kit.as(NADEGE, 'investor'), SC)),
    ).toMatchObject({ status: 403 })
    // Approved: the update is not open yet.
    expect(
      refusal(await getEntityUpdate(kit.db, await kit.rights(HUGUES, 'investor'), SC)),
    ).toMatchObject({ status: 409 })
  })

  it('opens the update of the approved file, once', async () => {
    // No person's piece past its end on this file: the cards start to confirm.
    const file = await scFile()
    await kit.db
      .update(t.filePerson)
      .set({ idDocument: null })
      .where(eq(t.filePerson.investorFileId, file.id))
    const opened = value(await openEntityUpdate(kit.db, await hugues(), SC))
    expect(opened).toMatchObject({ holderId: SC, status: 'update_due', mayAct: true })
    expect(opened.cards.map((c) => c.key)).toEqual([
      'identity',
      'ownership',
      'people',
      'tax',
      'funds_and_account',
    ])
    expect(opened.cards.every((c) => c.state === 'to_confirm')).toBe(true)
    expect(opened.canSend).toBe(false)
    expect(opened.cards.find((c) => c.key === 'funds_and_account')?.summary).toMatchObject({
      card: 'funds_and_account',
      iban: expect.stringMatching(/^FR00 /),
    })
    const lines = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, file.id), eq(t.timelineEvent.action, 'file.update_due')),
      )
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({
      before: { status: 'approved' },
      after: { status: 'update_due', by: 'team' },
      actorUserId: HUGUES,
    })
    // Asked again, it is answered as it is: no second line.
    value(await openEntityUpdate(kit.db, await hugues(), SC))
    const again = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, file.id), eq(t.timelineEvent.action, 'file.update_due')),
      )
    expect(again).toHaveLength(1)
    // A reader reads the cards, without acting.
    const read = value(await getEntityUpdate(kit.db, await kit.rights(NADEGE, 'investor'), SC))
    expect(read.mayAct).toBe(false)
    expect(
      refusal(await confirmEntityCard(kit.db, await kit.as(NADEGE, 'investor'), SC, 'identity')),
    ).toMatchObject({ status: 403 })
  })

  it('sends no code while a card is left to confirm, and no update by the old door', async () => {
    expect(
      refusal(await requestEntityUpdateCode(kit.db, await hugues(), SC, TEST_SECRET)),
    ).toMatchObject({ status: 409, gate: 'cards_to_confirm' })
    // `submit` would send it with no card confirmed and no code.
    expect(refusal(await submitFile(kit.db, await hugues(), (await scFile()).id))).toMatchObject({
      status: 409,
      gate: 'entity_update',
    })
    expect((await scFile()).status).toBe('update_due')
  })

  it('keeps a card with an expired item open until it is provided', async () => {
    const file = await scFile()
    const [expired] = await kit.db
      .insert(t.requirement)
      .values({
        investorFileId: file.id,
        kind: 'registration_extract',
        status: 'expired',
        expiresOn: '2026-11-30',
      })
      .returning()
    const read = value(await getEntityUpdate(kit.db, await kit.rights(HUGUES, 'investor'), SC))
    expect(read.cards.find((c) => c.key === 'identity')?.owed).toEqual([
      expect.objectContaining({ kind: 'item', itemKind: 'registration_extract' }),
    ])
    expect(refusal(await confirmEntityCard(kit.db, await hugues(), SC, 'identity'))).toMatchObject({
      status: 409,
      gate: 'items_missing',
    })
    expect(refusal(await confirmEntityCard(kit.db, await hugues(), SC, 'nothing'))).toMatchObject({
      status: 404,
    })
    await kit.db
      .update(t.requirement)
      .set({ status: 'waived', waivedReason: 'Test' })
      .where(eq(t.requirement.id, expired?.id as string))
    value(await confirmEntityCard(kit.db, await hugues(), SC, 'identity'))
    const after = value(await getEntityUpdate(kit.db, await kit.rights(HUGUES, 'investor'), SC))
    expect(after.cards.find((c) => c.key === 'identity')).toMatchObject({
      state: 'confirmed',
      byYou: true,
    })
    // As another member reads it: confirmed, not by her.
    const other = value(await getEntityUpdate(kit.db, await kit.rights(NADEGE, 'investor'), SC))
    expect(other.cards.find((c) => c.key === 'identity')?.byYou).toBe(false)
  })

  it("counts the team's own writes as a change, never a staff member's", async () => {
    const file = await scFile()
    // The team saved the tax block and renewed Hugues Montclar's piece; the middle office
    // entered the account.
    await kit.db.insert(t.timelineEvent).values([
      {
        subjectType: 'investor_file',
        subjectId: file.id,
        holderId: SC,
        source: 'in_app',
        action: 'entity_file.person_identity_saved',
        after: { personId: seedId('person', 'montclar-hugues') },
        actorUserId: HUGUES,
      },
      {
        subjectType: 'investor_file',
        subjectId: file.id,
        holderId: SC,
        source: 'in_app',
        action: 'file.block_saved',
        after: { kind: 'tax_residence' },
        actorUserId: HUGUES,
      },
      {
        subjectType: 'investor_file',
        subjectId: file.id,
        holderId: SC,
        source: 'in_app',
        action: 'file.block_saved',
        after: { kind: 'bank_details' },
        actorUserId: PEOPLE.middle,
      },
    ])
    expect(await states()).toMatchObject({
      identity: 'confirmed',
      // A piece renewed confirms its card (D1 suite v52 12 a, « Personnes »).
      people: 'confirmed',
      tax: 'changed',
      funds_and_account: 'to_confirm',
    })
    const read = value(await getEntityUpdate(kit.db, await kit.rights(HUGUES, 'investor'), SC))
    expect(read.cards.find((c) => c.key === 'people')?.renewed).toEqual([
      expect.objectContaining({
        byYou: true,
        what: { kind: 'person_piece', name: 'Hugues Montclar' },
      }),
    ])
  })

  it('sends the update with its code, and asks the team to review its access', async () => {
    for (const key of ['ownership', 'funds_and_account'])
      value(await confirmEntityCard(kit.db, await hugues(), SC, key))
    // « Modifier » opened again and left as it was: it does not outlive the update (#1224).
    value(await startEntityEdit(kit.db, await hugues(), SC, 'ownership'))
    const ready = value(await getEntityUpdate(kit.db, await kit.rights(HUGUES, 'investor'), SC))
    expect(ready.canSend).toBe(true)
    // A reader asks no code.
    expect(
      refusal(
        await requestEntityUpdateCode(kit.db, await kit.as(NADEGE, 'investor'), SC, TEST_SECRET),
      ),
    ).toMatchObject({ status: 403 })
    const code = value(await requestEntityUpdateCode(kit.db, await hugues(), SC, TEST_SECRET))
    expect(code.to).toMatch(/•••@/)
    // Face ID proves a person's acts, never the entity's.
    expect(
      refusal(
        await sendEntityUpdate(kit.db, await hugues(), SC, { method: 'face_id' }, TEST_SECRET),
      ),
    ).toMatchObject({ status: 409, gate: 'email_code_only' })
    // A card opened again between the code and the send: refused before the code is spent.
    const [owed] = await kit.db
      .insert(t.requirement)
      .values({ investorFileId: (await scFile()).id, kind: 'share_register', status: 'requested' })
      .returning()
    expect(
      refusal(await sendEntityUpdate(kit.db, await hugues(), SC, { code: '999999' }, TEST_SECRET)),
    ).toMatchObject({ status: 409, gate: 'cards_to_confirm' })
    const [kept] = await kit.db
      .select({ attempts: t.signatureCode.attempts })
      .from(t.signatureCode)
      .where(eq(t.signatureCode.investorFileId, (await scFile()).id))
      .orderBy(desc(t.signatureCode.createdAt))
      .limit(1)
    expect(kept?.attempts).toBe(0)
    await kit.db
      .update(t.requirement)
      .set({ status: 'waived', waivedReason: 'Test' })
      .where(eq(t.requirement.id, owed?.id as string))
    const wrong = code.code === '000000' ? '111111' : '000000'
    expect(
      refusal(await sendEntityUpdate(kit.db, await hugues(), SC, { code: wrong }, TEST_SECRET)),
    ).toMatchObject({ status: 400 })
    const sent = value(
      await sendEntityUpdate(kit.db, await hugues(), SC, { code: code.code }, TEST_SECRET),
    )
    expect(
      await kit.db
        .select({ id: t.entityUpdateEdit.id })
        .from(t.entityUpdateEdit)
        .where(isNull(t.entityUpdateEdit.closedAt)),
    ).toEqual([])
    expect(sent.status).toBe('in_review')
    const file = await scFile()
    expect(file.status).toBe('in_review')
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, file.id),
          eq(t.timelineEvent.action, 'entity_update.sent'),
        ),
      )
      .orderBy(desc(t.timelineEvent.seq))
    expect(line).toMatchObject({ after: { method: 'email_code' }, actorUserId: HUGUES })
    // The e-mail of the code in its own words (`mode: 'entity_update'`).
    const [mail] = await kit.db
      .select({ params: t.outboxMessage.params })
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientUserId, HUGUES),
          eq(t.outboxMessage.template, 'signature-code'),
        ),
      )
      .orderBy(desc(t.outboxMessage.createdAt))
      .limit(1)
    expect(mail?.params).toMatchObject({ mode: 'entity_update' })
    // Sent: nothing goes twice.
    expect(
      refusal(await sendEntityUpdate(kit.db, await hugues(), SC, { code: code.code }, TEST_SECRET)),
    ).toMatchObject({ status: 409 })
    expect(
      refusal(await getEntityUpdate(kit.db, await kit.rights(HUGUES, 'investor'), SC)),
    ).toMatchObject({ status: 409 })
    // The list of entities says it went as an update (D1 suite v52 12 e).
    const listed = value(await getEntityFiles(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(listed.find((e) => e.holderId === SC)).toMatchObject({
      status: 'in_review',
      sentAt: expect.any(Date),
      sentAsUpdate: true,
      mayAct: true,
      updateOpen: false,
    })
    // A reader of SC Montclar Patrimoine reads its card alone, and may not act on it.
    const theirs = value(await getEntityFiles(kit.db, await kit.rights(NADEGE, 'investor'), GROUP))
    expect(theirs.map((e) => [e.holderId, e.mayAct])).toEqual([[SC, false]])
    expect(
      refusal(await getEntityFiles(kit.db, await kit.rights(PEOPLE.client, 'investor'), GROUP)),
    ).toMatchObject({ status: 404 })
    // The review of access waits for whoever manages the team (D1 suite v52 12 b, d).
    const team = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(team.review).toMatchObject({
      holderId: SC,
      fileApprovedAt: null,
      updateSentAt: expect.any(Date),
    })
    value(await confirmReview(kit.db, await hugues(), GROUP))
    // The approval of that update asks nothing more.
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved', approvedAt: new Date() })
      .where(eq(t.investorFile.id, file.id))
    const approved = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(approved.review).toBeNull()
    // Nor does the next update opened, until it is sent.
    value(await openEntityUpdate(kit.db, await hugues(), SC))
    const reopened = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(reopened.review).toBeNull()
  })
})

describe('INV-71 what each entity card says of its file', () => {
  const sasCard = async () =>
    value(await getEntityFiles(kit.db, await kit.rights(HUGUES, 'investor'), GROUP)).find(
      (e) => e.holderId === SAS,
    )

  it('is read by the team alone, never by the back office', async () => {
    for (const who of [PEOPLE.middle, PEOPLE.sales])
      expect(
        refusal(await getEntityFiles(kit.db, await kit.rights(who, 'backoffice'), GROUP)),
      ).toMatchObject({ status: 404 })
  })

  it("shows 1vest's open request alone, with its first message", async () => {
    const file = await fileOf(SAS)
    await kit.db
      .update(t.investorFile)
      .set({ status: 'info_requested' })
      .where(eq(t.investorFile.id, file.id))
    const ask = (subject: string, status: 'open' | 'closed', createdAt: Date) =>
      kit.db
        .insert(t.request)
        .values({
          investorFileId: file.id,
          subject,
          status,
          addresseeRole: 'investor',
          createdBy: PEOPLE.compliance,
          createdAt,
        })
        .returning()
    await ask('Demande close plus ancienne', 'closed', new Date('2026-11-02T09:00:00Z'))
    const [open] = await ask('Statuts à jour', 'open', new Date('2026-11-05T09:00:00Z'))
    await ask('Demande close plus récente', 'closed', new Date('2026-11-09T09:00:00Z'))
    await kit.db.insert(t.requestMessage).values([
      {
        requestId: open?.id as string,
        authorUserId: PEOPLE.compliance,
        body: 'Merci de déposer les statuts signés.',
        createdAt: new Date('2026-11-05T09:00:00Z'),
      },
      {
        requestId: open?.id as string,
        authorUserId: HUGUES,
        body: 'Réponse de l’équipe.',
        createdAt: new Date('2026-11-06T09:00:00Z'),
      },
    ])
    expect((await sasCard())?.returned).toEqual({
      at: new Date('2026-11-05T09:00:00Z'),
      subject: 'Statuts à jour',
      message: 'Merci de déposer les statuts signés.',
    })
    // Answered and closed: nothing is asked any more.
    await kit.db
      .update(t.request)
      .set({ status: 'closed' })
      .where(eq(t.request.id, open?.id as string))
    expect((await sasCard())?.returned).toBeNull()
  })

  it('dates a refusal by its line, else by the file', async () => {
    const file = await fileOf(SAS)
    const [changed] = await kit.db
      .update(t.investorFile)
      .set({ status: 'rejected' })
      .where(eq(t.investorFile.id, file.id))
      .returning()
    expect((await sasCard())?.rejectedAt).toEqual(changed?.updatedAt)
    const at = new Date('2026-11-12T10:00:00Z')
    await line(at, { holderId: SAS, subjectId: file.id, action: 'file.rejected' })
    expect((await sasCard())?.rejectedAt).toEqual(at)
  })

  it("counts a draft's sections sent since it began, not an earlier file's", async () => {
    const file = await fileOf(SAS)
    const began = new Date('2026-12-01T08:00:00Z')
    await kit.db
      .update(t.investorFile)
      .set({ status: 'draft', createdAt: began })
      .where(eq(t.investorFile.id, file.id))
    await line(new Date('2026-11-20T08:00:00Z'), {
      holderId: SAS,
      subjectId: file.id,
      action: SECTION_SENT,
      after: { section: SECTIONS[0] },
    })
    expect((await sasCard())?.sectionsLeft).toBe(SECTIONS.length)
    await line(new Date('2026-12-02T08:00:00Z'), {
      holderId: SAS,
      subjectId: file.id,
      action: SECTION_SENT,
      after: { section: SECTIONS[1] },
    })
    expect((await sasCard())?.sectionsLeft).toBe(SECTIONS.length - 1)
  })

  it("asks no review again when another entity's update went before an approval", async () => {
    // SC Montclar Patrimoine's update is sent, then Montclar SAS's; the review is confirmed.
    const base = Date.now() + 60_000
    const sc = await scFile()
    const sas = await fileOf(SAS)
    await line(new Date(base), { holderId: SC, subjectId: sc.id, action: UPDATE_SENT })
    await line(new Date(base + 60_000), { holderId: SAS, subjectId: sas.id, action: UPDATE_SENT })
    const due = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(due.review).toMatchObject({ holderId: SAS, updateSentAt: new Date(base + 60_000) })
    value(await confirmReview(kit.db, await hugues(new Date(base + 120_000)), GROUP))
    // SC's update is approved after: its own update asked the review, which was done.
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved', approvedAt: new Date(base + 180_000) })
      .where(eq(t.investorFile.id, sc.id))
    const after = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(after.review).toBeNull()
  })
})
