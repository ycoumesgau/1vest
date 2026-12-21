// @vitest-environment happy-dom
// BO-63: the page read again while the machine translates, never over what a person typed.
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const router = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
const { RefreshWhileReading } = await import('./refresh')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: ReturnType<typeof createRoot> | null = null
beforeEach(() => {
  vi.useFakeTimers()
  router.refresh.mockReset()
})
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.useRealTimers()
})

function mount(form?: string) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      h('div', null, [
        h(
          'form',
          { id: 'bo63-form', key: 'f' },
          h('textarea', { name: 'activityEn', defaultValue: '' }),
          h('input', { name: 'name', defaultValue: 'Tanizor' }),
        ),
        h(RefreshWhileReading, { key: 'r', every: 1000, form }),
      ]),
    ),
  )
}

describe('RefreshWhileReading', () => {
  it('reads the page again while the panel is as it was given', () => {
    mount('bo63-form')
    act(() => vi.advanceTimersByTime(2100))
    expect(router.refresh).toHaveBeenCalledTimes(2)
  })

  it('stops once a field of the panel is changed, and starts again when it is put back', () => {
    mount('bo63-form')
    const area = document.querySelector('textarea') as HTMLTextAreaElement
    area.value = 'Fast charging'
    act(() => vi.advanceTimersByTime(3100))
    expect(router.refresh).not.toHaveBeenCalled()
    area.value = ''
    act(() => vi.advanceTimersByTime(1000))
    expect(router.refresh).toHaveBeenCalledTimes(1)
  })

  it('without a form, reads the page again whatever is typed (the import)', () => {
    mount()
    ;(document.querySelector('input') as HTMLInputElement).value = 'Wilavald'
    act(() => vi.advanceTimersByTime(1000))
    expect(router.refresh).toHaveBeenCalledTimes(1)
  })
})
