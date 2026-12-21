import { and, eq, max, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { redactFile } from '../access/authorize'
import { unseal } from '../auth/secrets'
import * as t from '../db/schema'
import { createClient, type InvitationConfig } from '../invitations/service'
import { getFile } from '../reads'
import { requestChallenge } from '../signing/face-id'
import {
  CLIENT_HOLDER,
  fillPersonFile,
  type Kit,
  openKit,
  PEOPLE,
  refusal,
  TEST_SECRET,
  user,
  value,
} from '../test-kit'
import type { Writer } from '../write'
import { confirmFile, requestFileCode } from './confirmation'
import { FILE_DEFAULTS, fileChoices, SECTORS_PARAMETER } from './parameters'
import { NOTE_MAX, type Sending, sendToHolder } from './sending'
import { submitFile } from './service'

/**
 * INV-48 and PAR-24: the holder confirms their file with a code, their own act, which submits
 * it; the adviser sends the file to the client, with the meeting's statement and a note that
 * compliance alone reads.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const CONFIG: InvitationConfig = {
  secret: TEST_SECRET,
  investorUrl: 'https://investor.example.test',
  mailbox: 'demo.mailbox@example.test',
}
const send = (w: Writer, id: string, input: Sending = {}) =>
  sendToHolder(kit.db, w, id, input, CONFIG)
/** The client's writer, `minutes` after now: the codes' hour is counted on `w.now`. */
const at = (minutes: number) =>
  kit.as(PEOPLE.client, 'investor', new Date(Date.now() + minutes * 60_000))

/** A new current draft of a holder's file, whole unless `empty`. */
async function newFile(empty = false, holderId = CLIENT_HOLDER) {
  const [{ version } = { version: 0 }] = await kit.db
    .select({ version: max(t.investorFile.version) })
    .from(t.investorFile)
    .where(eq(t.investorFile.holderId, holderId))
  await kit.db
    .update(t.investorFile)
    .set({ isCurrent: null })
    .where(eq(t.investorFile.holderId, holderId))
  const [file] = await kit.db
    .insert(t.investorFile)
    .values({ holderId, version: (version ?? 0) + 1, isCurrent: 'yes' })
    .returning()
  const made = file as typeof t.investorFile.$inferSelect
  if (!empty) await fillPersonFile(kit.db, made)
  return made
}

const codes = (fileId: string) =>
  kit.db.select().from(t.signatureCode).where(eq(t.signatureCode.investorFileId, fileId))
const rowOf = async (fileId: string) =>
  (await kit.db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId)))[0]

describe('the holder confirms the file (INV-48)', () => {
  it('by a code sent to them, which submits the file once, in the same transaction', async () => {
    const file = await newFile()
    const w = await kit.client()
    const asked = value(await requestFileCode(kit.db, w, file.id, TEST_SECRET))
    expect(asked.to.includes('•••@')).toBe(true)
    // The e-mail carries the code sealed, in the file's words, and nothing else of it.
    const sent = (
      await kit.db
        .select()
        .from(t.outboxMessage)
        .where(
          and(
            eq(t.outboxMessage.template, 'signature-code'),
            eq(t.outboxMessage.recipientUserId, PEOPLE.client),
          ),
        )
    ).filter((m) => m.params.mode === 'file')
    expect(sent).toHaveLength(1)
    expect(unseal(TEST_SECRET, sent[0]?.params.sealed as string).code).toBe(asked.code)
    expect(JSON.stringify(sent[0]?.params).includes(asked.code)).toBe(false)
    // A wrong code counts an attempt, kept although the confirmation is refused.
    const wrong = asked.code === '000000' ? '111111' : '000000'
    expect(
      refusal(await confirmFile(kit.db, w, file.id, { code: wrong }, TEST_SECRET)),
    ).toMatchObject({ status: 400, fields: { code: 'invalid' } })
    expect((await codes(file.id))[0]?.attempts).toBe(1)
    expect((await rowOf(file.id))?.status).toBe('draft')
    const confirmed = value(
      await confirmFile(kit.db, w, file.id, { code: asked.code }, TEST_SECRET),
    )
    expect(confirmed.status).toBe('submitted')
    expect((await codes(file.id))[0]?.usedAt).not.toBeNull()
    const [task] = await kit.db
      .select()
      .from(t.task)
      .where(and(eq(t.task.investorFileId, file.id), eq(t.task.kind, 'review_file')))
    expect(task).toBeDefined()
    const actions = (
      await kit.db.select().from(t.timelineEvent).where(eq(t.timelineEvent.subjectId, file.id))
    ).map((e) => e.action)
    expect(actions.includes('file.confirmed_by_holder')).toBe(true)
    // Used once: the same code confirms nothing more.
    expect(
      refusal(await confirmFile(kit.db, w, file.id, { code: asked.code }, TEST_SECRET)),
    ).toMatchObject({ status: 400 })
  })

  it('by Face ID proved on the holder’s phone, the challenge used with the submission (#393)', async () => {
    const empty = await newFile(true)
    const w = await kit.client()
    const device = await kit.faceIdDevice(PEOPLE.client)
    // A refused submission (the file is not whole) leaves the challenge to try again.
    const proved = await kit.faceId(w, device, 'file', empty.id)
    expect((await confirmFile(kit.db, w, empty.id, proved, TEST_SECRET)).ok).toBe(false)
    const [left] = await kit.db
      .select()
      .from(t.signingChallenge)
      .where(eq(t.signingChallenge.investorFileId, empty.id))
    expect(left?.usedAt).toBe(null)
    // Another holder's file: no challenge (404), as for a file the caller does not read.
    const [theirs] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(ne(t.investorFile.holderId, CLIENT_HOLDER))
      .limit(1)
    const elsewhere = await requestChallenge(
      kit.db,
      w,
      device.id,
      { purpose: 'file', investorFileId: theirs?.id },
      TEST_SECRET,
    )
    expect(refusal(elsewhere)).toMatchObject({ status: 404 })
    const file = await newFile()
    // A challenge asked for another file, or for an order, confirms nothing here.
    expect(
      refusal(
        await confirmFile(
          kit.db,
          w,
          file.id,
          await kit.faceId(w, device, 'file', empty.id),
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ fields: { challenge: 'invalid' } })
    const [order] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, CLIENT_HOLDER))
      .limit(1)
    const signing = await kit.faceId(w, device, 'sign', order?.id as string)
    expect(refusal(await confirmFile(kit.db, w, file.id, signing, TEST_SECRET))).toMatchObject({
      fields: { challenge: 'invalid' },
    })
    const own = await kit.faceId(w, device, 'file', file.id)
    expect(value(await confirmFile(kit.db, w, file.id, own, TEST_SECRET)).status).toBe('submitted')
    const [used] = await kit.db
      .select()
      .from(t.signingChallenge)
      .where(eq(t.signingChallenge.investorFileId, file.id))
    expect(used?.usedAt).not.toBe(null)
    const asked = (
      await kit.db.select().from(t.timelineEvent).where(eq(t.timelineEvent.subjectId, file.id))
    ).filter((e) => e.action === 'device.face_id_challenge')
    expect(asked.map((e) => [e.visibleToClient, e.after?.purpose])).toEqual([['no', 'file']])
  })

  it('never on behalf: the adviser, the middle office and a preparer neither ask nor confirm', async () => {
    const file = await newFile()
    for (const w of [await kit.adviser(), await kit.middle()]) {
      expect(refusal(await requestFileCode(kit.db, w, file.id, TEST_SECRET))).toMatchObject({
        status: 403,
      })
      expect(
        refusal(await confirmFile(kit.db, w, file.id, { code: '123456' }, TEST_SECRET)),
      ).toMatchObject({ status: 403 })
    }
    const onBehalf = { ...(await kit.client()), onBehalfOfHolderId: CLIENT_HOLDER }
    expect(refusal(await requestFileCode(kit.db, onBehalf, file.id, TEST_SECRET))).toMatchObject({
      status: 403,
    })
    // Another account with a grant on the holder fills the file, but never confirms it.
    const other = user('lp2-admin')
    const [grant] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: other,
        scope: 'holder',
        holderId: CLIENT_HOLDER,
        role: 'preparer',
        startsAt: new Date(),
      })
      .returning({ id: t.accessGrant.id })
    try {
      const preparer = await kit.as(other, 'investor')
      expect(refusal(await requestFileCode(kit.db, preparer, file.id, TEST_SECRET))).toMatchObject({
        status: 403,
      })
      expect(
        refusal(await confirmFile(kit.db, preparer, file.id, { code: '123456' }, TEST_SECRET)),
      ).toMatchObject({ status: 403 })
    } finally {
      await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grant?.id as string))
    }
    expect(await codes(file.id)).toHaveLength(0)
  })

  it('sends no code while the file cannot go, and names what is missing', async () => {
    const file = await newFile(true)
    const refused = refusal(await requestFileCode(kit.db, await kit.client(), file.id, TEST_SECRET))
    expect(refused).toMatchObject({ status: 400, error: 'invalid' })
    expect(await codes(file.id)).toHaveLength(0)
  })

  it('takes the latest code only: a new one spends the earlier', async () => {
    const file = await newFile()
    const first = value(await requestFileCode(kit.db, await at(0), file.id, TEST_SECRET))
    const second = value(await requestFileCode(kit.db, await at(1), file.id, TEST_SECRET))
    // The earlier code is ended and its attempts spent, not only passed over.
    const rows = (await codes(file.id)).sort(
      (x, y) => x.createdAt.getTime() - y.createdAt.getTime(),
    )
    expect([rows[0]?.attempts, rows[0]?.expiresAt.getTime()]).toEqual([
      3,
      rows[1]?.createdAt.getTime(),
    ])
    const w = await at(2)
    if (first.code !== second.code) {
      expect(
        refusal(await confirmFile(kit.db, w, file.id, { code: first.code }, TEST_SECRET)),
      ).toMatchObject({ status: 400 })
    }
    expect(
      value(await confirmFile(kit.db, w, file.id, { code: second.code }, TEST_SECRET)).status,
    ).toBe('submitted')
  })

  it('sends five codes an hour at most, then one again the next hour', async () => {
    const file = await newFile()
    for (let i = 0; i < 5; i++) {
      value(await requestFileCode(kit.db, await at(i), file.id, TEST_SECRET))
    }
    expect(refusal(await requestFileCode(kit.db, await at(5), file.id, TEST_SECRET))).toMatchObject(
      { status: 429 },
    )
    expect(await codes(file.id)).toHaveLength(5)
    value(await requestFileCode(kit.db, await at(61), file.id, TEST_SECRET))
  })

  it('is the only way a person’s file is submitted in the portals, for every audience', async () => {
    const file = await newFile()
    const middle = await kit.middle()
    for (const w of [
      await kit.client(),
      await kit.adviser(),
      middle,
      // A phone call is not the holder's signed act.
      { ...middle, source: 'phone' as const },
    ]) {
      expect(refusal(await submitFile(kit.db, w, file.id))).toMatchObject({
        status: 409,
        error: 'gate',
        gate: 'holder_confirmation',
      })
    }
    expect((await rowOf(file.id))?.status).toBe('draft')
    // The signed paper or the e-mail that reached the middle office is the holder's act (7.4).
    for (const source of ['post', 'email'] as const) {
      const sent = await newFile()
      expect(value(await submitFile(kit.db, { ...middle, source }, sent.id)).status).toBe(
        'submitted',
      )
    }
  })

  it('keeps a file code apart from an order: the database refuses a code for both or neither', async () => {
    const file = await newFile()
    const [sub] = await kit.db.select({ id: t.subscription.id }).from(t.subscription).limit(1)
    const row = {
      userId: PEOPLE.client,
      codeHash: 'x',
      expiresAt: new Date(),
      createdAt: new Date(),
    }
    await expect(
      kit.db
        .insert(t.signatureCode)
        .values({ ...row, purpose: 'file', investorFileId: file.id, subscriptionId: sub?.id }),
    ).rejects.toThrow()
    await expect(
      kit.db.insert(t.signatureCode).values({ ...row, purpose: 'sign', investorFileId: file.id }),
    ).rejects.toThrow()
    await expect(
      kit.db.insert(t.signatureCode).values({ ...row, purpose: 'file' }),
    ).rejects.toThrow()
    // The control: the same row with its file alone is taken.
    await kit.db
      .insert(t.signatureCode)
      .values({ ...row, purpose: 'file', investorFileId: file.id })
  })

  it('keeps the statement and the sending whole: the database refuses half of either', async () => {
    const file = await newFile()
    const update = (set: Partial<typeof t.investorFile.$inferInsert>) =>
      kit.db.update(t.investorFile).set(set).where(eq(t.investorFile.id, file.id))
    await expect(update({ metInPersonOn: '2026-11-20' })).rejects.toThrow()
    await expect(
      update({ metInPersonOn: '2026-11-20', metStatedBy: PEOPLE.adviser }),
    ).rejects.toThrow()
    await expect(update({ sentToHolderAt: new Date() })).rejects.toThrow()
    await expect(update({ sentBy: PEOPLE.adviser })).rejects.toThrow()
    // The control: each whole is taken.
    await update({
      metInPersonOn: '2026-11-20',
      metStatedBy: PEOPLE.adviser,
      metStatedAt: new Date(),
      sentToHolderAt: new Date(),
      sentBy: PEOPLE.adviser,
    })
  })
})

describe('« Envoyer au client » (PAR-24)', () => {
  it('is the adviser’s, with the meeting’s statement stamped by core', async () => {
    const file = await newFile()
    expect(refusal(await send(await kit.client(), file.id))).toMatchObject({ status: 403 })
    const sent = value(
      await send(await kit.adviser(), file.id, {
        metInPersonOn: '2026-11-20',
        note: 'Client rencontré au cabinet, pièce originale vue.',
      }),
    )
    expect(sent.status).toBe('draft')
    expect(sent.sentBy).toBe(PEOPLE.adviser)
    expect(sent.sentToHolderAt).not.toBeNull()
    expect([sent.metInPersonOn, sent.metStatedBy]).toEqual(['2026-11-20', PEOPLE.adviser])
    expect(sent.metStatedAt).not.toBeNull()
    // The holder is told (N1, INV-48).
    const told = await kit.db
      .select()
      .from(t.notification)
      .where(
        and(
          eq(t.notification.recipientUserId, PEOPLE.client),
          eq(t.notification.code, 'N1'),
          eq(t.notification.subjectId, file.id),
        ),
      )
    expect(told).toHaveLength(1)
    // A later sending without them keeps the statement and the note.
    const again = value(await send(await kit.adviser(), file.id))
    expect(again.metInPersonOn).toBe('2026-11-20')
    expect(again.noteToCompliance).toBe('Client rencontré au cabinet, pièce originale vue.')
  })

  it('is the middle office’s too, for a file from paper, without the adviser’s statement or note', async () => {
    const file = await newFile()
    const w = await kit.middle()
    for (const input of [{ metInPersonOn: '2026-11-20' }, { note: 'Une note' }]) {
      expect(refusal(await send(w, file.id, input))).toMatchObject({ status: 400 })
    }
    const sent = value(await send(w, file.id))
    expect([sent.sentBy, sent.metInPersonOn, sent.noteToCompliance]).toEqual([
      PEOPLE.middle,
      null,
      null,
    ])
  })

  it('is refused once the file went, and leaves it as it was', async () => {
    const file = await newFile()
    const w = await kit.client()
    const asked = value(await requestFileCode(kit.db, w, file.id, TEST_SECRET))
    value(await confirmFile(kit.db, w, file.id, { code: asked.code }, TEST_SECRET))
    const before = await rowOf(file.id)
    expect(
      refusal(await send(await kit.adviser(), file.id, { metInPersonOn: '2026-11-20' })),
    ).toMatchObject({ status: 409, error: 'wrong_status' })
    expect(await rowOf(file.id)).toEqual(before)
  })

  it('invites a client who has no account yet, once', async () => {
    const email = 'demo.mailbox+envoi@example.test'
    const created = value(
      await createClient(kit.db, await kit.adviser(), CONFIG, {
        entryMode: 'type',
        civility: 'mrs',
        firstNames: 'Inès',
        lastName: 'Envoi',
        birthDate: '1981-05-03',
        email,
        mobilePhone: '+33600000002',
      }),
    )
    const mails = async () =>
      (
        await kit.db
          .select()
          .from(t.outboxMessage)
          .where(eq(t.outboxMessage.recipientAddress, email))
      ).map((m) => m.template)
    expect(await mails()).toEqual([])
    await fillPersonFile(
      kit.db,
      (await rowOf(created.fileId)) as typeof t.investorFile.$inferSelect,
    )
    value(await send(await kit.adviser(), created.fileId, { message: 'Votre dossier est prêt.' }))
    expect(await mails()).toEqual(['invitation.E2'])
    // A second sending does not invite again while the first invitation is open.
    value(await send(await kit.adviser(), created.fileId))
    expect(await mails()).toEqual(['invitation.E2'])
  })

  it('refuses a meeting in the future, a date that is not one, a note too long, a language', async () => {
    const file = await newFile()
    const w = await kit.adviser()
    const tomorrow = new Date(w.now.getTime() + 2 * 86_400_000).toISOString().slice(0, 10)
    for (const metInPersonOn of [tomorrow, '2026-02-30', '20/11/2026', 42]) {
      expect(refusal(await send(w, file.id, { metInPersonOn }))).toMatchObject({
        status: 400,
        fields: { metInPersonOn: 'invalid' },
      })
    }
    expect(refusal(await send(w, file.id, { note: 'x'.repeat(NOTE_MAX + 1) }))).toMatchObject({
      status: 400,
      fields: { note: 'too_long' },
    })
    expect(refusal(await send(w, file.id, { note: 7 }))).toMatchObject({
      status: 400,
      fields: { note: 'invalid' },
    })
    expect(refusal(await send(w, file.id, { locale: 'de' }))).toMatchObject({ status: 400 })
    for (const message of ['x'.repeat(NOTE_MAX + 1), 7]) {
      expect(refusal(await send(w, file.id, { message }))).toMatchObject({
        status: 400,
        fields: { message: 'invalid' },
      })
    }
    expect((await rowOf(file.id))?.sentToHolderAt).toBeNull()
  })

  it('leaves the note to compliance: neither the client, the adviser nor the middle office reads it', async () => {
    const file = await newFile()
    value(await send(await kit.adviser(), file.id, { note: 'Pour la conformité' }))
    const read = async (userId: string, audience: 'investor' | 'partner' | 'backoffice') =>
      value(await getFile(kit.db, await kit.rights(userId, audience), file.id)) as Record<
        string,
        unknown
      >
    expect((await read(PEOPLE.compliance, 'backoffice')).noteToCompliance).toBe(
      'Pour la conformité',
    )
    for (const [who, audience] of [
      [PEOPLE.client, 'investor'],
      [PEOPLE.adviser, 'partner'],
      [PEOPLE.middle, 'backoffice'],
    ] as const) {
      expect('noteToCompliance' in (await read(who, audience))).toBe(false)
    }
    // The file the write answers is redacted the same way by the route.
    const rights = await kit.rights(PEOPLE.adviser, 'partner')
    const row = await rowOf(file.id)
    expect('noteToCompliance' in redactFile(rights, row as Record<string, unknown>)).toBe(false)
    // Nor does the timeline carry its words, or that there is one.
    const events = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, file.id),
          eq(t.timelineEvent.action, 'file.sent_to_holder'),
        ),
      )
    expect(events.map((e) => e.after)).toEqual([{ metInPersonOn: null }])
  })
})

describe('the lists of the file (GET file-choices)', () => {
  it('are the values BO-94 holds, without what compliance alone reads', async () => {
    await kit.db
      .insert(t.parameter)
      .values({
        key: SECTORS_PARAMETER,
        value: { codes: ['naf_a', 'gambling'], atRisk: ['gambling'] },
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: t.parameter.key,
        set: { value: { codes: ['naf_a', 'gambling'], atRisk: ['gambling'] } },
      })
    const choices = await fileChoices(kit.db)
    expect(choices.sectors).toEqual(['naf_a', 'gambling'])
    expect(JSON.stringify(choices).includes('atRisk')).toBe(false)
    expect(choices.proofTypes.includes('energy_bill')).toBe(true)
    // The bills' months and home insurance's own, each its row of « Validité des pièces ».
    expect([choices.proofMaxMonths, choices.homeInsuranceMonths]).toEqual([
      FILE_DEFAULTS.proofMonths,
      FILE_DEFAULTS.validity.homeInsuranceMonths,
    ])
    expect(Object.keys(choices.bands).sort()).toEqual([
      'debtService',
      'financialAssets',
      'income',
      'netWealth',
    ])
    await kit.db.delete(t.parameter).where(eq(t.parameter.key, SECTORS_PARAMETER))
  })
})
