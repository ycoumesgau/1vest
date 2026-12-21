// INV-52 « Montant investi »: the refusal `core` gives is said under the field, the fund's floor
// for a first subscription of a client who is not professional among them (#615).

import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

const { AmountEntry } = await import('./amount-entry')

const texts = {
  label: 'Montant',
  help: 'En euros.',
  below: 'Sous le minimum de la part.',
  belowFloor: 'Sous le minimum du fonds.',
  invalid: 'Pas un nombre.',
  missing: 'Manquant.',
  failed: 'Pas enregistré.',
}

let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const said = async (field: string, status = 400) => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  const save = vi.fn(async () => ({
    ok: false as const,
    status,
    ...(field ? { fields: { amount: field } } : {}),
  }))
  await act(async () => {
    root?.render(h(AmountEntry, { saved: null, held: false, save, texts, locale: 'fr' }))
  })
  const input = host.querySelector('input') as HTMLInputElement
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    set?.call(input, '5 000')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    input.focus()
    input.blur()
  })
  expect(save).toHaveBeenCalledTimes(1)
  return host.textContent ?? ''
}

describe('INV-52, the amount refused', () => {
  it('says the fund’s floor apart from the class’s minimum', async () => {
    const floor = await said('below_access_floor')
    expect(floor.includes('Sous le minimum du fonds.')).toBe(true)
    expect(floor.includes('Sous le minimum de la part.')).toBe(false)
    act(() => root?.unmount())
    root = null
    document.body.innerHTML = ''
    expect((await said('below_minimum')).includes('Sous le minimum de la part.')).toBe(true)
  })

  it('says an order no longer hers to set as such, never « try again » (#897 lot E)', async () => {
    const moved = await said('', 409)
    expect(moved.includes('pas possible dans la situation actuelle')).toBe(true)
    expect(moved.includes(texts.failed)).toBe(false)
  })
})
