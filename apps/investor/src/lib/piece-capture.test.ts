// INV-56 and MOB-06: the request's piece from the phone is a « proof » filed on its requirement,
// and only a requirement of a file gets a capture link (one of an order has no file).

import { describe, expect, it, vi } from 'vitest'

const places: unknown[] = []
vi.mock('@/components/file/capture-actions', () => ({
  openCaptureLink: async (place: unknown) => {
    places.push(place)
    return { ok: false }
  },
  captureLinkState: async () => null,
}))
const { requestCapture } = await import('./piece-capture')

const x = { say: (key: string) => key } as unknown as Parameters<typeof requestCapture>[0]
const requirement = { id: 'req-1', investorFileId: 'file-1' }

describe('requestCapture (INV-56)', () => {
  it('binds the link to the requirement of the file, as a proof', async () => {
    const capture = requestCapture(x, { canUpload: true, holderId: 'h1', requirement })
    await capture?.open()
    expect(places).toEqual([
      { holderId: 'h1', fileId: 'file-1', category: 'proof', requirementId: 'req-1' },
    ])
  })

  it('gives none for an order’s requirement, without a holder, or when nothing can be sent', () => {
    const none = (at: Partial<Parameters<typeof requestCapture>[1]>) =>
      requestCapture(x, { canUpload: true, holderId: 'h1', requirement, ...at })
    expect(none({ requirement: { id: 'req-2', investorFileId: null } })).toBeUndefined()
    expect(none({ holderId: null })).toBeUndefined()
    expect(none({ canUpload: false })).toBeUndefined()
    expect(none({}) === undefined).toBe(false)
  })
})
