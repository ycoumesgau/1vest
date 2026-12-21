// The panel's three actions (D2 v212 3 to 5): what they ask of `core`, and where they go back.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({
  answerCompanyReport: vi.fn(async () => ({ status: 200, body: {} })),
  transmitCompanyReport: vi.fn(async () => ({ status: 200, body: {} })),
  resendCompanyFile: vi.fn(async () => ({ status: 200, body: {} })),
}))
const redirect = vi.hoisted(() =>
  vi.fn((to: string) => {
    throw new Error(`redirect ${to}`)
  }),
)
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect }))
vi.mock('../../lib/core', () => ({ partner: core }))

const { answerReport, resendReport, transmitReport } = await import('./actions')

const CLIENT = '00000000-0000-4000-8000-000000000001'
const COMPANY = '00000000-0000-4000-8000-000000000002'
const form = (over: Record<string, string | string[]> = {}) => {
  const f = new FormData()
  const all: Record<string, string | string[]> = {
    company: COMPANY,
    page: `/clients/${CLIENT}`,
    section: 'funds_and_account',
    text: 'La valeur est juste.',
    ...over,
  }
  for (const [k, v] of Object.entries(all))
    for (const x of Array.isArray(v) ? v : [v]) f.append(k, x)
  return f
}

beforeEach(() => vi.clearAllMocks())

describe('the panel’s actions go back to the panel’s own page only', () => {
  it.each([
    'https://evil.example/clients',
    `//evil.example/clients/${CLIENT}`,
    `/clients/${CLIENT}/messages`,
    '/clients/mises-a-jour/x',
    '/clients/mises-a-jourx',
    `/clients/${CLIENT}?x=1`,
  ])('refuses the page %s, asking nothing of `core`', async (page) => {
    expect(await answerReport(null, form({ page }))).toEqual({ failed: true })
    expect(await transmitReport(null, form({ page, lines: 'siren' }))).toEqual({ failed: true })
    expect(await resendReport(null, form({ page }))).toEqual({ failed: true })
    expect(core.answerCompanyReport).not.toHaveBeenCalled()
    expect(core.transmitCompanyReport).not.toHaveBeenCalled()
    expect(core.resendCompanyFile).not.toHaveBeenCalled()
  })

  it('refuses a company that is not an id, and an unknown block', async () => {
    expect(await answerReport(null, form({ company: 'x' }))).toEqual({ failed: true })
    expect(await answerReport(null, form({ section: 'iban' }))).toEqual({ failed: true })
    expect(core.answerCompanyReport).not.toHaveBeenCalled()
  })

  it('answers, then reopens the panel on a client’s or a household’s page', async () => {
    await expect(answerReport(null, form())).rejects.toThrow(
      `redirect /clients/${CLIENT}?signalement=${COMPANY}`,
    )
    expect(core.answerCompanyReport).toHaveBeenCalledWith(
      COMPANY,
      'funds_and_account',
      'La valeur est juste.',
    )
    await expect(resendReport(null, form({ page: `/clients/foyers/${CLIENT}` }))).rejects.toThrow(
      `redirect /clients/foyers/${CLIENT}?renvoye=${COMPANY}`,
    )
    // PAR-26's section opens the panel over its list (D2 v219 2).
    await expect(answerReport(null, form({ page: '/clients/mises-a-jour' }))).rejects.toThrow(
      `redirect /clients/mises-a-jour?signalement=${COMPANY}`,
    )
  })

  it('asks the answer, and INV-62’s lines, keeping only those it knows', async () => {
    expect(await answerReport(null, form({ text: ' ' }))).toEqual({ fields: { text: 'missing' } })
    expect(await answerReport(null, form({ text: 'x'.repeat(1001) }))).toEqual({
      fields: { text: 'too_long' },
    })
    expect(await transmitReport(null, form({ section: 'identity', lines: 'nothing' }))).toEqual({
      fields: { lines: 'missing' },
    })
    await expect(
      transmitReport(null, form({ section: 'identity', lines: ['siren', 'nothing'] })),
    ).rejects.toThrow('redirect')
    expect(core.transmitCompanyReport).toHaveBeenCalledWith(COMPANY, 'identity', {
      lines: ['siren'],
      text: 'La valeur est juste.',
      documentId: null,
    })
  })
})
