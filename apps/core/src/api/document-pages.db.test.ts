import { eq } from 'drizzle-orm'
import { PDFDocument } from 'pdf-lib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { memoryStorage } from '../domain/documents/storage'
import { CLIENT_HOLDER } from '../domain/test-kit'
import { useStorage } from './domain'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * BO-21, « Une pièce reçue, sans champ »: a piece the back office files by
 * `POST /v1/backoffice/documents` keeps how many pages it has, and its answer says it.
 */
const storage = memoryStorage()
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
let kit: RouteKit
let middle: string
let client: string

beforeAll(async () => {
  kit = await openRoutes()
  useStorage(storage)
  middle = await kit.signIn('bo-middle', 'backoffice')
  client = await kit.signIn('client1', 'investor')
}, 240_000)
afterAll(async () => {
  useStorage(undefined)
  await kit?.close()
})

const pdf = async (pages: number) => {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i++) doc.addPage()
  return Buffer.from(await doc.save())
}

const file = async (
  bytes: Buffer,
  mimeType: string,
  as: 'backoffice' | 'investor' = 'backoffice',
) => {
  const token = as === 'backoffice' ? middle : client
  const prepared = await kit.call(
    'POST',
    '[audience]/documents/uploads',
    { audience: as },
    { token, body: { holderId: CLIENT_HOLDER, mimeType, sizeBytes: bytes.length } },
  )
  expect(prepared.status).toBe(201)
  const key = prepared.body.key as string
  await storage.write(key, bytes)
  return kit.call(
    'POST',
    '[audience]/documents',
    { audience: as },
    {
      token,
      body:
        as === 'backoffice'
          ? {
              holderId: CLIENT_HOLDER,
              key,
              category: 'correspondence',
              title: 'Courrier de la cliente',
              mimeType,
              source: 'post',
              receivedAt: new Date().toISOString().slice(0, 10),
            }
          : { holderId: CLIENT_HOLDER, key, category: 'tax', title: 'Avis', mimeType },
    },
  )
}

describe('a piece filed by the back office', () => {
  it('keeps its pages: a PDF’s count, 1 for an image, none for a PDF that cannot be read', async () => {
    const three = await file(await pdf(3), 'application/pdf')
    const image = await file(PNG, 'image/png')
    const damaged = await file(Buffer.from('%PDF-1.7\n% demonstration\n'), 'application/pdf')
    expect([three.status, image.status, damaged.status]).toEqual([201, 201, 201])
    expect([three.body.pageCount, image.body.pageCount, damaged.body.pageCount]).toEqual([
      3,
      1,
      null,
    ])
    expect(typeof three.body.id).toBe('string')
    // Kept on the document, as every read of it serves it (`shownDocument`).
    const [row] = await kit.db
      .select({ pageCount: t.document.pageCount })
      .from(t.document)
      .where(eq(t.document.id, three.body.id as string))
    expect(row?.pageCount).toBe(3)
  })

  it('keeps them for a piece she files herself as well', async () => {
    const hers = await file(await pdf(2), 'application/pdf', 'investor')
    expect([hers.status, hers.body.pageCount]).toEqual([201, 2])
  })
})
