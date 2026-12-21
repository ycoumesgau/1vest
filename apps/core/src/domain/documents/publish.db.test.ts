import { and, count, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { listDocuments } from '../reads'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import type { Writer } from '../write'
import { prepareUpload, publishReceived, type RegisterInput, registerUpload } from './service'

/**
 * D3 v127, v136 BO-21-saisir-piece « Une pièce reçue, sans champ »: a piece the back office filed
 * held is published by `POST documents/{id}/publish` `{ reason, receivedAt?, title? }`, with her
 * line and one N10, as an entry's save publishes it.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')

async function register(w: Writer, input: Partial<RegisterInput>) {
  const prepared = value(
    await prepareUpload(kit.db, w, kit.storage, {
      holderId: CLIENT_HOLDER,
      subscriptionId: null,
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  await kit.storage.write?.(prepared.key, PDF)
  return value(
    await registerUpload(kit.db, w, kit.storage, {
      holderId: CLIENT_HOLDER,
      key: prepared.key,
      category: 'correspondence',
      title: 'scan_0042.pdf',
      mimeType: 'application/pdf',
      source: 'post',
      receivedAt: '2026-11-20',
      ...input,
    }),
  )
}

const n10 = async (id: string) =>
  (
    await kit.db
      .select({ n: count() })
      .from(t.notification)
      .where(and(eq(t.notification.code, 'N10'), eq(t.notification.subjectId, id)))
  )[0]?.n ?? 0

describe('a held piece published by the back office', () => {
  it('publishes it with its reason, its day and its title, once', async () => {
    // As the route writes it: no holder named; the line is hers all the same.
    const middle = await kit.middle()
    const client = await kit.client()
    const piece = await register({ ...middle, onBehalfOfHolderId: CLIENT_HOLDER }, {})
    expect(piece.visibility).toBe('staff_only')
    // Refused, nothing published.
    const tries: [unknown, Record<string, unknown>][] = [
      [{}, { reason: 'required' }],
      [{ reason: '  ' }, { reason: 'required' }],
      [{ reason: 'x'.repeat(1001) }, { reason: 'too_long' }],
      [{ reason: 'Reçu par courrier.', receivedAt: '2026-13-01' }, { receivedAt: 'invalid' }],
      [{ reason: 'Reçu par courrier.', receivedAt: ['2026-11-20'] }, { receivedAt: 'invalid' }],
      [{ reason: 'Reçu par courrier.', receivedAt: '2999-01-01' }, { receivedAt: 'future' }],
      [{ reason: 'Reçu par courrier.', title: '   ' }, { title: 'required' }],
    ]
    for (const [input, fields] of tries) {
      expect(
        refusal(await publishReceived(kit.db, middle, piece.id, input as never)),
      ).toMatchObject({ status: 400, fields })
    }
    // Staff without the right to file for her: 403, as `POST documents`.
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    expect(
      refusal(await publishReceived(kit.db, sales, piece.id, { reason: 'Reçu.' })),
    ).toMatchObject({ status: 403 })
    // Only the back office, on a piece it holds.
    for (const w of [client, await kit.adviser()]) {
      expect(
        refusal(await publishReceived(kit.db, w, piece.id, { reason: 'Reçu.' })),
      ).toMatchObject({ status: 404 })
    }
    expect(
      refusal(
        await publishReceived(kit.db, middle, '00000000-0000-4000-8000-000000000000', {
          reason: 'Reçu.',
        }),
      ),
    ).toMatchObject({ status: 404 })
    const listed = async (w: Writer) =>
      value(await listDocuments(kit.db, w.rights, CLIENT_HOLDER)).find((d) => d.id === piece.id)
    expect([await listed(client), await n10(piece.id)]).toEqual([undefined, 0])
    value(
      await publishReceived(kit.db, middle, piece.id, {
        reason: ' Avis d’imposition reçu par courrier. ',
        receivedAt: '2026-11-25',
        title: ' Avis d’imposition 2026 ',
      }),
    )
    // Hers now, with its title, the day given, one notice.
    expect(await listed(client)).toMatchObject({
      title: 'Avis d’imposition 2026',
      receivedAt: '2026-11-25',
    })
    expect(await n10(piece.id)).toBe(1)
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, piece.id), eq(t.timelineEvent.action, 'document.added')),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    expect([
      line?.visibleToClient,
      line?.reason,
      line?.after?.published,
      line?.onBehalfOfHolderId,
      line?.after?.title,
    ]).toEqual(['yes', 'Avis d’imposition reçu par courrier.', true, CLIENT_HOLDER, undefined])
    // The upload's name it replaces is staff's: on a line of its own, not hers.
    const [retitled] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, piece.id),
          eq(t.timelineEvent.action, 'document.retitled'),
        ),
      )
    expect([retitled?.visibleToClient, retitled?.after]).toEqual([
      'no',
      { before: 'scan_0042.pdf', after: 'Avis d’imposition 2026' },
    ])
    // Once: published, it is refused, and nothing is sent again.
    expect(
      refusal(await publishReceived(kit.db, middle, piece.id, { reason: 'Encore.' })),
    ).toMatchObject({ status: 409, error: 'wrong_status' })
    expect(await n10(piece.id)).toBe(1)
  })

  it('keeps the filing’s day and title when none is given, and takes no deleted piece', async () => {
    const middle = { ...(await kit.middle()), onBehalfOfHolderId: CLIENT_HOLDER }
    const client = await kit.client()
    const piece = await register(middle, { source: 'email', title: 'E-mail de la cliente' })
    // 1,000 characters is the bound itself: taken whole.
    value(await publishReceived(kit.db, middle, piece.id, { reason: 'x'.repeat(1000) }))
    const mine = value(await listDocuments(kit.db, client.rights, CLIENT_HOLDER))
    expect(mine.find((d) => d.id === piece.id)).toMatchObject({
      title: 'E-mail de la cliente',
      receivedAt: '2026-11-20',
    })
    // A piece filed by mistake and taken back is no piece to publish.
    const gone = await register(middle, {})
    await kit.db.update(t.document).set({ deletedAt: new Date() }).where(eq(t.document.id, gone.id))
    expect(
      refusal(await publishReceived(kit.db, middle, gone.id, { reason: 'Reçu.' })),
    ).toMatchObject({ status: 404 })
    // Nor a piece of another category, or one of hers filed in the app.
    const hers = await register(client, { source: 'in_app', receivedAt: null })
    expect(
      refusal(await publishReceived(kit.db, middle, hers.id, { reason: 'Reçu.' })),
    ).toMatchObject({ status: 404 })
    const other = await register(middle, { category: 'source_of_funds' })
    expect(
      refusal(await publishReceived(kit.db, middle, other.id, { reason: 'Reçu.' })),
    ).toMatchObject({ status: 404 })
  })
})
