// @vitest-environment happy-dom
// « Vues épinglées » on a home (#447, #491, #492): INV-10 as D1 v241 draws it, PAR-10 as D2 v159
// does; a view filled now, one today's rights refuse, « Retirer » with « Annuler », the PDF.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type PinItem, PinnedViews, UNDO_MS } from './pinned'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: nav.refresh, push: nav.push }),
}))

const A = '0b6f2c4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
const B = '1b6f2c4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f'

const filled: PinItem = {
  id: A,
  title: 'Vos principales expositions',
  pinnedAt: '2026-11-20T10:00:00.000Z',
  conversationId: null,
  toolCallId: 'c2',
  view: {
    title: 'Vos principales expositions',
    components: [
      {
        type: 'bar_chart',
        title: null,
        source: { tool: 'get_look_through', dataset: 'companies' },
        data: {
          kind: 'series',
          unit: 'EUR',
          estimate: true,
          asOf: '2026-06-30',
          items: [{ label: 'Feniolume', value: 5658 }],
        },
      },
    ],
  } as never,
}
const gone: PinItem = {
  id: B,
  title: 'Où en est votre souscription',
  pinnedAt: '2026-11-25T08:00:00.000Z',
  conversationId: null,
  toolCallId: 'c9',
  view: {
    error: 'view_refused',
    reason: 'out_of_reach',
    reasons: ['components.0: get_subscription answered not_found'],
  },
}

let root: Root | undefined
let calls: { method: string; url: string; keepalive?: boolean }[]
let answers: Record<string, Response[]>

beforeEach(() => {
  nav.refresh.mockReset()
  calls = []
  answers = {}
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    calls.push({ method, url, keepalive: init.keepalive })
    return answers[`${method} ${url}`]?.shift() ?? Response.json({})
  })
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const settle = async () => {
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 0)))
}

function mount(
  audience: 'investor' | 'partner',
  items: PinItem[] | null,
  more: { max?: number; loading?: boolean; failed?: boolean } = { max: 12 },
) {
  const host = document.createElement('div')
  host.className = 'iv-app'
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(<PinnedViews audience={audience} items={items} {...more} locale="fr" />))
  return host
}
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/[  ]/g, ' ')
const views = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('.iv-view')]
const buttons = (view: Element | undefined) => [
  ...(view?.querySelectorAll<HTMLButtonElement>('.iv-view__foot button') ?? []),
]
const press = async (view: Element | undefined, label: string) => {
  await act(async () =>
    buttons(view)
      .find((b) => b.textContent === label)
      ?.click(),
  )
}

describe('« Vues épinglées » on the investor’s home (D1 v241)', () => {
  it('lists the pins, the latest first: one filled now, one today’s rights refuse', () => {
    const host = mount('investor', [filled, gone])
    const section = host.querySelector('section#vues-epinglees')
    expect(text(section?.querySelector('h3.iv-t-title-3'))).toBe('Vues épinglées')
    expect(views(host).map((v) => v.querySelector('.iv-view__title')?.tagName)).toEqual([
      'H4',
      'H4',
    ])
    const [first, second] = views(host)
    expect(text(first?.querySelector('.iv-view__title'))).toContain('Où en est votre souscription')
    expect(text(first?.querySelector('.iv-view__head .iv-badge'))).toBe('Plus disponible')
    expect(text(first?.querySelector('.iv-view__body .iv-note'))).toBe(
      'Cette vue ne peut plus être remplie : vous n’avez plus accès à ce qu’elle montrait. Vous pouvez la retirer de votre accueil.',
    )
    expect(text(first?.querySelector('.iv-view__meta'))).toBe(
      'Épinglée le 25/11/2026 depuis une réponse de Claire.',
    )
    expect(buttons(first).map((b) => [b.textContent, b.className])).toEqual([
      ['Retirer', 'iv-button iv-button--secondary iv-button--sm'],
    ])
    expect(text(second?.querySelector('.iv-view__head .iv-view__pinned'))).toBe(
      'Épinglée à l’accueil',
    )
    expect(text(second?.querySelector('.iv-view__meta'))).toMatch(
      /^Épinglée depuis une réponse de Claire, mise à jour avec les derniers chiffres\. Estimation\. Chiffres au 30\/06\/2026\./,
    )
    expect(buttons(second).map((b) => [b.textContent, b.className])).toEqual([
      ['Exporter en PDF', 'iv-button iv-button--tertiary iv-button--sm'],
      ['Retirer', 'iv-button iv-button--secondary iv-button--sm'],
    ])
  })

  it('names each component’s place as its source, without a date its output alone gave', () => {
    const holdings = structuredClone(filled)
    ;(holdings.view as { components: { source: { tool: string } }[] }).components[0]!.source.tool =
      'get_portfolio'
    const host = mount('investor', [holdings])
    expect(
      text(views(host)[0]?.querySelector('.iv-view__meta')).endsWith(
        'Sources : Votre portefeuille.',
      ),
    ).toBe(true)
  })

  it('shows no section without a pin', () => {
    expect(mount('investor', []).innerHTML).toBe('')
  })

  it('keeps the section when the pins could not be read, with « Réessayer » (D1 v242)', async () => {
    const host = mount('investor', null)
    expect(text(host.querySelector('section#vues-epinglees h3'))).toBe('Vues épinglées')
    const banner = host.querySelector('#vues-epinglees .iv-banner--warning')
    expect(text(banner?.querySelector('b'))).toBe(
      'Les derniers chiffres n’ont pas pu être chargés.',
    )
    expect(text(banner).includes('Vos vues restent épinglées. Réessayez dans un instant.')).toBe(
      true,
    )
    await act(async () => banner?.querySelector('button')?.click())
    expect(nav.refresh).toHaveBeenCalledTimes(1)
  })
})

describe('« Vues épinglées » on the adviser’s home (D2 v159)', () => {
  it('counts the pins out of twelve, and says a refused view’s change of rights', () => {
    const host = mount('partner', [filled, gone])
    const section = host.querySelector('section#vues-epinglees')
    expect(text(section?.querySelector('h2.iv-t-headline'))).toBe('Vues épinglées')
    expect(views(host).map((v) => v.querySelector('.iv-view__title')?.tagName)).toEqual([
      'H3',
      'H3',
    ])
    expect(text(section?.querySelector('.iv-t-footnote'))).toBe(
      '2 sur 12 · épinglez une vue depuis une réponse de Claire',
    )
    const [first, second] = views(host)
    expect(text(first?.querySelector('.iv-view__head .iv-view__pinned'))).toBe(
      'Épinglée à l’accueil',
    )
    expect(text(first?.querySelector('.iv-view__body .iv-banner--warning b'))).toBe(
      'Cette vue ne peut plus s’afficher.',
    )
    expect(
      first
        ?.querySelector('.iv-banner--warning .iv-i')
        ?.getAttribute('style')
        ?.includes('--iv-icon-lock'),
    ).toBe(true)
    expect(text(first?.querySelector('.iv-view__meta'))).toBe(
      'Épinglée le 25/11/2026 depuis une réponse de Claire.',
    )
    expect(text(first?.querySelector('.iv-view__body .iv-banner__body'))).toBe(
      'Cette vue ne peut plus s’afficher.Vos droits ont changé depuis que vous l’avez épinglée, et ce qu’elle montrait n’est plus à votre portée. Retirez-la, ou posez une nouvelle question à Claire.',
    )
    expect(buttons(first).map((b) => b.textContent)).toEqual(['Retirer'])
    expect(text(second?.querySelector('.iv-view__meta'))).toMatch(
      /^Épinglée le 20\/11\/2026 depuis une réponse de Claire, recalculée avec les derniers chiffres à chaque ouverture de l’accueil\./,
    )
    expect(buttons(second).map((b) => [b.textContent, b.className])).toEqual([
      ['Exporter en PDF', 'iv-button iv-button--secondary iv-button--sm'],
      ['Retirer', 'iv-button iv-button--secondary iv-button--sm'],
    ])
  })

  it('counts out of core’s maximum, and none without it (#510)', () => {
    let host = mount('partner', [filled], { max: 20 })
    expect(text(host.querySelector('.iv-t-footnote')).startsWith('1 sur 20')).toBe(true)
    act(() => root?.unmount())
    host = mount('partner', [filled], {})
    expect(host.querySelector('.iv-t-footnote')).toBeNull()
  })

  it('shows each title first, its figures on their way (state 3, D0 v146)', () => {
    // Core's titles hold no view; a filled one waits too while the section is loading.
    const title = { ...gone, view: undefined }
    const host = mount('partner', [filled, title], { max: 12, loading: true })
    expect(views(host).map((v) => v.getAttribute('aria-busy'))).toEqual(['true', 'true'])
    const view = views(host)[1]
    expect(
      text(view?.querySelector('.iv-view__title')).includes('Vos principales expositions'),
    ).toBe(true)
    // D0 v146: the title alone in the head, no foot, a body of skeleton lines announced once.
    expect(view?.querySelector('.iv-view__head .iv-view__pinned')).toBeNull()
    expect(view?.querySelector('.iv-view__foot')).toBeNull()
    expect(buttons(view)).toEqual([])
    const body = view?.querySelector('.iv-view__body')
    expect(body?.getAttribute('role')).toBe('status')
    expect(text(body?.querySelector('.iv-sr'))).toBe(
      'Mise à jour de la vue avec les derniers chiffres.',
    )
    expect(body?.querySelectorAll('.iv-skeleton').length).toBe(5)
  })

  it('keeps each title when its figures could not be read, with « Réessayer » and « Retirer » (state 5)', async () => {
    const title = { ...filled, view: undefined }
    const host = mount('partner', [title], { max: 12, failed: true })
    const [view] = views(host)
    expect(text(view?.querySelector('.iv-view__head .iv-view__pinned'))).toBe(
      'Épinglée à l’accueil',
    )
    const banner = view?.querySelector('.iv-view__body .iv-banner--error')
    expect(text(banner?.querySelector('b'))).toBe(
      'Les derniers chiffres n’ont pas pu être chargés.',
    )
    expect(text(view?.querySelector('.iv-view__meta'))).toBe(
      'Épinglée le 20/11/2026 depuis une réponse de Claire.',
    )
    expect(buttons(view).map((b) => b.textContent)).toEqual(['Retirer'])
    expect(text(host.querySelector('.iv-t-footnote')).startsWith('1 sur 12')).toBe(true)
    await act(async () => banner?.querySelector('button')?.click())
    expect(nav.refresh).toHaveBeenCalledTimes(1)
  })

  it('offers « Réessayer » when the pins could not be read, never old figures', async () => {
    const host = mount('partner', null)
    const banner = host.querySelector('#vues-epinglees .iv-banner--error')
    expect(text(banner?.querySelector('b'))).toBe(
      'Les derniers chiffres n’ont pas pu être chargés.',
    )
    expect(host.querySelector('.iv-t-footnote')).toBeNull()
    await act(async () => banner?.querySelector('button')?.click())
    expect(nav.refresh).toHaveBeenCalledTimes(1)
  })
})

describe('« Retirer » and « Exporter en PDF » on a home', () => {
  it('takes the view away at once, « Annuler » puts it back at its place, and core is not asked', async () => {
    vi.useFakeTimers()
    const host = mount('partner', [filled, gone])
    await press(views(host)[1], 'Retirer')
    expect(views(host)).toHaveLength(1)
    expect(text(host.querySelector('.iv-t-footnote'))).toMatch(/^1 sur 12/)
    const toast = document.querySelector('.iv-toast')
    expect(text(toast)).toContain('Vue retirée de l’accueil.')
    await act(async () =>
      [...(toast?.querySelectorAll('button') ?? [])]
        .find((b) => b.textContent === 'Annuler')
        ?.click(),
    )
    expect(views(host).map((v) => text(v.querySelector('.iv-view__title')))).toEqual([
      expect.stringContaining('Où en est votre souscription'),
      expect.stringContaining('Vos principales expositions'),
    ])
    await act(async () => vi.advanceTimersByTime(UNDO_MS + 1))
    expect(calls.filter((c) => c.method === 'DELETE')).toEqual([])
    expect(document.querySelector('.iv-toast')).toBeNull()
  })

  it('unpins through core once « Annuler » has passed, and reads the home again', async () => {
    vi.useFakeTimers()
    const host = mount('investor', [filled])
    await press(views(host)[0], 'Retirer')
    expect(views(host)).toHaveLength(0)
    await act(async () => vi.advanceTimersByTime(UNDO_MS))
    vi.useRealTimers()
    await settle()
    expect(calls).toEqual([
      { method: 'DELETE', url: `/assistante/vues/pins/${A}`, keepalive: false },
    ])
    expect(nav.refresh).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.iv-toast')).toBeNull()
  })

  it('brings the view back with its message when core did not unpin it', async () => {
    vi.useFakeTimers()
    answers[`DELETE /assistante/vues/pins/${A}`] = [Response.json({}, { status: 502 })]
    const host = mount('partner', [filled])
    await press(views(host)[0], 'Retirer')
    await act(async () => vi.advanceTimersByTime(UNDO_MS))
    vi.useRealTimers()
    await settle()
    const [view] = views(host)
    expect(text(view?.querySelector('.iv-view__msg b'))).toBe(
      'La vue n’a pas pu être retirée de l’accueil.',
    )
    expect(buttons(view).map((b) => b.textContent)).toEqual(['Exporter en PDF', 'Retirer'])
    expect(nav.refresh).not.toHaveBeenCalled()
  })

  it('counts what the home shows once core has unpinned and the list is read again', async () => {
    vi.useFakeTimers()
    const host = mount('partner', [filled, gone])
    await press(views(host)[1], 'Retirer')
    await act(async () => vi.advanceTimersByTime(UNDO_MS))
    vi.useRealTimers()
    await settle()
    expect(nav.refresh).toHaveBeenCalledTimes(1)
    // The refreshed list, without the pin core no longer holds.
    act(() => root?.render(<PinnedViews audience="partner" items={[gone]} max={12} locale="fr" />))
    expect(views(host)).toHaveLength(1)
    expect(text(host.querySelector('.iv-t-footnote'))).toMatch(/^1 sur 12/)
  })

  it('stops offering « Annuler » once core is asked to unpin', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', () => new Promise<Response>(() => {}))
    const host = mount('partner', [filled])
    await press(views(host)[0], 'Retirer')
    expect(
      document.querySelector('.iv-toast .iv-i')?.getAttribute('style')?.includes('check-circle'),
    ).toBe(true)
    await act(async () => vi.advanceTimersByTime(UNDO_MS))
    expect(document.querySelector('.iv-toast')).toBeNull()
    expect(views(host)).toHaveLength(0)
  })

  it('dates a pin by its day in Paris', () => {
    const late = { ...gone, pinnedAt: '2026-11-30T23:30:00.000Z' }
    const host = mount('partner', [late])
    expect(text(views(host)[0]?.querySelector('.iv-view__meta'))).toMatch(
      /^Épinglée le 01\/12\/2026/,
    )
  })

  it('unpins what « Retirer » took away when the page is hidden for good', async () => {
    const host = mount('investor', [filled])
    await press(views(host)[0], 'Retirer')
    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(calls).toEqual([
      { method: 'DELETE', url: `/assistante/vues/pins/${A}`, keepalive: true },
    ])
  })

  it('takes a pin already gone (another tab) as unpinned, and reads the home again', async () => {
    vi.useFakeTimers()
    answers[`DELETE /assistante/vues/pins/${A}`] = [Response.json({}, { status: 404 })]
    const host = mount('partner', [filled])
    await press(views(host)[0], 'Retirer')
    await act(async () => vi.advanceTimersByTime(UNDO_MS))
    vi.useRealTimers()
    await settle()
    expect(views(host)).toHaveLength(0)
    expect(nav.refresh).toHaveBeenCalledTimes(1)
  })

  it('unpins what « Retirer » took away when the person leaves the home', async () => {
    const host = mount('partner', [filled])
    await press(views(host)[0], 'Retirer')
    act(() => root?.unmount())
    root = undefined
    expect(calls).toEqual([
      { method: 'DELETE', url: `/assistante/vues/pins/${A}`, keepalive: true },
    ])
  })

  it('prints the pin’s PDF, busy meanwhile, and offers « Réessayer » when it failed', async () => {
    let answer: (r: Response) => void = () => {}
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      calls.push({ method: init.method ?? 'GET', url })
      return new Promise<Response>((resolve) => {
        answer = resolve
      })
    })
    const host = mount('partner', [filled])
    await press(views(host)[0], 'Exporter en PDF')
    expect(calls).toEqual([{ method: 'GET', url: `/assistante/vues/pins/${A}/pdf?locale=fr` }])
    expect(buttons(views(host)[0]).map((b) => b.textContent)).toEqual([
      'Préparation du PDF…',
      'Retirer',
    ])
    await act(async () => answer(Response.json({ error: 'not_found' }, { status: 404 })))
    await settle()
    const [view] = views(host)
    expect(text(view?.querySelector('.iv-view__msg b'))).toBe('Le PDF n’a pas pu être préparé.')
    expect(buttons(view).map((b) => b.textContent)).toEqual(['Réessayer', 'Retirer'])
  })
})

describe('a refused pin, worded by core’s reason (D1 v243, D2 v161)', () => {
  const refused = (reason: string | undefined): PinItem => ({
    ...gone,
    view: { error: 'view_refused', ...(reason !== undefined && { reason }), reasons: [] },
  })
  const icon = (el: Element | null | undefined) =>
    /--iv-icon-([a-z-]+)/.exec(el?.getAttribute('style') ?? '')?.[1]

  it.each([
    [
      'out_of_reach',
      'lock',
      'Cette vue ne peut plus être remplie : vous n’avez plus accès à ce qu’elle montrait. Vous pouvez la retirer de votre accueil.',
    ],
    [
      'no_data',
      'info',
      'Cette vue ne peut plus être remplie : les chiffres qu’elle montrait ne sont plus publiés. Vous pouvez la retirer de votre accueil, ou poser à nouveau votre question à l’assistante.',
    ],
    [
      'invalid',
      'info',
      'Cette vue ne peut plus être remplie telle qu’elle a été créée. Vous pouvez la retirer de votre accueil, ou poser à nouveau votre question à l’assistante pour obtenir une vue à jour.',
    ],
  ])('the investor’s INV-10 says %s with its own words', (reason, name, words) => {
    const [view] = views(mount('investor', [refused(reason)]))
    expect(text(view?.querySelector('.iv-view__title'))).toContain('Où en est votre souscription')
    expect(text(view?.querySelector('.iv-view__head .iv-badge'))).toBe('Plus disponible')
    expect(text(view?.querySelector('.iv-view__body .iv-note span:not(.iv-i)'))).toBe(words)
    expect(icon(view?.querySelector('.iv-view__body .iv-note .iv-i'))).toBe(name)
    expect(view?.querySelector('.iv-view__body :is(svg, table, .iv-kpi)') === null).toBe(true)
    expect(text(view?.querySelector('.iv-view__meta'))).toBe(
      'Épinglée le 25/11/2026 depuis une réponse de Claire.',
    )
    expect(buttons(view).map((b) => b.textContent)).toEqual(['Retirer'])
  })

  it.each([
    [
      'out_of_reach',
      'lock',
      'Vos droits ont changé depuis que vous l’avez épinglée, et ce qu’elle montrait n’est plus à votre portée. Retirez-la, ou posez une nouvelle question à Claire.',
    ],
    [
      'no_data',
      'info',
      'Les données qu’elle montrait ne sont plus disponibles. Retirez-la, ou posez une nouvelle question à Claire.',
    ],
    [
      'invalid',
      'warning',
      'Elle ne peut plus être calculée telle qu’elle a été créée. Retirez-la, ou posez une nouvelle question à Claire.',
    ],
  ])('the adviser’s PAR-10 says %s with its own words', (reason, name, words) => {
    const [view] = views(mount('partner', [refused(reason)]))
    const banner = view?.querySelector('.iv-view__body .iv-banner--warning')
    expect(text(banner?.querySelector('b'))).toBe('Cette vue ne peut plus s’afficher.')
    expect(text(banner?.querySelector('.iv-banner__body'))).toBe(
      `Cette vue ne peut plus s’afficher.${words}`,
    )
    expect(icon(banner?.querySelector('.iv-i'))).toBe(name)
    expect(view?.querySelector('.iv-view__body :is(svg, table, .iv-kpi)') === null).toBe(true)
    expect(text(view?.querySelector('.iv-view__meta'))).toBe(
      'Épinglée le 25/11/2026 depuis une réponse de Claire.',
    )
    expect(buttons(view).map((b) => b.textContent)).toEqual(['Retirer'])
  })

  it.each([['unknown_reason'], [undefined]])(
    'gives a reason the portal does not know (%s) the words of invalid',
    (reason) => {
      const [investor] = views(mount('investor', [refused(reason)]))
      expect(text(investor?.querySelector('.iv-view__body .iv-note span:not(.iv-i)'))).toBe(
        'Cette vue ne peut plus être remplie telle qu’elle a été créée. Vous pouvez la retirer de votre accueil, ou poser à nouveau votre question à l’assistante pour obtenir une vue à jour.',
      )
      act(() => root?.unmount())
      root = undefined
      const [partner] = views(mount('partner', [refused(reason)]))
      expect(text(partner?.querySelector('.iv-banner--warning .iv-banner__body'))).toBe(
        'Cette vue ne peut plus s’afficher.Elle ne peut plus être calculée telle qu’elle a été créée. Retirez-la, ou posez une nouvelle question à Claire.',
      )
      expect(icon(partner?.querySelector('.iv-banner--warning .iv-i'))).toBe('warning')
    },
  )
})

describe('pinned charts side by side (the owner, 8 December 2026)', () => {
  const chart = (id: string, title: string): PinItem => ({ ...filled, id, title })
  const whole: PinItem = {
    ...filled,
    id: '2b6f2c4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f',
    title: 'Votre portefeuille par transparence',
    view: {
      title: 'Votre portefeuille par transparence',
      components: [
        ...(filled.view as { components: unknown[] }).components,
        ...(filled.view as { components: unknown[] }).components,
      ],
    } as never,
  }

  it.each(['investor', 'partner'] as const)(
    'keeps every pin on the %s home, each chart a cell of the grid, a whole view across',
    (audience) => {
      const host = mount(audience, [chart(A, 'Par secteur'), chart(B, 'Par société'), whole])
      const section = host.querySelector('section.iv-pins')
      const cells = [...(section?.querySelector('.iv-pins__grid')?.children ?? [])]
      expect(cells.length).toBe(3)
      expect(cells.every((c) => c.classList.contains('iv-view'))).toBe(true)
      expect(cells.map((c) => c.classList.contains('iv-view--pinnedwide'))).toEqual([
        true,
        false,
        false,
      ])
      // A view pinned whole: its charts in one row of parts (D0 v146).
      expect(cells[0]?.querySelectorAll('.iv-view__parts > .iv-view__part').length).toBe(2)
    },
  )
})
