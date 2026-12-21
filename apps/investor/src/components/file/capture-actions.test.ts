// MOB-06 at the desk: the capture link is asked only for a piece of the file (or a request's
// proof on its requirement), its address only of `core`'s shape; its state, only a known one.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const writes: { path: string; body: unknown }[] = []
const reads: string[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 201, body: {} }
let state: { status: number; body: unknown } = { status: 200, body: {} }
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  write: async (path: string, body: unknown) => {
    writes.push({ path, body })
    return answer
  },
}))
vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't', ip: null, userAgent: null }),
  callCore: async (path: string) => {
    reads.push(path)
    return new Response(JSON.stringify(state.body), { status: state.status })
  },
}))

const { openCaptureLink, captureLinkState } = await import('./capture-actions')
const FILE = '6f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0'
const REQ = '1a2b3c4d-4b5a-4968-8776-a5b4c3d2e1f0'
const PATH = `/capture/${'d'.repeat(43)}`
const place = { holderId: 'h1', fileId: FILE, category: 'identity_document' }

beforeEach(() => {
  writes.length = 0
  reads.length = 0
  answer = { status: 201, body: { id: FILE, path: PATH } }
  state = { status: 200, body: {} }
})

describe('the desk’s capture link (MOB-06)', () => {
  it('asks no link for a piece out of shape, nor a proof without its requirement', async () => {
    expect(await openCaptureLink({ ...place, fileId: '../x' })).toEqual({ ok: false })
    expect(await openCaptureLink({ ...place, category: 'tax_notice' })).toEqual({ ok: false })
    expect(await openCaptureLink({ ...place, category: 'proof' })).toEqual({ ok: false })
    expect(await openCaptureLink({ ...place, requirementId: 'a/b' })).toEqual({ ok: false })
    expect(writes).toEqual([])
    expect(await openCaptureLink({ ...place, category: 'proof', requirementId: REQ })).toEqual({
      ok: true,
      id: FILE,
      path: PATH,
    })
    expect(writes).toEqual([
      { path: `files/${FILE}/capture-links`, body: { category: 'proof', requirementId: REQ } },
    ])
  })

  it('takes only core’s 201 with a capture address of its shape', async () => {
    expect(await openCaptureLink(place)).toEqual({ ok: true, id: FILE, path: PATH })
    answer = { status: 201, body: { id: FILE, path: 'https://elsewhere.example/capture/x' } }
    expect(await openCaptureLink(place)).toEqual({ ok: false })
    answer = { status: 200, body: { id: FILE, path: PATH } }
    expect(await openCaptureLink(place)).toEqual({ ok: false })
  })

  it('reads a link’s state by its id only, a known state only, its photos’ ids only', async () => {
    expect(await captureLinkState('../files')).toBe(null)
    expect(reads).toEqual([])
    state = {
      status: 200,
      body: { state: 'received', documentId: FILE, documentIds: [FILE, 'x', 3, REQ] },
    }
    expect(await captureLinkState(FILE)).toEqual({
      state: 'received',
      documentId: FILE,
      documentIds: [FILE, REQ],
    })
    expect(reads).toEqual([`investor/capture-links/${FILE}`])
    state = { status: 200, body: { state: 'lost' } }
    expect(await captureLinkState(FILE)).toBe(null)
    state = { status: 404, body: { state: 'waiting' } }
    expect(await captureLinkState(FILE)).toBe(null)
  })
})
