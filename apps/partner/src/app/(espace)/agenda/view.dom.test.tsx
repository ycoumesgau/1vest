// @vitest-environment happy-dom
// PAR-27 « Affichage » (D2 v157 `PAR-27-etats` 11): the change of view goes to the address at
// once, the month dropped and the filters kept, and is kept for the session without holding it.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const push = vi.hoisted(() => vi.fn())
const remember = vi.hoisted(() => vi.fn(async (_view: string) => {}))
const set = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/agenda',
  useSearchParams: () => new URLSearchParams('vue=mois&mois=2027-01&client=h-1&periode=12-mois'),
}))
vi.mock('next/headers', () => ({ cookies: async () => ({ set }) }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

describe('« Affichage »', () => {
  it('goes to the list at once, the filters and « Période » kept, even if the session fails', async () => {
    vi.doMock('./actions', () => ({ rememberView: remember }))
    const { AgendaView } = await import('../../../components/agenda')
    remember.mockRejectedValueOnce(new Error('offline'))
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.firstElementChild as HTMLElement)
    act(() =>
      root?.render(
        <AgendaView value="month" texts={{ label: 'Affichage', list: 'Liste', month: 'Mois' }} />,
      ),
    )
    const list = [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(
      (b) => b.textContent === 'Liste',
    )
    await act(async () => list?.click())
    expect(push).toHaveBeenCalledWith('/agenda?vue=liste&client=h-1&periode=12-mois', {
      scroll: false,
    })
    expect(remember).toHaveBeenCalledWith('list')
    // The choice shows before the page comes.
    expect(list?.getAttribute('aria-checked')).toBe('true')
    vi.doUnmock('./actions')
  })

  it('keeps the view for the browser’s session, on the agenda only', async () => {
    const { rememberView } = await vi.importActual<typeof import('./actions')>('./actions')
    await rememberView('month')
    expect(set).toHaveBeenCalledWith('par_agenda_view', 'mois', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/agenda',
    })
    await rememberView('list')
    expect(set).toHaveBeenLastCalledWith('par_agenda_view', 'liste', expect.anything())
  })

  it('the calendar’s arrows go to the month in the address, the filters kept', async () => {
    const { AgendaMonth } = await import('../../../components/agenda')
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.firstElementChild as HTMLElement)
    act(() => root?.render(<AgendaMonth month="2027-01" today="2026-11-27" events={[]} />))
    const next = document.querySelector<HTMLButtonElement>('[aria-label^="Mois suivant"]')
    await act(async () => next?.click())
    expect(push).toHaveBeenCalledWith('/agenda?vue=mois&mois=2027-02&client=h-1&periode=12-mois', {
      scroll: false,
    })
  })
})
