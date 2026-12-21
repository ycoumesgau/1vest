// « Remplir avec un exemple » (DL-08) on the kit's fields that keep their own state: a select set
// on its native element shows as a choice; a list with a search and a phone take the guide's
// value from `FILL_EVENT` on their hidden input, as a choice of their own.
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { Combobox } from './app/combobox'
import { FILL_EVENT } from './app/fill'
import { Select } from './app/inputs'
import { PhoneField } from './app/phonefield'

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

function mount(node: ReactNode) {
  document.body.innerHTML = '<form></form>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}

const hidden = (name: string) =>
  document.querySelector(`input[type="hidden"][name="${name}"]`) as HTMLInputElement
const fill = (name: string, value: string) =>
  act(() => {
    hidden(name).dispatchEvent(new CustomEvent(FILL_EVENT, { detail: value }))
  })

describe('a select set on its native element', () => {
  it('shows the value as chosen, as the guide sets it', () => {
    mount(
      <Select
        label="Civilité"
        name="civility"
        options={[
          { value: 'M.', label: 'Monsieur' },
          { value: 'Mme', label: 'Madame' },
        ]}
        locale="fr"
      />,
    )
    const native = document.querySelector('select') as HTMLSelectElement
    const shown = () => document.querySelector('.iv-selectbox__text')?.textContent
    expect(shown()).toBe('Monsieur')
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(
        native,
        'Mme',
      )
      native.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect([shown(), native.value]).toEqual(['Madame', 'Mme'])
  })
})

function Country() {
  const [value, setValue] = useState<string | null>(null)
  return (
    <Combobox
      label="Pays"
      name="country"
      entries={[
        { value: 'FR', label: 'France' },
        { value: 'BE', label: 'Belgique' },
      ]}
      value={value}
      onChange={setValue}
      locale="fr"
    />
  )
}

describe('a list with a search', () => {
  it('takes a value of its list, as a choice, and nothing else', () => {
    mount(<Country />)
    fill('country', 'XX')
    expect(hidden('country').value).toBe('')
    fill('country', 'BE')
    expect(hidden('country').value).toBe('BE')
    expect((document.querySelector('input[role="combobox"]') as HTMLInputElement)?.value).toBe(
      'Belgique',
    )
  })
})

describe('a phone', () => {
  it('takes a number as the form posts it, and shows it as people read it', () => {
    mount(<PhoneField label="Mobile" name="mobilePhone" locale="fr" />)
    fill('mobilePhone', '+33639981234')
    expect(hidden('mobilePhone').value).toBe('+33639981234')
    expect((document.querySelector('input[type="tel"]') as HTMLInputElement).value).toBe(
      '6 39 98 12 34',
    )
  })
})
