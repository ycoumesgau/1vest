import { randomUUID } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { unseal } from '../auth/secrets'
import * as t from '../db/schema'
import { atomically, ok } from '../outcome'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import {
  acceptDeclarations,
  act,
  createDraft,
  DECLARATION_GROUPS,
  deleteDraft,
  fill,
  openKid,
} from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { readAll } from './complete'
import { consumeChallenge, faceIdProof, requestChallenge } from './face-id'
import {
  CODES_PER_ORDER_PER_HOUR,
  checkConfirmation,
  consumeCode,
  getReadings,
  recordReading,
  requestSignatureCode,
} from './service'

/**
 * Read, then sign (foundations 10; INV-54; issue 68): each document read to its last page on the
 * server, a code by e-mail valid ten minutes with three attempts, Face ID on a device of the
 * signer only, and the signed form filed in « Mes documents ».
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

/**
 * An advised order of client 1, completed, attested, its KID opened and declarations accepted;
 * `early` runs once the order waits on the client, before the signature.
 */
async function toSign(early?: (id: string) => Promise<void>) {
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: VCE3_A,
      amount: 2_000_000,
      entryFeeBp: 200,
    }),
  )
  value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
  await early?.(draft.id)
  value(
    await fill(kit.db, await kit.client(), draft.id, { answers: { paymentMethod: 'transfer' } }),
  )
  value(await act(kit.db, await kit.client(), draft.id, 'complete'))
  value(
    await act(kit.db, await kit.adviser(), draft.id, 'attest', {
      reportDocumentId: await kit.personalDocument(),
    }),
  )
  value(await openKid(kit.db, await kit.client(), draft.id, '2026-02'))
  value(await acceptDeclarations(kit.db, await kit.client(), draft.id, DECLARATION_GROUPS))
  return draft.id
}

const signWith = async (id: string, input: Record<string, unknown>, now?: Date) =>
  act(kit.db, now ? await kit.as(PEOPLE.client, 'investor', now) : await kit.client(), id, 'sign', {
    secret: TEST_SECRET,
    storage: kit.storage,
    ...input,
  })

const codeOf = async (id: string, now?: Date) =>
  value(
    await requestSignatureCode(
      kit.db,
      now ? await kit.as(PEOPLE.client, 'investor', now) : await kit.client(),
      id,
      'sign',
      TEST_SECRET,
    ),
  ).code

describe('the readings of an order (foundations 10)', () => {
  it('gives no key information document to a class that has none in the data (#586)', async () => {
    // VCE 3 A's KID is its class's alone: an order of VCE 3 C reads the rules and the form.
    const id = await toSign()
    await kit.db
      .update(t.subscription)
      .set({ shareClassId: shareClassId('onevest-capital-europe-3', 'C') })
      .where(eq(t.subscription.id, id))
    const readings = value(await getReadings(kit.db, await kit.client(), id))
    expect(readings.documents.map((d) => d.category)).toEqual(['regulation', 'subscription_form'])
  })

  it('lists the fund rules and the form, and keeps the furthest page and the end', async () => {
    const id = await toSign()
    const before = value(await getReadings(kit.db, await kit.client(), id))
    expect(before.frozen).toBe(false)
    // VCE 3 A's key information document, its regulation and the form (#586).
    expect(before.documents.map((d) => d.category)).toEqual([
      'kid',
      'regulation',
      'subscription_form',
    ])
    const form = before.documents.find((d) => d.category === 'subscription_form')
    if (!form) throw new Error('no form')
    expect(form.pages).toBeGreaterThan(0)
    const read = (body: Record<string, unknown>) =>
      kit.client().then((w) => recordReading(kit.db, w, id, body))
    const at = { category: 'subscription_form', version: form.version }
    for (const [body, field] of [
      [{ ...at, category: 'other' }, { category: 'kid|regulation|subscription_form' }],
      [{ ...at, version: 'v0' }, { version: 'stale' }],
      [{ ...at, page: 0 }, { page: 'invalid' }],
      [{ ...at, page: form.pages + 1 }, { page: 'invalid' }],
      [{ ...at, page: 1.5 }, { page: 'invalid' }],
    ] as const) {
      expect(refusal(await read({ page: 1, ...body })), JSON.stringify(body)).toMatchObject({
        fields: field,
      })
    }
    // The end only at the last page, on the fund rules, which have more than one.
    const rules = before.documents.find((d) => d.category === 'regulation')
    if (!rules) throw new Error('no fund rules')
    expect(rules.pages).toBeGreaterThan(1)
    expect(
      refusal(await read({ category: 'regulation', version: rules.version, page: 1, done: true })),
    ).toMatchObject({ fields: { done: 'not_at_end' } })
    value(await read({ ...at, page: form.pages }))
    // A lower page changes nothing; the end is recorded once the last page was shown.
    const lower = value(await read({ ...at, page: 1 }))
    expect(lower.documents.find((d) => d.category === 'subscription_form')?.page).toBe(form.pages)
    const done = value(await read({ ...at, page: form.pages, done: true }))
    expect(done.documents.find((d) => d.category === 'subscription_form')?.readAt).not.toBe(null)
    const lines = await kit.db
      .select({ action: t.timelineEvent.action, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, id))
    expect(
      lines
        .filter((l) => l.action.startsWith('subscription.document_'))
        .map((l) => [l.action, l.visible]),
    ).toEqual([
      ['subscription.document_page_reached', 'no'],
      ['subscription.document_read', 'yes'],
    ])
  })

  it('takes a document read earlier in the journey, which arrives as « Lu » (INV-54)', async () => {
    let readAt: Date | null = null
    const id = await toSign(async (draft) => {
      const early = value(await getReadings(kit.db, await kit.client(), draft))
      const rules = early.documents.find((d) => d.category === 'regulation')
      if (!rules) throw new Error('no fund rules')
      // Never opened: page 0.
      expect([rules.page, rules.readAt]).toEqual([0, null])
      const done = value(
        await recordReading(kit.db, await kit.client(), draft, {
          category: 'regulation',
          version: rules.version,
          page: rules.pages,
          done: true,
        }),
      )
      readAt = done.documents.find((d) => d.category === 'regulation')?.readAt ?? null
      expect(readAt).not.toBe(null)
    })
    const atSignature = value(await getReadings(kit.db, await kit.client(), id))
    expect(atSignature.documents.find((d) => d.category === 'regulation')?.readAt).toEqual(readAt)
  })

  it('is held by the database too: an end before the last page, a page 0, a fourth attempt', async () => {
    const id = await toSign()
    const row = {
      subscriptionId: id,
      userId: PEOPLE.client,
      category: 'regulation',
      version: randomUUID(),
      pages: 3,
    }
    await expect(
      kit.db.insert(t.documentReading).values({ ...row, page: 2, readAt: new Date() }),
    ).rejects.toThrow()
    await expect(kit.db.insert(t.documentReading).values({ ...row, page: 0 })).rejects.toThrow()
    await expect(
      kit.db.insert(t.signatureCode).values({
        subscriptionId: id,
        userId: PEOPLE.client,
        purpose: 'sign',
        codeHash: 'x',
        expiresAt: new Date(),
        attempts: 4,
      }),
    ).rejects.toThrow()
    // The same rows within the bounds are taken.
    await kit.db.insert(t.documentReading).values({ ...row, page: 3, readAt: new Date() })
  })

  it('reads the form in the signatory’s language, another version than the French one', async () => {
    const id = await toSign()
    const french = value(await getReadings(kit.db, await kit.client(), id))
    await kit.db.update(t.appUser).set({ locale: 'en' }).where(eq(t.appUser.id, PEOPLE.client))
    try {
      const english = value(await getReadings(kit.db, await kit.client(), id))
      const formOf = (r: typeof french) =>
        r.documents.find((d) => d.category === 'subscription_form')?.version
      expect(formOf(english) === formOf(french)).toBe(false)
      value(await readAll(kit.db, await kit.client(), id))
      expect(value(await signWith(id, { code: await codeOf(id) })).status).toBe('under_review')
    } finally {
      await kit.db.update(t.appUser).set({ locale: 'fr' }).where(eq(t.appUser.id, PEOPLE.client))
    }
  })

  it('is the signatory’s own: not the adviser’s, nor on the holder’s behalf', async () => {
    const id = await toSign()
    const body = { category: 'regulation', version: 'x', page: 1 }
    expect(refusal(await recordReading(kit.db, await kit.adviser(), id, body))).toMatchObject({
      status: 403,
    })
    expect(
      refusal(
        await recordReading(
          kit.db,
          { ...(await kit.client()), onBehalfOfHolderId: CLIENT_HOLDER },
          id,
          body,
        ),
      ),
    ).toMatchObject({ status: 403 })
    expect(
      refusal(await requestSignatureCode(kit.db, await kit.adviser(), id, 'sign', TEST_SECRET)),
    ).toMatchObject({ status: 403 })
  })

  it('makes a new version of a document unread again', async () => {
    const id = await toSign()
    value(await readAll(kit.db, await kit.client(), id))
    const code = await codeOf(id)
    const [rules] = await kit.db
      .select()
      .from(t.document)
      .where(and(eq(t.document.fundId, VCE3), eq(t.document.category, 'regulation')))
      .orderBy(desc(t.document.publishedAt))
      .limit(1)
    if (!rules) throw new Error('no fund rules')
    const [newer] = await kit.db
      .insert(t.document)
      .values({
        ...rules,
        id: randomUUID(),
        storageKey: `${rules.storageKey}-v2`,
        sha256: 'f'.repeat(64),
        publishedAt: new Date(Date.now() + 86_400_000),
      })
      .returning({ id: t.document.id })
    try {
      expect(refusal(await signWith(id, { code }))).toEqual({
        ok: false,
        status: 409,
        error: 'gate',
        gate: 'documents_read',
      })
      const now = value(await getReadings(kit.db, await kit.client(), id))
      expect(now.documents.find((d) => d.category === 'regulation')).toMatchObject({
        version: newer?.id,
        readAt: null,
      })
      // The code was not used by the refusal: once read, it signs.
      value(await readAll(kit.db, await kit.client(), id))
      expect(value(await signWith(id, { code })).status).toBe('under_review')
    } finally {
      // Withdrawn, as a document read is never deleted: the other orders read the rules again.
      await kit.db
        .update(t.document)
        .set({ deletedAt: new Date() })
        .where(eq(t.document.id, newer?.id as string))
    }
  })
})

describe('the code that signs (INV-54)', () => {
  it('is sent once every document is read, sealed, and never answered', async () => {
    const id = await toSign()
    expect(
      refusal(await requestSignatureCode(kit.db, await kit.client(), id, 'sign', TEST_SECRET)),
    ).toEqual({ ok: false, status: 409, error: 'gate', gate: 'documents_read' })
    value(await readAll(kit.db, await kit.client(), id))
    expect(
      refusal(await requestSignatureCode(kit.db, await kit.client(), id, 'other', TEST_SECRET)),
    ).toMatchObject({ fields: { purpose: 'sign|mandate' } })
    // A mandate's code waits for the form's signature.
    expect(
      refusal(await requestSignatureCode(kit.db, await kit.client(), id, 'mandate', TEST_SECRET)),
    ).toMatchObject({ status: 409 })
    const sent = value(
      await requestSignatureCode(kit.db, await kit.client(), id, 'sign', TEST_SECRET),
    )
    expect(sent.to).toMatch(/^.•••@/)
    expect(sent.expiresAt.getTime() - Date.now()).toBeGreaterThan(9 * 60_000)
    const [row] = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.template, 'signature-code'),
          eq(t.outboxMessage.recipientUserId, PEOPLE.client),
        ),
      )
      .orderBy(desc(t.outboxMessage.createdAt))
      .limit(1)
    expect(JSON.stringify(row?.params).includes(sent.code)).toBe(false)
    expect(unseal(TEST_SECRET, row?.params.sealed as string).code).toBe(sent.code)
    const [stored] = await kit.db
      .select()
      .from(t.signatureCode)
      .where(eq(t.signatureCode.subscriptionId, id))
    expect(stored?.codeHash.includes(sent.code)).toBe(false)
    const [line] = await kit.db
      .select({ visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, id),
          eq(t.timelineEvent.action, 'subscription.signature_code_sent'),
        ),
      )
    expect(line?.visible).toBe('no')
  })

  it('refuses no code, a wrong one, and counts three attempts', async () => {
    const id = await toSign()
    value(await readAll(kit.db, await kit.client(), id))
    expect(refusal(await signWith(id, {}))).toMatchObject({ fields: { code: 'invalid' } })
    const code = await codeOf(id)
    const wrong = code === '000000' ? '111111' : '000000'
    for (const _ of [1, 2]) {
      expect(refusal(await signWith(id, { code: wrong }))).toMatchObject({
        fields: { code: 'invalid' },
      })
    }
    expect(refusal(await signWith(id, { code: wrong }))).toMatchObject({
      fields: { code: 'attempts' },
    })
    // Spent: the right code no longer signs; a new code does.
    expect(refusal(await signWith(id, { code }))).toMatchObject({ fields: { code: 'attempts' } })
    expect(refusal(await signWith(id, { code: 'abcdef' }))).toMatchObject({
      fields: { code: 'invalid' },
    })
    const fresh = await codeOf(id)
    const signed = value(await signWith(id, { code: fresh }))
    expect(signed.status).toBe('under_review')
    const [used] = await kit.db
      .select({ usedAt: t.signatureCode.usedAt })
      .from(t.signatureCode)
      .where(eq(t.signatureCode.subscriptionId, id))
      .orderBy(desc(t.signatureCode.createdAt))
      .limit(1)
    expect(used?.usedAt).not.toBe(null)
  })

  it('expires after ten minutes, and only the latest code counts', async () => {
    const id = await toSign()
    value(await readAll(kit.db, await kit.client(), id))
    const sentAt = new Date()
    const first = await codeOf(id, sentAt)
    const later = new Date(sentAt.getTime() + 11 * 60_000)
    expect(refusal(await signWith(id, { code: first }, later))).toMatchObject({
      fields: { code: 'expired' },
    })
    const second = await codeOf(id)
    if (second !== first) {
      expect(refusal(await signWith(id, { code: first }))).toMatchObject({
        fields: { code: 'invalid' },
      })
    }
    expect(value(await signWith(id, { code: second })).status).toBe('under_review')
  })

  it('ends a code once a later one is sent, also after it was checked', async () => {
    const id = await toSign()
    value(await readAll(kit.db, await kit.client(), id))
    const first = await codeOf(id)
    // The signer's clock is set before the check, as a request's is.
    const signer = await kit.client()
    const checked = value(
      await checkConfirmation(
        kit.db,
        signer,
        id,
        'sign',
        { method: 'email_code', code: first },
        TEST_SECRET,
      ),
    )
    expect(checked.codeId).not.toBe(null)
    await codeOf(id)
    await expect(
      kit.db.transaction((tx) => consumeCode(tx, checked.codeId, signer.now)),
    ).rejects.toThrow()
  })

  it(`is sent ${CODES_PER_ORDER_PER_HOUR} times an hour per order at most`, async () => {
    const id = await toSign()
    value(await readAll(kit.db, await kit.client(), id))
    for (let i = 0; i < CODES_PER_ORDER_PER_HOUR; i++) await codeOf(id)
    expect(
      refusal(await requestSignatureCode(kit.db, await kit.client(), id, 'sign', TEST_SECRET)),
    ).toEqual({ ok: false, status: 429, error: 'too_many_requests' })
    // An hour later, a code again.
    const later = new Date(Date.now() + 61 * 60_000)
    expect((await codeOf(id, later)).length).toBe(6)
  })

  it('binds Face ID’s challenge to its phone and its order, and opens no secret of a former key', async () => {
    const id = await toSign()
    value(await readAll(kit.db, await kit.client(), id))
    const w = await kit.client()
    const a = await kit.faceIdDevice(PEOPLE.client)
    const b = await kit.faceIdDevice(PEOPLE.client)
    // Asked by phone A, answered by phone B under B's own secret: refused.
    const asked = value(
      await requestChallenge(kit.db, w, a.id, { purpose: 'sign', subscriptionId: id }, TEST_SECRET),
    )
    const fromB = {
      method: 'face_id' as const,
      deviceId: b.id,
      challenge: asked.challenge,
      proof: faceIdProof(b.key, asked.message),
    }
    expect(refusal(await signWith(id, fromB))).toMatchObject({ fields: { challenge: 'invalid' } })
    // A secret sealed under a former `AUTH_SECRET`: Face ID is off, not an error.
    const former = await checkConfirmation(
      kit.db,
      w,
      id,
      'sign',
      await kit.faceId(w, a, 'sign', id),
      'another-secret-of-at-least-thirty-two-characters',
    )
    expect(refusal(former)).toMatchObject({ fields: { deviceId: 'face_id_off' } })
    // A draft asked a challenge is still deleted, its challenges with it.
    const draft = value(
      await createDraft(kit.db, w, {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
      }),
    )
    value(
      await requestChallenge(
        kit.db,
        w,
        a.id,
        { purpose: 'sign', subscriptionId: draft.id },
        TEST_SECRET,
      ),
    )
    value(await deleteDraft(kit.db, w, draft.id))
    const left = await kit.db
      .select()
      .from(t.signingChallenge)
      .where(eq(t.signingChallenge.subscriptionId, draft.id))
    expect(left.length).toBe(0)
  })

  it('asks ten challenges an hour per phone, each row on its holder, and confirms no other act', async () => {
    const id = await toSign()
    const w = await kit.client()
    const device = await kit.faceIdDevice(PEOPLE.client)
    const ask = () =>
      requestChallenge(kit.db, w, device.id, { purpose: 'sign', subscriptionId: id }, TEST_SECRET)
    for (let i = 0; i < 10; i++) value(await ask())
    expect(refusal(await ask())).toMatchObject({ status: 429, error: 'too_many_requests' })
    const rows = await kit.db
      .select({ holderId: t.timelineEvent.holderId })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, id),
          eq(t.timelineEvent.action, 'device.face_id_challenge'),
        ),
      )
    expect(rows.map((r) => r.holderId)).toEqual(Array(10).fill(CLIENT_HOLDER))
    // A proof of a file's confirmation never confirms another act of that purpose.
    const other = await kit.faceIdDevice(PEOPLE.client)
    const how = await kit.faceId(w, other, 'sign', id)
    const elsewhere = await checkConfirmation(
      kit.db,
      w,
      id,
      'sign',
      how,
      TEST_SECRET,
      'bank_account',
    )
    expect(refusal(elsewhere)).toMatchObject({ fields: { method: 'invalid' } })
  })

  it('uses a right answer inside the write once, and never past its two minutes', async () => {
    const id = await toSign()
    const device = await kit.faceIdDevice(PEOPLE.client)
    await kit.faceId(await kit.client(), device, 'sign', id)
    const [row] = await kit.db
      .select()
      .from(t.signingChallenge)
      .where(eq(t.signingChallenge.subscriptionId, id))
    if (!row) throw new Error('no challenge')
    const consume = (at: Date) =>
      atomically(kit.db, async (tx) => {
        await consumeChallenge(tx, row.id, at)
        return ok(null)
      })
    // Checked in time, written too late: the write refuses it.
    const late = new Date(row.expiresAt.getTime() + 1000)
    expect(refusal(await consume(late))).toMatchObject({ fields: { challenge: 'invalid' } })
    value(await consume(new Date()))
    expect(refusal(await consume(new Date()))).toMatchObject({ fields: { challenge: 'invalid' } })
  })

  it('leaves Face ID’s challenge unused when the signature is refused for another reason', async () => {
    const id = await toSign()
    const device = await kit.faceIdDevice(PEOPLE.client)
    const early = await kit.faceId(await kit.client(), device, 'sign', id)
    // The documents not read: the gate refuses, and the challenge waits.
    expect(refusal(await signWith(id, early))).toMatchObject({ error: 'gate' })
    value(await readAll(kit.db, await kit.client(), id))
    expect(value(await signWith(id, early)).status).toBe('under_review')
    const [used] = await kit.db
      .select()
      .from(t.signingChallenge)
      .where(eq(t.signingChallenge.subscriptionId, id))
    expect(used?.usedAt).not.toBe(null)
  })

  it('takes Face ID proved on a device of the signer with Face ID on, never on the web alone', async () => {
    const id = await toSign()
    value(await readAll(kit.db, await kit.client(), id))
    const off = await kit.faceIdDevice(PEOPLE.client, { biometricsEnabled: false })
    const other = await kit.faceIdDevice(PEOPLE.adviser)
    const revoked = await kit.faceIdDevice(PEOPLE.client, { revokedAt: new Date() })
    for (const deviceId of [undefined, 'not-a-uuid', off.id, other.id, revoked.id]) {
      expect(refusal(await signWith(id, { method: 'face_id', deviceId }))).toMatchObject({
        fields: { deviceId: 'invalid' },
      })
    }
    // The device named, without a proof: refused (#393).
    const on = await kit.faceIdDevice(PEOPLE.client)
    expect(refusal(await signWith(id, { method: 'face_id', deviceId: on.id }))).toMatchObject({
      fields: { challenge: 'invalid' },
    })
    const proved = await kit.faceId(await kit.client(), on, 'sign', id)
    expect(value(await signWith(id, proved)).status).toBe('under_review')
    const [signature] = await kit.db
      .select()
      .from(t.signature)
      .where(eq(t.signature.subscriptionId, id))
    expect([signature?.method, signature?.deviceId]).toEqual(['face_id', on.id])
  })

  it('says on the signed line the platform of the phone that signed with Face ID (#494)', async () => {
    const signedLine = async (id: string) => {
      const [line] = await kit.db
        .select({ after: t.timelineEvent.after })
        .from(t.timelineEvent)
        .where(
          and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, 'subscription.signed')),
        )
      return line?.after as { method?: string; platform?: string } | undefined
    }
    const id = await toSign()
    value(await readAll(kit.db, await kit.client(), id))
    const android = await kit.faceIdDevice(PEOPLE.client, { platform: 'android' })
    value(await signWith(id, await kit.faceId(await kit.client(), android, 'sign', id)))
    expect(await signedLine(id)).toMatchObject({ method: 'face_id', platform: 'android' })
    // Signed with the e-mail code: the method, and no platform.
    const byCode = await toSign()
    value(await kit.sign(await kit.client(), byCode))
    const said = await signedLine(byCode)
    expect([said?.method, 'platform' in (said ?? {})]).toEqual(['email_code', false])
  })

  it('files the signed form in « Mes documents », as a document of the holder', async () => {
    const id = await toSign()
    const signed = value(await kit.sign(await kit.client(), id))
    expect(signed.status).toBe('under_review')
    const [doc] = await kit.db
      .select()
      .from(t.document)
      .where(and(eq(t.document.subscriptionId, id), eq(t.document.category, 'subscription_form')))
    expect([doc?.class, doc?.visibility, doc?.holderId, doc?.mimeType]).toEqual([
      'personal',
      'holder',
      CLIENT_HOLDER,
      'application/pdf',
    ])
    const bytes = kit.storage.objects.get(doc?.storageKey as string)
    expect(bytes?.subarray(0, 5).toString()).toBe('%PDF-')
    expect(bytes?.length).toBe(doc?.sizeBytes)
    // Without the bucket there is no signature: the form would not be filed.
    const next = await toSign()
    value(await readAll(kit.db, await kit.client(), next))
    await expect(signWith(next, { code: await codeOf(next), storage: null })).rejects.toThrow()
    const [after] = await kit.db
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, next))
    expect(after?.status).toBe('awaiting_signature')
  })

  it('sends a mandate’s code only while the method may change', async () => {
    const [done] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(
        and(eq(t.subscription.holderId, CLIENT_HOLDER), eq(t.subscription.status, 'units_issued')),
      )
      .limit(1)
    expect(
      refusal(
        await requestSignatureCode(
          kit.db,
          await kit.client(),
          done?.id as string,
          'mandate',
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 409, error: 'wrong_status' })
  })

  it('keeps the form’s code from signing a mandate', async () => {
    const id = await toSign()
    value(await readAll(kit.db, await kit.client(), id))
    // A form's code left unused (the form signed with Face ID) still does not sign the mandate.
    const formCode = await codeOf(id)
    const device = await kit.faceIdDevice(PEOPLE.client)
    value(await signWith(id, await kit.faceId(await kit.client(), device, 'sign', id)))
    value(await kit.check(await kit.middle(), id))
    const { payByDebit } = await import('../payments/service')
    const withFormCode = await payByDebit(kit.db, await kit.client(), id, {
      method: 'email_code',
      deviceId: null,
      code: formCode,
      secret: TEST_SECRET,
    })
    expect(refusal(withFormCode)).toMatchObject({ fields: { code: 'invalid' } })
  })
})
