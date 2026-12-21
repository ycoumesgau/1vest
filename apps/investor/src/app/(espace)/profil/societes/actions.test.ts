import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: what is written is recorded, and answers what the test set.
const writes: { path: string; body: unknown }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 200, body: {} }
vi.mock('@/lib/core', async (load) => {
  const real = await load<typeof import('@/lib/core')>()
  return {
    ...real,
    write: async (path: string, body: unknown) => {
      writes.push({ path, body })
      return answer
    },
  }
})
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
const how = vi.hoisted(() => ({ value: null as Record<string, string> | null }))
vi.mock('@1vest/portal/native/server', () => ({
  faceIdConfirmation: async () => how.value,
}))

const {
  confirmCompanySection,
  markCompanyDocumentRead,
  reportCompanySection,
  signCompanyFile,
  signCompanyWithFaceId,
} = await import('./actions')
const HOLDER = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const FILE = '0b8e6f1c-2d3a-4b5c-9d6e-7f8a9b0c1d2e'
const DOC = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f'
const BASE = `holders/${HOLDER}/company-file`

beforeEach(() => {
  writes.length = 0
  answer = { status: 200, body: {} }
  how.value = null
})

describe('the representative’s writes on a company’s file (#1247)', () => {
  it('signs with the box as the page holds it, never a box ticked by default', async () => {
    await signCompanyFile(HOLDER, '123456', true)
    await signCompanyFile(HOLDER, '123456', false)
    await signCompanyFile(HOLDER, '123456')
    expect(writes.map((w) => (w.body as { confirmed: boolean }).confirmed)).toEqual([
      true,
      false,
      false,
    ])
    expect(writes[0]).toEqual({
      path: `${BASE}/sign`,
      body: { method: 'email_code', code: '123456', confirmed: true },
    })
  })

  it('signs with Face ID only with the phone’s proof, and the box with it', async () => {
    expect(await signCompanyWithFaceId(HOLDER, FILE, 'm', 'p', true)).toEqual({
      ok: false,
      status: 400,
    })
    expect(writes).toEqual([])
    how.value = { method: 'face_id', message: 'm', proof: 'p' }
    await signCompanyWithFaceId(HOLDER, FILE, 'm', 'p', true)
    await signCompanyWithFaceId(HOLDER, FILE, 'm', 'p')
    expect(writes).toEqual([
      {
        path: `${BASE}/sign`,
        body: { method: 'face_id', message: 'm', proof: 'p', confirmed: true },
      },
      {
        path: `${BASE}/sign`,
        body: { method: 'face_id', message: 'm', proof: 'p', confirmed: false },
      },
    ])
  })

  it('records a document read to its end, with the version shown', async () => {
    expect(
      await markCompanyDocumentRead(HOLDER, 'tax_self_certification', 'v-2', 1, false),
    ).toEqual({ ok: true })
    expect(writes).toEqual([])
    await markCompanyDocumentRead(HOLDER, 'tax_self_certification', 'v-2', 2, true)
    expect(writes).toEqual([
      { path: `${BASE}/documents/tax_self_certification/read`, body: { version: 'v-2' } },
    ])
  })

  it('refuses before core what core would refuse', async () => {
    const refused = { ok: false, status: 400 }
    expect(await signCompanyFile(HOLDER, '12345', true)).toEqual(refused)
    expect(await signCompanyFile('../x', '123456', true)).toEqual(refused)
    expect(await confirmCompanySection(HOLDER, 'everything')).toEqual(refused)
    expect(await markCompanyDocumentRead(HOLDER, 'statutes', 'v', 1, true)).toEqual(refused)
    expect(
      await markCompanyDocumentRead(HOLDER, 'tax_self_certification', 7 as never, 1, true),
    ).toEqual(refused)
    expect(writes).toEqual([])
  })

  it('reports a value with his piece, dropping a piece that is no id', async () => {
    await reportCompanySection(HOLDER, {
      section: 'funds_and_account',
      field: 'origin',
      text: 'Aussi la trésorerie',
      documentId: DOC,
    })
    await reportCompanySection(HOLDER, {
      section: 'funds_and_account',
      field: 'origin',
      text: 'Aussi la trésorerie',
      documentId: '../x',
    })
    expect(writes.map((w) => (w.body as { documentId: string | null }).documentId)).toEqual([
      DOC,
      null,
    ])
    expect(writes[0]?.path).toBe(`${BASE}/reports`)
  })
})
