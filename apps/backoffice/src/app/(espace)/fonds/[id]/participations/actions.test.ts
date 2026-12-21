import { beforeEach, describe, expect, it, vi } from 'vitest'

// BO-63's « Supprimer la ligne » (D3 v154): what it asks `core`, and where it comes back. `core`
// and Next's redirect and cache are stood in for.
const core = vi.hoisted(() => ({ write: vi.fn() }))
vi.mock('../../../../../lib/core', () => core)
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }))
vi.mock('next/cache', () => cache)
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))

const {
  abandonImportAction,
  deleteHoldingAction,
  keepImportAction,
  retryTranslationAction,
  startImportAction,
} = await import('./actions')

const FUND = '9d675f72-3fec-49c4-a04c-f4195305cee5'
const LINE = '4b2e8c1a-63d0-4f7a-9e15-2c8a7d3b6f04'
const LIST = `/fonds/${FUND}/participations`

const form = (over: Record<string, string> = {}) => {
  const data = new FormData()
  for (const [k, v] of Object.entries({
    fund: FUND,
    line: LINE,
    asOf: '2026-12-31',
    last: '',
    ...over,
  }))
    data.set(k, v)
  return data
}

const outcome = async (data: FormData, action = deleteHoldingAction) => {
  try {
    await action(data)
  } catch (error) {
    return String((error as Error).message).replace(/^redirect /, '')
  }
  throw new Error('no redirect')
}

beforeEach(() => {
  core.write.mockReset()
  cache.revalidatePath.mockReset()
})

describe('deleteHoldingAction', () => {
  it('asks core to delete the line, with no body, and comes back to the list', async () => {
    core.write.mockResolvedValue({ status: 204, body: {} })
    expect(await outcome(form())).toBe(`${LIST}?fait=holding.deleted`)
    expect(core.write).toHaveBeenCalledWith(`holdings/${LINE}`, {}, 'DELETE')
    expect(cache.revalidatePath).toHaveBeenCalledWith(LIST)
  })

  it("names the date of its date's last line, for the banner", async () => {
    core.write.mockResolvedValue({ status: 204, body: {} })
    expect(await outcome(form({ last: '1' }))).toBe(
      `${LIST}?date=2026-12-31&fait=holding.deleted.last`,
    )
  })

  it('says only « Ligne supprimée » when the date it names is not a day', async () => {
    core.write.mockResolvedValue({ status: 204, body: {} })
    expect(await outcome(form({ last: '1', asOf: 'hier' }))).toBe(`${LIST}?fait=holding.deleted`)
  })

  it("keeps the line's panel open on core's refusal of an imported line (409)", async () => {
    core.write.mockResolvedValue({
      status: 409,
      body: { error: 'wrong_status', status: 'imported' },
    })
    expect(await outcome(form({ last: '1' }))).toBe(
      `${LIST}?ligne=${LINE}&refus=supprimer&erreur=conflict.wrong_status.imported`,
    )
  })

  it('stays in the portal whatever the fund field holds', async () => {
    core.write.mockResolvedValue({ status: 204, body: {} })
    expect(await outcome(form({ fund: '/evil' }))).toBe(
      `/fonds/%2Fevil/participations?fait=holding.deleted`,
    )
  })
})

describe('the import of a report (D3 v151)', () => {
  const IMPORT = `${LIST}/import`
  it('« Lire le document » asks core to read the report, and shows the reading', async () => {
    core.write.mockResolvedValue({ status: 202, body: { id: 'r1', documentId: 'd1' } })
    expect(await outcome(form({ document: 'd1' }), startImportAction)).toBe(IMPORT)
    expect(core.write).toHaveBeenCalledWith(`funds/${FUND}/holdings/imports`, { documentId: 'd1' })
    core.write.mockResolvedValue({
      status: 409,
      body: { error: 'wrong_status', status: 'reading' },
    })
    expect(await outcome(form({ document: 'd1' }), startImportAction)).toBe(
      `${IMPORT}?erreur=conflict.wrong_status.reading`,
    )
    // The day's readings spent: the choice says so itself (D3 v157, 4), not « réessayez dans
    // quelques instants » over it.
    core.write.mockResolvedValue({
      status: 429,
      body: { error: 'daily_cap', feature: 'readings' },
    })
    expect(await outcome(form({ document: 'd1' }), startImportAction)).toBe(IMPORT)
  })

  it('« Garder » comes back to the list with how many lines, and their date', async () => {
    core.write.mockResolvedValue({ status: 200, body: { kept: 8, asOf: '2026-06-30' } })
    expect(await outcome(form({ reading: 'r1' }), keepImportAction)).toBe(
      `${LIST}?n=8&date=2026-06-30&fait=holding.imported`,
    )
    // No basis chosen: `core` keeps the one read.
    expect(core.write).toHaveBeenCalledWith(`funds/${FUND}/holdings/imports/r1/keep`, {})
    // The basis the person checked goes with it (D3 v158).
    await outcome(form({ reading: 'r1', basis: 'nav' }), keepImportAction)
    expect(core.write).toHaveBeenLastCalledWith(`funds/${FUND}/holdings/imports/r1/keep`, {
      basis: 'nav',
    })
    core.write.mockResolvedValue({
      status: 422,
      body: { error: 'invalid', field: 'asOf', reason: 'unknown' },
    })
    expect(await outcome(form({ reading: 'r1' }), keepImportAction)).toMatch(
      new RegExp(`^${IMPORT}\\?erreur=invalid`),
    )
  })

  it('« Abandonner » goes where asked, a reading already ended included', async () => {
    core.write.mockResolvedValue({ status: 204, body: {} })
    expect(await outcome(form({ reading: 'r1', to: 'choose' }), abandonImportAction)).toBe(IMPORT)
    expect(core.write).toHaveBeenCalledWith(`funds/${FUND}/holdings/imports/r1/abandon`)
    core.write.mockResolvedValue({ status: 409, body: { error: 'wrong_status', status: 'ended' } })
    expect(await outcome(form({ reading: 'r1', to: 'list' }), abandonImportAction)).toBe(LIST)
  })
})

describe('« Réessayer la traduction » (D3 v151, 5)', () => {
  it("translates now, and comes back to the line's panel, translated or failed again", async () => {
    core.write.mockResolvedValue({ status: 200, body: { id: LINE, outcome: 'done' } })
    // No banner: no frame draws one; the panel shows the English.
    expect(await outcome(form(), retryTranslationAction)).toBe(`${LIST}?ligne=${LINE}`)
    expect(core.write).toHaveBeenCalledWith(`holdings/${LINE}/translation`)
    core.write.mockResolvedValue({ status: 200, body: { id: LINE, outcome: 'failed' } })
    expect(await outcome(form(), retryTranslationAction)).toBe(`${LIST}?ligne=${LINE}`)
    core.write.mockResolvedValue({
      status: 409,
      body: { error: 'wrong_status', status: 'by_hand' },
    })
    expect(await outcome(form(), retryTranslationAction)).toBe(
      `${LIST}?ligne=${LINE}&erreur=conflict.wrong_status.by_hand`,
    )
  })
})
