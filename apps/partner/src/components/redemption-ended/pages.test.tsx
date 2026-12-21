// The tabs that open an ended request's panel (D2 v182 `PAR-21-rachat-fin`): a client's
// « Portefeuille » and « Activité », and a household's, each with the address it closes to.
import { isValidElement, type ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
}))
vi.mock('../../lib/client', () => ({ clientRecord: async () => ({ holder: {} }) }))
vi.mock('../../lib/session', () => ({ session: async () => ({ locale: 'fr' }) }))
vi.mock('../client-tab/portefeuille', () => ({ ClientPortfolioTab: () => null }))
vi.mock('../client-tab/activite', () => ({ ClientActivityTab: () => null }))
vi.mock('../household-tabs', () => ({ HouseholdTab: () => null }))
const Panel = vi.hoisted(() => () => null)
vi.mock('./panel', () => ({ EndedRequestPanel: Panel }))

const Portfolio = (await import('../../app/(espace)/clients/[id]/portefeuille/page')).default
const Activity = (await import('../../app/(espace)/clients/[id]/activite/page')).default
const HouseholdPortfolio = (
  await import('../../app/(espace)/clients/foyers/[id]/portefeuille/page')
).default
const HouseholdActivity = (await import('../../app/(espace)/clients/foyers/[id]/activite/page'))
  .default

type Props = { requestId?: string; holderIds: string[]; close: string }
const panelOf = (node: unknown): Props | undefined => {
  if (!isValidElement(node)) return undefined
  const element = node as ReactElement<{ children?: unknown }>
  if (element.type === Panel) return element.props as unknown as Props
  const children = element.props.children
  for (const child of Array.isArray(children) ? children : [children]) {
    const found = panelOf(child)
    if (found) return found
  }
  return undefined
}
const args = (id: string, query: Record<string, string>) => ({
  params: Promise.resolve({ id }),
  searchParams: Promise.resolve(query),
})

describe('the panel of an ended request over a tab (D2 v182)', () => {
  it('a client’s « Portefeuille », the detailed view kept under it', async () => {
    expect(panelOf(await Portfolio(args('h-camille', { rachat: 'r-7' })))).toEqual({
      requestId: 'r-7',
      holderIds: ['h-camille'],
      close: '/clients/h-camille/portefeuille',
    })
    expect(
      panelOf(await Portfolio(args('h-camille', { rachat: 'r-7', vue: 'detaillee' })))?.close,
    ).toBe('/clients/h-camille/portefeuille?vue=detaillee')
  })

  it('a client’s « Activité »', async () => {
    expect(panelOf(await Activity(args('h-camille', { rachat: 'r-7' })))).toEqual({
      requestId: 'r-7',
      holderIds: ['h-camille'],
      close: '/clients/h-camille/activite',
    })
  })

  it('a household’s two tabs, for any of its members', async () => {
    for (const [Page, tab] of [
      [HouseholdPortfolio, 'portefeuille'],
      [HouseholdActivity, 'activite'],
    ] as const) {
      const node = (await Page(args('m-lescure', { rachat: 'r-7' }))) as ReactElement<{
        after: (ids: string[]) => unknown
      }>
      expect(panelOf(node.props.after(['h-a', 'h-b']))).toEqual({
        requestId: 'r-7',
        holderIds: ['h-a', 'h-b'],
        close: `/clients/foyers/m-lescure/${tab}`,
      })
    }
  })
})
