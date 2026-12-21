// @vitest-environment happy-dom
// « Adresse » (INV-42, PAR-24): the field's help or error is tied to it, as the kit's TextField.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { AddressLine } from './address-line'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

function show(extra: { help?: string; error?: string }) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <AddressLine
        id="a"
        name="line1"
        label="Adresse"
        value=""
        onType={() => {}}
        onPick={() => {}}
        search={null}
        texts={{ countOne: '1', countMany: '{{count}}' }}
        {...extra}
      />,
    ),
  )
  return host
}

describe('AddressLine: help and error', () => {
  it('names its help under the field, and its error in place of the help', () => {
    let host = show({ help: 'Saisie' })
    let field = host.querySelector('input') as HTMLInputElement
    expect(field.name).toBe('line1')
    expect(field.getAttribute('aria-describedby')).toBe('a-help')
    expect(host.querySelector('#a-help')?.textContent).toBe('Saisie')
    expect(field.hasAttribute('aria-invalid')).toBe(false)
    act(() => root?.unmount())
    document.body.innerHTML = ''
    host = show({ help: 'Saisie', error: 'Obligatoire' })
    field = host.querySelector('input') as HTMLInputElement
    expect(field.getAttribute('aria-describedby')).toBe('a-error')
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(host.querySelector('#a-help')).toBe(null)
    expect(host.querySelector('.iv-field--error #a-error')?.textContent).toBe('Obligatoire')
  })
})
