// #185: what the portal's server sends core for a document the browser put at its signed URL.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({ upload: vi.fn(), addDocument: vi.fn() }))
vi.mock('./core', () => ({ partner: core }))

const { fileDocument } = await import('./documents')
const { prepareDocument, prepareFileDocument } = await import('./upload-actions')

beforeEach(() => vi.clearAllMocks())

describe('prepareDocument', () => {
  it('gives the URL and the key, or why core refused the file', async () => {
    core.upload.mockResolvedValueOnce({ status: 201, body: { key: 'k', url: 'https://b/k' } })
    expect(
      await prepareDocument(
        { holderId: 'h1', subscriptionId: 'o1' },
        { mimeType: 'application/pdf', sizeBytes: 9 },
      ),
    ).toEqual({ key: 'k', url: 'https://b/k' })
    expect(core.upload).toHaveBeenCalledWith({
      holderId: 'h1',
      subscriptionId: 'o1',
      mimeType: 'application/pdf',
      sizeBytes: 9,
    })
    core.upload.mockResolvedValueOnce({ status: 400, body: { fields: { sizeBytes: 'too_large' } } })
    const place = { holderId: 'h1', subscriptionId: 'o1' }
    const file = { mimeType: 'application/pdf', sizeBytes: 9 }
    expect(await prepareDocument(place, file)).toEqual({ error: 'too_large' })
    core.upload.mockResolvedValueOnce({ status: 503, body: {} })
    expect(await prepareDocument(place, file)).toEqual({ error: 'unavailable' })
    // #216: the day's uploads spent, said apart from a core that does not answer.
    core.upload.mockResolvedValueOnce({
      status: 429,
      body: { error: 'daily_cap', feature: 'uploads' },
    })
    expect(await prepareDocument(place, file)).toEqual({ error: 'daily_cap' })
    core.upload.mockResolvedValueOnce({ status: 429, body: {} })
    expect(await prepareDocument(place, file)).toEqual({ error: 'unavailable' })
  })
})

describe('prepareFileDocument', () => {
  it('says the day’s uploads are spent for a document of the client’s file too (PAR-24)', async () => {
    const place = { holderId: 'h1', investorFileId: 'f1' }
    const file = { mimeType: 'application/pdf', sizeBytes: 9 }
    core.upload.mockResolvedValueOnce({ status: 429, body: { error: 'daily_cap' } })
    expect(await prepareFileDocument(place, file)).toEqual({ error: 'daily_cap' })
    core.upload.mockResolvedValueOnce({ status: 201, body: { key: 'k', url: 'https://b/k' } })
    expect(await prepareFileDocument(place, file)).toEqual({ key: 'k', url: 'https://b/k' })
    expect(core.upload).toHaveBeenLastCalledWith({ ...place, ...file })
  })

  it('says a file no longer open to the adviser, and core’s other caps (#897)', async () => {
    const place = { holderId: 'h1', investorFileId: 'f1' }
    const file = { mimeType: 'application/pdf', sizeBytes: 9 }
    for (const [status, error] of [
      [403, 'closed'],
      [404, 'closed'],
      [409, 'closed'],
      [429, 'limit'],
      [500, 'unavailable'],
    ] as const) {
      core.upload.mockResolvedValueOnce({ status, body: {} })
      expect(await prepareFileDocument(place, file)).toEqual({ error })
    }
  })
})

describe('fileDocument', () => {
  it('files the key with its type and name on the order', async () => {
    core.addDocument.mockResolvedValueOnce({ status: 201, body: { id: 'd1' } })
    expect(
      await fileDocument(
        { key: 'holders/h1/k', mimeType: 'image/png', title: 'avis.png' },
        { holderId: 'h1', subscriptionId: 'o1', category: 'request_answer' },
      ),
    ).toEqual({ id: 'd1' })
    expect(core.addDocument).toHaveBeenCalledWith({
      holderId: 'h1',
      subscriptionId: 'o1',
      key: 'holders/h1/k',
      category: 'request_answer',
      title: 'avis.png',
      mimeType: 'image/png',
    })
    core.addDocument.mockResolvedValueOnce({ status: 400, body: {} })
    expect(
      await fileDocument(
        { key: 'k', mimeType: 'image/png', title: 't' },
        { holderId: 'h1', subscriptionId: 'o1', category: 'x' },
      ),
    ).toEqual({ error: 'content' })
  })
  it('passes the origin of a document received outside the app and the day it came (#183)', async () => {
    core.addDocument.mockResolvedValueOnce({ status: 201, body: { id: 'd2' } })
    await fileDocument(
      { key: 'holders/h1/k', mimeType: 'application/pdf', title: 'vente.pdf' },
      {
        holderId: 'h1',
        subscriptionId: 'o1',
        category: 'source_of_funds',
        source: 'email',
        receivedAt: '2026-11-26',
      },
    )
    expect(core.addDocument.mock.calls.at(-1)?.[0]).toMatchObject({
      source: 'email',
      receivedAt: '2026-11-26',
    })
  })
})
