import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { saveBlock } from '../files/blocks'
import { wholePersonBlocks } from '../files/fixtures'
import { listDocuments } from '../reads'
import { answerRequest } from '../requests/service'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act, createDraft, personalDocument, type Subscription } from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import type { Tx, Writer } from '../write'
import {
  deleteDocument,
  prepareUpload,
  publishReceived,
  type RegisterInput,
  registerUpload,
} from './service'

/**
 * A piece the adviser received outside the app (#183, D2 PAR-33): its source, the day it
 * arrived, on an order they advise; the document and its timeline line keep both.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')

async function advisedOrder(): Promise<string> {
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_000_000,
    }),
  )
  value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
  return draft.id
}

async function register(w: Writer, input: Partial<RegisterInput>) {
  const prepared = value(
    await prepareUpload(kit.db, w, kit.storage, {
      holderId: CLIENT_HOLDER,
      subscriptionId: input.subscriptionId ?? null,
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  await kit.storage.write?.(prepared.key, PDF)
  return registerUpload(kit.db, w, kit.storage, {
    holderId: CLIENT_HOLDER,
    key: prepared.key,
    category: 'source_of_funds',
    title: 'Justificatif d’origine des fonds',
    mimeType: 'application/pdf',
    ...input,
  })
}

describe('a piece the adviser received outside the app', () => {
  it('keeps its source and the day it arrived, on the document and its line', async () => {
    const id = await advisedOrder()
    const adviser = { ...(await kit.adviser()), onBehalfOfHolderId: CLIENT_HOLDER }
    for (const source of ['meeting', 'email', 'post', 'dropped_off'] as const) {
      const doc = value(
        await register(adviser, { subscriptionId: id, source, receivedAt: '2026-11-27' }),
      )
      const listed = value(await listDocuments(kit.db, adviser.rights, CLIENT_HOLDER)).find(
        (d) => d.id === doc.id,
      )
      expect([listed?.source, listed?.receivedAt]).toEqual([source, '2026-11-27'])
      const [line] = await kit.db
        .select()
        .from(t.timelineEvent)
        .where(eq(t.timelineEvent.subjectId, doc.id))
        .orderBy(desc(t.timelineEvent.seq))
        .limit(1)
      expect([line?.action, line?.source, line?.after?.receivedAt]).toEqual([
        'document.added',
        source,
        '2026-11-27',
      ])
    }
    // Sent in the app, it has no day of its own.
    const inApp = value(await register(adviser, { subscriptionId: id }))
    const listed = value(await listDocuments(kit.db, adviser.rights, CLIENT_HOLDER)).find(
      (d) => d.id === inApp.id,
    )
    expect([listed?.source, listed?.receivedAt]).toEqual(['in_app', null])
    // A day sent with it is kept on its line as before, but is not the piece's.
    const withDay = value(
      await register(await kit.client(), { subscriptionId: id, receivedAt: '2026-11-01' }),
    )
    const read = value(await listDocuments(kit.db, adviser.rights, CLIENT_HOLDER)).find(
      (d) => d.id === withDay.id,
    )
    expect([read?.source, read?.receivedAt]).toEqual(['in_app', null])
    // Who filed it, by side only (#240): the client reads the adviser's piece, sent in the app
    // too, as the adviser's; their own as theirs; the middle office's as staff's.
    const staffs = value(await register(await kit.middle(), { subscriptionId: id, source: 'post' }))
    const mine = value(await listDocuments(kit.db, (await kit.client()).rights, CLIENT_HOLDER))
    const side = (docId: string) => mine.find((d) => d.id === docId)?.uploadedBySide
    expect([side(inApp.id), side(withDay.id), side(staffs.id)]).toEqual([
      'partner',
      'investor',
      'staff',
    ])
    // A piece no account filed (one the demo's data put there) has no side.
    await kit.db.update(t.document).set({ uploadedBy: null }).where(eq(t.document.id, staffs.id))
    const after = value(await listDocuments(kit.db, (await kit.client()).rights, CLIENT_HOLDER))
    const unsigned = after.find((d) => d.id === staffs.id)
    expect(unsigned !== undefined && unsigned.uploadedBySide === null).toBe(true)
  })

  it('keeps the back office’s reason on the line, bounded, and ignores another session’s', async () => {
    const id = await advisedOrder()
    const lineOf = async (docId: string) =>
      (
        await kit.db
          .select({ reason: t.timelineEvent.reason })
          .from(t.timelineEvent)
          .where(eq(t.timelineEvent.subjectId, docId))
      ).at(0)
    // D3 v127 « Une pièce reçue, sans champ »: why the middle office files it, on its line.
    const middle = await kit.middle()
    const filed = value(
      await register(middle, {
        subscriptionId: id,
        source: 'post',
        reason: '  Courrier de la cliente, sans champ du dossier.  ',
      }),
    )
    expect((await lineOf(filed.id))?.reason).toBe('Courrier de la cliente, sans champ du dossier.')
    expect(
      refusal(
        await register(middle, { subscriptionId: id, source: 'post', reason: 'x'.repeat(1001) }),
      ),
    ).toMatchObject({ status: 400, fields: { reason: 'too_long' } })
    // 1,000 characters is the bound itself: kept whole.
    const longest = value(
      await register(middle, { subscriptionId: id, source: 'post', reason: 'x'.repeat(1000) }),
    )
    expect((await lineOf(longest.id))?.reason?.length).toBe(1000)
    // The adviser's piece keeps no reason of its own: the field is the back office's.
    const adviser = { ...(await kit.adviser()), onBehalfOfHolderId: CLIENT_HOLDER }
    const theirs = value(
      await register(adviser, {
        subscriptionId: id,
        source: 'post',
        receivedAt: new Date().toISOString().slice(0, 10),
        reason: 'Remis par la cliente.',
      }),
    )
    expect((await lineOf(theirs.id))?.reason).toBe(null)
  })

  it('needs the day, never after now, an order the adviser advises, and is the adviser’s', async () => {
    const id = await advisedOrder()
    const adviser = await kit.adviser()
    expect(
      refusal(await register(adviser, { subscriptionId: id, source: 'meeting' })),
    ).toMatchObject({ fields: { receivedAt: 'required' } })
    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
    expect(
      refusal(
        await register(adviser, { subscriptionId: id, source: 'meeting', receivedAt: tomorrow }),
      ),
    ).toMatchObject({ fields: { receivedAt: 'future' } })
    expect(
      refusal(await register(adviser, { subscriptionId: id, source: 'post', receivedAt: 'hier' })),
    ).toMatchObject({ fields: { receivedAt: 'invalid' } })
    // Not without the order, nor by phone, which the staff record.
    expect(
      refusal(await register(adviser, { source: 'meeting', receivedAt: '2026-11-27' })),
    ).toMatchObject({ fields: { subscriptionId: 'required' } })
    expect(
      refusal(
        await register(adviser, {
          investorFileId: crypto.randomUUID(),
          source: 'meeting',
          receivedAt: '2026-11-27',
        }),
      ),
    ).toMatchObject({ status: 404 })
    // Nor on the client's file, which the adviser may fill in the app.
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, CLIENT_HOLDER))
    expect(
      refusal(
        await register(adviser, {
          subscriptionId: id,
          investorFileId: file?.id,
          source: 'meeting',
          receivedAt: '2026-11-27',
        }),
      ),
    ).toMatchObject({ fields: { investorFileId: 'not_for_this_source' } })
    expect(
      refusal(
        await register(adviser, { subscriptionId: id, source: 'phone', receivedAt: '2026-11-27' }),
      ),
    ).toMatchObject({ status: 403 })
    // The client sends in the app; the staff do not record a meeting of the adviser's.
    for (const w of [await kit.client(), await kit.middle()]) {
      expect(
        refusal(
          await register(w, { subscriptionId: id, source: 'meeting', receivedAt: '2026-11-27' }),
        ),
      ).toMatchObject({ status: 403 })
    }
    // The staff's own post keeps its day too.
    const posted = value(
      await register(await kit.middle(), {
        subscriptionId: id,
        source: 'post',
        receivedAt: '2026-11-26',
      }),
    )
    const shown = value(
      await listDocuments(kit.db, (await kit.middle()).rights, CLIENT_HOLDER),
    ).find((d) => d.id === posted.id)
    expect(shown?.receivedAt).toBe('2026-11-26')
    // The staff's day stays as their contract had it: an instant passes, kept as given.
    const mailed = value(
      await register(await kit.middle(), {
        subscriptionId: id,
        source: 'email',
        receivedAt: '2026-11-26T09:30:00.000Z',
      }),
    )
    const kept = value(
      await listDocuments(kit.db, (await kit.middle()).rights, CLIENT_HOLDER),
    ).find((d) => d.id === mailed.id)
    expect(kept?.receivedAt).toBe('2026-11-26T09:30:00.000Z')
  })
})

describe('a piece received for « Saisir pour le compte de », held until its entry is saved', () => {
  it('stays the staff’s, tells no one, and reaches her with one N10 at the save', async () => {
    const id = await advisedOrder()
    const middle = { ...(await kit.middle()), onBehalfOfHolderId: CLIENT_HOLDER }
    const client = await kit.client()
    const n10 = async (documentId: string) =>
      (
        await kit.db
          .select({ id: t.notification.id })
          .from(t.notification)
          .where(and(eq(t.notification.code, 'N10'), eq(t.notification.subjectId, documentId)))
      ).length
    const piece = value(
      await register(middle, {
        subscriptionId: id,
        source: 'email',
        category: 'correspondence',
        title: 'E-mail de la cliente',
        receivedAt: '2026-11-29',
      }),
    )
    expect([piece.visibility, piece.publishedAt]).toEqual(['staff_only', null])
    expect(await n10(piece.id)).toBe(0)
    const listed = async (w: Writer) =>
      value(await listDocuments(kit.db, w.rights, CLIENT_HOLDER)).some((d) => d.id === piece.id)
    expect([await listed(client), await listed(middle)]).toEqual([false, true])
    const [added] = await kit.db
      .select({ client: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, piece.id), eq(t.timelineEvent.action, 'document.added')),
      )
    expect(added?.client).toBe('no')
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    const save = (w: Writer, documentId: string) =>
      saveBlock(kit.db, w, file?.id as string, {
        kind: 'contact',
        data: { phone: '+33612345678' },
        receivedAt: '2026-11-29',
        reason: 'Nouveau numéro donné par e-mail.',
        documentId,
      })
    // By phone, no piece; another id: refused, and nothing saved nor published.
    expect(refusal(await save({ ...middle, source: 'phone' }, piece.id))).toMatchObject({
      fields: { documentId: 'email_or_post_only' },
    })
    const versions = async () =>
      (
        await kit.db
          .select({ id: t.fileBlock.id })
          .from(t.fileBlock)
          .where(eq(t.fileBlock.investorFileId, file?.id as string))
      ).length
    const before = await versions()
    const other = value(await register(middle, { subscriptionId: id, source: 'email' }))
    expect(refusal(await save({ ...middle, source: 'email' }, other.id))).toMatchObject({
      fields: { documentId: 'unknown' },
    })
    // An e-mail's piece named by a save that says it came by post: refused, nothing saved.
    expect(refusal(await save({ ...middle, source: 'post' }, piece.id))).toMatchObject({
      status: 400,
      fields: { documentId: 'other_source' },
    })
    // A letter's named by a save by e-mail, the same.
    const letter = value(
      await register(middle, {
        subscriptionId: id,
        source: 'post',
        category: 'correspondence',
        title: 'Courrier de la cliente',
        receivedAt: '2026-11-29',
      }),
    )
    expect(refusal(await save({ ...middle, source: 'email' }, letter.id))).toMatchObject({
      fields: { documentId: 'other_source' },
    })
    // A piece no save publishes is unknown, whatever its channel: it names no letter.
    expect(refusal(await save({ ...middle, source: 'post' }, other.id))).toMatchObject({
      fields: { documentId: 'unknown' },
    })
    expect(await versions()).toBe(before)
    // The save publishes it, with its N10 (foundations 10), and N16 for the block hers to confirm.
    const notices = async (code: string) =>
      (
        await kit.db
          .select({ id: t.notification.id })
          .from(t.notification)
          .where(eq(t.notification.code, code))
      ).length
    const n16 = await notices('N16')
    value(await save({ ...middle, source: 'email' }, piece.id))
    const [published] = await kit.db.select().from(t.document).where(eq(t.document.id, piece.id))
    expect(published?.visibility).toBe('holder')
    expect(published?.publishedAt === null).toBe(false)
    const told = await n10(piece.id)
    expect([await listed(client), told > 0]).toEqual([true, true])
    expect((await notices('N16')) > n16).toBe(true)
    // Her line and her firm's now, with the day it was received.
    const lines = await kit.db
      .select({ client: t.timelineEvent.visibleToClient, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, piece.id), eq(t.timelineEvent.action, 'document.added')),
      )
    expect(lines.map((l) => l.client)).toEqual(['no', 'yes'])
    expect(lines[1]?.after).toMatchObject({ receivedAt: '2026-11-29', published: true })
    // Another block of the same letter names it again: taken, no N10 again.
    const sent = await notices('N16')
    value(
      await saveBlock(kit.db, { ...middle, source: 'email' }, file?.id as string, {
        kind: 'bank_details',
        data: { iban: 'FR0000000000000000000000000', accountHolder: 'Camille Vasseur' },
        receivedAt: '2026-11-29',
        reason: 'Nouveau compte donné dans le même e-mail.',
        documentId: piece.id,
      }),
    )
    // The piece tells no more; the account entered asks her confirmation by code (D3 v133).
    expect([await n10(piece.id), (await notices('N16')) - sent]).toEqual([told, 1])
  })

  it('lists the held piece to staff, and tells with N10 at a save of any block', async () => {
    const id = await advisedOrder()
    const middle = { ...(await kit.middle()), onBehalfOfHolderId: CLIENT_HOLDER }
    const client = await kit.client()
    const piece = value(
      await register(middle, {
        subscriptionId: id,
        source: 'post',
        category: 'correspondence',
        title: 'Courrier de la cliente',
      }),
    )
    // Staff check it there before they save or take it back (BO-21).
    const staffList = value(await listDocuments(kit.db, middle.rights, CLIENT_HOLDER))
    expect(staffList.find((d) => d.id === piece.id)).toMatchObject({
      uploadedBySide: 'staff',
      source: 'post',
      category: 'correspondence',
    })
    // Filed by mistake and taken back: no line of hers, no notice, ever.
    value(await deleteDocument(kit.db, middle, piece.id, 'Déposée sur le mauvais dossier.'))
    const hers = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, piece.id), eq(t.timelineEvent.visibleToClient, 'yes')),
      )
    const told = await kit.db
      .select({ id: t.notification.id })
      .from(t.notification)
      .where(eq(t.notification.subjectId, piece.id))
    expect([hers.length, told.length]).toEqual([0, 0])
    expect(
      value(await listDocuments(kit.db, client.rights, CLIENT_HOLDER)).some(
        (d) => d.id === piece.id,
      ),
    ).toBe(false)
    // A bank account's save tells her of the piece too.
    const letter = value(
      await register(middle, { subscriptionId: id, source: 'post', category: 'correspondence' }),
    )
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    value(
      await saveBlock(kit.db, { ...middle, source: 'post' }, file?.id as string, {
        kind: 'bank_details',
        data: { iban: 'FR0000000000000000000000000', accountHolder: 'Camille Vasseur' },
        receivedAt: '2026-11-29',
        reason: 'Nouveau compte donné par courrier.',
        documentId: letter.id,
      }),
    )
    const n10 = await kit.db
      .select({ id: t.notification.id })
      .from(t.notification)
      .where(and(eq(t.notification.code, 'N10'), eq(t.notification.subjectId, letter.id)))
    expect(n10.length > 0).toBe(true)
  })

  it('publishes only her own held piece, named by its save, and answers no request until then', async () => {
    const id = await advisedOrder()
    const middle = { ...(await kit.middle()), onBehalfOfHolderId: CLIENT_HOLDER }
    const held = { subscriptionId: id, source: 'email', category: 'correspondence' } as const
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    // Held, it answers no request and joins no file: either would tell her before the entry.
    expect(
      refusal(await register(middle, { ...held, requirementId: crypto.randomUUID() })),
    ).toMatchObject({
      fields: { requirementId: 'not_for_a_held_piece' },
    })
    expect(refusal(await register(middle, { ...held, investorFileId: file?.id }))).toMatchObject({
      fields: { investorFileId: 'not_for_a_held_piece' },
    })
    const piece = value(await register(middle, held))
    // Another holder's held piece, named in a save on her file: refused, still the staff's.
    const [row] = await kit.db.select().from(t.document).where(eq(t.document.id, piece.id))
    const theirs = crypto.randomUUID()
    await kit.db.insert(t.document).values({
      ...(row as typeof t.document.$inferInsert),
      id: theirs,
      holderId: seedId('holder', 'lp2-vie'),
      subscriptionId: null,
    })
    const contact = (data: Record<string, unknown>, documentId?: string) =>
      saveBlock(kit.db, { ...middle, source: 'email' }, file?.id as string, {
        kind: 'contact',
        data,
        receivedAt: '2026-11-29',
        reason: 'Nouvelle adresse donnée par e-mail.',
        ...(documentId ? { documentId } : {}),
      })
    expect(refusal(await contact({ phone: '+33612345678' }, theirs))).toMatchObject({
      fields: { documentId: 'unknown' },
    })
    // A malformed id is unknown, never sent to the database.
    expect(refusal(await contact({ phone: '+33612345678' }, '-'.repeat(36)))).toMatchObject({
      fields: { documentId: 'unknown' },
    })
    const visibility = async (documentId: string) =>
      (await kit.db.select().from(t.document).where(eq(t.document.id, documentId)))[0]?.visibility
    expect(await visibility(theirs)).toBe('staff_only')
    // Named as her proof without being the save's piece: she would confirm what she cannot open.
    const proof = { type: 'energy_bill', date: '2026-11-05', documentId: piece.id }
    expect(refusal(await contact({ proof }))).toMatchObject({
      fields: { 'proof.documentId': 'unknown_document' },
    })
    expect(await visibility(piece.id)).toBe('staff_only')
    // Another held piece named by the save does not open this one.
    const second = value(await register(middle, held))
    expect(refusal(await contact({ proof }, second.id))).toMatchObject({
      fields: { 'proof.documentId': 'unknown_document' },
    })
    expect([await visibility(piece.id), await visibility(second.id)]).toEqual([
      'staff_only',
      'staff_only',
    ])
    // Named twice by her own save, or her adviser's: the held piece is the staff's to publish.
    const [before] = await kit.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, file?.id as string))
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due' })
      .where(eq(t.investorFile.id, file?.id as string))
    for (const w of [await kit.client(), await kit.as(PEOPLE.adviser, 'partner')]) {
      expect(
        refusal(
          await saveBlock(kit.db, w, file?.id as string, {
            kind: 'contact',
            data: { proof },
            documentId: piece.id,
          }),
        ),
      ).toMatchObject({ fields: { 'proof.documentId': 'unknown_document' } })
    }
    await kit.db
      .update(t.investorFile)
      .set({ status: before?.status ?? 'approved' })
      .where(eq(t.investorFile.id, file?.id as string))
    expect(await visibility(piece.id)).toBe('staff_only')
    // Named by the save too: taken, and published.
    value(await contact({ proof }, piece.id))
    expect(await visibility(piece.id)).toBe('holder')
    // Published, then taken back: no save names it any more.
    value(await deleteDocument(kit.db, middle, piece.id, 'Pièce retirée après la saisie.'))
    expect(refusal(await contact({ phone: '+33612345678' }, piece.id))).toMatchObject({
      fields: { documentId: 'unknown' },
    })
  })

  it('publishes a card’s other face with the entry, when it came apart by the same channel (D3 v137)', async () => {
    const id = await advisedOrder()
    const middle = { ...(await kit.middle()), onBehalfOfHolderId: CLIENT_HOLDER }
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    // One upload, its row copied for the other pieces: the day's upload cap holds the file's
    // other tests.
    const front = value(
      await register(middle, {
        subscriptionId: id,
        source: 'email',
        category: 'correspondence',
        title: 'Recto de la carte',
        receivedAt: '2026-11-29',
      }),
    )
    const [row] = await kit.db.select().from(t.document).where(eq(t.document.id, front.id))
    const face = async (source: 'email' | 'post', title: string) => {
      const copy = { ...(row as typeof t.document.$inferInsert), id: crypto.randomUUID() }
      await kit.db.insert(t.document).values({ ...copy, source, title })
      return { id: copy.id as string }
    }
    const back = await face('email', 'Verso de la carte')
    const byPost = await face('post', 'Verso reçu par courrier')
    const stray = await face('email', 'Autre pièce')
    const identity = wholePersonBlocks(front.id).identity as Record<string, unknown>
    const save = (sides: { documentId: string; backDocumentId: string }, documentId: string) =>
      saveBlock(kit.db, { ...middle, source: 'email' }, file?.id as string, {
        kind: 'identity',
        data: {
          ...identity,
          idDocument: {
            ...(identity.idDocument as Record<string, unknown>),
            ...sides,
            source: 'email',
          },
        },
        receivedAt: '2026-11-29',
        reason: 'Carte d’identité reçue recto puis verso par e-mail.',
        documentId,
      })
    const visibility = async (documentId: string) =>
      (await kit.db.select().from(t.document).where(eq(t.document.id, documentId)))[0]?.visibility
    // A held piece the save does not receive, named as a face of no received piece: unknown.
    expect(
      refusal(await save({ documentId: stray.id, backDocumentId: back.id }, front.id)),
    ).toMatchObject({ fields: { 'idDocument.documentId': 'unknown_document' } })
    // The other face come by post, under a save by e-mail: refused, nothing published.
    expect(
      refusal(await save({ documentId: front.id, backDocumentId: byPost.id }, front.id)),
    ).toMatchObject({ status: 400, fields: { 'idDocument.backDocumentId': 'other_source' } })
    expect([await visibility(front.id), await visibility(byPost.id)]).toEqual([
      'staff_only',
      'staff_only',
    ])
    // Received as the back, the front is the other face: both published, each with its N10.
    value(await save({ documentId: front.id, backDocumentId: back.id }, back.id))
    const n10 = async (documentId: string) =>
      (
        await kit.db
          .select({ id: t.notification.id })
          .from(t.notification)
          .where(and(eq(t.notification.code, 'N10'), eq(t.notification.subjectId, documentId)))
      ).length
    const published = async (documentId: string) =>
      (
        await kit.db
          .select({ client: t.timelineEvent.visibleToClient })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.subjectId, documentId),
              eq(t.timelineEvent.action, 'document.added'),
              eq(t.timelineEvent.visibleToClient, 'yes'),
            ),
          )
      ).length
    expect([
      await visibility(front.id),
      await visibility(back.id),
      await visibility(stray.id),
      await n10(front.id),
      await n10(back.id),
      await published(front.id),
      await published(back.id),
    ]).toEqual(['holder', 'holder', 'staff_only', 1, 1, 1, 1])
    // A face published already, even a letter's, or the holder's own upload: carried as it is,
    // whatever the channel of the save, and told no more.
    value(await publishReceived(kit.db, middle, byPost.id, { reason: 'Verso reçu par courrier.' }))
    const told = await n10(byPost.id)
    value(await save({ documentId: front.id, backDocumentId: byPost.id }, front.id))
    const uploaded = await face('email', 'Verso déposé par la cliente')
    await kit.db
      .update(t.document)
      .set({ source: 'in_app', category: 'id_document', visibility: 'holder' })
      .where(eq(t.document.id, uploaded.id))
    value(await save({ documentId: front.id, backDocumentId: uploaded.id }, front.id))
    expect([await visibility(byPost.id), (await n10(byPost.id)) - told]).toEqual(['holder', 0])
    // The holder naming a held piece as her card's other face: unknown, and it stays staff's
    // (only a staff save carries one; she is never asked about a piece she cannot open).
    const held = await face('email', 'Pièce retenue')
    const fileId = file?.id as string
    const [before] = await kit.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due' })
      .where(eq(t.investorFile.id, fileId))
    try {
      expect(
        refusal(
          await saveBlock(kit.db, await kit.client(), fileId, {
            kind: 'identity',
            data: {
              ...identity,
              idDocument: {
                ...(identity.idDocument as Record<string, unknown>),
                documentId: uploaded.id,
                backDocumentId: held.id,
                source: 'client_upload',
              },
            },
            documentId: uploaded.id,
          }),
        ),
      ).toMatchObject({ fields: { 'idDocument.backDocumentId': 'unknown_document' } })
      expect(await visibility(held.id)).toBe('staff_only')
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ status: before?.status ?? 'approved' })
        .where(eq(t.investorFile.id, fileId))
    }
  })

  it('answers no request with a held piece, and an order names it nowhere (#160 review)', async () => {
    const signed = await kit.advisedToSigned({
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_500_000,
    })
    value(
      await act(kit.db, await kit.middle(), signed.id, 'request_info', {
        subject: 'Précision',
        addressee: 'adviser',
      }),
    )
    const [request] = await kit.db
      .select()
      .from(t.request)
      .where(eq(t.request.subscriptionId, signed.id))
    const middle = { ...(await kit.middle()), onBehalfOfHolderId: CLIENT_HOLDER }
    const piece = value(
      await register(middle, {
        subscriptionId: signed.id,
        source: 'post',
        category: 'correspondence',
      }),
    )
    expect(
      refusal(
        await answerRequest(kit.db, await kit.adviser(), request?.id as string, {
          body: 'Voici le courrier',
          documentIds: [piece.id],
        }),
      ),
    ).toMatchObject({ fields: { documentIds: 'unknown' } })
    const [sub] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, signed.id))
    const named = async () =>
      personalDocument(kit.db as unknown as Tx, sub as Subscription, piece.id)
    expect(await named()).toBe(null)
    // Published by its entry, it is hers: it answers and an order names it.
    await kit.db
      .update(t.document)
      .set({ visibility: 'holder', publishedAt: new Date() })
      .where(eq(t.document.id, piece.id))
    expect(await named()).toBe(piece.id)
  })

  it('takes a held piece back only with a reason, and then publishes it no more', async () => {
    const id = await advisedOrder()
    const middle = { ...(await kit.middle()), onBehalfOfHolderId: CLIENT_HOLDER }
    const piece = value(
      await register(middle, { subscriptionId: id, source: 'post', category: 'correspondence' }),
    )
    expect(refusal(await deleteDocument(kit.db, middle, piece.id, ' '))).toMatchObject({
      fields: { reason: 'required' },
    })
    // Taken back, no save publishes it any more.
    value(await deleteDocument(kit.db, middle, piece.id, 'Déposée sur le mauvais dossier.'))
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    expect(
      refusal(
        await saveBlock(kit.db, { ...middle, source: 'post' }, file?.id as string, {
          kind: 'contact',
          data: { phone: '+33612345678' },
          receivedAt: '2026-11-29',
          reason: 'Nouveau numéro donné par courrier.',
          documentId: piece.id,
        }),
      ),
    ).toMatchObject({ fields: { documentId: 'unknown' } })
  })

  it('publishes at once « Une pièce reçue, sans champ », whose filing is the entry', async () => {
    const id = await advisedOrder()
    const middle = { ...(await kit.middle()), onBehalfOfHolderId: CLIENT_HOLDER }
    const piece = value(
      await register(middle, {
        subscriptionId: id,
        source: 'post',
        category: 'correspondence',
        reason: 'Courrier sans champ du dossier.',
      }),
    )
    expect(piece.visibility).toBe('holder')
    const sent = await kit.db
      .select({ id: t.notification.id })
      .from(t.notification)
      .where(and(eq(t.notification.code, 'N10'), eq(t.notification.subjectId, piece.id)))
    expect(sent.length > 0).toBe(true)
  })
})

it('checks a held piece’s day as a published piece’s (#409)', async () => {
  const id = await advisedOrder()
  // Another day than the file's other tests, whose pieces spent today's upload cap.
  const middle = {
    ...(await kit.middle()),
    onBehalfOfHolderId: CLIENT_HOLDER,
    now: new Date(Date.now() + 3 * 86_400_000),
  }
  // Its day is checked as a published piece's: its publication copies it to the line (#409).
  for (const receivedAt of ['2026-13-45', '2026-02-30'])
    expect(
      refusal(
        await register(middle, {
          subscriptionId: id,
          source: 'email',
          category: 'correspondence',
          title: 'E-mail de la cliente',
          receivedAt,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { receivedAt: 'invalid' } })
})
