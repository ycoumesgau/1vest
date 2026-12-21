import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { registerUpload } from '../documents/service'
import { listDocuments } from '../reads'
import { getUpdatesDue } from '../reads/updates-due'
import { lockRegister } from '../register/lock'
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
import { record } from '../write'
import { getAidDraft, saveAidDraft } from './aid-draft'
import { IDENTITY_CATEGORY } from './identity-reading'
import { remindFileReview } from './remind'
import { joinResidenceProof } from './residence-proof'
import { RESIDENCE_CATEGORY, type ResidenceRead, readResidence } from './residence-reading'
import { declareChange } from './update'

/**
 * « Aider le client » on a declared tax residence (D2 v184 `PAR-26-aide` 19 a to 19 d): the proof
 * of the new residence the adviser drops stays out of the holder's file until the foot's button,
 * which joins it and reminds her to sign, under PAR-26's 48 hours; only she certifies.
 */
let kit: Kit
let fileId: string
const declaredAt = new Date('2026-11-19T09:00:00Z')
const at = new Date('2026-12-02T13:05:00Z')
const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const CONFIG = {
  secret: TEST_SECRET,
  investorUrl: 'https://investor.example.test',
  mailbox: 'demo.mailbox@example.test',
}
let read: ResidenceRead = { type: null, country: null, name: null, date: null }
const engine = { residence: async () => read }

beforeAll(async () => {
  kit = await openKit()
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  fileId = file?.id as string
}, 180_000)
afterAll(async () => kit?.close())

const adviser = (now = at) => kit.as(PEOPLE.adviser, 'partner', now)
const drop = async (input: { category?: string } = {}, now = at) => {
  const key = `holders/${CLIENT_HOLDER}/${randomUUID()}`
  await kit.storage.write?.(key, PDF)
  return value(
    await registerUpload(kit.db, await adviser(now), kit.storage, {
      holderId: CLIENT_HOLDER,
      investorFileId: fileId,
      key,
      category: RESIDENCE_CATEGORY,
      title: 'attestation-residence-ravier.pdf',
      mimeType: 'application/pdf',
      unsent: true,
      ...input,
    }),
  ).id
}
/** The engine reads the proof for the adviser who dropped it (its counted line). */
const readIt = async (id: string, now = at) => {
  read = { ...FIELDS }
  value(
    await readResidence(kit.db, await adviser(now), kit.storage, engine, fileId, {
      documentId: id,
    }),
  )
}
const doc = async (id: string) =>
  (await kit.db.select().from(t.document).where(eq(t.document.id, id)))[0]
const holderLists = async (id: string) =>
  value(await listDocuments(kit.db, (await kit.client()).rights, CLIENT_HOLDER)).some(
    (d) => d.id === id,
  )
const FIELDS = {
  type: 'residence_certificate',
  country: 'BE',
  name: 'Albane Ravier',
  date: '2026-11-14',
}
const joined = (documentId: string, over: Record<string, unknown> = {}) => ({
  documentId,
  source: 'meeting',
  receivedOn: '2026-12-02',
  fields: FIELDS,
  marks: { type: 'read', country: 'read', name: 'read', date: 'read' },
  read: FIELDS,
  ...over,
})
const lines = async (action: string) =>
  kit.db
    .select({ after: t.timelineEvent.after, by: t.timelineEvent.actorUserId })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, fileId), eq(t.timelineEvent.action, action)))
const helped = async (now: Date) =>
  value(await getUpdatesDue(kit.db, (await adviser(now)).rights, { now })).clients.find(
    (c) => c.fileId === fileId,
  )?.helped

describe('a proof without a new country (19 a)', () => {
  it('is refused on a new address in France: only a declared country has its drawer', async () => {
    const client = (now: Date) => kit.as(PEOPLE.client, 'investor', now)
    // She declares a new address first, which opens her update.
    value(
      await declareChange(kit.db, await client(new Date('2026-11-18T09:00:00Z')), fileId, {
        change: 'address',
      }),
    )
    const id = await drop()
    expect(
      refusal(await joinResidenceProof(kit.db, await adviser(), CLIENT_HOLDER, joined(id), CONFIG)),
    ).toMatchObject({ status: 409, current: 'no_residence_change' })
    expect((await doc(id))?.publishedAt).toBe(null)
    expect((await lines('file.reminded')).length).toBe(0)
    // Then a new country in her space (D1 v228, « Je m'installe dans un autre pays »).
    value(await declareChange(kit.db, await client(declaredAt), fileId, { residenceCountry: 'BE' }))
  })
})

describe('the proof of a new residence (19 a)', () => {
  it('is read for the adviser who dropped it, never for the holder before it joins', async () => {
    const id = await drop()
    read = {
      type: 'residence_certificate',
      country: 'be',
      name: ' Albane Ravier ',
      date: '2026-11-14',
    }
    expect(
      value(
        await readResidence(kit.db, await adviser(), kit.storage, engine, fileId, {
          documentId: id,
        }),
      ),
    ).toEqual({ documentId: id, ...FIELDS, read: 4 })
    // A type outside the drop zone's, a country that does not exist: nothing proposed.
    read = { type: 'energy_bill', country: 'XX', name: null, date: '2026-02-30' }
    expect(
      value(
        await readResidence(kit.db, await adviser(), kit.storage, engine, fileId, {
          documentId: id,
        }),
      ),
    ).toMatchObject({ type: null, country: null, name: null, date: null, read: 0 })
    expect(await holderLists(id)).toBe(false)
    expect(
      refusal(
        await readResidence(kit.db, await kit.client(), kit.storage, engine, fileId, {
          documentId: id,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
  })
})

describe('« Rappeler à … de signer » (19 c)', () => {
  it('refuses fields missing or wrong, and any piece but the adviser’s unsent proof', async () => {
    const id = await drop()
    const julien = await adviser()
    // Never read by them, nothing of it was read: what the portal says it read is refused, even
    // once the staff had it read.
    value(
      await readResidence(
        kit.db,
        await kit.as(PEOPLE.middle, 'backoffice', at),
        kit.storage,
        engine,
        fileId,
        {
          documentId: id,
        },
      ),
    )
    expect(
      refusal(await joinResidenceProof(kit.db, julien, CLIENT_HOLDER, joined(id), CONFIG)),
    ).toMatchObject({ status: 400, fields: { read: 'unread' } })
    await readIt(id)
    const no = async (over: Record<string, unknown>) =>
      refusal(await joinResidenceProof(kit.db, julien, CLIENT_HOLDER, joined(id, over), CONFIG))
    expect(await no({ fields: { ...FIELDS, name: ' ' } })).toMatchObject({
      status: 400,
      fields: { name: 'required' },
    })
    expect(await no({ fields: { ...FIELDS, name: 'x'.repeat(201) } })).toMatchObject({
      fields: { name: 'too_long' },
    })
    expect(await no({ fields: { ...FIELDS, type: 'energy_bill', country: 'XX' } })).toMatchObject({
      fields: { type: 'unknown', country: 'unknown_country' },
    })
    expect(await no({ fields: { ...FIELDS, date: '2026-12-03' } })).toMatchObject({
      fields: { date: 'in_future' },
    })
    expect(await no({ receivedOn: '2026-12-03' })).toMatchObject({
      fields: { receivedOn: 'in_future' },
    })
    expect(await no({ source: 'fax' })).toMatchObject({ fields: { source: 'unknown' } })
    expect(await no({ marks: { type: 'guessed' } })).toMatchObject({ fields: { marks: 'invalid' } })
    expect(await no({ read: 7 })).toMatchObject({ fields: { read: 'invalid' } })
    // How each field came agrees with what was read: a name typed over the reading is corrected,
    // a field nothing was read for is typed.
    expect(
      await no({ fields: { ...FIELDS, name: 'Albane M. Ravier' }, marks: { name: 'read' } }),
    ).toMatchObject({ fields: { marks: 'inconsistent' } })
    expect(await no({ read: { ...FIELDS, date: null } })).toMatchObject({
      fields: { marks: 'inconsistent' },
    })
    // An identity piece of the drawer next door is no proof of residence.
    const identity = await drop({ category: IDENTITY_CATEGORY })
    expect(
      refusal(await joinResidenceProof(kit.db, julien, CLIENT_HOLDER, joined(identity), CONFIG)),
    ).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
    // Another's (a colleague of the firm, here a member of staff by its row) is not theirs to join.
    await kit.db.update(t.document).set({ uploadedBy: PEOPLE.middle }).where(eq(t.document.id, id))
    expect(await no({})).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
    // Nor the holder, nor another firm's adviser.
    expect(
      refusal(
        await joinResidenceProof(kit.db, await kit.client(), CLIENT_HOLDER, joined(id), CONFIG),
      ),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(
        await joinResidenceProof(
          kit.db,
          await kit.as(user('other-adviser'), 'partner', at),
          CLIENT_HOLDER,
          joined(id),
          CONFIG,
        ),
      ),
    ).toMatchObject({ status: 404 })
    expect((await doc(id))?.publishedAt).toBe(null)
  })

  it('joins the proof and reminds her, in one transaction; her declaration is not touched', async () => {
    const julien = await adviser()
    const id = await drop()
    await readIt(id)
    // Another proof dropped and set aside, and the drawer saved as a draft.
    const aside = await drop()
    value(
      await saveAidDraft(kit.db, julien, fileId, 'residence', {
        proof: { documentId: aside },
        source: 'email',
      }),
    )
    // The identity drawer next door, with its own draft and piece.
    const identity = await drop({ category: IDENTITY_CATEGORY })
    value(
      await saveAidDraft(kit.db, julien, fileId, 'identity', { front: { documentId: identity } }),
    )
    const before = await kit.db
      .select({ data: t.fileBlock.data })
      .from(t.fileBlock)
      .where(eq(t.fileBlock.investorFileId, fileId))
    expect(
      value(await joinResidenceProof(kit.db, julien, CLIENT_HOLDER, joined(id), CONFIG)),
    ).toMatchObject({ joined: true, sent: true, nextAt: '2026-12-04T13:05:00.000Z' })
    expect([(await doc(id))?.visibility, (await doc(id))?.publishedAt]).toEqual(['holder', at])
    expect(await holderLists(id)).toBe(true)
    // The line compliance reads, the reminder she gets.
    expect((await lines('file.residence_proof_joined')).at(-1)).toMatchObject({
      by: PEOPLE.adviser,
      after: {
        documentId: id,
        fields: FIELDS,
        source: 'meeting',
        receivedOn: '2026-12-02',
        declared: 'BE',
        matches: true,
        reminded: true,
      },
    })
    expect((await lines('file.reminded')).length).toBe(1)
    // The drawer is spent: its draft, the proof set aside; the identity drawer's piece stays.
    expect((await getAidDraft(kit.db, julien, fileId, 'residence')).ok).toBe(false)
    expect((await doc(aside))?.deletedAt).toEqual(at)
    expect((await doc(identity))?.deletedAt).toBe(null)
    expect((await getAidDraft(kit.db, julien, fileId, 'identity')).ok).toBe(true)
    // Neither a proof withdrawn nor one already joined joins again.
    for (const again of [aside, id]) {
      expect(
        refusal(await joinResidenceProof(kit.db, julien, CLIENT_HOLDER, joined(again), CONFIG)),
      ).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
    }
    expect((await lines('file.residence_proof_joined')).length).toBe(1)
    // Nothing of her blocks changes: she alone certifies.
    expect(
      await kit.db
        .select({ data: t.fileBlock.data })
        .from(t.fileBlock)
        .where(eq(t.fileBlock.investorFileId, fileId)),
    ).toEqual(before)
    // « Justificatif déposé par vous le … ; rappel envoyé »; a colleague reads the name.
    expect(await helped(at)).toEqual({
      kind: 'proof_reminder',
      at: at.toISOString(),
      byMe: true,
      name: null,
    })
  })

  it('joins alone within 48 hours (19 d), and keeps a country that differs (19 b)', async () => {
    const soon = new Date('2026-12-03T10:00:00Z')
    const id = await drop({}, soon)
    await readIt(id, soon)
    expect(
      value(
        await joinResidenceProof(
          kit.db,
          await adviser(soon),
          CLIENT_HOLDER,
          joined(id, {
            fields: { ...FIELDS, country: 'CH' },
            marks: { type: 'read', country: 'corrected', name: 'read', date: 'read' },
          }),
          CONFIG,
        ),
      ),
    ).toMatchObject({ joined: true, sent: false, nextAt: '2026-12-04T13:05:00.000Z' })
    expect((await doc(id))?.visibility).toBe('holder')
    expect((await lines('file.reminded')).length).toBe(1)
    expect((await lines('file.residence_proof_joined')).at(-1)?.after).toMatchObject({
      declared: 'BE',
      matches: false,
      reminded: false,
    })
    expect(await helped(soon)).toMatchObject({ kind: 'proof', byMe: true })
    // A campaign's reminder, written by staff, is never named to the adviser: the line keeps theirs.
    const middle = await kit.as(PEOPLE.middle, 'backoffice', new Date('2026-12-03T11:00:00Z'))
    await kit.db.transaction(async (tx) => {
      await lockRegister(tx)
      await record(tx, middle, {
        subjectType: 'investor_file',
        subjectId: fileId,
        holderId: CLIENT_HOLDER,
        action: 'file.reminded',
        after: { campaign: true },
      })
    })
    expect(await helped(new Date('2026-12-03T12:00:00Z'))).toMatchObject({
      kind: 'proof',
      byMe: true,
    })
    // A reminder from the line afterwards: « Rappel envoyé par vous le … ».
    const later = new Date('2026-12-06T09:00:00Z')
    value(await remindFileReview(kit.db, await adviser(later), CLIENT_HOLDER, CONFIG))
    expect(await helped(later)).toMatchObject({ kind: 'reminder', at: later.toISOString() })
  })

  it('without a proof, reminds her alone and spends the drawer, or waits for the 48 hours', async () => {
    const soon = new Date('2026-12-07T09:00:00Z')
    const julien = await adviser(soon)
    const kept = await drop({}, soon)
    value(await saveAidDraft(kit.db, julien, fileId, 'residence', { proof: { documentId: kept } }))
    // Within 48 hours of the last: nothing went, the drawer stays as it was.
    expect(
      value(await joinResidenceProof(kit.db, julien, CLIENT_HOLDER, {}, CONFIG)),
    ).toMatchObject({ joined: false, sent: false })
    expect((await getAidDraft(kit.db, julien, fileId, 'residence')).ok).toBe(true)
    const reminders = (await lines('file.reminded')).length
    const after = new Date('2026-12-08T10:00:00Z')
    expect(
      value(await joinResidenceProof(kit.db, await adviser(after), CLIENT_HOLDER, {}, CONFIG)),
    ).toMatchObject({ joined: false, sent: true })
    expect((await lines('file.reminded')).length).toBe(reminders + 1)
    expect((await getAidDraft(kit.db, julien, fileId, 'residence')).ok).toBe(false)
    expect([(await doc(kept))?.deletedAt, (await doc(kept))?.publishedAt]).toEqual([after, null])
    expect(await helped(after)).toMatchObject({ kind: 'reminder', byMe: true })
  })
})

describe('the line’s note, on this update only', () => {
  it('never names a reminder from before her declaration', async () => {
    // A reminder of an earlier review, by the same adviser, long before she declared Belgium.
    const old = await adviser(new Date('2026-10-01T09:00:00Z'))
    await kit.db.transaction(async (tx) => {
      await lockRegister(tx)
      await record(tx, old, {
        subjectType: 'investor_file',
        subjectId: fileId,
        holderId: CLIENT_HOLDER,
        action: 'file.reminded',
        after: { to: PEOPLE.client },
      })
    })
    expect(await helped(new Date('2026-12-08T11:00:00Z'))).toMatchObject({
      kind: 'reminder',
      at: '2026-12-08T10:00:00.000Z',
    })
  })
})
