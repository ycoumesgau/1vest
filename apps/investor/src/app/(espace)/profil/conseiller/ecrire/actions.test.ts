import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: each write is recorded and answers what the test set; the holder read
// again after `adviser_changed` answers `holder`.
const writes: { path: string; body: unknown }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 201, body: {} }
let holder: Record<string, unknown> | null = null
vi.mock('@/lib/core', () => ({
  ID: /^[0-9a-f-]{36}$/,
  write: async (path: string, body: unknown) => {
    writes.push({ path, body })
    return answer
  },
  api: { holder: async () => holder },
}))

const { sendForEntity, sendToAdviser } = await import('./actions')
const HOLDER = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const ADVISER = '1a2b3c4d-5e6f-4a1b-8c2d-3e4f5a6b7c8d'
const NEW = '9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b'
const SUB = '0f1e2d3c-4b5a-4968-8776-655443322110'
const input = { subject: 'other', message: 'Bonjour', adviserId: ADVISER }

beforeEach(() => {
  writes.length = 0
  answer = { status: 201, body: {} }
  holder = null
})

describe('« Écrire à mon conseiller » as sent to core (#1258)', () => {
  it('sends to the adviser named, with the subscription only when one is chosen', async () => {
    answer = {
      status: 201,
      body: {
        reference: 'DEM-2026-00021',
        createdAt: '2026-12-15T15:05:00Z',
        subject: 'subscription',
        message: 'Bonjour',
        attachment: { name: 'courrier.pdf' },
      },
    }
    const sent = await sendToAdviser(HOLDER, {
      ...input,
      subject: 'subscription',
      about: SUB,
      attachment: { key: 'k', name: 'courrier.pdf', mimeType: 'application/pdf' },
    })
    expect(sent).toEqual({
      ok: true,
      sent: {
        reference: 'DEM-2026-00021',
        createdAt: '2026-12-15T15:05:00Z',
        subject: 'subscription',
        message: 'Bonjour',
        attachment: { name: 'courrier.pdf' },
      },
    })
    expect(writes).toEqual([
      {
        path: 'contact-requests',
        body: {
          to: 'adviser',
          holderId: HOLDER,
          adviserId: ADVISER,
          subject: 'subscription',
          message: 'Bonjour',
          subscriptionId: SUB,
          attachment: { key: 'k', name: 'courrier.pdf', mimeType: 'application/pdf' },
        },
      },
    ])
    await sendToAdviser(HOLDER, { ...input, about: null })
    expect(Object.hasOwn(writes[1]?.body as object, 'subscriptionId')).toBe(false)
  })

  it('says the adviser is gone, or names the new one from her holder read again', async () => {
    answer = { status: 409, body: { error: 'gate', gate: 'no_adviser' } }
    expect(await sendToAdviser(HOLDER, input)).toEqual({ ok: false, error: 'gone' })
    answer = { status: 409, body: { error: 'gate', gate: 'adviser_changed' } }
    holder = {
      referent: { id: NEW, name: 'Nadia Ferrand' },
      adviserFirm: { id: 'f', name: 'Hélianthe Patrimoine' },
    }
    expect(await sendToAdviser(HOLDER, input)).toEqual({
      ok: false,
      error: 'changed',
      name: 'Nadia Ferrand',
      id: NEW,
      firm: 'Hélianthe Patrimoine',
    })
    // Changed, then gone before the page read it: no one to name.
    holder = { referent: null, adviserFirm: null }
    expect(await sendToAdviser(HOLDER, input)).toEqual({ ok: false, error: 'gone' })
  })

  it('keeps core’s field errors and its day’s cap; anything else is down', async () => {
    answer = { status: 400, body: { error: 'invalid', fields: { subscriptionId: 'unknown' } } }
    expect(await sendToAdviser(HOLDER, input)).toEqual({
      ok: false,
      error: 'fields',
      fields: { subscriptionId: 'unknown' },
    })
    answer = { status: 429, body: { error: 'daily_cap' } }
    expect(await sendToAdviser(HOLDER, input)).toEqual({ ok: false, error: 'capped' })
    answer = { status: 404, body: { error: 'not_found' } }
    expect(await sendToAdviser(HOLDER, input)).toEqual({ ok: false, error: 'down' })
  })

  it('sends nothing with an id that is not one, or without the adviser', async () => {
    for (const [h, i] of [
      ['../x', input],
      [HOLDER, { ...input, adviserId: '../x' }],
      [HOLDER, { ...input, adviserId: null }],
      [HOLDER, { ...input, about: '../x' }],
    ] as const)
      expect(await sendToAdviser(h, i)).toEqual({ ok: false, error: 'down' })
    expect(writes.length).toBe(0)
  })
})

describe('D1 v66 3 c, « Au nom de » an entity', () => {
  it('sends for the entity chosen when the page offered it, and nothing for another', async () => {
    expect(await sendForEntity([HOLDER], { ...input, onBehalfOf: NEW })).toEqual({
      ok: false,
      error: 'down',
    })
    expect(await sendForEntity([HOLDER], { ...input, onBehalfOf: null })).toEqual({
      ok: false,
      error: 'down',
    })
    expect(writes.length).toBe(0)
    await sendForEntity([HOLDER], { ...input, onBehalfOf: HOLDER })
    expect(writes.length).toBe(1)
    expect(writes[0]?.body).toMatchObject({ holderId: HOLDER })
  })
})
