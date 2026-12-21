// PAR-71's writes (#437 step 3): what the browser sends is checked for its shape before any call
// of `core`, which decides the rest; a shape refused answers 400 and calls nothing.
import { afterEach, describe, expect, it, vi } from 'vitest'

const packs = vi.hoisted(() => ({
  create: vi.fn(),
  edit: vi.fn(),
  assemble: vi.fn(),
  validate: vi.fn(),
  share: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('../../../lib/meeting-pack', async () => ({
  ...(await import('../../../lib/meeting-pack-shape')),
  meetingPacks: packs,
}))

const { changeMeeting, changeMeetingDate, editPack, preparePack, reviewPack, sharePack } =
  await import('./actions')
const ID = '11111111-1111-4111-8111-111111111111'
const FUND = '22222222-2222-4222-8222-222222222222'
const refused = { ok: false, refusal: { status: 400 } }
const done = { ok: true, value: { id: ID } }

afterEach(() => vi.clearAllMocks())

describe('preparePack', () => {
  it('posts a client’s pack, its purpose and funds, as « Le rendez-vous » sends them', async () => {
    packs.create.mockResolvedValueOnce(done)
    expect(await preparePack({ holderId: ID, purpose: 'annual_review', fundIds: [FUND] })).toEqual(
      done,
    )
    expect(packs.create).toHaveBeenCalledWith({
      holderId: ID,
      purpose: 'annual_review',
      fundIds: [FUND],
    })
  })

  it('refuses, without calling core, a shape the page never sends', async () => {
    const cases = [
      { purpose: 'annual_review', fundIds: [] },
      { holderId: ID, householdId: ID, purpose: 'annual_review', fundIds: [] },
      { holderId: 'nope', purpose: 'annual_review', fundIds: [] },
      { holderId: ID, purpose: 'advice', fundIds: [] },
      { holderId: ID, purpose: 'other', purposeText: '   ', fundIds: [] },
      { holderId: ID, purpose: 'other', purposeText: 'x'.repeat(121), fundIds: [] },
      { holderId: ID, purpose: 'annual_review', fundIds: [FUND, FUND, FUND, FUND] },
      { holderId: ID, purpose: 'annual_review', fundIds: ['fund-1'] },
    ]
    for (const input of cases) {
      expect([input, await preparePack(input as never)]).toEqual([input, refused])
    }
    expect(packs.create).not.toHaveBeenCalled()
  })
})

describe('changeMeeting and editPack', () => {
  it('sends « Autre » with its words trimmed, and clears them for another purpose', async () => {
    packs.edit.mockResolvedValue(done)
    await changeMeeting(ID, { purpose: 'other', purposeText: ' Succession ', fundIds: [] })
    await changeMeeting(ID, { purpose: 'fund_presentation', purposeText: 'gone', fundIds: [FUND] })
    expect(packs.edit.mock.calls).toEqual([
      [ID, { purpose: 'other', purposeText: 'Succession', fundIds: [] }],
      [ID, { purpose: 'fund_presentation', purposeText: null, fundIds: [FUND] }],
    ])
  })

  it('refuses a text longer than the field or a section of the wrong shape', async () => {
    const long = 'x'.repeat(2001)
    expect(await editPack(ID, { note: long })).toEqual(refused)
    expect(
      await editPack(ID, { sections: [{ key: 'portfolio', kept: true, text: long }] }),
    ).toEqual(refused)
    expect(await editPack(ID, { sections: [{ key: 'portfolio', kept: 'yes' as never }] })).toEqual(
      refused,
    )
    expect(await editPack('nope', { note: 'Mot.' })).toEqual(refused)
    expect(packs.edit).not.toHaveBeenCalled()
  })
})

describe('reviewPack and sharePack', () => {
  it('names the version read, and refuses an id that is not one', async () => {
    packs.validate.mockResolvedValueOnce({ ok: true, value: {} })
    await reviewPack(ID, true, 'v-1')
    expect(packs.validate).toHaveBeenCalledWith(ID, true, 'v-1')
    expect(await reviewPack(ID, 'yes' as never, 'v-1')).toEqual(refused)
    expect(await sharePack('../x')).toEqual(refused)
    expect([packs.validate.mock.calls.length, packs.share.mock.calls.length]).toEqual([1, 0])
  })
  it('passes the members chosen for a household’s pack, and refuses a list the dialog never sends', async () => {
    packs.share.mockResolvedValue({ ok: true, value: { documents: [], review: null } })
    await sharePack(ID, [ID, FUND])
    expect(packs.share).toHaveBeenCalledWith(ID, [ID, FUND])
    await sharePack(ID)
    expect(packs.share).toHaveBeenLastCalledWith(ID, undefined)
    const many = Array.from(
      { length: 21 },
      (_, i) => `${ID.slice(0, -2)}${String(i).padStart(2, '0')}`,
    )
    for (const holderIds of [[], many, ['x'], 'x', [ID, 7]]) {
      expect([holderIds, await sharePack(ID, holderIds as never)]).toEqual([holderIds, refused])
    }
    expect(packs.share.mock.calls.length).toBe(2)
  })
})

describe('changeMeetingDate', () => {
  it('sends « Date du rendez-vous » alone, or empty, and refuses another shape', async () => {
    packs.edit.mockResolvedValue({ ok: true, value: { id: ID, reviewOn: null } })
    await changeMeetingDate(ID, '2026-11-20')
    await changeMeetingDate(ID, null)
    expect(packs.edit.mock.calls).toEqual([
      [ID, { meetingOn: '2026-11-20' }],
      [ID, { meetingOn: null }],
    ])
    packs.edit.mockClear()
    for (const [id, on] of [
      ['nope', '2026-11-20'],
      [ID, '20/11/2026'],
      [ID, 20261120],
    ] as const) {
      expect(await changeMeetingDate(id, on as never)).toEqual(refused)
    }
    expect(packs.edit).not.toHaveBeenCalled()
  })
})
