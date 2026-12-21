import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({ callCore: vi.fn() }))
vi.mock('@1vest/portal/server', () => ({
  callCore: core.callCore,
  caller: async () => ({ session: 's' }),
}))

const { formOf, fundList, fundMatches, groupOf, hourText, windowOf } = await import('./fund-list')
type FundListItem = import('./fund-list').FundListItem

const fund = (over: Partial<FundListItem> = {}): FundListItem => ({
  id: 'f1',
  name: '1vest Capital Europe 3',
  shortName: 'VCE 3',
  legalForm: 'FCPR fiscal',
  fundType: 'evergreen',
  isEltif: false,
  status: 'open',
  openForSubscription: true,
  dealingCalendar: { subscriptionEnd: null },
  subscribing: true,
  shareClasses: [{ id: 'c1', code: 'A', isin: 'FR1V63091634', status: 'published' }],
  ...over,
})

/** BO-60 « Fonds » (D3 v160): where a fund stands, its window, its form, the search. */
describe('BO-60', () => {
  it('groups a fund: an LP example, open, closed (or not subscribing as core says), its liquidation', () => {
    expect(groupOf(fund())).toBe('open')
    expect(groupOf(fund({ institutional: true }))).toBe('institutional')
    expect(groupOf(fund({ subscribing: false }))).toBe('closed')
    expect(groupOf(fund({ subscribing: undefined }))).toBe('closed')
    expect(groupOf(fund({ status: 'closed' }))).toBe('closed')
    for (const s of ['pre_liquidation', 'liquidation', 'liquidated']) {
      expect(groupOf(fund({ status: s }))).toBe(s)
    }
  })

  it('says the window: no end for an evergreen, its end, or that none is published', () => {
    expect(windowOf(fund(), 'open')).toEqual({ key: 'bo.funds.window.no_end', sub: null })
    expect(windowOf(fund({ dealingCalendar: { subscriptionEnd: '2027-04-30' } }), 'open')).toEqual({
      key: 'bo.funds.window.open',
      sub: { key: 'bo.funds.window.until', date: '2027-04-30' },
    })
    expect(windowOf(fund({ fundType: 'closed_ended' }), 'open').sub?.key).toBe(
      'bo.funds.window.end_unpublished',
    )
    expect(windowOf(fund(), 'closed').key).toBe('bo.funds.window.closed')
    expect(windowOf(fund(), 'institutional').key).toBe('bo.funds.window.invitation')
  })

  it('finds a fund by its name, its short name or a class’s ISIN, without case or accent', () => {
    expect(fundMatches(fund(), 'capital')).toBe(true)
    expect(fundMatches(fund(), 'vce')).toBe(true)
    expect(fundMatches(fund(), 'fr1v63 091634')).toBe(true)
    expect(fundMatches(fund({ name: 'Territoires & Industries' }), 'territoires')).toBe(true)
    expect(fundMatches(fund(), 'FR0099')).toBe(false)
    expect(fundMatches(fund(), '  ')).toBe(true)
  })

  it('says the form and the hour as the frame does', () => {
    expect(formOf(fund())).toEqual({ key: 'bo.funds.form', form: 'FCPR fiscal' })
    expect(formOf(fund({ isEltif: true })).key).toBe('bo.funds.form.eltif')
    expect(formOf(fund({ legalForm: null })).key).toBe('bo.funds.form.unpublished')
    expect(formOf(fund({ fundType: 'closed_ended', legalForm: 'FCPI' }))).toEqual({
      key: 'bo.funds.form',
      form: 'FCPI',
    })
    expect(hourText('12:00', 'fr')).toBe('12 h')
    expect(hourText('09:30', 'fr')).toBe('9 h 30')
    expect(hourText('12:00', 'en')).toBe('12:00')
  })
})

/** `core`'s list read page after page, with what the head and the rows may open. */
describe('fundList', () => {
  const answer = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status })
  beforeEach(() => core.callCore.mockReset())

  it('follows the cursor and keeps what core says the staff may open', async () => {
    core.callCore
      .mockResolvedValueOnce(
        answer(200, { items: [fund()], next: 'f1', may: { fund: true, nav: false, events: true } }),
      )
      .mockResolvedValueOnce(
        answer(200, {
          items: [fund({ id: 'f2' })],
          next: null,
          may: { fund: true, nav: false, events: true },
        }),
      )
    const read = await fundList()
    expect(read).toEqual({
      items: [fund(), fund({ id: 'f2' })],
      may: { fund: true, nav: false, events: true },
    })
    expect(core.callCore).toHaveBeenCalledTimes(2)
    expect(core.callCore.mock.calls[0]?.[1].query).toEqual({ open: 'false', limit: '100' })
    expect(core.callCore.mock.calls[1]?.[1].query).toEqual({
      open: 'false',
      limit: '100',
      cursor: 'f1',
    })
  })

  it('is null on a 404 and unavailable on another failure', async () => {
    core.callCore.mockResolvedValueOnce(answer(404))
    expect(await fundList()).toBe(null)
    core.callCore.mockResolvedValueOnce(answer(500))
    expect(await fundList()).toBe('unavailable')
  })
})
