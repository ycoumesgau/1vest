// The answer to what 1vest asks on her file, as sent to `core` (#934).

import { beforeEach, describe, expect, it, vi } from 'vitest'

const writes: { path: string; body: unknown }[] = []
let answers: { status: number; body: Record<string, unknown> }[] = []
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/core', () => ({
  at: (parts: TemplateStringsArray, ...values: string[]) =>
    parts.reduce((path, part, i) => path + part + (values[i] ?? ''), ''),
  write: async (path: string, body: unknown) => {
    writes.push({ path, body })
    return answers.shift() ?? { status: 200, body: {} }
  },
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})

const { answerWithDocument, registerFileUpload, sayEmailed } = await import('./actions')

const place = { holderId: 'h-1', investorFileId: 'file-1', requirementId: null, title: 'Versement' }

beforeEach(() => {
  writes.length = 0
  answers = []
})

describe('#934 a document answers a request with no piece', () => {
  it('filed in her file, then attached to an answer, with its words', async () => {
    answers = [
      { status: 201, body: { id: 'doc-9' } },
      { status: 200, body: {} },
    ]
    expect(await answerWithDocument('r-1', place, 'holders/h-1/k', 'application/pdf')).toEqual({
      ok: true,
    })
    expect(writes).toEqual([
      {
        path: 'documents',
        body: {
          holderId: 'h-1',
          subscriptionId: null,
          investorFileId: 'file-1',
          requirementId: null,
          key: 'holders/h-1/k',
          category: 'proof',
          title: 'Versement',
          mimeType: 'application/pdf',
        },
      },
      {
        path: 'requests/r-1/answer',
        body: { body: 'Document joint à ma réponse.', documentIds: ['doc-9'] },
      },
    ])
  })

  it('her message typed beside it goes in the same answer', async () => {
    answers = [{ status: 201, body: { id: 'doc-9' } }]
    await answerWithDocument('r-1', place, 'k', 'application/pdf', '  Voici le relevé.  ')
    expect(writes[1]?.body).toEqual({ body: 'Voici le relevé.', documentIds: ['doc-9'] })
  })

  it('filed with no id: no answer sent with a document it cannot name', async () => {
    answers = [{ status: 201, body: {} }]
    expect(await answerWithDocument('r-1', place, 'k', 'application/pdf')).toEqual({
      ok: false,
      status: 502,
    })
    expect(writes.map((w) => w.path)).toEqual(['documents'])
  })

  it('a document refused: no answer sent, the refusal kept', async () => {
    answers = [{ status: 422, body: { error: 'invalid' } }]
    const done = await answerWithDocument('r-1', place, 'k', 'application/pdf')
    expect(done).toEqual({
      ok: false,
      status: 422,
      error: 'invalid',
      gate: undefined,
      fields: undefined,
    })
    expect(writes.length).toBe(1)
  })

  it('a piece is filed on its requirement', async () => {
    await registerFileUpload({ ...place, requirementId: 'p-1' }, 'k', 'image/png')
    expect(writes[0]?.body).toEqual(expect.objectContaining({ requirementId: 'p-1' }))
  })
})

describe('#985 « Je l’ai envoyé par e-mail »', () => {
  it('one call of core on the request, with nothing in it', async () => {
    expect(await sayEmailed('r-1')).toEqual({ ok: true })
    expect(writes).toEqual([{ path: 'requests/r-1/actions/sent_by_email', body: {} }])
  })

  it('a refusal of core is kept for the page to say', async () => {
    answers = [{ status: 409, body: { error: 'request.closed' } }]
    expect((await sayEmailed('r-1')).ok).toBe(false)
  })
})
