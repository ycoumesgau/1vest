import { and, count, eq, isNull, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { lockRegister } from '../register/lock'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import {
  library,
  prepareLibraryUpload,
  publishLibraryDocument,
  readLibraryUpload,
  windowOf,
} from './library'
import { deleteDocument, downloadUrl, WITHDRAWAL_REASON_MAX } from './service'

/**
 * « Retirer le document » from BO-70 (D3 v202 `BO-70-retrait-etats`, #865): the middle office
 * withdraws a published document with a reason; it leaves the holders' spaces and the published
 * list, and stays under « État : Retirés », where the library's readers still open it.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')

/** A statement published for the client by the middle office, as BO-70 publishes one. */
async function published(title: string, publishedAt?: Date): Promise<string> {
  const middle = await kit.middle()
  const { key } = value(
    await prepareLibraryUpload(kit.db, middle, kit.storage, {
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  await kit.storage.write?.(key, PDF)
  const none = null
  value(
    await readLibraryUpload(
      kit.db,
      middle,
      kit.storage,
      {
        library: async () => ({
          category: { value: 'statement' as const, page: 1, clear: true },
          title: none,
          fund: none,
          isin: none,
          holder: none,
          subscriptionReference: none,
          periodEnd: none,
          language: none,
          pageCount: 1,
        }),
      },
      { key },
    ),
  )
  const { document } = value(
    await publishLibraryDocument(kit.db, middle, kit.storage, {
      key,
      fileName: 'releve.pdf',
      category: 'statement',
      title,
      holderId: CLIENT_HOLDER,
      periodEnd: '2026-09-30',
      language: 'fr',
    }),
  )
  if (publishedAt) {
    await kit.db.update(t.document).set({ publishedAt }).where(eq(t.document.id, document.id))
  }
  return document.id
}

const lines = async (filters: Record<string, unknown>) =>
  value(await library(kit.db, (await kit.middle()).rights, filters, new Date())).lines

const WAITING = sql`SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted
  AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`

describe('« Retirer le document »', () => {
  it('is the middle office’s alone, with a reason of 300 characters at most', async () => {
    const id = await published('Avis à retirer, droits')
    for (const who of [PEOPLE.admin, PEOPLE.sales, PEOPLE.compliance]) {
      const w = await kit.as(who, 'backoffice')
      const answer = refusal(await deleteDocument(kit.db, w, id, 'Motif'))
      expect(answer === 'ok' ? `${who} ok` : answer.status).toBeOneOf([403, 404])
    }
    const middle = await kit.middle()
    expect(refusal(await deleteDocument(kit.db, middle, id, '  '))).toMatchObject({ status: 400 })
    expect(
      refusal(await deleteDocument(kit.db, middle, id, 'x'.repeat(WITHDRAWAL_REASON_MAX + 1))),
    ).toMatchObject({ status: 400, fields: { reason: 'too_long' } })
    // 300 exactly is taken.
    expect(
      refusal(await deleteDocument(kit.db, middle, id, 'x'.repeat(WITHDRAWAL_REASON_MAX))),
    ).toBe('ok')
  })

  it('withdraws once when two people withdraw at the same time', async () => {
    const id = await published('Avis retiré deux fois')
    const [a, b] = [await kit.middle(), await kit.middle()]
    // Both pass the right before either holds the register: the register is held meanwhile,
    // so that the guarded update alone decides.
    let both: Promise<Awaited<ReturnType<typeof deleteDocument>>[]> | null = null
    await kit.db.transaction(async (tx) => {
      await lockRegister(tx)
      both = Promise.all([
        deleteDocument(kit.db, a, id, 'Premier'),
        deleteDocument(kit.db, b, id, 'Second'),
      ])
      // Released only once both wait on the register, past their right.
      for (let i = 0; i < 300; i++) {
        const { rows } = await tx.execute<{ n: number }>(WAITING)
        if ((rows[0]?.n ?? 0) >= 2) break
        await new Promise((r) => setTimeout(r, 20))
      }
      const { rows } = await tx.execute<{ n: number }>(WAITING)
      expect(rows[0]?.n).toBe(2)
    })
    const answers = await (both as unknown as Promise<Awaited<ReturnType<typeof deleteDocument>>[]>)
    expect(answers.filter((x) => x.ok).length).toBe(1)
    expect(answers.map((x) => refusal(x)).filter((x) => x !== 'ok')).toMatchObject([
      { status: 404 },
    ])
    const [n] = await kit.db
      .select({ n: count() })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, 'document.deleted')))
    expect(n?.n).toBe(1)
  })

  it('takes the document out of the published list and the holder’s space, once', async () => {
    const id = await published('Avis à retirer')
    const client = await kit.client()
    expect(refusal(await downloadUrl(kit.db, client, kit.storage, id))).toBe('ok')
    const middle = await kit.middle()
    const reason = 'Montant de l’avis erroné : un avis corrigé suit.'
    expect(value(await deleteDocument(kit.db, middle, id, ` ${reason} `))).toEqual({ id })
    // A second withdrawal meanwhile finds nothing, and writes no second line.
    expect(refusal(await deleteDocument(kit.db, middle, id, 'Encore'))).toMatchObject({
      status: 404,
    })
    const [lines_] = await kit.db
      .select({ n: count() })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, 'document.deleted')))
    expect(lines_?.n).toBe(1)
    expect(refusal(await downloadUrl(kit.db, client, kit.storage, id))).toMatchObject({
      status: 404,
    })
    expect((await lines({})).some((l) => l.id === id)).toBe(false)
    const withdrawn = await lines({ state: 'withdrawn' })
    const line = withdrawn.find((l) => l.id === id)
    expect(line?.withdrawn?.reason).toBe(reason)
    const [me] = await kit.db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.middle))
    expect(line?.withdrawn?.by).toBe(me?.name)
    expect(withdrawn.every((l) => l.withdrawn !== null)).toBe(true)
    // « Tous » mixes both, the withdrawn marked.
    const all = await lines({ state: 'all' })
    expect(all.find((l) => l.id === id)?.withdrawn?.reason).toBe(reason)
    expect(all.some((l) => l.withdrawn === null)).toBe(true)
  })

  it('lets the library’s readers open a withdrawn document, and no one else', async () => {
    const id = await published('Avis retiré, ouvert')
    const middle = await kit.middle()
    value(await deleteDocument(kit.db, middle, id, 'Doublon'))
    const reads = async () =>
      (
        await kit.db
          .select({ n: count() })
          .from(t.timelineEvent)
          .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, 'staff.read')))
      )[0]?.n ?? 0
    const before = await reads()
    expect(refusal(await downloadUrl(kit.db, middle, kit.storage, id))).toBe('ok')
    // Each staff read of a withdrawn personal document leaves its line (auth-and-access ADR).
    expect(await reads()).toBe(before + 1)
    // The administrator reads the library (BO-70 state 7) without withdrawing.
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    expect(refusal(await downloadUrl(kit.db, admin, kit.storage, id))).toBe('ok')
    for (const w of [
      await kit.as(PEOPLE.sales, 'backoffice'),
      await kit.client(),
      await kit.adviser(),
    ]) {
      expect(refusal(await downloadUrl(kit.db, w, kit.storage, id))).toMatchObject({
        status: 404,
      })
    }
    // A withdrawn document out of the library (a category it does not list, one kept with the
    // staff) stays closed.
    for (const over of [{ category: 'meeting_pack' }, { visibility: 'staff_only' as const }]) {
      const other = await published(`Hors bibliothèque ${JSON.stringify(over)}`)
      await kit.db
        .update(t.document)
        .set({ ...over, deletedAt: new Date() })
        .where(eq(t.document.id, other))
      expect(refusal(await downloadUrl(kit.db, admin, kit.storage, other))).toMatchObject({
        status: 404,
      })
    }
    // A piece of the investor's file, filed under a library category (its category is free
    // text), stays with the file's rights once withdrawn: neither listed nor opened here.
    const piece = await published('Avis d’imposition du dossier')
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .innerJoin(t.document, eq(t.document.holderId, t.investorFile.holderId))
      .where(eq(t.document.id, piece))
      .limit(1)
    expect(file).toBeDefined()
    await kit.db
      .update(t.document)
      .set({ class: 'kyc', category: 'tax', investorFileId: file?.id, deletedAt: new Date() })
      .where(eq(t.document.id, piece))
    for (const w of [admin, middle]) {
      expect(refusal(await downloadUrl(kit.db, w, kit.storage, piece))).toMatchObject({
        status: 404,
      })
    }
    const all = value(await library(kit.db, admin.rights, { state: 'all' }, new Date())).lines
    expect(all.some((l) => l.id === piece)).toBe(false)
  })
})

describe('« Publié » and « État »', () => {
  it('reads the calendar years in Paris, and the withdrawal’s date under « Retirés »', async () => {
    const now = new Date('2026-12-07T12:00:00Z')
    expect(windowOf('year', now)).toEqual({ from: new Date('2025-12-31T23:00:00Z'), until: null })
    expect(windowOf('last_year', now)).toEqual({
      from: new Date('2024-12-31T23:00:00Z'),
      until: new Date('2025-12-31T23:00:00Z'),
    })
    expect(windowOf('3m', now)?.from).toEqual(new Date(now.getTime() - 91 * 86_400_000))
    expect(windowOf('5y', now)).toBeNull()
    // The year in Paris, as `library` reads it (1 January is at UTC+1).
    const thisYear = new Date(Date.now() + 3_600_000).getUTCFullYear()
    const old = await published('Attestation de l’an passé', new Date(Date.UTC(thisYear - 1, 5, 1)))
    expect((await lines({ published: 'last_year' })).some((l) => l.id === old)).toBe(true)
    expect((await lines({ published: 'year' })).some((l) => l.id === old)).toBe(false)
    // Withdrawn today: under « Retirés », « Cette année » finds it by its withdrawal.
    value(await deleteDocument(kit.db, await kit.middle(), old, 'Remplacée'))
    const withdrawn = await lines({ state: 'withdrawn', published: 'year' })
    expect(withdrawn.some((l) => l.id === old)).toBe(true)
    expect(
      (await lines({ state: 'withdrawn', published: 'last_year' })).some((l) => l.id === old),
    ).toBe(false)
    // The newest withdrawal first.
    const dates = (await lines({ state: 'withdrawn' })).map((l) => l.withdrawn?.at ?? '')
    expect([...dates].sort().reverse()).toEqual(dates)
  })
})
