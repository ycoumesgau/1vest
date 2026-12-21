// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}))

const { SubmitOnce } = await import('./client')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: ReturnType<typeof createRoot> | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

describe('SubmitOnce while its form is on its way (BO-41 « Accepter », J2 and J10’s replay)', () => {
  it('sends its own field once, says it is busy, and sends again once the page is back', async () => {
    const sent: (string | null)[] = []
    let answer = () => {}
    const action = (data: FormData) => {
      sent.push(data.get('action') as string | null)
      return new Promise<void>((done) => {
        answer = done
      })
    }
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() =>
      root?.render(
        h(
          'form',
          { action },
          h(SubmitOnce, { name: 'action', value: 'accept', className: 'b', label: 'Accepter' }),
        ),
      ),
    )
    const button = () => document.querySelector('button') as HTMLButtonElement
    await act(async () => button().click())
    expect(button().getAttribute('aria-busy')).toBe('true')
    // Pressed again before the answer, as the replay did (three times in 2.6 s): nothing more.
    await act(async () => button().click())
    await act(async () => button().click())
    expect(sent).toEqual(['accept'])
    await act(async () => answer())
    expect(button().getAttribute('aria-busy')).toBe(null)
    await act(async () => button().click())
    expect(sent).toEqual(['accept', 'accept'])
  })
})

describe('SubmitOnce not to be sent yet (BO-21 before every check is looked at)', () => {
  it('is disabled, and sends nothing', async () => {
    const sent: string[] = []
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() =>
      root?.render(
        h(
          'form',
          { action: () => void sent.push('check') },
          h(SubmitOnce, { className: 'b', label: 'Valider', disabled: true }),
        ),
      ),
    )
    const button = document.querySelector('button') as HTMLButtonElement
    expect(button.disabled).toBe(true)
    await act(async () => button.click())
    expect(sent).toEqual([])
  })
})

const DIR = join(import.meta.dirname, '../conformite/dossiers/[id]')

describe('BO-41’s and BO-21’s buttons pressed during a guided journey', () => {
  it('send once: « Accepter » a piece, « Valider le bloc », « Valider la souscription »', () => {
    const file = (name: string) => readFileSync(join(DIR, name), 'utf8')
    expect(/<SubmitOnce\s+name="action"\s+value="accept"/.test(file('parts.tsx'))).toBe(true)
    expect(
      /<SubmitOnce[^>]*label=\{say\('bo\.update\.validate'\)\}/s.test(file('update-parts.tsx')),
    ).toBe(true)
    // BO-21's « Valider la souscription », sent twice by J3's replay: « L'état a changé ».
    const order = readFileSync(join(import.meta.dirname, '../souscriptions/[id]/page.tsx'), 'utf8')
    expect(
      /value="check"[\s\S]{0,400}<SubmitOnce\s+label=\{say\('bo\.sub\.check'\)\}/.test(order),
    ).toBe(true)
  })
})
