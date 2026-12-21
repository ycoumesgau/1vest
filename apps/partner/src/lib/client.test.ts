// A client's record (PAR-21, D2 v133): her own subscriptions stand apart from the firm's, so
// that neither « Ce qui est attendu » nor the tab's dot counts them.
import { describe, expect, it, vi } from 'vitest'

vi.mock('./core', () => ({
  partner: {
    holder: async (id: string) => ({ id, file: null }),
    file: async () => null,
    subscriptions: async () => [
      { id: 'firm', channel: 'advised', status: 'info_requested' },
      { id: 'own', channel: 'direct', status: 'under_review' },
    ],
  },
}))

const { clientRecord } = await import('./client')

describe('clientRecord', () => {
  it('keeps her direct orders out of the firm’s', async () => {
    const record = await clientRecord('h-albane')
    expect(record?.subscriptions.map((s) => s.id)).toEqual(['firm'])
    expect(record?.direct.map((s) => s.id)).toEqual(['own'])
  })
})
