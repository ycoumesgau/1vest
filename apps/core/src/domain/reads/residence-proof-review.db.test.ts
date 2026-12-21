import { randomUUID } from 'node:crypto'
import { and, eq, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { registerUpload } from '../documents/service'
import { joinResidenceProof } from '../files/residence-proof'
import { RESIDENCE_CATEGORY, readResidence } from '../files/residence-reading'
import { declareChange } from '../files/update'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, TEST_SECRET, value } from '../test-kit'
import { record, write, writer } from '../write'
import { getFile } from './index'
import { remindedInUpdate, residenceProofReview } from './residence-proof-review'

/**
 * What compliance reads of the proof of a new tax residence the adviser joined (D3 v196
 * `BO-41-mise-a-jour-justificatif-etats`): the piece, its fields with how each came, what was
 * read, the country declared and whether they agree, and the adviser and firm who joined it.
 */
let kit: Kit
let fileId: string
const declaredAt = new Date('2026-11-19T09:00:00Z')
const at = new Date('2026-12-02T13:05:00Z')
const CONFIG = {
  secret: TEST_SECRET,
  investorUrl: 'https://investor.example.test',
  mailbox: 'demo.mailbox@example.test',
}
const READ = {
  type: 'residence_certificate',
  country: 'BE',
  name: 'Albane Ravier',
  date: '2026-11-14',
}
let reading = { ...READ }
const engine = { residence: async () => ({ ...reading }) }

beforeAll(async () => {
  kit = await openKit()
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  fileId = file?.id as string
  value(
    await declareChange(kit.db, await kit.as(PEOPLE.client, 'investor', declaredAt), fileId, {
      residenceCountry: 'BE',
    }),
  )
}, 180_000)
afterAll(async () => kit?.close())

const drop = async (now: Date) => {
  const key = `holders/${CLIENT_HOLDER}/${randomUUID()}`
  await kit.storage.write?.(key, Buffer.from('%PDF-1.7\n% demonstration\n'))
  return value(
    await registerUpload(kit.db, await kit.as(PEOPLE.adviser, 'partner', now), kit.storage, {
      holderId: CLIENT_HOLDER,
      investorFileId: fileId,
      key,
      category: RESIDENCE_CATEGORY,
      title: 'attestation-residence-ravier.pdf',
      mimeType: 'application/pdf',
      unsent: true,
    }),
  ).id
}

/** The proof joined, as a reader of that audience reads it on the file. */
const proofOf = async (reader: string, audience: 'backoffice' | 'partner' | 'investor') =>
  (
    value(await getFile(kit.db, (await kit.as(reader, audience, at)).rights, fileId)) as {
      residenceProof?: unknown
    }
  ).residenceProof

describe('the proof of a new tax residence the adviser joined', () => {
  it('is read by staff with its fields, their origins and who joined it; never by the others', async () => {
    const adviser = await kit.as(PEOPLE.adviser, 'partner', at)
    // Nothing joined yet: the back office reads no proof. Her update is not sent, and her block
    // is reopened with the certification due: what BO-41 draws as her declaration (state 1).
    expect(await proofOf(PEOPLE.compliance, 'backoffice')).toBe(null)
    const read = value(
      await getFile(kit.db, (await kit.as(PEOPLE.compliance, 'backoffice', at)).rights, fileId),
    ) as {
      update: { sentAt: string | null; change: { kind: string } }
      blocks: { kind: string; data: Record<string, unknown>; previous?: unknown }[]
    }
    const tax = read.blocks.find((b) => b.kind === 'tax_residence')
    expect([read.update.sentAt, read.update.change.kind, tax?.data.certificationDue]).toEqual([
      null,
      'country',
      true,
    ])
    // One joined before this update opened belongs to the one before: read in « Pièces », never
    // beside her declaration.
    const before = new Date('2026-11-10T09:00:00Z')
    const old = await drop(before)
    const earlier = await kit.as(PEOPLE.adviser, 'partner', before)
    reading = { ...READ, date: '2026-11-05' }
    value(await readResidence(kit.db, earlier, kit.storage, engine, fileId, { documentId: old }))
    value(
      await joinResidenceProof(
        kit.db,
        earlier,
        CLIENT_HOLDER,
        {
          documentId: old,
          source: 'post',
          receivedOn: '2026-11-09',
          fields: { ...READ, date: '2026-11-05' },
          read: { ...READ, date: '2026-11-05' },
        },
        CONFIG,
      ),
    )
    expect(await proofOf(PEOPLE.compliance, 'backoffice')).toBe(null)
    reading = { ...READ }
    const id = await drop(at)
    value(await readResidence(kit.db, adviser, kit.storage, engine, fileId, { documentId: id }))
    value(
      await joinResidenceProof(
        kit.db,
        adviser,
        CLIENT_HOLDER,
        {
          documentId: id,
          source: 'meeting',
          receivedOn: '2026-12-02',
          // The day corrected by the adviser over the reading (state 2).
          fields: { ...READ, date: '2026-11-15' },
          read: READ,
        },
        CONFIG,
      ),
    )
    expect(await proofOf(PEOPLE.compliance, 'backoffice')).toEqual({
      documentId: id,
      title: 'attestation-residence-ravier.pdf',
      pages: null,
      source: 'meeting',
      receivedOn: '2026-12-02',
      joinedAt: at.toISOString(),
      fields: { ...READ, date: '2026-11-15' },
      marks: { type: 'read', country: 'read', name: 'read', date: 'corrected' },
      read: READ,
      declared: 'BE',
      matches: true,
      knowingly: false,
      by: { name: 'Julien Abadie', firm: 'Hélianthe Patrimoine' },
    })
    // « Rappel envoyé par son conseiller le … »: the reminder that went with the join.
    const seen = value(
      await getFile(kit.db, (await kit.as(PEOPLE.compliance, 'backoffice', at)).rights, fileId),
    ) as { reminded?: unknown }
    expect(seen.reminded).toEqual({ at: at.toISOString(), side: 'partner' })
    // The same to the middle office, which checks the pieces; nothing to her or her adviser.
    expect(await proofOf(PEOPLE.middle, 'backoffice')).toMatchObject({ documentId: id })
    expect(await proofOf(PEOPLE.adviser, 'partner')).toBe(undefined)
    expect(await proofOf(PEOPLE.client, 'investor')).toBe(undefined)
    // The firm named is the one the adviser belongs to: a membership since revoked names none.
    await kit.db
      .update(t.firmMembership)
      .set({ revokedAt: at })
      .where(eq(t.firmMembership.userId, PEOPLE.adviser))
    expect(await proofOf(PEOPLE.compliance, 'backoffice')).toMatchObject({
      by: { name: 'Julien Abadie', firm: null },
    })
    await kit.db
      .update(t.firmMembership)
      .set({ revokedAt: null })
      .where(eq(t.firmMembership.userId, PEOPLE.adviser))
    // A member of two firms is named with the one that serves her: moved to the other firm, she
    // reads that one.
    const [mine] = await kit.db
      .select({ firm: t.holder.adviserFirmId, household: t.holder.householdId })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    const [another] = await kit.db
      .select({ id: t.organisation.id, name: t.organisation.legalName })
      .from(t.firmMembership)
      .innerJoin(t.organisation, eq(t.organisation.id, t.firmMembership.adviserFirmId))
      .where(ne(t.firmMembership.adviserFirmId, mine?.firm as string))
      .limit(1)
    expect(another).toBeTruthy()
    await kit.db.insert(t.firmMembership).values({
      userId: PEOPLE.adviser,
      adviserFirmId: another?.id as string,
      role: 'adviser',
    })
    expect(await proofOf(PEOPLE.compliance, 'backoffice')).toMatchObject({
      by: { firm: 'Hélianthe Patrimoine' },
    })
    await kit.db
      .update(t.holder)
      .set({ adviserFirmId: another?.id as string, householdId: null })
      .where(eq(t.holder.id, CLIENT_HOLDER))
    expect(await proofOf(PEOPLE.compliance, 'backoffice')).toMatchObject({
      by: { firm: another?.name },
    })
    await kit.db
      .update(t.holder)
      .set({ adviserFirmId: mine?.firm as string, householdId: mine?.household ?? null })
      .where(eq(t.holder.id, CLIENT_HOLDER))
    await kit.db
      .delete(t.firmMembership)
      .where(
        and(
          eq(t.firmMembership.userId, PEOPLE.adviser),
          eq(t.firmMembership.adviserFirmId, another?.id as string),
        ),
      )
    // A later proof line and a later reminder on another holder's file are that file's: this
    // file reads its own.
    const elsewhere = (
      await kit.db
        .select({ id: t.investorFile.id, holderId: t.investorFile.holderId })
        .from(t.investorFile)
    ).find((f) => f.holderId !== CLIENT_HOLDER)
    expect(elsewhere).toBeTruthy()
    const after = new Date('2026-12-02T14:00:00Z')
    const staff = await kit.as(PEOPLE.compliance, 'backoffice', after)
    await write(kit.db, async (tx) => {
      for (const action of ['file.residence_proof_joined', 'file.reminded']) {
        await record(tx, writer(staff.rights, { now: after }), {
          subjectType: 'investor_file',
          subjectId: elsewhere?.id as string,
          holderId: elsewhere?.holderId ?? null,
          action,
          after: { documentId: old, declared: 'BE' },
          staffOnly: true,
        })
      }
    })
    expect(await proofOf(PEOPLE.compliance, 'backoffice')).toMatchObject({ documentId: id })
    expect(await remindedInUpdate(kit.db, fileId, declaredAt)).toEqual({
      at: at.toISOString(),
      side: 'partner',
    })
    // She declares another country inside the same update: the proof joined for Belgium is read
    // against Switzerland, and the gap shows (state 3), never « Concorde » under a card that says
    // « Suisse ».
    const later = new Date('2026-12-02T15:00:00Z')
    value(
      await declareChange(kit.db, await kit.as(PEOPLE.client, 'investor', later), fileId, {
        residenceCountry: 'CH',
      }),
    )
    expect(await proofOf(PEOPLE.compliance, 'backoffice')).toMatchObject({
      documentId: id,
      declared: 'CH',
      matches: false,
      // The gap came after the join: the adviser did not join it knowingly.
      knowingly: false,
    })
    // With no country declared as it stands, the one the line recorded at the join is read.
    expect(await residenceProofReview(kit.db, fileId, declaredAt, null)).toMatchObject({
      declared: 'BE',
      matches: true,
    })
    // Withdrawn by BO-94's reset, the piece is no longer read beside her declaration.
    await kit.db.update(t.document).set({ deletedAt: at }).where(eq(t.document.id, id))
    expect(await proofOf(PEOPLE.compliance, 'backoffice')).toBe(null)
  })

  it('names no reminder that went before this update opened', async () => {
    // The reminder of 02/12 belongs to the update that opened on 19/11; an update that opened
    // after it names none, so « Rappel envoyé par son conseiller le … » never cites an older one.
    expect(await remindedInUpdate(kit.db, fileId, declaredAt)).toEqual({
      at: at.toISOString(),
      side: 'partner',
    })
    expect(await remindedInUpdate(kit.db, fileId, new Date('2026-12-03T00:00:00Z'))).toBe(null)
  })

  it('names nobody for a pass of the schedule, which writes as the house administrator', async () => {
    const remind = async (now: Date, as: string, schedule: boolean) => {
      const w = await kit.as(as, 'backoffice', now)
      await write(kit.db, (tx) =>
        record(
          tx,
          schedule
            ? writer(w.rights, { now, source: 'system', serviceKind: 'scheduler' })
            : writer(w.rights, { now }),
          { subjectType: 'investor_file', subjectId: fileId, action: 'file.reminded' },
        ),
      )
    }
    const pass = new Date('2026-12-04T06:00:00Z')
    await remind(pass, PEOPLE.admin, true)
    expect(await remindedInUpdate(kit.db, fileId, declaredAt)).toEqual({
      at: pass.toISOString(),
      side: 'system',
    })
    // The same administrator reminding by hand is 1vest's reminder.
    const hand = new Date('2026-12-04T10:00:00Z')
    await remind(hand, PEOPLE.admin, false)
    expect(await remindedInUpdate(kit.db, fileId, declaredAt)).toEqual({
      at: hand.toISOString(),
      side: 'staff',
    })
  })
})
