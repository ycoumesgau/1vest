// @vitest-environment happy-dom
// PAR-27 « Agenda » (D2 v153 `PAR-27`, `PAR-27-etats` 6): what the address asks `core`, and the
// states of a refusal and of filters that hold no date.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Answer = { status: number; body?: { items: unknown[]; next: string | null } }
const calendar = vi.hoisted(() =>
  vi.fn((_query: Record<string, string>): Answer => ({ status: 200 })),
)
vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't' }),
  callCore: async (_path: string, init: { query: Record<string, string> }) => {
    const answer = calendar(init.query)
    return { status: answer.status, json: async () => answer.body }
  },
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: vi.fn() }),
  headers: async () => new Headers({ 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/agenda',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('../../../lib/core', () => ({
  partner: {
    catalogue: async () => [],
    holder: async () => null,
    firm: async () => null,
    holders: async () => null,
  },
}))
vi.mock('../../../lib/agenda-actions', () => ({
  openAgenda: async () => null,
  previewAgenda: async () => null,
  renewAgenda: async () => null,
  linkAgenda: async () => null,
  linkAgendaState: async () => null,
}))
vi.mock('../../../lib/session', () => ({
  session: async () => ({
    locale: 'fr',
    firmAdmin: false,
    me: { user: { id: 'u-julien', displayName: 'Julien Abadie' } },
  }),
}))

const { default: Agenda } = await import('./page')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
beforeEach(() => {
  calendar.mockReset()
  calendar.mockImplementation(() => ({ status: 200, body: { items: [], next: null } }))
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})
async function render(query: Record<string, string> = {}) {
  const node = await Agenda({ searchParams: Promise.resolve(query) })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s/g, ' ')
/** The query of the filtered read: the second call, the first being the scope's. */
const asked = () => calendar.mock.calls[1]?.[0] ?? {}

describe('PAR-27: what the address asks `core`', () => {
  it('« Ajouter à mon agenda » beside the scope, for the request’s device (D2 v157 `PAR-27`)', async () => {
    await render()
    const tools = document.querySelector('.par-agenda__tools')
    const button = tools?.lastElementChild as HTMLButtonElement
    expect(tools?.firstElementChild?.matches('.iv-segmented')).toBe(true)
    expect(button.textContent).toBe('Ajouter à mon agenda')
    await act(async () => button.click())
    const dialog = document.querySelector('[role="dialog"]')
    expect(
      dialog?.textContent?.includes('Recevoir les échéances de vos clients dans votre agenda'),
    ).toBe(true)
    expect(dialog?.textContent?.includes('Recommandé sur ce PC')).toBe(true)
  })

  it('« Mes clients » by default, for an adviser', async () => {
    await render()
    expect(asked()).toMatchObject({ scope: 'mine' })
    expect('adviserId' in asked()).toBe(false)
  })

  it('« Tout le cabinet » from the scope switch', async () => {
    await render({ perimetre: 'cabinet' })
    expect(asked()).toMatchObject({ scope: 'all' })
  })

  it('oneself as referent adviser is « Mes clients »; a colleague, his clients over the firm', async () => {
    await render({ perimetre: 'cabinet', conseiller: 'u-julien' })
    expect(asked()).toMatchObject({ scope: 'mine' })
    expect('adviserId' in asked()).toBe(false)
    act(() => root?.unmount())
    calendar.mock.calls.length = 0
    await render({ conseiller: 'u-nadia' })
    expect(asked()).toMatchObject({ scope: 'all', adviserId: 'u-nadia' })
  })

  it('sends the client, the fund and a kind it offers, a redemption included (#439)', async () => {
    await render({ client: 'h-1', fonds: 'f-1', type: 'distribution' })
    expect(asked()).toMatchObject({ holderId: 'h-1', fundId: 'f-1', kind: 'distribution' })
    act(() => root?.unmount())
    calendar.mock.calls.length = 0
    await render({ type: 'redemption' })
    expect(asked()).toMatchObject({ kind: 'redemption' })
    act(() => root?.unmount())
    calendar.mock.calls.length = 0
    await render({ type: 'pay' })
    expect('kind' in asked()).toBe(false)
  })
})

describe('PAR-27: a refusal, and filters with no date', () => {
  it('a client outside the scope asked: no date for these filters, the filters still drawn', async () => {
    calendar.mockImplementation((query) =>
      query.holderId ? { status: 404 } : { status: 200, body: { items: [], next: null } },
    )
    await render({ client: 'h-colleague' })
    expect(text(document.body).includes('Aucune échéance annoncée pour ces filtres.')).toBe(true)
    expect(text(document.body).includes('Effacer les filtres')).toBe(true)
    expect(document.querySelector('[name="type"]') !== null).toBe(true)
    expect(text(document.body).includes('ne vous est pas ouverte')).toBe(false)
  })

  it('a refusal of the scope itself: the page is not open', async () => {
    calendar.mockImplementation(() => ({ status: 404 }))
    await render({ conseiller: 'u-elsewhere' })
    expect(text(document.body).includes('ne vous est pas ouverte')).toBe(true)
  })
})
