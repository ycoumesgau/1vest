// @vitest-environment happy-dom
// ProposedField's bracket and answers (D2 v208 `PAR-23-situation`): the kit's Select or checks in
// the proposed field; corrected, the tag says what was read and « Annuler » gives it back.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProposedField } from './business/journey'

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
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}
const tag = () => document.querySelector('.iv-proposed__tag')?.textContent?.replace(/ /g, ' ')
const undoButton = () =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === 'Annuler')

const OPTIONS = [
  { value: 'a', label: 'De 150 000 à 300 000 €' },
  { value: 'b', label: 'De 300 000 à 1 000 000 €' },
]

describe('ProposedField, a bracket and answers (D2 v208)', () => {
  it('proposes a bracket in the Select, « Accepter » beside it', () => {
    const onAccept = vi.fn()
    mount(
      <ProposedField
        label="Dont placements financiers"
        state="proposed"
        source="Lu page 3 : 420 000 €"
        select={{ options: OPTIONS, value: 'b', onChange: () => undefined }}
        onAccept={onAccept}
        locale="fr"
      />,
    )
    expect(
      document.querySelector('.iv-proposed .iv-selectbox__text, .iv-proposed select'),
    ).not.toBe(null)
    act(() =>
      [...document.querySelectorAll('button')].find((b) => b.textContent === 'Accepter')?.click(),
    )
    expect(onAccept).toHaveBeenCalledTimes(1)
  })

  it('says « Corrigé, lu page 3 : … » once corrected, and « Annuler » gives the reading back', () => {
    const onUndo = vi.fn()
    mount(
      <ProposedField
        label="Dont placements financiers"
        state="corrected"
        source="Lu page 3 : 420 000 €"
        select={{ options: OPTIONS, value: 'a', onChange: () => undefined }}
        onUndo={onUndo}
        locale="fr"
      />,
    )
    expect(tag()).toContain('Corrigé, lu page 3 : 420 000 €')
    act(() => undoButton()?.click())
    expect(onUndo).toHaveBeenCalledTimes(1)
  })

  it('ticks the answers read and gives every answer ticked, in a fieldset', () => {
    const onChange = vi.fn()
    mount(
      <ProposedField
        label="Origine des fonds"
        state="proposed"
        source="Lu page 3"
        name="sourceOfFunds"
        choices={{
          options: [
            { value: 'work', label: 'Revenus professionnels' },
            { value: 'savings', label: 'Épargne' },
          ],
          values: ['work'],
          onChange,
          hint: 'Plusieurs réponses possibles.',
        }}
        locale="fr"
      />,
    )
    expect(document.querySelector('fieldset legend')?.textContent).toBe('Origine des fonds')
    const boxes = [...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
    expect(boxes.map((b) => b.checked)).toEqual([true, false])
    act(() => boxes[1]?.click())
    expect(onChange).toHaveBeenCalledWith(['work', 'savings'])
  })
})
