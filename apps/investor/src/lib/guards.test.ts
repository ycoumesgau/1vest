import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: each call is recorded, and answers what the test set for its path.
const calls: { path: string; method?: string; body?: unknown }[] = []
let answers: Record<string, { status: number; body: unknown }> = {}
vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't' }),
  callCore: async (path: string, options: { method?: string; body?: unknown }) => {
    calls.push({ path, method: options.method, body: options.body })
    const a = answers[path] ?? { status: 404, body: {} }
    return new Response(JSON.stringify(a.body), { status: a.status })
  },
}))
const jar = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))

const { api, at } = await import('./core')
const journey = await import('../app/(parcours)/souscrire/[id]/actions')
const space = await import('../app/(espace)/souscriptions/[id]/actions')

const ID = '77a80e5b-7b0d-498e-b17f-3c1e455b2968'
const wrote = (end: string) => calls.some((c) => c.method === 'POST' && c.path.endsWith(end))

beforeEach(() => {
  calls.length = 0
  answers = {}
  jar.clear()
})

describe('the portal’s calls of core', () => {
  it('never reaches core with an id that is not one segment', async () => {
    for (const id of ['..', 'a/b', '%2e%2e', 'a?b', 'a#b', '']) {
      expect(await api.subscription(id)).toBe(null)
    }
    expect(calls.length).toBe(0)
    expect(at`subscriptions/${'a/b'}/kid`.includes('a/b')).toBe(false)
  })

  it('reads a 200, turns a refusal into null and throws on a failure of core', async () => {
    answers[`investor/subscriptions/${ID}`] = { status: 200, body: { id: ID } }
    expect((await api.subscription(ID))?.id).toBe(ID)
    answers[`investor/holders/${ID}`] = { status: 403, body: {} }
    expect(await api.holder(ID)).toBe(null)
    answers[`investor/funds/${ID}`] = { status: 503, body: {} }
    await expect(api.fund(ID)).rejects.toThrow()
  })
})

describe('INV-54 « Signer »', () => {
  const read = (done: boolean) => ({
    status: 200,
    body: {
      documents: ['kid', 'regulation', 'subscription_form'].map((category) => ({
        category,
        readAt: done ? '2026-11-29T10:00:00Z' : null,
      })),
    },
  })

  it('refuses a code of the wrong form without calling core', async () => {
    expect((await journey.sign(ID, '12a456')).ok).toBe(false)
    expect(calls.length).toBe(0)
  })

  it('refuses while core never said it sent a code (no signature-code before #68)', async () => {
    answers[`investor/subscriptions/${ID}/readings`] = read(true)
    const result = await journey.sign(ID, '123456')
    // Said as a code to ask again, never « the order changed » (#897 lot E).
    expect(result.ok === false && result.fields?.code === 'expired').toBe(true)
    expect(wrote('/actions/sign')).toBe(false)
  })

  it('refuses while a document is unread, and signs once all are read', async () => {
    answers[`investor/subscriptions/${ID}/signature-code`] = { status: 200, body: { to: 'c…' } }
    answers[`investor/subscriptions/${ID}/actions/sign`] = { status: 200, body: {} }
    await journey.requestCode(ID)
    answers[`investor/subscriptions/${ID}/readings`] = read(false)
    expect((await journey.sign(ID, '123456')).ok).toBe(false)
    expect(wrote('/actions/sign')).toBe(false)
    answers[`investor/subscriptions/${ID}/readings`] = read(true)
    expect((await journey.sign(ID, '123456')).ok).toBe(true)
    expect(wrote('/actions/sign')).toBe(true)
  })
})

describe('INV-57 « Signer le mandat »', () => {
  it('refuses a code of the wrong form, then one core never sent, then signs', async () => {
    expect((await space.payByDebit(ID, '12345')).ok).toBe(false)
    const unsent = await space.payByDebit(ID, '123456')
    // #897 lot E: a code never seen sent asks for a new one, never says the order changed.
    expect(!unsent.ok && 'fields' in unsent && unsent.fields?.code === 'expired').toBe(true)
    expect(wrote('/payment-method')).toBe(false)
    answers[`investor/subscriptions/${ID}/signature-code`] = { status: 200, body: {} }
    answers[`investor/subscriptions/${ID}/payment-method`] = { status: 200, body: {} }
    await space.requestMandateCode(ID)
    expect((await space.payByDebit(ID, '123456')).ok).toBe(true)
    expect(wrote('/payment-method')).toBe(true)
  })
})

describe('INV-50 « Tout est exact »', () => {
  it('confirms only the blocks the card draws, never one the client did not see', async () => {
    const block = (id: string, kind: string, data: Record<string, unknown> = {}) => ({
      id,
      kind,
      data,
      source: 'adviser_on_behalf',
      confirmedByHolderAt: null,
    })
    answers[`investor/subscriptions/${ID}`] = { status: 200, body: { id: ID, holderId: 'h1' } }
    answers['investor/holders/h1/file'] = {
      status: 200,
      body: {
        blocks: [
          block('b1', 'identity'),
          block('b2', 'pep_status', { isPep: false }),
          block('b3', 'bank_details'),
          block('b4', 'contact'),
        ],
      },
    }
    for (const b of ['b1', 'b4'])
      answers[`investor/blocks/${b}/confirm`] = { status: 200, body: {} }
    expect((await journey.confirmInformation(ID)).ok).toBe(true)
    const confirmed = calls.filter((c) => c.path.endsWith('/confirm')).map((c) => c.path)
    expect(confirmed).toEqual(['investor/blocks/b1/confirm', 'investor/blocks/b4/confirm'])
  })
})

describe('INV-50 and an account the back office entered (D3 v133)', () => {
  it('leaves to her code the one core says awaits it, and confirms any other', async () => {
    const account = (id: string, awaitsCode: boolean) => ({
      id,
      kind: 'bank_details',
      data: { iban: 'FR29 0000 0000 0000 0000 0001 234' },
      source: 'backoffice_from_email',
      confirmedByHolderAt: null,
      awaitsCode,
    })
    answers[`investor/subscriptions/${ID}`] = { status: 200, body: { id: ID, holderId: 'h2' } }
    // Entered on her approved file, an update opened since: still her code's.
    answers['investor/holders/h2/file'] = {
      status: 200,
      body: { status: 'update_due', blocks: [account('b5', true)] },
    }
    calls.length = 0
    expect((await journey.confirmInformation(ID)).ok).toBe(true)
    expect(calls.some((c) => c.path.endsWith('/confirm'))).toBe(false)
    answers['investor/holders/h2/file'] = {
      status: 200,
      body: { status: 'approved', blocks: [account('b6', false)] },
    }
    answers['investor/blocks/b6/confirm'] = { status: 200, body: {} }
    expect((await journey.confirmInformation(ID)).ok).toBe(true)
    expect(calls.some((c) => c.path === 'investor/blocks/b6/confirm')).toBe(true)
  })
})

describe('INV-52 « Demander une modification » and the answers', () => {
  const ASK = `investor/subscriptions/${ID}/actions/ask_change`

  it('sends no empty or too long message to core, and says which', async () => {
    const empty = await journey.askChange(ID, '   ')
    expect(empty.ok === false && empty.fields?.reason).toBe('required')
    const long = await journey.askChange(ID, 'x'.repeat(1001))
    expect(long.ok === false && long.fields?.reason).toBe('too_long')
    // A forged call of the action with no text is refused as empty, not thrown.
    const forged = await journey.askChange(ID, 42 as unknown as string)
    expect(forged.ok === false && forged.fields?.reason).toBe('required')
    expect(calls.length).toBe(0)
  })

  it('sends a message of 1 000 characters, measured once trimmed, as core does', async () => {
    answers[ASK] = { status: 200, body: {} }
    expect((await journey.askChange(ID, 'x'.repeat(1000))).ok).toBe(true)
    expect((await journey.askChange(ID, `  ${'x'.repeat(1000)}  `)).ok).toBe(true)
    expect(calls.map((c) => c.body)).toEqual([
      { reason: 'x'.repeat(1000) },
      { reason: 'x'.repeat(1000) },
    ])
  })

  it('sends the message, trimmed, to the order’s ask_change, and forgets the signature code', async () => {
    answers[ASK] = { status: 200, body: {} }
    jar.set(`iv_inv_code_sign_${ID.replace(/-/g, '')}`, '1')
    expect((await journey.askChange(ID, '  Le montant est 30 000 €.  ')).ok).toBe(true)
    expect(calls.map((c) => [c.path, c.body])).toEqual([
      [ASK, { reason: 'Le montant est 30 000 €.' }],
    ])
    expect(jar.size).toBe(0)
  })

  it('keeps the codes when core refuses the message', async () => {
    answers[ASK] = { status: 409, body: { error: 'wrong_status' } }
    jar.set(`iv_inv_code_sign_${ID.replace(/-/g, '')}`, '1')
    const refused = await journey.askChange(ID, 'Le montant')
    expect(refused.ok === false && refused.status).toBe(409)
    expect(jar.size).toBe(1)
  })

  it('gives back the groups core still holds accepted after a changed answer', async () => {
    answers[`investor/subscriptions/${ID}`] = {
      status: 200,
      body: { declarationsAccepted: [{ key: 'tax', acceptedAt: '2026-11-29T10:00:00Z' }] },
    }
    const saved = await journey.saveAnswers(ID, { solicited: false })
    expect(saved.ok && saved.accepted).toEqual(['tax'])
  })

  it('gives back no list when core answers none, so no box is cleared', async () => {
    for (const body of [{ declarationsAccepted: null }, {}]) {
      answers[`investor/subscriptions/${ID}`] = { status: 200, body }
      const saved = await journey.saveAnswers(ID, { solicited: false })
      expect(saved.ok).toBe(true)
      expect('accepted' in saved).toBe(false)
    }
  })
})

describe('INV-34 « Annuler ma souscription » before the signature', () => {
  const CANCEL = `investor/subscriptions/${ID}/actions/cancel`

  it('sends no empty, forged or too long reason to core, and says which', async () => {
    const empty = await space.cancelOrder(ID, '  ')
    expect(empty.ok === false && empty.fields?.reason).toBe('required')
    const forged = await space.cancelOrder(ID, { reason: 'x' } as unknown as string)
    expect(forged.ok === false && forged.fields?.reason).toBe('required')
    const long = await space.cancelOrder(ID, 'x'.repeat(1001))
    expect(long.ok === false && long.fields?.reason).toBe('too_long')
    expect(calls.length).toBe(0)
  })

  it('sends the reason, trimmed, to the order’s cancel, and shows core’s refusal', async () => {
    answers[CANCEL] = { status: 200, body: {} }
    expect((await space.cancelOrder(ID, `  ${'x'.repeat(1000)}  `)).ok).toBe(true)
    answers[CANCEL] = { status: 409, body: { error: 'wrong_status' } }
    const refused = await space.cancelOrder(ID, 'Je préfère attendre.')
    expect(refused.ok === false && refused.status).toBe(409)
    expect(calls.map((c) => [c.method, c.path, c.body])).toEqual([
      ['POST', CANCEL, { reason: 'x'.repeat(1000) }],
      ['POST', CANCEL, { reason: 'Je préfère attendre.' }],
    ])
  })
})

describe('the concentration box (INV-52, rule 7)', () => {
  it('sends what the screen showed, whole numbers only, and nothing else', async () => {
    answers[`investor/subscriptions/${ID}/concentration`] = { status: 200, body: {} }
    const shown = { amount: 15_000_000, threshold: 10, base: 100_000_000 }
    expect((await journey.acceptConcentration(ID, { ...shown, extra: 1 } as never)).ok).toBe(true)
    expect(calls.at(-1)?.body).toEqual(shown)
    calls.length = 0
    for (const forged of [
      { amount: 15_000_000, threshold: 10 },
      { amount: 15_000_000, threshold: 10.5, base: 100_000_000 },
      { amount: '15000000', threshold: 10, base: 100_000_000 },
    ]) {
      expect((await journey.acceptConcentration(ID, forged as never)).ok).toBe(false)
    }
    expect(wrote('/concentration')).toBe(false)
  })
})
