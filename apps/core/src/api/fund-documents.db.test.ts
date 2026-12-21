import { and, desc, eq, ne } from 'drizzle-orm'
import { PDFDocument } from 'pdf-lib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { setLimit } from '../domain/demo/limit-testing'
import { memoryStorage } from '../domain/documents/storage'
import type { KidReading } from '../domain/funds/kid-reading'
import { importOf } from '../domain/holdings/import'
import { seedId } from '../domain/seed/ids'
import { CLIENT_HOLDER } from '../domain/test-kit'
import { type ReadingEngine, usePaperEngine, useStorage } from './domain'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * Through the routes (#572, step 1b): a fund's document filed by the back office (#583), a KID
 * read to fill « Ajouter une part » and the second look before « Publier » (#584), and the
 * redemption terms and poster of BO-61 « Rachats, vidéo et rémunération » (#585).
 */
const storage = memoryStorage()
const VCE3 = seedId('fund', 'onevest-capital-europe-3')
let kit: RouteKit
let middle: string
let second: string
let sales: string
let client: string
let kidRead: KidReading
let kidCalls = 0
const engine = {
  kid: async () => {
    kidCalls += 1
    return kidRead
  },
} as unknown as ReadingEngine

/** A cap of the demo, set for this file as a builder sets it in the CMS. */
const setParameter = (key: string, value: number) => setLimit(kit.db, key, value)
const UPLOADS = 'demo.uploads_per_day'

beforeAll(async () => {
  kit = await openRoutes()
  // This file files more than the day's 20 uploads; the cap's own test sets it to 0.
  await setParameter(UPLOADS, 1000)
  useStorage(storage)
  usePaperEngine(engine)
  middle = await kit.signIn('bo-middle', 'backoffice')
  second = await kit.signIn('bo-middle2', 'backoffice')
  sales = await kit.signIn('bo-sales', 'backoffice')
  client = await kit.signIn('client1', 'investor')
}, 240_000)
afterAll(async () => {
  if (kit) await setLimit(kit.db, UPLOADS, null)
  useStorage(undefined)
  usePaperEngine(undefined)
  await kit?.close()
})

const pdf = async () => {
  const doc = await PDFDocument.create()
  doc.addPage()
  return Buffer.from(await doc.save())
}
/** A PNG's signature and IHDR, 1 920 × 1 080 (D3 v145's poster). */
const png = () => {
  const b = Buffer.alloc(40)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'latin1')
  b.writeUInt32BE(1920, 16)
  b.writeUInt32BE(1080, 20)
  return b
}

const call = (
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  params: Record<string, string>,
  token: string,
  body?: Record<string, unknown>,
) => kit.call(method, path, { audience: 'backoffice', ...params }, { token, body })
/** The ids of the fund's documents an investor's fund sheet lists. */
const investorSees = async () => {
  const sheet = await kit.call(
    'GET',
    '[audience]/funds/[id]',
    { audience: 'investor', id: VCE3 },
    { token: client },
  )
  return ((sheet.body.documents ?? []) as { id: string }[]).map((d) => d.id)
}

/** Files a document of the fund through the two steps, as the back office does. */
async function file(
  bytes: Buffer,
  mimeType: string,
  body: Record<string, unknown>,
  token = middle,
) {
  const prepared = await call('POST', '[audience]/documents/uploads', {}, token, {
    fundId: VCE3,
    shareClassId: body.shareClassId,
    mimeType,
    sizeBytes: bytes.length,
  })
  if (prepared.status !== 201) return prepared
  await storage.write(prepared.body.key as string, bytes)
  return call('POST', '[audience]/documents', {}, token, {
    fundId: VCE3,
    key: prepared.body.key,
    mimeType,
    ...body,
  })
}

const doc = async (id: string) =>
  (await kit.db.select().from(t.document).where(eq(t.document.id, id)))[0]

describe("a fund's document (#583)", () => {
  it('takes a holder or a fund, exactly one (422 otherwise)', async () => {
    for (const body of [
      { mimeType: 'application/pdf', sizeBytes: 10 },
      { holderId: CLIENT_HOLDER, fundId: VCE3, mimeType: 'application/pdf', sizeBytes: 10 },
    ]) {
      const prepared = await call('POST', '[audience]/documents/uploads', {}, middle, body)
      expect(prepared.status).toBe(422)
      expect(prepared.body).toEqual({ error: 'one_attachment' })
    }
    const filed = await call('POST', '[audience]/documents', {}, middle, {
      holderId: CLIENT_HOLDER,
      fundId: VCE3,
    })
    expect(filed.status).toBe(422)
  })

  it('is filed by the middle office, the catalogue’s or the holders’, refused to sales', async () => {
    const regulation = await file(await pdf(), 'application/pdf', {
      category: 'regulation',
      title: 'Règlement du 20/10/2026',
    })
    expect(regulation.status).toBe(201)
    expect(regulation.body).toMatchObject({ class: 'generic', category: 'regulation' })
    expect((await doc(regulation.body.id as string))?.visibility).toBe('catalogue')
    const report = await file(await pdf(), 'application/pdf', {
      category: 'periodic_report',
      title: 'Rapport semestriel',
      periodEnd: '2026-06-30',
    })
    expect((await doc(report.body.id as string))?.visibility).toBe('fund_holders')
    // A NAV's source is the staff's evidence, never one of the fund's documents.
    const source = await file(await pdf(), 'application/pdf', {
      category: 'nav_statement',
      title: 'Publication de la VL',
    })
    expect(await doc(source.body.id as string)).toMatchObject({
      visibility: 'staff_only',
      publishedAt: null,
    })
    // Its line on the fund, staff's only.
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, VCE3), eq(t.timelineEvent.action, 'fund.document_filed')),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    expect(line?.visibleToClient).toBe('no')
    // Sales do not manage a fund: nothing is there for them.
    const refused = await file(
      await pdf(),
      'application/pdf',
      { category: 'kid', title: 'DIC' },
      sales,
    )
    expect(refused.status).toBe(404)
    // A KID is a PDF; an unknown category is refused.
    expect((await file(png(), 'image/png', { category: 'kid', title: 'DIC' })).body).toMatchObject({
      fields: { file: 'type' },
    })
    expect(
      (await file(await pdf(), 'application/pdf', { category: 'kyc', title: 'X' })).body,
    ).toMatchObject({ fields: { category: 'unknown' } })
  })
})

describe('« Ajouter une part », the KID first (#584)', () => {
  it('reads the KID, creates the draft with it, and publishes only after a second look', async () => {
    const kid = await file(await pdf(), 'application/pdf', {
      category: 'kid',
      title: 'dic-vce3-part-f.pdf',
    })
    expect(kid.status).toBe(201)
    // Filed for no class, the KID waits for its class: the staff's, unpublished, no one's to read.
    expect(await doc(kid.body.id as string)).toMatchObject({
      visibility: 'staff_only',
      publishedAt: null,
    })
    expect((await investorSees()).includes(kid.body.id as string)).toBe(false)
    // Nor is it the KID an order of the fund reads before signing.
    const [order] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(and(eq(t.subscription.fundId, VCE3), eq(t.subscription.holderId, CLIENT_HOLDER)))
      .limit(1)
    expect(order).toBeDefined()
    const toRead = await kit.call(
      'GET',
      '[audience]/subscriptions/[id]/readings',
      { audience: 'investor', id: order?.id as string },
      { token: client },
    )
    expect(toRead.status).toBe(200)
    expect(JSON.stringify(toRead.body).includes('dic-vce3-part-f')).toBe(false)
    kidRead = {
      code: 'Part F',
      isin: 'FR0000000003',
      currency: 'EUR',
      minimumAmount: 2_000_000,
      entryFeeCapBp: 400,
      subscriberKinds: ['legal_person', 'insurer'],
      professionalOnly: true,
      pages: {
        code: 1,
        isin: 1,
        currency: 1,
        minimumAmount: 1,
        entryFeeCapBp: 2,
        subscriberKinds: 2,
        professionalOnly: 9,
      },
      pageCount: 3,
    }
    const read = await call(
      'POST',
      '[audience]/funds/[id]/share-classes/kid-reading',
      { id: VCE3 },
      middle,
      { documentId: kid.body.id },
    )
    expect(read.status).toBe(200)
    // Its line is the document's: no holdings import (BO-63) starts on the fund.
    expect(await importOf(kit.db, VCE3)).toBe(null)
    expect(read.body).toEqual({
      documentId: kid.body.id,
      fields: {
        code: 'F',
        isin: 'FR0000000003',
        currency: 'EUR',
        minimumAmount: 2_000_000,
        entryFeeCapBp: 400,
        subscriberKinds: ['legal_person', 'insurer'],
        professionalOnly: true,
      },
      // A page past the document's count is no page.
      pages: {
        code: 1,
        isin: 1,
        currency: 1,
        minimumAmount: 1,
        entryFeeCapBp: 2,
        subscriberKinds: 2,
      },
      pageCount: 3,
    })
    // Sales read nothing; another fund's KID is not this fund's.
    expect(
      (
        await call('POST', '[audience]/funds/[id]/share-classes/kid-reading', { id: VCE3 }, sales, {
          documentId: kid.body.id,
        })
      ).status,
    ).toBe(404)
    const created = await call(
      'POST',
      '[audience]/funds/[id]/share-classes',
      { id: VCE3 },
      middle,
      {
        code: 'F',
        isin: 'FR0000000003',
        subscriberKinds: ['legal_person'],
        unitDecimals: 3,
        channels: ['advised'],
        kidDocumentId: kid.body.id,
      },
    )
    expect(created.status).toBe(201)
    const classId = created.body.id as string
    // The KID is the draft's now, and the staff's only.
    expect(await doc(kid.body.id as string)).toMatchObject({
      shareClassId: classId,
      visibility: 'staff_only',
    })
    // It cannot be another class's KID.
    const again = await call('POST', '[audience]/funds/[id]/share-classes', { id: VCE3 }, middle, {
      code: 'G',
      subscriberKinds: ['natural_person', 'legal_person'],
      unitDecimals: 3,
      channels: ['advised'],
      kidDocumentId: kid.body.id,
    })
    expect(again.body).toMatchObject({ fields: { kidDocumentId: 'not_the_funds' } })
    // Nor is a KID the fund publishes with no class (as the seed files a fund's) a draft's.
    const fundWide = await file(await pdf(), 'application/pdf', { category: 'kid', title: 'DIC' })
    const published = { id: fundWide.body.id as string }
    await kit.db
      .update(t.document)
      .set({ visibility: 'catalogue', publishedAt: new Date() })
      .where(eq(t.document.id, published.id))
    const taken = await call('POST', '[audience]/funds/[id]/share-classes', { id: VCE3 }, middle, {
      code: 'G',
      subscriberKinds: ['natural_person', 'legal_person'],
      unitDecimals: 3,
      channels: ['advised'],
      kidDocumentId: published.id,
    })
    expect(taken.body).toMatchObject({ fields: { kidDocumentId: 'published' } })
    // The draft's other documents, filed with its class: the staff's until it is published.
    const draftRules = await file(await pdf(), 'application/pdf', {
      category: 'regulation',
      title: 'Règlement, part F',
      shareClassId: classId,
    })
    const draftReport = await file(await pdf(), 'application/pdf', {
      category: 'periodic_report',
      title: 'Rapport, part F',
      periodEnd: '2026-06-30',
      shareClassId: classId,
    })
    for (const d of [draftRules, draftReport]) {
      expect(await doc(d.body.id as string)).toMatchObject({
        visibility: 'staff_only',
        publishedAt: null,
      })
    }
    const publish = (token: string) =>
      call('POST', '[audience]/share-classes/[id]/actions/publish', { id: classId }, token, {})
    expect((await publish(middle)).body).toMatchObject({ error: 'gate', gate: 'same_person' })
    expect((await publish(second)).status).toBe(200)
    expect(await doc(kid.body.id as string)).toMatchObject({ visibility: 'catalogue' })
    expect(await doc(draftRules.body.id as string)).toMatchObject({ visibility: 'catalogue' })
    // A report stays the holders' (foundations 10).
    expect(await doc(draftReport.body.id as string)).toMatchObject({ visibility: 'fund_holders' })
  })
})

describe('who reads a fund’s document, by category and by class, filed then published', () => {
  it('keeps a NAV’s source and the poster the staff’s, even once their draft class is published', async () => {
    const [published] = await kit.db
      .select({ id: t.shareClass.id })
      .from(t.shareClass)
      .where(and(eq(t.shareClass.fundId, VCE3), eq(t.shareClass.status, 'published')))
      .limit(1)
    expect(published).toBeDefined()
    const kid = await file(await pdf(), 'application/pdf', { category: 'kid', title: 'DIC H' })
    const created = await call(
      'POST',
      '[audience]/funds/[id]/share-classes',
      { id: VCE3 },
      middle,
      {
        code: 'H',
        isin: 'FR0000000004',
        subscriberKinds: ['natural_person', 'legal_person'],
        unitDecimals: 3,
        channels: ['advised'],
        kidDocumentId: kid.body.id,
      },
    )
    expect(created.status).toBe(201)
    const draft = created.body.id as string
    type Seen = 'staff_only' | 'catalogue' | 'fund_holders'
    const kinds: {
      category: string
      bytes: () => Promise<Buffer> | Buffer
      mime: string
      extra?: Record<string, unknown>
      // At filing with no class, a draft's, a published one's; then the draft's once published.
      seen: [Seen, Seen, Seen, Seen]
    }[] = [
      {
        category: 'kid',
        bytes: pdf,
        mime: 'application/pdf',
        seen: ['staff_only', 'staff_only', 'catalogue', 'catalogue'],
      },
      {
        category: 'regulation',
        bytes: pdf,
        mime: 'application/pdf',
        seen: ['catalogue', 'staff_only', 'catalogue', 'catalogue'],
      },
      {
        category: 'periodic_report',
        bytes: pdf,
        mime: 'application/pdf',
        extra: { periodEnd: '2026-06-30' },
        seen: ['fund_holders', 'staff_only', 'fund_holders', 'fund_holders'],
      },
      {
        category: 'nav_statement',
        bytes: pdf,
        mime: 'application/pdf',
        seen: ['staff_only', 'staff_only', 'staff_only', 'staff_only'],
      },
      {
        category: 'video_poster',
        bytes: png,
        mime: 'image/png',
        seen: ['staff_only', 'staff_only', 'staff_only', 'staff_only'],
      },
    ]
    const filed: { id: string; want: Seen; label: string }[] = []
    for (const k of kinds) {
      const at = [undefined, draft, published?.id] as const
      for (const [i, shareClassId] of at.entries()) {
        const one = await file(await k.bytes(), k.mime, {
          category: k.category,
          title: `${k.category} ${i}`,
          ...k.extra,
          ...(shareClassId ? { shareClassId } : {}),
        })
        expect([k.category, i, one.status]).toEqual([k.category, i, 201])
        const row = await doc(one.body.id as string)
        const label = `${k.category}, ${['no class', 'draft', 'published'][i]}`
        const now = k.seen[i] as Seen
        expect([label, row?.visibility]).toEqual([label, now])
        if (now === 'staff_only') expect([label, row?.publishedAt]).toEqual([label, null])
        // After the draft's publication: the draft's take its last column, the others stay.
        filed.push({ id: one.body.id as string, want: i === 1 ? k.seen[3] : now, label })
      }
    }
    const done = await call(
      'POST',
      '[audience]/share-classes/[id]/actions/publish',
      { id: draft },
      second,
      {},
    )
    expect(done.status).toBe(200)
    for (const f of filed) {
      const row = await doc(f.id)
      expect([`${f.label}, after publishing`, row?.visibility]).toEqual([
        `${f.label}, after publishing`,
        f.want,
      ])
      if (f.want === 'staff_only') expect([f.label, row?.publishedAt]).toEqual([f.label, null])
    }
    const seen = await investorSees()
    for (const f of filed.filter((x) => x.want === 'staff_only'))
      expect([f.label, seen.includes(f.id)]).toEqual([f.label, false])
  })
})

describe('BO-61 « Rachats, vidéo et rémunération » (#585)', () => {
  it('writes the terms the frame draws, each checked, none without a frequency', async () => {
    const patch = (body: Record<string, unknown>) =>
      call('PATCH', '[audience]/funds/[id]', { id: VCE3 }, middle, body)
    const [before] = await kit.db.select().from(t.fund).where(eq(t.fund.id, VCE3))
    // The seed gives VCE 3's, as foundations 6.6 reads its rules.
    expect(before).toMatchObject({
      redemptionCutOff: { day: 'last_business_day', time: '17:00', timeZone: 'Europe/Paris' },
      redemptionNotice: 'previous_period',
      redemptionExecution: 'next_nav',
      redemptionPaymentMonths: 1,
    })
    expect(
      (
        await patch({
          redemptionCutOff: { day: 'first_day', time: '25:00', timeZone: 'Mars/Olympus' },
          redemptionNotice: 'a_month',
          redemptionExecution: 'any_nav',
          redemptionPaymentMonths: 13,
        })
      ).body,
    ).toMatchObject({
      fields: {
        redemptionCutOff: 'invalid',
        redemptionNotice: 'invalid',
        redemptionExecution: 'invalid',
        redemptionPaymentMonths: 'invalid',
      },
    })
    expect((await patch({ redemptionFrequency: null })).body).toMatchObject({
      fields: {
        redemptionCapBp: 'no_frequency',
        redemptionCutOff: 'no_frequency',
        redemptionNotice: 'no_frequency',
        redemptionExecution: 'no_frequency',
        redemptionPaymentMonths: 'no_frequency',
      },
    })
    const changed = await patch({
      redemptionCutOff: { day: 'last_business_day', time: '12:00', timeZone: 'Europe/Paris' },
      redemptionPaymentMonths: 2,
    })
    expect(changed.status).toBe(200)
    expect(changed.body).toMatchObject({
      liquidity: {
        redemption: 'monthly',
        cutOff: { day: 'last_business_day', time: '12:00', timeZone: 'Europe/Paris' },
        notice: 'previous_period',
        execution: 'next_nav',
        paymentMonths: 2,
      },
    })
  })

  it('takes a poster filed as the fund’s image, only with a video, gone with it', async () => {
    const patch = (body: Record<string, unknown>) =>
      call('PATCH', '[audience]/funds/[id]', { id: VCE3 }, middle, body)
    const poster = await file(png(), 'image/png', {
      category: 'video_poster',
      title: 'vce-3-affiche.png',
    })
    expect(poster.status).toBe(201)
    // The staff's image, not one of the fund's documents.
    expect(await doc(poster.body.id as string)).toMatchObject({
      visibility: 'staff_only',
      publishedAt: null,
    })
    expect((await investorSees()).includes(poster.body.id as string)).toBe(false)
    // Its size in pixels, on its line (« 1 920 × 1 080 px »).
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, VCE3), eq(t.timelineEvent.action, 'fund.document_filed')),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    expect(line?.after).toMatchObject({ width: 1920, height: 1080 })
    const regulation = await file(await pdf(), 'application/pdf', {
      category: 'regulation',
      title: 'Règlement',
    })
    expect(
      (await patch({ videoUrl: 'https://vimeo.com/1', videoPosterDocumentId: regulation.body.id }))
        .body,
    ).toMatchObject({ fields: { videoPosterDocumentId: 'not_the_funds' } })
    expect((await patch({ videoUrl: null, videoPosterDocumentId: poster.body.id })).status).toBe(
      200,
    )
    const [none] = await kit.db.select().from(t.fund).where(eq(t.fund.id, VCE3))
    expect(none?.videoPosterDocumentId).toBe(null)
    // A poster goes with a video only.
    expect((await patch({ videoPosterDocumentId: poster.body.id })).body).toMatchObject({
      fields: { videoPosterDocumentId: 'no_video' },
    })
    const saved = await patch({
      videoUrl: 'https://vimeo.com/1',
      videoPosterDocumentId: poster.body.id,
    })
    expect(saved.body).toMatchObject({ video: { posterDocumentId: poster.body.id } })
    // BO-61 « Image d'affiche » reads it: its file, its size, who filed it and when.
    const office = await call('GET', '[audience]/funds/[id]/office', { id: VCE3 }, middle)
    expect(office.body).toMatchObject({
      poster: {
        documentId: poster.body.id,
        title: 'vce-3-affiche.png',
        width: 1920,
        height: 1080,
      },
    })
    expect(typeof (office.body.poster as { filedBy?: unknown }).filedBy).toBe('string')
    // « Retirer la vidéo » takes its poster with it.
    expect((await patch({ videoUrl: null })).body).toMatchObject({ video: null })
    const [after] = await kit.db.select().from(t.fund).where(eq(t.fund.id, VCE3))
    expect(after?.videoPosterDocumentId).toBe(null)
  })
})

describe('a fund’s document stays its fund’s, under the day’s caps', () => {
  it('takes neither another fund’s class nor another fund’s KID', async () => {
    const [other] = await kit.db
      .select({ id: t.shareClass.id })
      .from(t.shareClass)
      .where(ne(t.shareClass.fundId, VCE3))
      .limit(1)
    expect(other).toBeDefined()
    const prepared = await call('POST', '[audience]/documents/uploads', {}, middle, {
      fundId: VCE3,
      shareClassId: other?.id,
      mimeType: 'application/pdf',
      sizeBytes: 10,
    })
    expect(prepared.body).toMatchObject({ fields: { shareClassId: 'not_the_funds' } })
    const [elsewhere] = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(and(ne(t.document.fundId, VCE3), eq(t.document.category, 'kid')))
      .limit(1)
    expect(elsewhere).toBeDefined()
    const read = await call(
      'POST',
      '[audience]/funds/[id]/share-classes/kid-reading',
      { id: VCE3 },
      middle,
      { documentId: elsewhere?.id },
    )
    expect(read.body).toMatchObject({ fields: { documentId: 'not_the_funds' } })
  })

  it('counts a fund’s upload and a KID’s reading in the day’s caps', async () => {
    const kid = await file(await pdf(), 'application/pdf', { category: 'kid', title: 'DIC' })
    expect(kid.status).toBe(201)
    const cap = (key: string) => setParameter(key, 0)
    try {
      await cap('demo.uploads_per_day')
      const prepared = await call('POST', '[audience]/documents/uploads', {}, middle, {
        fundId: VCE3,
        mimeType: 'application/pdf',
        sizeBytes: 10,
      })
      expect([prepared.status, prepared.body]).toEqual([
        429,
        { error: 'daily_cap', feature: 'uploads' },
      ])
      await cap('demo.readings_per_day')
      const before = kidCalls
      const read = await call(
        'POST',
        '[audience]/funds/[id]/share-classes/kid-reading',
        { id: VCE3 },
        middle,
        { documentId: kid.body.id },
      )
      expect([read.status, read.body]).toEqual([429, { error: 'daily_cap', feature: 'readings' }])
      // Refused before the engine reads: nothing spent.
      expect(kidCalls).toBe(before)
    } finally {
      await setParameter(UPLOADS, 1000)
      await setLimit(kit.db, 'demo.readings_per_day', null)
    }
  })
})
