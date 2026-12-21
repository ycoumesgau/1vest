import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: what it answers for a draft, and what the back office asks it.
const portal = vi.hoisted(() => ({
  asked: [] as { path: string; method?: string }[],
  answer: { status: 200, body: {} as unknown },
}))
vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't' }),
  callCore: async (path: string, init: { method?: string }) => {
    portal.asked.push({ path, method: init.method })
    return new Response(JSON.stringify(portal.answer.body), { status: portal.answer.status })
  },
}))

const { decideDraft, draftFor, draftSource } = await import('./copilot')
const { sayer } = await import('./formats')

const FILE = '2a68340c-d179-48c2-92a7-19fdee3cf541'
const OTHER = '3b79451d-e28a-49d3-a3b8-2a0eef4d0652'
const ID = '11111111-2222-4333-8444-555555555555'
const draft = (over: Record<string, unknown> = {}) => ({
  id: ID,
  status: 'proposed',
  target: 'file',
  targetId: FILE,
  subject: { kind: 'piece', piece: 'proof_of_address' },
  addressee: 'investor',
  summary: 'Demander un justificatif de domicile.',
  message: 'Bonjour…',
  ...over,
})

beforeEach(() => {
  portal.asked.length = 0
  portal.answer = { status: 200, body: draft() }
})

describe('BO-24 opens only the caller’s draft about the record it shows (BO-46)', () => {
  it('gives the draft about this file, still to decide', async () => {
    const found = await draftFor(ID, 'file', FILE)
    expect(found !== null && found !== 'stale' && found.id === ID).toBe(true)
    expect(portal.asked).toEqual([{ path: `backoffice/assistant/proposals/${ID}`, method: 'GET' }])
  })
  it('gives nothing for a draft about another file or another kind of record', async () => {
    expect(await draftFor(ID, 'file', OTHER)).toBe(null)
    expect(await draftFor(ID, 'subscription', FILE)).toBe(null)
    portal.answer = { status: 200, body: draft({ status: 'accepted', targetId: OTHER }) }
    expect(await draftFor(ID, 'file', FILE)).toBe(null)
  })
  it('says `stale` for a draft about this file already taken up or dismissed (D3 v149, 7)', async () => {
    portal.answer = { status: 200, body: draft({ status: 'accepted' }) }
    expect(await draftFor(ID, 'file', FILE)).toBe('stale')
    portal.answer = { status: 200, body: draft({ status: 'rejected' }) }
    expect(await draftFor(ID, 'file', FILE)).toBe('stale')
  })
  it('gives nothing when `core` does not find it, and asks nothing for an id that is no id', async () => {
    portal.answer = { status: 404, body: { error: 'not_found' } }
    expect(await draftFor(ID, 'file', FILE)).toBe(null)
    portal.asked.length = 0
    expect(await draftFor('../../files', 'file', FILE)).toBe(null)
    expect(await draftFor(undefined, 'file', FILE)).toBe(null)
    expect(portal.asked).toEqual([])
  })
})

describe('the person’s choice goes to `core` as an action', () => {
  it('posts accept or dismiss on the draft, and says whether `core` took it', async () => {
    expect(await decideDraft(ID, 'accept')).toBe('done')
    // Already decided elsewhere, or the file no longer awaits a request.
    portal.answer = { status: 409, body: { error: 'wrong_status' } }
    expect(await decideDraft(ID, 'dismiss')).toBe('decided')
    portal.answer = { status: 404, body: { error: 'not_found' } }
    expect(await decideDraft(ID, 'dismiss')).toBe('failed')
    expect(portal.asked).toEqual([
      { path: `backoffice/assistant/proposals/${ID}/actions/accept`, method: 'POST' },
      { path: `backoffice/assistant/proposals/${ID}/actions/dismiss`, method: 'POST' },
      { path: `backoffice/assistant/proposals/${ID}/actions/dismiss`, method: 'POST' },
    ])
  })
})

describe('the line under a draft in BO-24 names where it was written from (D3 v149, 8)', () => {
  const say = sayer('fr')
  it('a control line, a piece, and a free subject, which the conversation gave', () => {
    expect(draftSource({ kind: 'line', line: 12 }, say)).toBe(
      say('bo.copilot.draft.from.line', { n: 12 }),
    )
    expect(draftSource({ kind: 'piece', piece: 'proof_of_address' }, say)).toBe(
      say('bo.copilot.draft.from.piece', { piece: say('bo.req.kind.proof_of_address') }),
    )
    expect(draftSource({ kind: 'free', text: 'Situation professionnelle' }, say)).toBe(
      'Rédigé à partir de votre conversation avec le copilote. Rien n’est envoyé sans vous.',
    )
  })
})
