// PAR-34 (#185): the answer for the client files the document the browser sent to core, by its
// key, and passes its id with the answer.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({ request: vi.fn(), answer: vi.fn(), act: vi.fn() }))
const store = vi.hoisted(() => vi.fn())
vi.mock('../../../../lib/core', () => ({ partner: core }))
vi.mock('../../../../lib/documents', async (actual) => ({
  ...(await actual<typeof import('../../../../lib/documents')>()),
  fileDocument: store,
}))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))

const { answerForClient, cancelOrder } = await import('./actions')

function form(document = true) {
  const f = new FormData()
  f.set('id', 'o1')
  f.set('holderId', 'h1')
  f.set('requestId', 'r1')
  f.set('body', 'Voici le justificatif.')
  if (document) {
    f.set('documentKey', 'holders/h1/k')
    f.set('documentType', 'image/png')
    f.set('documentTitle', 'avis.png')
  }
  return f
}

beforeEach(() => {
  vi.clearAllMocks()
  core.request.mockResolvedValue({
    status: 'open',
    subscriptionId: 'o1',
    addresseeRole: 'investor',
  })
  core.answer.mockResolvedValue({ status: 201, body: {} })
  store.mockResolvedValue({ id: 'd1' })
})

describe('answerForClient with the document received', () => {
  it('files the key and answers with its id', async () => {
    await expect(answerForClient(null, form())).rejects.toThrow(
      'redirect /souscriptions/o1?repondu=1',
    )
    expect(store).toHaveBeenCalledWith(
      { key: 'holders/h1/k', mimeType: 'image/png', title: 'avis.png' },
      { holderId: 'h1', subscriptionId: 'o1', category: 'request_answer' },
    )
    expect(core.answer).toHaveBeenCalledWith('r1', {
      body: 'Voici le justificatif.',
      documentIds: ['d1'],
    })
  })

  it('answers without a document when none was sent', async () => {
    await expect(answerForClient(null, form(false))).rejects.toThrow('redirect')
    expect([store.mock.calls.length, core.answer.mock.calls[0]?.[1]]).toEqual([
      0,
      { body: 'Voici le justificatif.', documentIds: [] },
    ])
  })

  it('refuses a key carried without its type or name, never dropping the document', async () => {
    const half = form()
    half.delete('documentType')
    expect(await answerForClient(null, half)).toEqual({ fields: { document: 'content' } })
    expect(core.answer).not.toHaveBeenCalled()
  })

  it('refuses bytes from a page drawn before the browser upload, never dropping them', async () => {
    const stale = form(false)
    stale.set('document', new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' }))
    expect(await answerForClient(null, stale)).toEqual({ fields: { document: 'content' } })
    expect(core.answer).not.toHaveBeenCalled()
  })

  it('says a filing was tried when core refuses it', async () => {
    store.mockResolvedValue({ error: 'unavailable' })
    expect(await answerForClient(null, form())).toEqual({
      fields: { document: 'unavailable' },
      spent: true,
    })
  })

  it('says a filing was tried when the answer then fails', async () => {
    core.answer.mockResolvedValue({ status: 409, body: {} })
    expect(await answerForClient(null, form())).toEqual({ error: 'changed', spent: true })
    core.answer.mockResolvedValue({ status: 403, body: {} })
    expect(await answerForClient(null, form())).toEqual({ error: 'forbidden', spent: true })
    core.answer.mockResolvedValue({ status: 500, body: {} })
    expect(await answerForClient(null, form())).toEqual({ error: 'failed', spent: true })
  })
})

describe('a refusal said by its class (#897 lot E)', () => {
  it('says the request was answered or closed meanwhile, without answering', async () => {
    core.request.mockResolvedValue({
      status: 'answered',
      subscriptionId: 'o1',
      addresseeRole: 'investor',
    })
    expect(await answerForClient(null, form())).toEqual({ error: 'changed' })
    core.request.mockResolvedValue(null)
    expect(await answerForClient(null, form())).toEqual({ error: 'failed' })
    expect(core.answer).not.toHaveBeenCalled()
  })

  it('says a cancellation refused by its class', async () => {
    const cancel = new FormData()
    cancel.set('id', 'o1')
    cancel.set('reason', 'Le client renonce.')
    for (const [status, error] of [
      [409, 'changed'],
      [403, 'forbidden'],
      [500, 'failed'],
    ] as const) {
      core.act.mockResolvedValue({ status, body: {} })
      expect(await cancelOrder(null, cancel)).toEqual({ error })
    }
  })
})
