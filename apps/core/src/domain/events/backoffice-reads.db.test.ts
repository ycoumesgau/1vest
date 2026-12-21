import { and, eq, gt, inArray } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { downloadUrl } from '../documents/service'
import { MAX_UPLOAD_BYTES, memoryStorage } from '../documents/storage'
import { getFund } from '../reads/funds'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { fileEventNotice, NOTICE_CATEGORY, prepareNotice } from './notice'
import { getFundEvent, listFundEvents, previewShown } from './reads'
import { announceEvent, confirmEvent, holdersOf } from './service'

/**
 * What BO-82's screens read beyond the facts of an event (D3 v145 `BO-82-echeances`,
 * `-distribution`, `-confirmation`, `-appel`, `-assemblee`): the holders it concerns before any
 * entitlement, its payments settled, who announced, confirmed and cancelled it, each holder's
 * adviser, firm, group and copy of the notice, and the notice the middle office deposits.
 */
let kit: Kit
const NOW = new Date('2026-12-02T09:00:00Z')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const SCALE_UP_IV = seedId('fund', 'onevest-scale-up-fund-iv')
const MIDDLE_NAME_OF = async (id: string) =>
  (await kit.db.select().from(t.appUser).where(eq(t.appUser.id, id)))[0]?.displayName
const storage = memoryStorage()
const PDF = Buffer.from('%PDF-1.4\n% notice de démonstration\n%%EOF\n')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const middle = () => kit.as(PEOPLE.middle, 'backoffice', NOW)

/** A notice deposited as BO-82 does it: a signed URL, the bytes, then filed. */
async function deposit(
  fundId: string,
  title = 'Avis de distribution du 15/02/2027',
  more: { at?: Date; shareClassId?: string } = {},
) {
  const w = await kit.as(PEOPLE.middle, 'backoffice', more.at ?? NOW)
  const prepared = value(
    await prepareNotice(kit.db, w, storage, {
      fundId,
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  await storage.write(prepared.key, PDF)
  return value(
    await fileEventNotice(kit.db, w, storage, {
      fundId,
      key: prepared.key,
      title,
      shareClassId: more.shareClassId,
    }),
  )
}

/** An investor granted on a holder with units of VCE 3: one of the fund's holders. */
async function holderOfVce3() {
  const [row] = await kit.db
    .select({ user: t.accessGrant.userId })
    .from(t.position)
    .innerJoin(t.accessGrant, eq(t.accessGrant.holderId, t.position.holderId))
    .where(and(eq(t.position.shareClassId, VCE3_A), gt(t.position.unitsScaled, 0)))
    .limit(1)
  return kit.as(row?.user as string, 'investor', NOW)
}

/** Whether a holder of the fund lists a document among its documents, and may open it. */
async function holderReads(documentId: string) {
  const w = await holderOfVce3()
  const fund = value(await getFund(kit.db, w.rights, VCE3))
  const listed = fund.documents.some((d: { id: string }) => d.id === documentId)
  const opened = (await downloadUrl(kit.db, w, storage, documentId)).ok
  return { listed, opened }
}

/** What the seed's holder rows say of their adviser, firm and group. */
async function partiesInRows(holderIds: string[]) {
  const firm = alias(t.organisation, 'firm')
  const group = alias(t.organisation, 'client_group')
  const rows = await kit.db
    .select({
      id: t.holder.id,
      adviser: t.appUser.displayName,
      firm: firm.legalName,
      group: group.legalName,
    })
    .from(t.holder)
    .leftJoin(t.appUser, eq(t.appUser.id, t.holder.referentAdviserId))
    .leftJoin(firm, eq(firm.id, t.holder.adviserFirmId))
    .leftJoin(group, eq(group.id, t.holder.clientGroupId))
    .where(inArray(t.holder.id, holderIds))
  return new Map(rows.map((r) => [r.id, r]))
}

describe('the list of events', () => {
  it('counts the holders an event concerns before it is confirmed, its payments settled, and who announced it', async () => {
    const w = await middle()
    const coming = value(await listFundEvents(kit.db, w.rights, { limit: 100 }))
    const past = value(await listFundEvents(kit.db, w.rights, { when: 'past', limit: 100 }))
    const byId = new Map([...coming.items, ...past.items].map((e) => [e.id, e]))
    const author = await MIDDLE_NAME_OF(seedId('user', 'staff-middle-office'))
    expect(typeof author).toBe('string')

    // Announced, no entitlement yet: the holders it concerns today, as N17 counted them.
    for (const key of ['growth4-assembly', 'ci2018-distribution', 'qp2020-distribution']) {
      const id = seedId('fund_event', key)
      const listed = byId.get(id)
      const row = (await kit.db.select().from(t.fundEvent).where(eq(t.fundEvent.id, id)))[0]
      expect(listed?.holders).toBe(null)
      expect(listed?.concerned).toBe((await holdersOf(kit.db, row as never)).length)
      expect((listed?.concerned ?? 0) > 0).toBe(true)
      expect(listed?.createdBy).toEqual({ id: seedId('user', 'staff-middle-office'), name: author })
    }
    // Cancelled: the day it was, beside its reason.
    const cancelled = byId.get(seedId('fund_event', 'qp2020-distribution'))
    expect(cancelled?.status).toBe('cancelled')
    expect(cancelled?.cancelledAt instanceof Date).toBe(true)

    // Confirmed: entitled holders, payments and those settled.
    const call = byId.get(seedId('fund_event', 'growth4-call'))
    expect(call?.concerned).toBe(call?.holders)
    expect(call?.payments).toBe(
      (
        await kit.db
          .select({ id: t.payment.id })
          .from(t.payment)
          .innerJoin(t.eventEntitlement, eq(t.eventEntitlement.id, t.payment.entitlementId))
          .where(eq(t.eventEntitlement.fundEventId, seedId('fund_event', 'growth4-call')))
      ).length,
    )
    expect((call?.payments ?? 0) > 0).toBe(true)
    // A call paid: all its transfers matched.
    const paid = byId.get(seedId('fund_event', 'epd8-call-paid'))
    expect(paid?.status).toBe('paid')
    expect(paid?.settled).toBe(paid?.payments)
    expect((paid?.settled ?? 0) > 0).toBe(true)
    // A distribution to send: nothing settled yet.
    const cip = byId.get(seedId('fund_event', 'cip10-distribution'))
    expect(cip?.settled).toBe(0)
    expect(cip?.open).toBe(cip?.payments)
  })
})

describe('a notice deposited', () => {
  it('is a PDF filed under the fund for its holders, published once an event names it', async () => {
    const filed = await deposit(VCE3)
    const [doc] = await kit.db.select().from(t.document).where(eq(t.document.id, filed.id))
    expect(doc).toMatchObject({
      class: 'generic',
      category: NOTICE_CATEGORY,
      fundId: VCE3,
      visibility: 'staff_only',
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
      uploadedBy: PEOPLE.middle,
      title: 'Avis de distribution du 15/02/2027',
    })
    // Unpublished until an event names it: a notice deposited and left reaches no holder.
    expect(doc?.publishedAt).toBe(null)
    expect(await holderReads(filed.id)).toEqual({ listed: false, opened: false })
    expect(doc?.storageKey.startsWith(`funds/${VCE3}/notices/`)).toBe(true)
    // Filed once: the same key again is refused, not a failure of the database.
    expect(
      refusal(
        await fileEventNotice(kit.db, await middle(), storage, {
          fundId: VCE3,
          key: doc?.storageKey as string,
          title: 'Avis',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { key: 'already_filed' } })
    value(
      await announceEvent(kit.db, await middle(), {
        fundId: VCE3,
        shareClassId: VCE3_A,
        kind: 'distribution',
        dueDate: '2027-02-15',
        noticeDocumentId: filed.id,
      }),
    )
    const [after] = await kit.db.select().from(t.document).where(eq(t.document.id, filed.id))
    expect(after?.publishedAt?.getTime()).toBe(NOW.getTime())
    expect(after?.visibility).toBe('fund_holders')
    expect(await holderReads(filed.id)).toEqual({ listed: true, opened: true })
    // Recorded, staff's only.
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, filed.id), eq(t.timelineEvent.action, 'document.added')),
      )
    expect(line?.actorUserId).toBe(PEOPLE.middle)
  })

  it('is refused to anyone but the middle office, and when it is not a PDF of this fund', async () => {
    const w = await middle()
    const input = { fundId: VCE3, mimeType: 'application/pdf', sizeBytes: PDF.length }
    const prepared0 = value(await prepareNotice(kit.db, w, storage, input))
    await storage.write(prepared0.key, PDF)
    for (const other of [
      await kit.adviser(),
      await kit.as(PEOPLE.client, 'investor', NOW),
      await kit.as(PEOPLE.compliance, 'backoffice', NOW),
    ]) {
      const r = await prepareNotice(kit.db, other, storage, input)
      expect(!r.ok && [403, 404].includes(r.status)).toBe(true)
      // Nor may they file the bytes the middle office sent.
      const f = await fileEventNotice(kit.db, other, storage, {
        fundId: VCE3,
        key: prepared0.key,
        title: 'Avis',
      })
      expect(!f.ok && [403, 404].includes(f.status)).toBe(true)
    }
    expect(
      refusal(
        await prepareNotice(kit.db, w, storage, { ...input, sizeBytes: MAX_UPLOAD_BYTES + 1 }),
      ),
    ).toMatchObject({ fields: { sizeBytes: 'too_large' } })
    expect(
      refusal(await prepareNotice(kit.db, w, storage, { ...input, mimeType: 'image/png' })),
    ).toMatchObject({ fields: { mimeType: 'not_accepted' } })
    expect(
      refusal(await prepareNotice(kit.db, w, storage, { ...input, sizeBytes: 0 })),
    ).toMatchObject({ fields: { sizeBytes: 'too_large' } })
    expect(
      refusal(await prepareNotice(kit.db, w, storage, { ...input, fundId: 'nope' })),
    ).toMatchObject({ fields: { fundId: 'unknown' } })
    const prepared = value(await prepareNotice(kit.db, w, storage, input))
    // Under another fund's key, before the bytes, without a title.
    expect(
      refusal(
        await fileEventNotice(kit.db, w, storage, {
          fundId: SCALE_UP_IV,
          key: prepared.key,
          title: 'Avis',
        }),
      ),
    ).toMatchObject({ fields: { key: 'not_this_funds' } })
    expect(
      refusal(
        await fileEventNotice(kit.db, w, storage, {
          fundId: VCE3,
          key: prepared.key,
          title: 'Avis',
        }),
      ),
    ).toMatchObject({ fields: { key: 'nothing_uploaded' } })
    await storage.write(prepared.key, Buffer.from('not a pdf at all'))
    expect(
      refusal(
        await fileEventNotice(kit.db, w, storage, { fundId: VCE3, key: prepared.key, title: ' ' }),
      ),
    ).toMatchObject({ fields: { title: 'required' } })
    expect(
      refusal(
        await fileEventNotice(kit.db, w, storage, {
          fundId: VCE3,
          key: prepared.key,
          title: 'Avis',
        }),
      ),
    ).toMatchObject({ fields: { file: 'content' } })
    // Another fund's class.
    expect(
      refusal(
        await fileEventNotice(kit.db, w, storage, {
          fundId: SCALE_UP_IV,
          shareClassId: VCE3_A,
          key: `funds/${SCALE_UP_IV}/notices/${crypto.randomUUID()}`,
          title: 'Avis',
        }),
      ),
    ).toMatchObject({ fields: { shareClassId: 'unknown' } })
  })

  it("stops at the day's cap of uploads", async () => {
    // The second middle-office persona, so that the other tests' deposits stay under the cap.
    const w = await kit.as(seedId('user', 'staff-middle-office-second'), 'backoffice', NOW)
    const input = { fundId: VCE3, mimeType: 'application/pdf', sizeBytes: PDF.length }
    let refused: ReturnType<typeof refusal> | null = null
    for (let i = 0; i < 25 && !refused; i++) {
      const r = await prepareNotice(kit.db, w, storage, input)
      if (!r.ok) refused = refusal(r)
    }
    expect(refused).toMatchObject({ status: 429, error: 'daily_cap' })
  })
})

describe('a notice of another class', () => {
  it('is refused to an event of one class, never published under the other', async () => {
    const other = shareClassId('onevest-capital-europe-3', 'D')
    const filed = await deposit(VCE3, 'Avis, part D', { shareClassId: other })
    expect(
      refusal(
        await announceEvent(kit.db, await middle(), {
          fundId: VCE3,
          shareClassId: VCE3_A,
          kind: 'distribution',
          dueDate: '2027-03-15',
          noticeDocumentId: filed.id,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { noticeDocumentId: 'unknown' } })
    const [doc] = await kit.db.select().from(t.document).where(eq(t.document.id, filed.id))
    expect(doc?.publishedAt).toBe(null)
    expect(doc?.visibility).toBe('staff_only')
  })
})

describe('an event confirmed', () => {
  it('reads each holder with its adviser, firm and copy of the notice, and who confirmed it', async () => {
    const w = await middle()
    const e = value(
      await announceEvent(kit.db, w, {
        fundId: VCE3,
        shareClassId: VCE3_A,
        kind: 'distribution',
        dueDate: '2027-02-15',
      }),
    )
    const amount = { basis: 'per_unit', perUnit: '2.5' }
    // The preview names each holder's adviser and firm, as the holder rows do.
    const preview = value(await previewShown(kit.db, w, e.id, amount))
    const rows = await partiesInRows(preview.lines.map((l) => l.holderId))
    expect(preview.lines.length > 1).toBe(true)
    for (const l of preview.lines) {
      const r = rows.get(l.holderId)
      expect(l.adviser?.name ?? null).toBe(r?.adviser ?? null)
      expect(l.firm?.name ?? null).toBe(r?.firm ?? null)
    }
    expect(preview.lines.some((l) => l.adviser !== null)).toBe(true)

    const before = value(await getFundEvent(kit.db, w.rights, e.id, NOW))
    // Announced without an amount: « Sans montant » on its first step.
    expect(before.announcedAmount).toBe(null)
    expect(before.concerned).toBe(before.convoked.length)
    expect(before.confirmedBy).toBe(null)
    expect(before.noticesFiled).toBe(0)

    // Deposited the day before: « Déposé le » is that day, not the confirmation's.
    const filed = await deposit(VCE3, undefined, { at: new Date(NOW.getTime() - 86_400_000) })
    expect(await holderReads(filed.id)).toEqual({ listed: false, opened: false })
    value(await confirmEvent(kit.db, w, e.id, { amount, noticeDocumentId: filed.id }))
    // Named by the confirmation: the fund's holders read it from now on.
    const [named] = await kit.db.select().from(t.document).where(eq(t.document.id, filed.id))
    expect(named?.publishedAt?.getTime()).toBe(NOW.getTime())
    expect(await holderReads(filed.id)).toEqual({ listed: true, opened: true })
    const read = value(await getFundEvent(kit.db, w.rights, e.id, NOW))
    const name = await MIDDLE_NAME_OF(PEOPLE.middle)
    expect(read.confirmedBy).toEqual({ id: PEOPLE.middle, name })
    expect(read.notice).toMatchObject({
      id: filed.id,
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
      uploadedBy: { id: PEOPLE.middle, name },
    })
    // Deposited, not published: the day it was deposited.
    expect(read.notice?.uploadedAt?.getTime()).toBe(named?.createdAt.getTime())
    // One copy per holder, its own personal document of the same file.
    const holders = [...new Set(read.entitlements.map((l) => l.holder.id))]
    expect(read.noticesFiled).toBe(holders.length)
    expect(read.concerned).toBe(holders.length)
    const copies = await kit.db
      .select()
      .from(t.document)
      .where(
        inArray(
          t.document.id,
          read.entitlements.map((l) => l.noticeId as string),
        ),
      )
    for (const l of read.entitlements) {
      const copy = copies.find((c) => c.id === l.noticeId)
      expect(copy?.holderId).toBe(l.holder.id)
      expect(copy?.class).toBe('personal')
    }
    const parties = await partiesInRows(holders)
    for (const l of read.entitlements) {
      expect(l.adviser?.name ?? null).toBe(parties.get(l.holder.id)?.adviser ?? null)
      expect(l.firm?.name ?? null).toBe(parties.get(l.holder.id)?.firm ?? null)
      expect(l.payment).toMatchObject({ method: 'transfer', settledAt: null, status: 'expected' })
    }
    expect(read.payments).toBe(read.entitlements.length)
    expect(read.settled).toBe(0)
  })

  it('reads a call paid with the day each transfer was received', async () => {
    const w = await middle()
    const read = value(
      await getFundEvent(kit.db, w.rights, seedId('fund_event', 'epd8-call-paid'), NOW),
    )
    expect(read.entitlements.length > 0).toBe(true)
    for (const l of read.entitlements) {
      expect(l.payment?.status).toBe('matched')
      expect(l.payment?.settledAt instanceof Date).toBe(true)
    }
    // An institutional holder's group, as its row names it.
    const parties = await partiesInRows(read.entitlements.map((l) => l.holder.id))
    for (const l of read.entitlements) {
      expect(l.group?.name ?? null).toBe(parties.get(l.holder.id)?.group ?? null)
    }
    expect(read.entitlements.some((l) => l.group !== null)).toBe(true)
  })
})

describe('an assembly announced', () => {
  it('reads each holder convoked with its group and the day N17 told it', async () => {
    const w = await middle()
    const e = value(
      await announceEvent(kit.db, w, {
        fundId: SCALE_UP_IV,
        kind: 'assembly',
        dueDate: '2027-03-15',
      }),
    )
    const read = value(await getFundEvent(kit.db, w.rights, e.id, NOW))
    expect(read.convoked.length > 0).toBe(true)
    expect(read.announcedAmount).toBe(null)
    expect(read.concerned).toBe(read.convoked.length)
    const parties = await partiesInRows(read.convoked.map((c) => c.holder.id))
    for (const c of read.convoked) {
      expect(c.group?.name ?? null).toBe(parties.get(c.holder.id)?.group ?? null)
      expect(c.told).toBe(c.toldAt !== null)
    }
    expect(read.convoked.some((c) => c.toldAt?.getTime() === NOW.getTime())).toBe(true)
    // An LP team's holder carries its group: the comparison above is not all nulls.
    expect(read.convoked.some((c) => c.group !== null)).toBe(true)
  })
})

describe('an event announced with its amount', () => {
  it('reads the amount it was announced with, for its first step', async () => {
    const w = await middle()
    const e = value(
      await announceEvent(kit.db, w, {
        fundId: VCE3,
        shareClassId: VCE3_A,
        kind: 'distribution',
        dueDate: '2027-04-15',
        amount: { basis: 'per_unit', perUnit: '1.50' },
      }),
    )
    const read = value(await getFundEvent(kit.db, w.rights, e.id, NOW))
    expect(read.announcedAmount?.basis).toBe('per_unit')
    expect(Number((read.announcedAmount as { perUnit: string }).perUnit)).toBe(1.5)
  })
})
