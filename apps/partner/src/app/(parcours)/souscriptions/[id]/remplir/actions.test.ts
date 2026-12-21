// #183, #239 (D2 PAR-33-remplir): the evidence is filed and read as soon as it is dropped;
// « Enregistrer » gives it its origin and the day it came with the answers, in one writing of
// core; nothing is written for a client who accepted meanwhile.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({
  subscription: vi.fn(),
  fill: vi.fn(),
  act: vi.fn(),
  evidenceReading: vi.fn(),
  withdrawDocument: vi.fn(),
}))
const store = vi.hoisted(() => vi.fn())
vi.mock('../../../../../lib/core', () => ({ partner: core }))
vi.mock('../../../../../lib/documents', async (actual) => ({
  ...(await actual<typeof import('../../../../../lib/documents')>()),
  fileDocument: store,
}))
const revalidated = vi.hoisted(() => vi.fn())
vi.mock('next/cache', () => ({ revalidatePath: revalidated }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))

const { dropEvidence, fillForClient, sendForConfirmation, withdrawEvidence } = await import(
  './actions'
)

const order = { id: 'o1', holderId: 'h1', status: 'awaiting_investor', declarationsAccepted: [] }

function form(over: Record<string, string | string[] | null> = {}) {
  const f = new FormData()
  const values: Record<string, string | string[] | null> = {
    id: 'o1',
    holderId: 'h1',
    sourceOfFunds: ['property_sale'],
    sourceOfFundsDetail: ' Vente d’un bien. ',
    ...over,
  }
  for (const [k, v] of Object.entries(values)) {
    if (v === null) continue
    for (const one of Array.isArray(v) ? v : [v]) f.append(k, one)
  }
  return f
}

const withEvidence = (over: Record<string, string | null> = {}) =>
  form({
    evidenceId: 'd1',
    origin: 'email',
    receivedOn: '2026-11-26',
    ...over,
  })

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-30T09:00:00.000Z'))
  core.subscription.mockResolvedValue(order)
  core.fill.mockResolvedValue({ status: 200, body: {} })
  core.act.mockResolvedValue({ status: 200, body: {} })
  store.mockResolvedValue({ id: 'd1' })
  core.evidenceReading.mockResolvedValue({
    status: 200,
    body: {
      documentId: 'd1',
      kind: 'sale_certificate',
      sourceOfFunds: ['property_sale', 'lottery'],
      sourceOfFundsDetail: 'Vente d’un bien.',
      read: 2,
    },
  })
})

describe('dropEvidence', () => {
  const uploaded = { key: 'holders/h1/k', mimeType: 'application/pdf', title: 'attestation.pdf' }

  it('files the evidence on the order as the adviser’s, then reads it', async () => {
    expect(await dropEvidence({ id: 'o1', uploaded })).toEqual({
      ok: true,
      documentId: 'd1',
      // An origin core does not know is not proposed.
      reading: {
        kind: 'sale_certificate',
        sourceOfFunds: ['property_sale'],
        sourceOfFundsDetail: 'Vente d’un bien.',
        read: 2,
      },
    })
    expect(store).toHaveBeenCalledWith(uploaded, {
      holderId: 'h1',
      subscriptionId: 'o1',
      category: 'source_of_funds',
    })
    expect(core.evidenceReading).toHaveBeenCalledWith('o1', { documentId: 'd1' })
  })

  it('reads again an evidence already filed, by its id, without filing it twice', async () => {
    await dropEvidence({ id: 'o1', documentId: 'd9' })
    expect(store.mock.calls.length).toBe(0)
    expect(core.evidenceReading).toHaveBeenCalledWith('o1', { documentId: 'd9' })
  })

  it('says a kind it does not know as no kind', async () => {
    core.evidenceReading.mockResolvedValue({
      status: 200,
      body: {
        documentId: 'd1',
        kind: 'passport',
        sourceOfFunds: [],
        sourceOfFundsDetail: null,
        read: 0,
      },
    })
    const answer = await dropEvidence({ id: 'o1', uploaded })
    expect(answer.ok && answer.reading?.kind).toBe(null)
  })

  it('keeps the evidence filed when it could not be read, and says why', async () => {
    for (const [status, unread] of [
      [503, 'unavailable'],
      [429, 'readings'],
      [500, 'failed'],
    ] as const) {
      core.evidenceReading.mockResolvedValueOnce({ status, body: {} })
      expect(await dropEvidence({ id: 'o1', uploaded })).toEqual({
        ok: true,
        documentId: 'd1',
        reading: null,
        unread,
      })
    }
    core.evidenceReading.mockRejectedValueOnce(new Error('network'))
    expect(await dropEvidence({ id: 'o1', uploaded })).toMatchObject({
      unread: 'failed',
    })
  })

  it('says the group is closed when core no longer lets the adviser fill it', async () => {
    core.withdrawDocument.mockResolvedValue({ status: 204, body: {} })
    for (const status of [409, 403]) {
      core.evidenceReading.mockResolvedValueOnce({ status, body: { gate: 'group_accepted' } })
      expect(await dropEvidence({ id: 'o1', uploaded })).toEqual({ ok: false, error: 'closed' })
    }
    // What this drop filed is withdrawn; an evidence read again by its id is left to its row.
    expect(core.withdrawDocument.mock.calls).toEqual([['d1'], ['d1']])
    core.evidenceReading.mockResolvedValueOnce({ status: 409, body: {} })
    expect(await dropEvidence({ id: 'o1', documentId: 'd9' })).toEqual({
      ok: false,
      error: 'closed',
    })
    expect(core.withdrawDocument.mock.calls.length).toBe(2)
  })

  it('files it for the order’s own holder, and nothing once the group is no longer the adviser’s', async () => {
    core.subscription.mockResolvedValueOnce({ ...order, holderId: 'h-order' })
    await dropEvidence({ id: 'o1', uploaded })
    expect(store.mock.calls[0]?.[1]?.holderId).toBe('h-order')
    core.subscription.mockResolvedValueOnce({ ...order, status: 'awaiting_signature' })
    expect(await dropEvidence({ id: 'o1', uploaded })).toEqual({ ok: false, error: 'closed' })
    core.subscription.mockResolvedValueOnce({
      ...order,
      declarationsAccepted: [{ key: 'source_of_funds' }],
    })
    expect(await dropEvidence({ id: 'o1', uploaded })).toEqual({ ok: false, error: 'closed' })
    expect(store.mock.calls.length).toBe(1)
  })

  it('reads nothing when the filing was refused', async () => {
    store.mockResolvedValue({ error: 'content' })
    expect(await dropEvidence({ id: 'o1', uploaded })).toEqual({
      ok: false,
      error: 'content',
    })
    expect(core.evidenceReading.mock.calls.length).toBe(0)
  })

  it('refuses what the browser sends out of shape', async () => {
    for (const input of [
      { id: '', uploaded },
      { id: 'o1', uploaded: { key: 'k' } },
      { id: 'o1', documentId: 42 },
    ]) {
      expect(await dropEvidence(input)).toEqual({ ok: false, error: 'plain' })
    }
    expect([store.mock.calls.length, core.evidenceReading.mock.calls.length]).toEqual([0, 0])
  })
})

describe('withdrawEvidence', () => {
  it('asks core to withdraw the adviser’s drop, and leaves it be on a refusal', async () => {
    core.withdrawDocument.mockResolvedValueOnce({ status: 200, body: { id: 'd1' } })
    await withdrawEvidence({ documentId: 'd1' })
    expect(core.withdrawDocument).toHaveBeenCalledWith('d1')
    core.withdrawDocument.mockRejectedValueOnce(new Error('network'))
    await expect(withdrawEvidence({ documentId: 'd2' })).resolves.toBe(undefined)
    await withdrawEvidence({ documentId: 42 })
    expect(core.withdrawDocument.mock.calls.length).toBe(2)
  })
})

describe('fillForClient', () => {
  it('saves the answers alone when no document was dropped', async () => {
    await expect(fillForClient(null, form())).rejects.toThrow('redirect /souscriptions/o1/remplir')
    expect(core.fill).toHaveBeenCalledWith('o1', {
      answers: { sourceOfFunds: ['property_sale'], sourceOfFundsDetail: 'Vente d’un bien.' },
    })
  })

  it('gives the evidence its origin and day with the answers, in one writing of core', async () => {
    await expect(fillForClient(null, withEvidence())).rejects.toThrow('redirect')
    expect(store.mock.calls.length).toBe(0)
    expect(core.fill).toHaveBeenCalledWith('o1', {
      answers: { sourceOfFunds: ['property_sale'], sourceOfFundsDetail: 'Vente d’un bien.' },
      evidence: { documentId: 'd1', source: 'email', receivedAt: '2026-11-26' },
    })
  })

  it('asks for the origin and the date with a document, and writes nothing', async () => {
    expect(await fillForClient(null, withEvidence({ origin: null, receivedOn: '' }))).toEqual({
      fields: { origin: 'missing', receivedOn: 'missing' },
    })
    expect(await fillForClient(null, withEvidence({ origin: 'phone' }))).toEqual({
      fields: { origin: 'missing' },
    })
    expect(core.fill.mock.calls.length).toBe(0)
  })

  it('refuses a date received after today, in Paris', async () => {
    expect(await fillForClient(null, withEvidence({ receivedOn: '2026-12-01' }))).toEqual({
      fields: { receivedOn: 'future' },
    })
    await expect(fillForClient(null, withEvidence({ receivedOn: '2026-11-30' }))).rejects.toThrow(
      'redirect',
    )
  })

  it('takes the day in Paris: on 1 December at 00:30 there, that day is not in the future', async () => {
    vi.setSystemTime(new Date('2026-11-30T23:30:00.000Z'))
    await expect(fillForClient(null, withEvidence({ receivedOn: '2026-12-01' }))).rejects.toThrow(
      'redirect',
    )
  })

  it('refuses a day the calendar does not have', async () => {
    expect(await fillForClient(null, withEvidence({ receivedOn: '2026-02-31' }))).toEqual({
      fields: { receivedOn: 'missing' },
    })
  })

  it('refuses details over 2,000 characters before writing anything', async () => {
    expect(
      await fillForClient(null, withEvidence({ sourceOfFundsDetail: 'x'.repeat(2001) })),
    ).toEqual({ fields: { sourceOfFundsDetail: 'too_long' } })
    expect(core.fill.mock.calls.length).toBe(0)
  })

  it('writes nothing once the order no longer waits for its client', async () => {
    core.subscription.mockResolvedValue({ ...order, status: 'awaiting_adviser' })
    expect(await fillForClient(null, withEvidence())).toEqual({ error: 'closed' })
    expect(core.fill.mock.calls.length).toBe(0)
  })

  it('puts core’s refusals of the evidence on the form’s fields', async () => {
    for (const [given, fields] of [
      [{ 'evidence.receivedAt': 'future' }, { receivedOn: 'future' }],
      [{ 'evidence.receivedAt': 'invalid' }, { receivedOn: 'missing' }],
      [{ 'evidence.source': 'invalid' }, { origin: 'missing' }],
      [{ 'evidence.documentId': 'unknown' }, { evidence: 'gone' }],
      [{ 'evidence.documentId': 'already_given' }, { evidence: 'gone' }],
      [{ sourceOfFunds: 'invalid' }, { sourceOfFunds: 'missing' }],
      [{ sourceOfFundsDetail: 'too_long' }, { sourceOfFundsDetail: 'too_long' }],
    ] as const) {
      core.fill.mockResolvedValueOnce({ status: 400, body: { error: 'invalid', fields: given } })
      expect(await fillForClient(null, withEvidence())).toEqual({ fields })
    }
    core.fill.mockResolvedValueOnce({ status: 400, body: { error: 'invalid', fields: { x: 'y' } } })
    expect(await fillForClient(null, withEvidence())).toEqual({ error: 'failed' })
  })

  it('asks for at least one known origin of the funds', async () => {
    expect(await fillForClient(null, form({ sourceOfFunds: null }))).toEqual({
      fields: { sourceOfFunds: 'missing' },
    })
    expect(await fillForClient(null, form({ sourceOfFunds: ['savings', 'lottery'] }))).toEqual({
      fields: { sourceOfFunds: 'missing' },
    })
    expect(await fillForClient(null, form({ sourceOfFunds: ['savings', 'savings'] }))).toEqual({
      fields: { sourceOfFunds: 'missing' },
    })
  })

  it('writes nothing once the client accepted the group meanwhile', async () => {
    core.subscription.mockResolvedValue({
      ...order,
      declarationsAccepted: [{ key: 'source_of_funds' }],
    })
    expect(await fillForClient(null, withEvidence())).toEqual({ error: 'closed' })
    expect(core.fill.mock.calls.length).toBe(0)
  })

  it('says the group was accepted when core refuses the answers under its lock (#254)', async () => {
    core.fill.mockResolvedValue({ status: 409, body: { error: 'gate', gate: 'group_accepted' } })
    expect(await fillForClient(null, withEvidence())).toEqual({ error: 'closed' })
  })

  it('says it failed on any other refusal', async () => {
    core.fill.mockResolvedValue({ status: 409, body: {} })
    expect(await fillForClient(null, form())).toEqual({ error: 'changed' })
    core.fill.mockResolvedValue({ status: 502, body: {} })
    expect(await fillForClient(null, form())).toEqual({ error: 'failed' })
  })
})

describe('sendForConfirmation', () => {
  it('asks core to send, then shows the order (state 10)', async () => {
    await expect(sendForConfirmation(null, form())).rejects.toThrow(
      'redirect /souscriptions/o1?confirmation=1',
    )
    expect(core.act).toHaveBeenCalledWith('o1', 'send_for_confirmation')
  })
  it('says it failed when core refuses', async () => {
    core.act.mockResolvedValue({ status: 409, body: {} })
    expect(await sendForConfirmation(null, form())).toEqual({ error: 'changed' })
  })
})
