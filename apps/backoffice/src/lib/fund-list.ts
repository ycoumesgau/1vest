import { type FundGroup, fundGroupOf } from '@1vest/portal/fund-group'
import { callCore, caller } from '@1vest/portal/server'
import { UNAVAILABLE, type Unavailable } from './funds'

/**
 * BO-60 « Fonds » (D3 v160 `BO-60-fonds`, `-etats`, `-390`; #572 step 4): every fund of the
 * demonstration, grouped by where it stands, with its subscription window, its next date and
 * its classes' ISIN codes, as `core` serves them to the back office (`GET funds?open=false`).
 */
export type FundListClass = { id: string; code: string; isin: string | null; status: string }
export type NextDate =
  | { kind: 'centralisation'; day: string; time: string }
  | { kind: 'capital_call' | 'distribution' | 'assembly'; day: string; example: boolean }
export type FundListItem = {
  id: string
  name: string
  shortName: string | null
  legalForm: string | null
  fundType: string | null
  isEltif: boolean
  status: 'open' | 'closed' | 'pre_liquidation' | 'liquidation' | 'liquidated' | string
  openForSubscription: boolean
  dealingCalendar: { subscriptionEnd?: string | null } | null
  institutional?: boolean
  /** Whether it takes subscriptions now, as `core` checks an order (its day, not the page's). */
  subscribing?: boolean
  nextDate?: NextDate | null
  shareClasses: FundListClass[]
}
export type FundListMay = { fund: boolean; nav: boolean; events: boolean }
export type FundList = { items: FundListItem[]; may: FundListMay }

/**
 * Every fund, open or not, page after page; `UNAVAILABLE` when `core` cannot answer. Ten pages of
 * a hundred bound the loop (48 funds in the demonstration).
 */
export async function fundList(): Promise<FundList | null | Unavailable> {
  const items: FundListItem[] = []
  let may: FundListMay = { fund: false, nav: false, events: false }
  let cursor: string | null = null
  for (let page = 0; page < 10; page++) {
    const query: Record<string, string> = { open: 'false', limit: '100' }
    if (cursor) query.cursor = cursor
    const response = await callCore('backoffice/funds', { ...(await caller()), query })
    if (response.status === 404) return null
    if (response.status !== 200) return UNAVAILABLE
    const body = (await response.json()) as {
      items: FundListItem[]
      next: string | null
      may?: FundListMay
    }
    items.push(...body.items)
    if (body.may) may = body.may
    cursor = body.next
    if (!cursor) break
  }
  return { items, may }
}

/** The groups, in the frame's order, and where a fund stands: the portal's rule, BO-11's too. */
export { FUND_GROUPS, type FundGroup } from '@1vest/portal/fund-group'

export function groupOf(f: FundListItem): FundGroup {
  return fundGroupOf(f)
}

/** « Fenêtre de souscription »: its key and, for an open fund, its end or why none is said. */
export function windowOf(
  f: FundListItem,
  group: FundGroup,
): { key: string; sub: { key: string; date?: string } | null } {
  if (group === 'institutional') return { key: 'bo.funds.window.invitation', sub: null }
  if (group !== 'open') return { key: 'bo.funds.window.closed', sub: null }
  const end = f.dealingCalendar?.subscriptionEnd
  if (typeof end === 'string') {
    return { key: 'bo.funds.window.open', sub: { key: 'bo.funds.window.until', date: end } }
  }
  if (f.fundType === 'evergreen') return { key: 'bo.funds.window.no_end', sub: null }
  return { key: 'bo.funds.window.open', sub: { key: 'bo.funds.window.end_unpublished' } }
}

/** « 12 h », « 12 h 30 », « 12:30 » in English. */
export function hourText(time: string, locale: 'fr' | 'en') {
  const [h = '', m = '00'] = time.split(':')
  if (locale === 'en') return `${Number(h)}:${m}`
  return m === '00' ? `${Number(h)} h` : `${Number(h)} h ${m}`
}

/** Folded for the search: no case, no accent. */
const folded = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** « Nom ou code ISIN »: its name, its short name, or the ISIN of one of its classes. */
export function fundMatches(f: FundListItem, q: string) {
  const wanted = folded(q.trim())
  if (!wanted) return true
  const compact = wanted.replace(/\s+/g, '')
  return (
    folded(f.name).includes(wanted) ||
    (f.shortName ? folded(f.shortName).includes(wanted) : false) ||
    f.shareClasses.some((c) => c.isin && folded(c.isin).includes(compact))
  )
}

/** The form under the name: « FCPR evergreen », « ELTIF », or « Forme non publiée ». */
export function formOf(f: FundListItem): { key: string; form?: string } {
  if (f.isEltif) return { key: 'bo.funds.form.eltif' }
  if (!f.legalForm) return { key: 'bo.funds.form.unpublished' }
  // The stored form as it is (D3 v208 draws VCE 3's « FCPR fiscal », #909 point 5).
  return { key: 'bo.funds.form', form: f.legalForm }
}
