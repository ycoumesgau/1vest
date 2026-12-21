import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE } from '../test-kit'
import {
  REFUSAL_TEXTS_DEFAULT,
  REFUSAL_TEXTS_PARAMETER,
  SHAREABLE_REASONS_DEFAULT,
  SHAREABLE_REASONS_PARAMETER,
} from './refusal-texts'
import { type RefusalTexts, refusalTextsFor } from './refusal-texts-read'

// BO-94 « Conformité » (#574): the texts of a refusal, read by the back office in the language of
// whoever reads the refusal: a piece's to who provided it, a file's to the holder's team.
let kit: Kit
let fileId: string
let itemId: string

beforeAll(async () => {
  kit = await openKit()
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  fileId = file?.id as string
  // An item of the client's current file, nothing uploaded on it: its refusal goes to the
  // holder's first preparer or signatory, the client (the seed holds no item).
  const [item] = await kit.db
    .insert(t.requirement)
    .values({ investorFileId: fileId, kind: 'identity' })
    .returning({ id: t.requirement.id })
  itemId = item?.id as string
}, 180_000)
afterAll(async () => {
  if (itemId) await kit.db.delete(t.requirement).where(eq(t.requirement.id, itemId))
  await kit?.close()
})

const read = async (query: { requirement?: string; file?: string }, who = PEOPLE.middle) => {
  const audience =
    who === PEOPLE.client ? 'investor' : who === PEOPLE.adviser ? 'partner' : 'backoffice'
  return refusalTextsFor(kit.db, (await kit.as(who, audience)).rights, query)
}
const value = (o: Awaited<ReturnType<typeof read>>) => (o.ok ? o.value : o.status) as RefusalTexts
const locale = (l: 'fr' | 'en') =>
  kit.db.update(t.appUser).set({ locale: l }).where(eq(t.appUser.id, PEOPLE.client))

describe('the texts of a refusal', () => {
  it('reads a file’s shared reasons and a piece’s texts in the client’s language', async () => {
    expect(fileId && itemId).toBeTruthy()
    const fr = value(await read({ file: fileId }))
    expect(fr.locale).toBe('fr')
    expect(fr.shareable).toEqual(
      SHAREABLE_REASONS_DEFAULT.map((r) => ({ label: r.label, text: r.fr })),
    )
    await locale('en')
    try {
      const en = value(await read({ file: fileId }))
      expect([en.locale, en.shareable[0]?.text]).toEqual(['en', SHAREABLE_REASONS_DEFAULT[0]?.en])
      const piece = value(await read({ requirement: itemId }, PEOPLE.compliance))
      expect([piece.locale, piece.pieces.illegible]).toEqual([
        'en',
        REFUSAL_TEXTS_DEFAULT.illegible.en,
      ])
    } finally {
      await locale('fr')
    }
  })

  it('reads a piece’s texts in the language of who provided it: the adviser’s', async () => {
    const [doc] = await kit.db
      .insert(t.document)
      .values({
        class: 'personal',
        category: 'identity',
        title: 'Pièce déposée par le conseiller',
        storageKey: `test/refusal-texts-${crypto.randomUUID()}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        source: 'test',
        holderId: CLIENT_HOLDER,
        investorFileId: fileId,
        visibility: 'holder',
        uploadedBy: PEOPLE.adviser,
      })
      .returning({ id: t.document.id })
    const [item] = await kit.db
      .insert(t.requirement)
      .values({ investorFileId: fileId, kind: 'identity', documentId: doc?.id as string })
      .returning({ id: t.requirement.id })
    const adviser = (l: 'fr' | 'en') =>
      kit.db.update(t.appUser).set({ locale: l }).where(eq(t.appUser.id, PEOPLE.adviser))
    await adviser('en')
    try {
      const piece = value(await read({ requirement: item?.id as string }))
      expect([piece.locale, piece.pieces.illegible]).toEqual([
        'en',
        REFUSAL_TEXTS_DEFAULT.illegible.en,
      ])
    } finally {
      await adviser('fr')
      await kit.db.delete(t.requirement).where(eq(t.requirement.id, item?.id as string))
      await kit.db.delete(t.document).where(eq(t.document.id, doc?.id as string))
    }
  })

  it('reads what BO-94 holds, the default where its value is refused', async () => {
    const texts = { ...REFUSAL_TEXTS_DEFAULT, too_old: { fr: 'Trop vieux.', en: 'Too old.' } }
    const set = (key: string, v: unknown) =>
      kit.db
        .insert(t.parameter)
        .values({ key, value: v })
        .onConflictDoUpdate({ target: t.parameter.key, set: { value: v } })
    await set(REFUSAL_TEXTS_PARAMETER, texts)
    await set(SHAREABLE_REASONS_PARAMETER, [{ label: 'Seul', fr: '' }])
    try {
      const r = value(await read({ requirement: itemId }))
      expect(r.pieces.too_old).toBe('Trop vieux.')
      expect(r.shareable.length).toBe(SHAREABLE_REASONS_DEFAULT.length)
    } finally {
      await set(REFUSAL_TEXTS_PARAMETER, REFUSAL_TEXTS_DEFAULT)
      await set(SHAREABLE_REASONS_PARAMETER, SHAREABLE_REASONS_DEFAULT)
    }
  })

  it('is the back office’s only, a role reading the file, and asks one existing item or file', async () => {
    const status = async (o: ReturnType<typeof read>) => {
      const r = await o
      return r.ok ? 200 : r.status
    }
    expect(await status(read({ file: fileId }, PEOPLE.client))).toBe(404)
    expect(await status(read({ requirement: itemId }, PEOPLE.adviser))).toBe(404)
    // Staff who do not read a file (sales, the administrator) are answered as if it did not exist.
    for (const who of [PEOPLE.sales, PEOPLE.admin]) {
      expect(await status(read({ file: fileId }, who))).toBe(404)
      expect(await status(read({ requirement: itemId }, who))).toBe(404)
    }
    expect(await status(read({ file: fileId }, PEOPLE.compliance))).toBe(200)
    expect(await status(read({ file: crypto.randomUUID() }))).toBe(404)
    expect(await status(read({ requirement: crypto.randomUUID() }))).toBe(404)
    expect(await status(read({}))).toBe(400)
    expect(await status(read({ file: fileId, requirement: itemId }))).toBe(400)
    expect(await status(read({ file: 'not-an-id' }))).toBe(400)
  })
})
