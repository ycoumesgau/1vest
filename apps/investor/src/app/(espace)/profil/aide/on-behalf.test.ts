import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` and the group's read stood in for, as each case sets them.
let group: string | null = null
let grants: { scope: string; targetId: string }[] = []
const holders = new Map<string, unknown>()
vi.mock('@/lib/group', () => ({
  groupId: async () => group,
  readGroup: async (id: string) => ({
    group: { id, name: 'Groupe Montclar' },
    entities: [{ holderId: 'h-sc', name: 'SC Montclar Patrimoine' }],
    contact: null,
  }),
}))
vi.mock('@/lib/core', () => ({
  api: {
    me: async () => ({ grants }),
    holder: async (id: string) => holders.get(id) ?? null,
  },
}))

const { onBehalfOf } = await import('./on-behalf')

beforeEach(() => {
  group = null
  grants = []
  holders.clear()
})

describe('« Au nom de » (v239 `AideContactInstit`)', () => {
  it('lists the group, then its entities, for a member of the group', async () => {
    group = 'g-montclar'
    grants = [{ scope: 'client_group', targetId: 'g-montclar' }]
    expect((await onBehalfOf()).options).toEqual([
      { id: 'g-montclar', name: 'Groupe Montclar', group: true },
      { id: 'h-sc', name: 'SC Montclar Patrimoine' },
    ])
  })

  it('lists the legal entity a reader of one entity holds, as core sends it', async () => {
    grants = [{ scope: 'holder', targetId: 'h-sc' }]
    holders.set('h-sc', {
      type: 'legal_entity',
      organisation: { legalName: 'SC Montclar Patrimoine' },
    })
    expect((await onBehalfOf()).options).toEqual([{ id: 'h-sc', name: 'SC Montclar Patrimoine' }])
  })

  it('lists nothing for a retail investor, her own holder a person', async () => {
    grants = [{ scope: 'holder', targetId: 'h-camille' }]
    holders.set('h-camille', { type: 'person', organisation: null })
    expect((await onBehalfOf()).options).toEqual([])
  })
})
