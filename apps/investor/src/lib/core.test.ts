// INV-42 rule 1: what she types goes to `core` in a POST body, never in the address of the call
// (security ADR, point 8), and any refusal leaves the field free.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { path: string; options: Record<string, unknown> }[] = []
let status = 200
vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't', ip: '127.0.0.1' }),
  callCore: async (path: string, options: Record<string, unknown>) => {
    calls.push({ path, options })
    return new Response(JSON.stringify({ status: 'found', addresses: [{ label: 'x' }] }), {
      status,
    })
  },
}))

const { api, groupedEntities, ownHolderOf, starterOf } = await import('./core')

beforeEach(() => {
  calls.length = 0
  status = 200
})

describe('the address search', () => {
  it('posts what she typed in the body, with no query', async () => {
    const body = await api.addresses('12 rue de Quimper')
    expect(calls).toHaveLength(1)
    expect(calls[0]?.path).toBe('investor/addresses')
    expect(calls[0]?.options.method).toBe('POST')
    expect(calls[0]?.options.body).toEqual({ q: '12 rue de Quimper' })
    expect(calls[0]?.options.query === undefined).toBe(true)
    expect(calls[0]?.path.includes('Quimper')).toBe(false)
    expect(body?.addresses?.length).toBe(1)
  })

  it('reads a refusal or a failure as no address', async () => {
    for (status of [400, 404, 500]) expect(await api.addresses('rue')).toBeNull()
  })
})

describe('who a request reaches (INV-105, D1 v281 #803 point 9)', () => {
  it('reads core’s channel route, and a refusal as no answer', async () => {
    await api.contactChannel()
    expect(calls.map((c) => c.path)).toEqual(['investor/contact-requests/channel'])
    status = 404
    expect(await api.contactChannel()).toBeNull()
  })
})

describe('how « Souscrire » starts (the owner, 7 December 2026)', () => {
  const g = (scope: 'client_group' | 'holder', role: string, targetId = 'x') => ({
    scope,
    role,
    targetId,
  })
  it('an LP member who may prepare starts for the group, before any entity he reads', () => {
    expect(starterOf([g('holder', 'viewer', 'h'), g('client_group', 'preparer', 'grp')])).toEqual({
      kind: 'institutional',
      groupId: 'grp',
    })
    expect(
      starterOf([g('client_group', 'team_admin'), g('client_group', 'signatory', 'grp')]),
    ).toEqual({ kind: 'institutional', groupId: 'grp' })
  })
  it('an administrator alone, or a reader, starts nothing: the page says why', () => {
    expect(starterOf([g('client_group', 'team_admin')])).toEqual({ kind: 'none' })
    expect(starterOf([g('holder', 'viewer')])).toEqual({ kind: 'none' })
    expect(starterOf([])).toEqual({ kind: 'none' })
  })
  it('a member of one entity of a group, with no grant on the group, starts nothing', () => {
    expect(starterOf([g('holder', 'signatory', 'h')], 'legal_entity')).toEqual({ kind: 'none' })
  })
  it('a retail investor starts for her holder', () => {
    expect(starterOf([g('holder', 'signatory', 'h')])).toEqual({ kind: 'retail', holderId: 'h' })
  })
})

describe('ownHolderOf', () => {
  const g = (scope: 'holder' | 'client_group', role: string, targetId = 'x') => ({
    scope,
    role,
    targetId,
  })
  it('a retail investor, or a member of one entity alone, has the holder of its grant', () => {
    expect(ownHolderOf([g('holder', 'signatory', 'h')])?.targetId).toBe('h')
    expect(ownHolderOf([g('holder', 'viewer', 'h')])?.role).toBe('viewer')
  })
  it('an LP team member who also signs for one of its entities has none: its pages are the group’s', () => {
    const grants = [g('client_group', 'team_admin', 'grp'), g('holder', 'signatory', 'h')]
    expect(ownHolderOf(grants, ['h', 'other'])).toBeNull()
    expect(ownHolderOf([...grants].reverse(), ['h'])).toBeNull()
    expect(ownHolderOf([])).toBeNull()
  })
  it('excludes only the entities of a group that holds several: one entity reads as the group', () => {
    const e = (holderId: string) => ({ holderId })
    expect(groupedEntities([{ entities: [e('sc'), e('corbelie')] }])).toEqual(['sc', 'corbelie'])
    // Delphine Arnaud-Sarrazin's Ormelune, her group's only entity, stays her holder.
    expect(groupedEntities([{ entities: [e('ormelune')] }, null])).toEqual([])
    const grants = [g('client_group', 'team_admin', 'grp'), g('holder', 'signatory', 'ormelune')]
    expect(ownHolderOf(grants, groupedEntities([{ entities: [e('ormelune')] }]))?.targetId).toBe(
      'ormelune',
    )
  })
  it('a holder outside the group stays its own', () => {
    const grants = [g('client_group', 'team_admin', 'grp'), g('holder', 'signatory', 'h')]
    expect(ownHolderOf(grants, ['other'])?.targetId).toBe('h')
    expect(
      ownHolderOf([g('holder', 'signatory', 'e'), g('holder', 'signatory', 'h')], ['e'])?.targetId,
    ).toBe('h')
  })
})
