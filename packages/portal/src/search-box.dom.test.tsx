// @vitest-environment happy-dom
// BO-11 « Recherche » (D3 v160 `BO-11-recherche`, `-etats`): the field read as it is typed, its
// list by kind, its keys, and what each line opens.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { linesOf, marked, OfficeSearch, type SearchAnswer } from './search-box'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const pushed = vi.hoisted(() => [] as string[])
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: (href: string) => pushed.push(href) }),
}))

const ANSWER: SearchAnswer = {
  q: 'mont',
  searched: ['person', 'entity', 'group', 'subscription', 'fund'],
  groups: [
    // Out of order on purpose: the list keeps the fixed order of the kinds.
    { kind: 'group', total: 1, items: [{ id: 'g1', name: 'Groupe Montclar', entities: 2 }] },
    {
      kind: 'entity',
      total: 5,
      items: [
        {
          id: 'e1',
          name: 'SC Montclar Patrimoine',
          clientGroup: 'Groupe Montclar',
          fileStatus: 'approved',
        },
        { id: 'e2', name: 'Montclar SAS', clientGroup: null, fileStatus: null },
        { id: 'e3', name: 'Montclar SARL', clientGroup: null, fileStatus: null },
      ],
    },
    {
      kind: 'fund',
      total: 1,
      items: [
        {
          id: 'f1',
          name: 'Montagne Fund',
          legalForm: 'FCPR fiscal',
          institutional: false,
          subscribing: true,
          status: 'open',
          isin: null,
        },
      ],
    },
  ],
  opens: { fund: false },
}

let root: Root | undefined
let asked: string[] = []
let answer: () => Response = () => Response.json(ANSWER)

beforeEach(() => {
  vi.useFakeTimers()
  asked = []
  pushed.length = 0
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    return answer()
  })
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const q = <T extends Element>(s: string) => document.querySelector<T>(s)
function render() {
  const div = document.createElement('div')
  document.body.append(div)
  act(() => {
    root = createRoot(div)
    root.render(
      <OfficeSearch label="Rechercher une personne" placeholder="Rechercher" locale="fr" />,
    )
  })
  return q<HTMLInputElement>('input') as HTMLInputElement
}
async function type(input: HTMLInputElement, text: string, wait = 300) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    input.focus()
    set?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(wait)
  })
}
const key = (input: HTMLInputElement, k: string) =>
  act(() => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))
  })

describe('BO-11 « Recherche »', () => {
  it('asks nothing under two characters, and 300 ms after the last key', async () => {
    const input = render()
    await type(input, 'm')
    expect(asked).toEqual([])
    expect(q('[role="status"]')?.textContent).toContain('Saisissez au moins 2 caractères.')
    // A message is no list: the field says nothing is expanded.
    expect(input.getAttribute('aria-expanded')).toBe('false')
    await type(input, 'mon', 299)
    expect(asked).toEqual([])
    await type(input, 'mont')
    expect(asked).toEqual(['/auth/recherche?q=mont'])
  })

  it('lists the kinds in their order, three lines each, then « Voir les n »', async () => {
    const input = render()
    await type(input, 'mont')
    const titles = [...document.querySelectorAll('.bo-sp__group > span:first-child')].map(
      (e) => e.textContent,
    )
    expect(titles).toEqual(['Entités', 'Groupes clients', 'Fonds'])
    expect(q('.bo-sp__optmore')?.textContent).toBe('Voir les 5 entités')
    // The region counts what was found, not the lines drawn (#914 state 5).
    expect(q('[role="status"].iv-sr')?.textContent).toBe('7 résultats, les flèches les parcourent.')
    expect(q('.bo-sp__foot .iv-keys')?.textContent).toContain('parcourir')
    expect(q('.bo-sp__opt mark')?.textContent).toBe('Mont')
    expect(input.getAttribute('aria-expanded')).toBe('true')
    // The firms were not searched: the line under the list says it.
    expect(q('.bo-sp__foot')?.textContent).toContain('ne sont pas cherchés')
  })

  it('moves with the arrows across the kinds, opens the active line on Enter', async () => {
    const input = render()
    await type(input, 'mont')
    for (let i = 0; i < 4; i++) key(input, 'ArrowDown')
    // « Voir les n … » is the last option of its kind (D3 v208, #914 state 5).
    expect(q('.bo-sp__opt.is-active')?.textContent).toBe('Voir les 5 entités')
    key(input, 'ArrowDown')
    expect(input.getAttribute('aria-activedescendant')).toBe(q('.bo-sp__opt.is-active')?.id)
    expect(q('.bo-sp__opt.is-active')?.textContent).toContain('Groupe Montclar')
    key(input, 'Enter')
    expect(pushed).toEqual(['/investisseurs?groupe=Groupe+Montclar'])
  })

  it('opens « Voir les n … » on Enter, the list filtered by the text', async () => {
    const input = render()
    await type(input, 'mont')
    for (let i = 0; i < 4; i++) key(input, 'ArrowDown')
    key(input, 'Enter')
    expect(pushed).toEqual(['/investisseurs?q=mont&type=entite'])
  })

  it('says « Recherche en cours… » past a second, the previous list faded and shut', async () => {
    const input = render()
    await type(input, 'mont')
    let release: (r: Response) => void = () => undefined
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url)
      return new Promise<Response>((resolve) => {
        release = resolve
      })
    })
    await type(input, 'monta', 300 + 999)
    expect(q('.bo-sp__busy')).toBe(null)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(q('.bo-sp__busy')?.textContent).toBe('Recherche en cours…')
    expect(q('[role="status"].iv-sr')?.textContent).toBe('Recherche en cours…')
    expect(document.querySelectorAll('.bo-sp__opt.is-stale').length).toBeGreaterThan(0)
    key(input, 'ArrowDown')
    // The arrows do not move in a list being replaced.
    expect(q('.bo-sp__opt.is-active')).toBe(null)
    key(input, 'Enter')
    ;(q('.bo-sp__opt') as HTMLElement).click()
    expect(pushed).toEqual([])
    await act(async () => release(Response.json({ ...ANSWER, q: 'monta' })))
    expect(q('.bo-sp__busy')).toBe(null)
    expect(q('.bo-sp__opt.is-stale')).toBe(null)
  })

  it('opens nothing on Enter while slow, even back on the text last answered', async () => {
    const input = render()
    await type(input, 'mont')
    await type(input, 'monta', 10)
    vi.stubGlobal('fetch', async () => new Promise<Response>(() => undefined))
    // Back to « mont »: the answer shown is for this text, yet a new search is waiting.
    await type(input, 'mont', 1301)
    expect(q('.bo-sp__busy')?.textContent).toBe('Recherche en cours…')
    key(input, 'Enter')
    expect(pushed).toEqual([])
  })

  it('closes on Escape keeping the text, then clears it', async () => {
    const input = render()
    await type(input, 'mont')
    key(input, 'Escape')
    expect(q('[role="listbox"]')).toBe(null)
    expect(input.value).toBe('mont')
    key(input, 'Escape')
    expect(input.value).toBe('')
  })

  it('opens nothing on Enter while the text is not the one the list answers', async () => {
    const input = render()
    await type(input, 'mont')
    await type(input, 'monta', 100)
    key(input, 'Enter')
    expect(pushed).toEqual([])
  })

  it('keeps the latest text’s answer, an earlier one arriving after it', async () => {
    let release: (r: Response) => void = () => undefined
    let calls = 0
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      asked.push(url)
      calls += 1
      if (calls === 1)
        return new Promise<Response>((resolve, reject) => {
          release = resolve
          init?.signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError')))
        })
      return Response.json({ ...ANSWER, q: 'zz', groups: [] })
    })
    const input = render()
    await type(input, 'mont')
    await type(input, 'zz')
    await act(async () => release(Response.json(ANSWER)))
    expect(q('[role="listbox"]')).toBe(null)
    expect(q('[role="status"]')?.textContent).toContain('Aucun résultat pour « zz ».')
  })

  it('sends to the sign-in page when the session has ended', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    answer = () => new Response(null, { status: 401 })
    const input = render()
    await type(input, 'mont')
    expect(assign).toHaveBeenCalledWith('/connexion')
    answer = () => Response.json(ANSWER)
  })

  it('says, without the hint, which kinds a role without firms searched', async () => {
    answer = () =>
      Response.json({ ...ANSWER, q: 'hél', groups: [], searched: ['person', 'entity', 'fund'] })
    const input = render()
    await type(input, 'hél')
    const panel = q('.bo-searchpanel')?.textContent ?? ''
    expect(panel.includes('Vérifiez l’orthographe')).toBe(false)
    expect(q('.bo-sp__foot')?.querySelectorAll('p').length).toBe(1)
    expect(q('.bo-sp__foot')?.textContent).toContain('ne sont pas cherchés')
    // A text too short then keeps the kinds the last answer searched.
    await type(input, 'h')
    expect(q('.bo-sp__foot')?.textContent).toContain('ne sont pas cherchés')
    answer = () => Response.json(ANSWER)
  })

  it('says when nothing is found, and when the search does not answer', async () => {
    answer = () => Response.json({ ...ANSWER, q: 'zz', groups: [], searched: ['person', 'firm'] })
    const input = render()
    await type(input, 'zz')
    expect(q('[role="status"]')?.textContent).toContain('Aucun résultat pour « zz ».')
    expect(q('.bo-sp__msg .iv-nowrap')?.textContent).toBe('SOUS-471FF5FB')
    answer = () => new Response(null, { status: 500 })
    await type(input, 'zzz')
    expect(q('[role="status"]')?.textContent).toContain('ne répond pas')
    answer = () => Response.json(ANSWER)
  })
})

describe('linesOf', () => {
  it('opens a fund’s page only for who may open it (#897)', () => {
    const fund = (opens: boolean) =>
      linesOf({ ...ANSWER, opens: { fund: opens } }, 'fr').find((g) => g.kind === 'fund')?.lines[0]
        ?.href
    expect(fund(true)).toBe('/fonds/f1')
    // Under its name, BO-60's form and word (D3 v208, #914 state 3).
    const sub = (over: Record<string, unknown>) =>
      linesOf(
        {
          ...ANSWER,
          groups: [
            {
              kind: 'fund',
              total: 1,
              items: [{ ...(ANSWER.groups[2]?.items[0] as object), ...over }],
            },
          ],
        },
        'fr',
      )[0]
        ?.lines[0]?.sub?.toString()
        .replace(/\u00a0/g, ' ')
    expect(sub({})).toBe('FCPR fiscal · Souscription ouverte')
    expect(sub({ status: 'liquidation' })).toBe('FCPR fiscal · Liquidation')
    expect(sub({ institutional: true })).toBe('Réservé aux institutionnels')
    expect(sub({ subscribing: false })).toBe('FCPR fiscal · Souscription fermée')
    expect(sub({ status: 'closed' })).toBe('FCPR fiscal · Souscription fermée')
    expect(sub({ isEltif: true })).toBe('ELTIF · Souscription ouverte')
    expect(sub({ legalForm: null })).toBe('Forme non publiée · Souscription ouverte')

    expect(fund(false)).toBe('/fonds?q=Montagne+Fund')
  })

  it('marks the match, accents and case aside', () => {
    const html = (n: ReturnType<typeof marked>) => {
      const div = document.createElement('div')
      const r = createRoot(div)
      act(() => r.render(<span>{n}</span>))
      const out = div.firstElementChild?.innerHTML ?? ''
      act(() => r.unmount())
      return out
    }
    expect(html(marked('Hélianthe Patrimoine', 'hel'))).toBe('<mark>Hél</mark>ianthe Patrimoine')
    expect(html(marked('Camille', 'zz'))).toBe('Camille')
  })
})
