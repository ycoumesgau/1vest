// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CodeField } from './client'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }))

let root: Root | undefined
const sent = () => document.querySelector<HTMLInputElement>('input[name="code"]')?.value

const posted: string[] = []

function render(error?: string) {
  const host = document.createElement('form')
  // A browser would post the form and leave the page: here the post is only counted.
  host.addEventListener('submit', (event) => {
    event.preventDefault()
    posted.push(sent() ?? '')
  })
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(<CodeField error={error} help={null} locale="fr" />))
}

const type = (index: number, value: string) =>
  act(() => {
    const box = document.querySelectorAll<HTMLInputElement>('.iv-otp input')[
      index
    ] as HTMLInputElement
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(box, value)
    box.dispatchEvent(new Event('input', { bubbles: true }))
  })

afterEach(() => {
  posted.length = 0
  act(() => root?.unmount())
  document.body.innerHTML = ''
  sessionStorage.clear()
})

describe("INV-02's wrong code", () => {
  it('stays in the boxes under « Code incorrect », from this tab only, then is forgotten', () => {
    sessionStorage.setItem('iv-code-tried', '482719')
    render('Code incorrect. Il vous reste 2 essais.')
    expect([sent(), sessionStorage.getItem('iv-code-tried')]).toEqual(['482719', null])
  })

  it('is not shown on a visit without the error', () => {
    sessionStorage.setItem('iv-code-tried', '482719')
    render()
    expect([sent(), sessionStorage.getItem('iv-code-tried')]).toEqual(['', null])
  })
})

describe('INV-02 sends the code at its last digit', () => {
  it('posts the whole code once the sixth digit is typed, with no click', () => {
    render()
    for (const [index, digit] of [...'482719'].entries()) {
      expect(posted, `before digit ${index + 1}`).toEqual([])
      type(index, digit)
    }
    expect(posted).toEqual(['482719'])
  })

  it('posts a code pasted or filled in at once, from the first box', () => {
    render()
    type(0, '482719')
    expect(posted).toEqual(['482719'])
  })

  it('does not post a code that is not complete, or one restored under « Code incorrect »', () => {
    sessionStorage.setItem('iv-code-tried', '482719')
    render('Code incorrect. Il vous reste 2 essais.')
    type(0, '48271')
    expect(posted).toEqual([])
  })

  it('posts a corrected code: the last digit changed after a refusal', () => {
    sessionStorage.setItem('iv-code-tried', '482719')
    render('Code incorrect. Il vous reste 2 essais.')
    expect(sent()).toBe('482719')
    type(5, '8')
    expect(posted).toEqual(['482718'])
  })

  it('posts once, and says so to a screen reader', () => {
    render()
    type(0, '482719')
    type(0, '482719')
    expect(posted).toEqual(['482719'])
    expect(document.querySelector('[role="status"]')?.textContent).toBe('Vérification du code…')
  })
})

describe('INV-02 when the post does not leave the page', () => {
  it('lets the code be sent again after ten seconds, or when the page comes back from the cache', () => {
    vi.useFakeTimers()
    try {
      render()
      type(0, '482719')
      expect(document.querySelector('[role="status"]')?.textContent).toBe('Vérification du code…')
      act(() => vi.advanceTimersByTime(10_000))
      expect(document.querySelector('[role="status"]')?.textContent).toBe('')
      // A code corrected after that is sent anew.
      type(5, '8')
      expect(posted).toEqual(['482719', '482718'])
      // Back from the back-forward cache: the page says nothing is being checked.
      expect(document.querySelector('[role="status"]')?.textContent).toBe('Vérification du code…')
      act(() => {
        const event = new Event('pageshow') as Event & { persisted: boolean }
        event.persisted = true
        window.dispatchEvent(event)
      })
      expect(document.querySelector('[role="status"]')?.textContent).toBe('')
    } finally {
      vi.useRealTimers()
    }
  })
})
