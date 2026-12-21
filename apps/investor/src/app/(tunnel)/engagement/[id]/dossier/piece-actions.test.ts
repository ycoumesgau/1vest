import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EntityFile, EntityFileItem } from '@/lib/entity-file'

// `core` stood in for: what is written is recorded, and answers what the test set; the file is
// read as the test holds it.
const writes: { path: string; body: unknown }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 201, body: {} }
let held: EntityFile | null = null
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  at: (parts: TemplateStringsArray, ...ids: string[]) =>
    parts.reduce((path, part, i) => path + (i > 0 ? ids[i - 1] : '') + part, ''),
  write: async (path: string, body: unknown) => {
    writes.push({ path, body })
    return answer
  },
}))
vi.mock('@/lib/tunnel', () => ({ readEntityFile: async () => held }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const { fileItemPiece, prepareItemPiece, readItemAccounts } = await import('./piece-actions')

const CAN = { provide: false, replace: false, assign: false, waive: false, write: false }
const item = (over: Partial<EntityFileItem>): EntityFileItem =>
  ({
    id: 'r-1',
    kind: 'articles_of_association',
    on: 'file',
    section: 'identity',
    status: 'requested',
    can: { ...CAN, provide: true },
    ...over,
  }) as EntityFileItem
const fileOf = (items: EntityFileItem[]): EntityFile =>
  ({
    subscriptionId: 'sub-1',
    holderId: 'h-1',
    fileId: 'f-1',
    sections: [{ key: 'identity', items }],
  }) as unknown as EntityFile

beforeEach(() => {
  writes.length = 0
  answer = { status: 201, body: {} }
  held = fileOf([item({})])
})

describe('A piece deposited on its line, its place read again from the file', () => {
  it('signs the upload in the entity’s file, then files it on the item, as its kind', async () => {
    answer = { status: 201, body: { key: 'k', url: 'https://bucket/k' } }
    expect(
      await prepareItemPiece('sub-1', 'r-1', { mimeType: 'application/pdf', sizeBytes: 10 }),
    ).toEqual({ ok: true, key: 'k', url: 'https://bucket/k' })
    answer = { status: 201, body: { id: 'd-1' } }
    expect(
      await fileItemPiece('sub-1', 'r-1', {
        key: 'k',
        mimeType: 'application/pdf',
        name: ' statuts.pdf ',
      }),
    ).toEqual({ ok: true, id: 'd-1' })
    expect(writes).toEqual([
      {
        path: 'documents/uploads',
        body: {
          holderId: 'h-1',
          investorFileId: 'f-1',
          mimeType: 'application/pdf',
          sizeBytes: 10,
        },
      },
      {
        path: 'documents',
        body: {
          holderId: 'h-1',
          investorFileId: 'f-1',
          requirementId: 'r-1',
          key: 'k',
          category: 'articles_of_association',
          title: 'statuts.pdf',
          mimeType: 'application/pdf',
        },
      },
    ])
  })

  it('files an item of the order on the order, a refused one replaced as well', async () => {
    held = fileOf([item({ on: 'order', status: 'refused', can: { ...CAN, replace: true } })])
    answer = { status: 201, body: { id: 'd-1' } }
    await fileItemPiece('sub-1', 'r-1', { key: 'k', mimeType: 'image/png', name: 'a.png' })
    expect(writes[0]?.body).toMatchObject({ subscriptionId: 'sub-1', requirementId: 'r-1' })
    expect(writes[0]?.body).not.toHaveProperty('investorFileId')
  })

  it('takes nothing for a line the reader may neither provide nor replace, nor an unknown one', async () => {
    held = fileOf([item({ can: CAN })])
    const file = { mimeType: 'application/pdf', sizeBytes: 10 }
    expect(await prepareItemPiece('sub-1', 'r-1', file)).toEqual({ ok: false, refused: 'cut' })
    held = fileOf([item({})])
    expect(await prepareItemPiece('sub-1', 'r-other', file)).toEqual({ ok: false, refused: 'cut' })
    expect(await prepareItemPiece('sub/1', 'r-1', file)).toEqual({ ok: false, refused: 'cut' })
    expect(
      await fileItemPiece('sub-1', 'r-other', { key: 'k', mimeType: 'image/png', name: 'a' }),
    ).toEqual({ ok: false, refused: 'cut' })
    // An item of the file, with no file yet: nowhere to put it.
    held = { ...fileOf([item({})]), fileId: null } as unknown as EntityFile
    expect(await prepareItemPiece('sub-1', 'r-1', file)).toEqual({ ok: false, refused: 'cut' })
    expect(writes).toEqual([])
  })

  it('names core’s refusal of the bytes: type or content, size, else a send cut short', async () => {
    const piece = { key: 'k', mimeType: 'application/pdf', name: 'a.pdf' }
    answer = { status: 400, body: { fields: { file: 'content' } } }
    expect(await fileItemPiece('sub-1', 'r-1', piece)).toEqual({ ok: false, refused: 'type' })
    answer = { status: 400, body: { fields: { file: 'size' } } }
    expect(await fileItemPiece('sub-1', 'r-1', piece)).toEqual({ ok: false, refused: 'size' })
    answer = { status: 400, body: { fields: { sizeBytes: 'too_large' } } }
    expect(
      await prepareItemPiece('sub-1', 'r-1', { mimeType: 'application/pdf', sizeBytes: 9e9 }),
    ).toEqual({ ok: false, refused: 'size' })
    // The day's cap reached: said so, never « l'envoi s'est interrompu ».
    answer = { status: 429, body: { error: 'daily_cap' } }
    expect(await fileItemPiece('sub-1', 'r-1', piece)).toEqual({ ok: false, refused: 'cap' })
    expect(
      await prepareItemPiece('sub-1', 'r-1', { mimeType: 'application/pdf', sizeBytes: 10 }),
    ).toEqual({ ok: false, refused: 'cap' })
    answer = { status: 502, body: {} }
    expect(await fileItemPiece('sub-1', 'r-1', piece)).toEqual({ ok: false, refused: 'cut' })
  })
})

describe('The annual accounts read once filed on their line (v29 point 1)', () => {
  it('asks core to read the item, and says whether a reading came back', async () => {
    answer = { status: 200, body: {} }
    expect(await readItemAccounts('sub-1', 'r-1')).toEqual({ ok: true })
    answer = { status: 409, body: {} }
    expect(await readItemAccounts('sub-1', 'r-1')).toEqual({ ok: false })
    expect(writes).toEqual([
      { path: 'subscriptions/sub-1/entity-file/accounts-reading', body: { requirementId: 'r-1' } },
      { path: 'subscriptions/sub-1/entity-file/accounts-reading', body: { requirementId: 'r-1' } },
    ])
  })

  it('writes nothing for an id that is not one', async () => {
    expect(await readItemAccounts('sub/1', 'r-1')).toEqual({ ok: false })
    expect(await readItemAccounts('sub-1', 'r 1')).toEqual({ ok: false })
    expect(writes).toEqual([])
  })
})
