// PAR-32 state 5 (D2 v116): the attestation refused on the server while a change the client asked
// is open, for a page drawn before it (another tab). `core` alone would accept it.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({
  subscription: vi.fn(),
  timelineRead: vi.fn(),
  fill: vi.fn(),
  act: vi.fn(),
  createDraft: vi.fn(),
  deleteDraft: vi.fn(),
}))
const store = vi.hoisted(() => vi.fn())
vi.mock('../../../lib/core', () => ({ partner: core }))
vi.mock('../../../lib/documents', async (actual) => ({
  ...(await actual<typeof import('../../../lib/documents')>()),
  fileDocument: store,
}))
const revalidated = vi.hoisted(() => vi.fn())
vi.mock('next/cache', () => ({ revalidatePath: revalidated }))
vi.mock('next/navigation', () => ({
  RedirectType: { push: 'push', replace: 'replace' },
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))

const { attestOrder, saveAmount, startOrder } = await import('./actions')

const order = { id: 'o1', status: 'awaiting_adviser', actions: ['attest', 'send_back'] }
const ask = {
  id: 'a',
  action: 'subscription.ask_change',
  actorName: 'Léonie Barthès',
  before: { status: 'awaiting_signature' },
  after: { status: 'awaiting_adviser' },
  reason: 'Nous avions parlé de 2 %.',
  occurredAt: '2026-11-24T17:12:00.000Z',
}

function form() {
  const f = new FormData()
  f.set('id', 'o1')
  f.set('holderId', 'h1')
  for (const k of ['assessed', 'suitable', 'delivered']) f.set(k, 'on')
  f.set('solicitation', 'no')
  // The statement went from the browser to core's signed URL (#185): the form carries its key.
  f.set('reportKey', 'holders/h1/k')
  f.set('reportType', 'application/pdf')
  f.set('reportTitle', 'adequation.pdf')
  return f
}

beforeEach(() => {
  vi.clearAllMocks()
  core.subscription.mockResolvedValue(order)
  core.fill.mockResolvedValue({ status: 200, body: {} })
  core.act.mockResolvedValue({ status: 200, body: {} })
  store.mockResolvedValue({ id: 'd1' })
})

describe('attestOrder while the client asked a change', () => {
  it('writes nothing while the request is open, and draws the page again locked', async () => {
    core.timelineRead.mockResolvedValue([ask])
    await expect(attestOrder(null, form())).rejects.toThrow(
      'redirect /souscriptions/o1/attestation',
    )
    expect([
      core.fill.mock.calls.length,
      store.mock.calls.length,
      core.act.mock.calls.length,
    ]).toEqual([0, 0, 0])
  })

  it('writes nothing when the timeline cannot be read', async () => {
    core.timelineRead.mockResolvedValue(null)
    expect(await attestOrder(null, form())).toEqual({ error: 'failed' })
    expect(core.act.mock.calls.length).toBe(0)
  })

  it('attests once nothing is left open', async () => {
    core.timelineRead.mockResolvedValue([])
    await expect(attestOrder(null, form())).rejects.toThrow('redirect /souscriptions/o1?attestee=1')
    expect(store).toHaveBeenCalledWith(
      { key: 'holders/h1/k', mimeType: 'application/pdf', title: 'adequation.pdf' },
      { holderId: 'h1', subscriptionId: 'o1', category: 'suitability_report' },
    )
    expect(core.act).toHaveBeenCalledWith('o1', 'attest', { reportDocumentId: 'd1' })
  })

  it('refuses a statement whose key the form does not carry whole, and says a filing was tried', async () => {
    core.timelineRead.mockResolvedValue([])
    const half = form()
    half.delete('reportTitle')
    expect(await attestOrder(null, half)).toEqual({ fields: { report: 'missing' } })
    store.mockResolvedValue({ error: 'content' })
    expect(await attestOrder(null, form())).toEqual({
      fields: { report: 'content' },
      spent: true,
    })
    store.mockResolvedValue({ id: 'd1' })
    core.act.mockResolvedValue({ status: 409, body: {} })
    // A 409 says the order moved, not « try again » (#897 lot E).
    expect(await attestOrder(null, form())).toEqual({ error: 'changed', spent: true })
    core.act.mockResolvedValue({ status: 503, body: {} })
    expect(await attestOrder(null, form())).toEqual({ error: 'failed', spent: true })
  })

  it('says core held the change asked meanwhile, the statement’s key spent (#203)', async () => {
    core.timelineRead.mockResolvedValue([])
    core.act.mockResolvedValue({ status: 409, body: { error: 'gate', gate: 'change_asked' } })
    // The statement was filed before: its key is spent, the form draws the page again.
    expect(await attestOrder(null, form())).toEqual({ error: 'change_asked', spent: true })
    // Another gate is no change asked: the page says the order moved.
    core.act.mockResolvedValue({ status: 409, body: { error: 'gate', gate: 'checks' } })
    expect(await attestOrder(null, form())).toEqual({ error: 'changed', spent: true })
  })
})

// The browser's « Précédent » showed step 2 empty though core held it (the owner, 15 December
// 2026): each step's write has the router read the order's pages again before the next one.
describe('PAR-31, a step written then « Précédent »', () => {
  it('reads the order again after step 2, before step 3', async () => {
    const amount = new FormData()
    amount.set('id', 'o1')
    amount.set('amount', '25 000')
    amount.set('entryFee', '1')
    amount.set('paymentMethod', 'transfer')
    core.fill.mockResolvedValue({ status: 200, body: { status: 'draft' } })
    await expect(saveAmount(null, amount)).rejects.toThrow('redirect /souscriptions/o1/')
    expect(revalidated).toHaveBeenCalledWith('/souscriptions/o1', 'layout')
  })

  it('reads the pages of the new draft after step 1', async () => {
    const start = new FormData()
    start.set('client', 'h1')
    start.set('shareClass', 'c1')
    core.createDraft.mockResolvedValue({ status: 201, body: { id: 'o2' } })
    // Its step 1 takes the place of « Nouvelle souscription » in the history, then step 2.
    await expect(startOrder(null, start)).rejects.toThrow(
      'redirect /souscriptions/o2/client?suite=1',
    )
    expect(revalidated).toHaveBeenCalledWith('/souscriptions/o2', 'layout')
  })

  it('orders for the company chosen as subscriber, the client in their own name otherwise', async () => {
    // D2 v211 `PAR-31-etats`: a company of the client subscribes in its own name.
    const start = new FormData()
    start.set('client', 'h1')
    start.set('subscriber', 'co1')
    start.set('shareClass', 'c1')
    core.createDraft.mockResolvedValue({ status: 201, body: { id: 'o2' } })
    await expect(startOrder(null, start)).rejects.toThrow('redirect /souscriptions/o2/')
    expect(core.createDraft).toHaveBeenLastCalledWith(expect.objectContaining({ holderId: 'co1' }))
    start.set('subscriber', 'own')
    await expect(startOrder(null, start)).rejects.toThrow('redirect /souscriptions/o2/')
    expect(core.createDraft).toHaveBeenLastCalledWith(expect.objectContaining({ holderId: 'h1' }))
    // No client chosen: nothing is ordered for a company alone.
    start.delete('client')
    expect(await startOrder(null, start)).toEqual({ fields: { client: 'required' } })
  })

  it('reads nothing again when core refused the step', async () => {
    const amount = new FormData()
    amount.set('id', 'o1')
    amount.set('amount', '25 000')
    core.fill.mockResolvedValue({ status: 400, body: { fields: { amount: 'below_minimum' } } })
    expect(await saveAmount(null, amount)).toEqual({ fields: { amount: 'below_minimum' } })
    expect(revalidated).not.toHaveBeenCalled()
  })
})

// « Modifier le client ou le fonds » (D2 PAR-31), and step 1 of a draft seen again.
describe('PAR-31, step 1 of a draft', () => {
  const draft = {
    id: 'o1',
    status: 'draft',
    holderId: 'h1',
    shareClassId: 'c1',
    amount: 2_500_000,
    entryFeeBp: 100,
    answers: { paymentMethod: 'transfer', taxToDiscuss: true },
  }
  const again = (client: string, shareClass: string) => {
    const f = new FormData()
    f.set('order', 'o1')
    f.set('client', client)
    f.set('shareClass', shareClass)
    return f
  }
  beforeEach(() => {
    core.subscription.mockResolvedValue(draft)
    core.createDraft.mockResolvedValue({ status: 201, body: { id: 'o2' } })
    core.deleteDraft.mockResolvedValue({ status: 200, body: { id: 'o1' } })
  })

  it('the same client and class go on to step 2, nothing made or deleted', async () => {
    await expect(startOrder(null, again('h1', 'c1'))).rejects.toThrow(
      'redirect /souscriptions/o1/montant',
    )
    expect(core.createDraft).not.toHaveBeenCalled()
    expect(core.deleteDraft).not.toHaveBeenCalled()
  })

  it('another class: a new draft with what was entered, then the first one deleted', async () => {
    await expect(startOrder(null, again('h1', 'c2'))).rejects.toThrow(
      'redirect /souscriptions/o2/client?suite=1',
    )
    expect(core.createDraft).toHaveBeenCalledWith({
      holderId: 'h1',
      shareClassId: 'c2',
      amount: 2_500_000,
      entryFeeBp: 100,
    })
    expect(core.fill).toHaveBeenCalledWith('o2', {
      answers: { paymentMethod: 'transfer', taxToDiscuss: true },
    })
    expect(core.deleteDraft).toHaveBeenCalledWith('o1')
  })

  it('an amount the new class refuses is asked again at step 2, the draft made without it', async () => {
    core.createDraft
      .mockResolvedValueOnce({ status: 400, body: { fields: { amount: 'below_minimum' } } })
      .mockResolvedValueOnce({ status: 201, body: { id: 'o2' } })
    await expect(startOrder(null, again('h2', 'c1'))).rejects.toThrow(
      'redirect /souscriptions/o2/client?suite=1',
    )
    expect(core.createDraft).toHaveBeenLastCalledWith({
      holderId: 'h2',
      shareClassId: 'c1',
      amount: null,
      entryFeeBp: null,
    })
  })

  it('the first draft cannot be deleted: the new one is, and nothing changed', async () => {
    core.deleteDraft.mockImplementation(async (id: string) =>
      id === 'o1' ? { status: 403, body: {} } : { status: 200, body: { id } },
    )
    const said = await startOrder(null, again('h1', 'c2'))
    expect(said?.error).toBeTruthy()
    expect(core.deleteDraft).toHaveBeenLastCalledWith('o2')
  })

  it('an order past the draft is not changed', async () => {
    core.subscription.mockResolvedValue({ ...draft, status: 'awaiting_investor' })
    expect((await startOrder(null, again('h1', 'c2')))?.error).toBeTruthy()
    expect(core.createDraft).not.toHaveBeenCalled()
  })
})
