import { beforeEach, describe, expect, it, vi } from 'vitest'

// BO-42 blocks 1 and 2's panels (D3 v210): what each sends `core`, and where a refusal returns.
const core = vi.hoisted(() => ({ write: vi.fn() }))
vi.mock('../../../../../lib/core', () => core)
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))

const { ownershipAction } = await import('./actions')
const { addProblem, addReady } = await import('./ownership-add')

const form = (values: Record<string, string>) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(values)) data.set(k, v)
  return data
}
const sent = () => core.write.mock.calls[0]?.[1] as Record<string, unknown>

beforeEach(() => core.write.mockReset())

describe('the gestures of blocks 1 and 2', () => {
  it('adds a new person’s link with the fields of « Nouvelle personne » only', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    await expect(
      ownershipAction(
        form({
          file: 'f1',
          action: 'add_link',
          who: 'person',
          from: 'stale',
          firstNames: 'Inès',
          lastName: 'Corvalle',
          to: 'sas',
          type: 'owns_capital',
          percent: '12,5',
          back: '/conformite/entites/f1?lien=ajouter',
        }),
      ),
    ).rejects.toThrow('redirect /conformite/entites/f1?fait=file.add_link')
    expect(core.write.mock.calls[0]?.[0]).toBe('files/f1/actions/add_link')
    expect(sent()).toEqual({
      to: 'sas',
      type: 'owns_capital',
      percentBp: 1250,
      newPerson: { firstNames: 'Inès', lastName: 'Corvalle' },
    })
  })

  it('adds a node of the graph’s link with no new party, and a new entity’s with no person', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    await expect(
      ownershipAction(
        form({
          file: 'f1',
          action: 'add_link',
          who: 'graph',
          from: 'h',
          to: 'sas',
          type: 'controls',
        }),
      ),
    ).rejects.toThrow('fait=file.add_link')
    expect(sent()).toEqual({ from: 'h', to: 'sas', type: 'controls' })
    core.write.mockClear()
    await expect(
      ownershipAction(
        form({
          file: 'f1',
          action: 'add_link',
          who: 'entity',
          legalName: 'Valdorne Holding SARL',
          country: 'LU',
          to: 'sas',
          type: 'owns_capital',
          percent: '30',
        }),
      ),
    ).rejects.toThrow('fait=file.add_link')
    expect(sent()).toEqual({
      to: 'sas',
      type: 'owns_capital',
      percentBp: 3000,
      newOrganisation: { legalName: 'Valdorne Holding SARL', country: 'LU' },
    })
  })

  it('sends « Nouvelle personne » of the other means as a new person, never as an id', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    await expect(
      ownershipAction(
        form({
          file: 'f1',
          action: 'add_other_means_control',
          personId: 'new',
          firstNames: 'Gaëtan',
          lastName: 'Ferlac',
          reason: 'Pacte d’associés',
        }),
      ),
    ).rejects.toThrow('fait=file.add_other_means_control')
    expect(sent()).toEqual({
      reason: 'Pacte d’associés',
      newPerson: { firstNames: 'Gaëtan', lastName: 'Ferlac' },
    })
  })

  it('accepts a declared link, then says so by the toast « Lien accepté. » (D3 v224)', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    await expect(
      ownershipAction(form({ file: 'f1', action: 'accept_link', linkId: 'l1' })),
    ).rejects.toThrow('redirect /conformite/entites/f1?accepte=l1')
    expect(core.write.mock.calls[0]?.[0]).toBe('files/f1/actions/accept_link')
    expect(sent()).toEqual({ linkId: 'l1' })
  })

  it('refuses a declared link with its reason, from « Refuser le lien »', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    await expect(
      ownershipAction(
        form({
          file: 'f1',
          action: 'refuse_link',
          linkId: 'l1',
          reason: 'Le pacte ne donne pas ces voix.',
          back: '/conformite/entites/f1?refuser-lien=l1',
        }),
      ),
    ).rejects.toThrow('redirect /conformite/entites/f1?fait=file.refuse_link')
    expect(core.write.mock.calls[0]?.[0]).toBe('files/f1/actions/refuse_link')
    expect(sent()).toEqual({ linkId: 'l1', reason: 'Le pacte ne donne pas ces voix.' })
  })

  it('returns a refusal to the panel it came from, open', async () => {
    core.write.mockResolvedValue({
      status: 400,
      body: { error: 'invalid', fields: { reason: 'required' } },
    })
    await expect(
      ownershipAction(
        form({
          file: 'f1',
          action: 'remove_link',
          linkId: 'l1',
          back: '/conformite/entites/f1?retirer=l1',
        }),
      ),
    ).rejects.toThrow('redirect /conformite/entites/f1?retirer=l1&erreur=invalid.reason.required')
  })

  it('sends `core` only the gestures of blocks 1 and 2, never a decision of the file', async () => {
    for (const action of ['approve', 'reject', 'retain_category', '']) {
      await expect(ownershipAction(form({ file: 'f1', action, reason: 'x' }))).rejects.toThrow(
        'redirect /conformite/entites/f1?erreur=invalid',
      )
    }
    expect(core.write).not.toHaveBeenCalled()
  })

  it('returns only to this file’s page, whatever address the form names', async () => {
    core.write.mockResolvedValue({ status: 400, body: { error: 'invalid' } })
    for (const back of [
      'https://example.test/x',
      '//example.test/conformite/entites/f1',
      '/conformite/entites/f10?retirer=l1',
    ]) {
      await expect(
        ownershipAction(form({ file: 'f1', action: 'remove_link', linkId: 'l1', back })),
      ).rejects.toThrow(/^redirect \/conformite\/entites\/f1\?erreur=invalid\.invalid$/)
    }
  })
})

describe('« Ajouter au graphe » waits for what `core` needs', () => {
  const base = {
    who: 'graph' as const,
    from: 'h',
    fromKind: 'person' as const,
    firstNames: '',
    lastName: '',
    legalName: '',
    to: 'sas',
    subject: 'sas',
    type: 'owns_capital' as const,
    percent: '20',
  }
  it('takes a share between 0 and 100 where the nature carries one', () => {
    expect(addReady(base)).toBe(true)
    expect(addReady({ ...base, percent: '' })).toBe(false)
    expect(addReady({ ...base, percent: '0' })).toBe(false)
    expect(addReady({ ...base, percent: '100,5' })).toBe(false)
    expect(addReady({ ...base, type: 'controls', percent: '' })).toBe(true)
  })
  it('takes a representative only as a person of the subscriber', () => {
    const rep = { ...base, type: 'legal_representative' as const, percent: '' }
    expect(addReady(rep)).toBe(true)
    expect(addReady({ ...rep, to: 'sc' })).toBe(false)
    expect(addReady({ ...rep, fromKind: 'organisation' })).toBe(false)
    expect(addReady({ ...rep, who: 'entity', legalName: 'Valdorne Holding SARL' })).toBe(false)
  })
  it('takes a new person with both names, a new entity with its name', () => {
    expect(addReady({ ...base, who: 'person', firstNames: 'Inès', lastName: '' })).toBe(false)
    expect(addReady({ ...base, who: 'person', firstNames: 'Inès', lastName: 'Corvalle' })).toBe(
      true,
    )
    expect(addReady({ ...base, who: 'entity', legalName: ' ' })).toBe(false)
  })
})

describe('what « Ajouter au graphe » says before `core` would refuse it', () => {
  const base = {
    who: 'graph' as const,
    from: 'sc',
    fromKind: 'organisation' as const,
    firstNames: '',
    lastName: '',
    legalName: '',
    to: 'sas',
    subject: 'sas',
    type: 'owns_capital' as const,
    percent: '20',
    links: [
      { from: 'sc', to: 'sas', type: 'owns_capital', fromEntity: true },
      { from: 'h', to: 'sc', type: 'usufruct', fromEntity: false },
    ],
    room: { sas: { owns_capital: 2000, owns_voting_rights: 10_000 } },
  }
  it('names a link already in the graph', () => {
    expect(addProblem(base)).toBe('exists')
    expect(addProblem({ ...base, type: 'owns_voting_rights' })).toBe(null)
  })
  it('names a loop: an entity held by what it would hold', () => {
    expect(addProblem({ ...base, from: 'sas', to: 'sc', room: {} })).toBe('cycle')
    expect(addProblem({ ...base, from: 'sas', to: 'sas', room: {} })).toBe('cycle')
    expect(addProblem({ ...base, from: 'other', to: 'sc', room: {} })).toBe(null)
  })
  it('names a share past what the entity may still take', () => {
    const fresh = { ...base, from: 'other' }
    expect(addProblem(fresh)).toBe(null)
    expect(addProblem({ ...fresh, percent: '20,01' })).toBe('over_total')
    expect(addReady({ ...fresh, fromKind: 'person', percent: '20,01' })).toBe(false)
  })
})

describe('the gestures of block 4 (D3 v216)', () => {
  it('accepts a power with the piece chosen, refuses with its reason, cancels a decision', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    await expect(
      ownershipAction(
        form({
          file: 'f1',
          action: 'accept_power',
          linkId: 'l1',
          documentId: 'd1',
          back: '/conformite/entites/f1?accepter-pouvoir=l1',
        }),
      ),
    ).rejects.toThrow('redirect /conformite/entites/f1?fait=file.accept_power')
    expect(core.write.mock.calls[0]?.[0]).toBe('files/f1/actions/accept_power')
    expect(sent()).toEqual({ linkId: 'l1', documentId: 'd1' })
    core.write.mockClear()
    await expect(
      ownershipAction(form({ file: 'f1', action: 'refuse_power', linkId: 'l1', reason: 'Non.' })),
    ).rejects.toThrow('redirect /conformite/entites/f1?fait=file.refuse_power')
    expect(sent()).toEqual({ linkId: 'l1', reason: 'Non.' })
    core.write.mockClear()
    await expect(
      ownershipAction(form({ file: 'f1', action: 'cancel_power_decision', linkId: 'l1' })),
    ).rejects.toThrow('redirect /conformite/entites/f1?fait=file.cancel_power_decision')
    expect(core.write.mock.calls[0]?.[0]).toBe('files/f1/actions/cancel_power_decision')
  })

  it('comes back to its panel with what `core` refused', async () => {
    core.write.mockResolvedValue({ status: 409, body: { error: 'gate', gate: 'no_document' } })
    await expect(
      ownershipAction(
        form({
          file: 'f1',
          action: 'accept_power',
          linkId: 'l1',
          back: '/conformite/entites/f1?accepter-pouvoir=l1',
        }),
      ),
    ).rejects.toThrow(
      'redirect /conformite/entites/f1?accepter-pouvoir=l1&erreur=conflict.gate.no_document',
    )
  })
})
