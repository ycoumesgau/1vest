// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DecisionFields, type DecisionTexts } from './decision-form'

// BO-41 « Décision » (D3 v150, v181, v185): the level kept, its reason when it differs from the
// grid's, the decision and its « Valider » that follows the level.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const texts: DecisionTexts = {
  levelTitle: 'Niveau de vigilance',
  levelLabel: 'Niveau de vigilance retenu',
  levels: { simplified: 'Simplifiée', standard: 'Standard', enhanced: 'Renforcée' },
  reason: 'Motif',
  reasonHelp: 'Obligatoire si le niveau retenu diffère du niveau proposé (standard).',
  reasonMissing: 'Saisissez le motif : le niveau retenu diffère du niveau proposé (standard).',
  fileTitle: 'Décision sur le dossier',
  choices: [
    {
      value: 'approve',
      label: 'Valider',
      note: {
        simplified: 'Prochaine revue le 12/11/2031, cinq ans après, au niveau simplifiée',
        standard: 'Prochaine revue le 12/11/2029, trois ans après, au niveau standard',
        enhanced: 'Prochaine revue le 12/11/2027, un an après, au niveau renforcée',
      },
    },
    { value: 'request', label: 'Demander un élément', note: '' },
    { value: 'reject', label: 'Refuser', note: 'Avec un motif interne et un motif pour le client' },
    { value: 'escalate', label: 'Escalader', note: 'Pour une correspondance confirmée' },
  ],
}

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const show = (escalated = false, disabled = false, held?: 'enhanced') =>
  act(() =>
    root.render(
      h(
        'form',
        null,
        // As the page does: escalated, the fields start again.
        h(DecisionFields, {
          key: String(escalated),
          texts,
          proposed: 'standard',
          escalated,
          disabled,
          held,
        }),
      ),
    ),
  )
const form = () => host.querySelector('form') as HTMLFormElement
const radio = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(
    (b) => b.textContent === label,
  ) as HTMLButtonElement
const labels = () => [...host.querySelectorAll('.iv-check')].map((l) => l.textContent?.trim() ?? '')
const submit = () => {
  let prevented = false
  act(() => {
    const event = new Event('submit', { bubbles: true, cancelable: true })
    form().dispatchEvent(event)
    prevented = event.defaultPrevented
  })
  return prevented
}
const reasonValue = (v: string) => {
  const area = host.querySelector('textarea[name="reason"]') as HTMLTextAreaElement
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    set?.call(area, v)
    area.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('the level kept', () => {
  it('starts on the proposed level, sent with the form, and « Valider » says its review', () => {
    show()
    expect(radio('Standard').getAttribute('aria-checked')).toBe('true')
    expect((host.querySelector('input[name="level"]') as HTMLInputElement).value).toBe('standard')
    expect(labels()[0]?.includes('trois ans après') === true).toBe(true)
    act(() => radio('Renforcée').click())
    expect((host.querySelector('input[name="level"]') as HTMLInputElement).value).toBe('enhanced')
    expect(labels()[0]?.includes('un an après, au niveau renforcée') === true).toBe(true)
  })

  it('asks the reason before leaving when the level differs, and lets it go once given', () => {
    show()
    act(() => radio('Simplifiée').click())
    expect(submit()).toBe(true)
    expect(host.querySelector('.iv-field__error')?.textContent).toBe(texts.reasonMissing)
    reasonValue('Client connu de longue date')
    expect(submit()).toBe(false)
    expect(host.querySelector('.iv-field__error')).toBeNull()
  })

  it('asks no reason for the proposed level, nor for another decision than « Valider »', () => {
    show()
    expect(submit()).toBe(false)
    act(() => radio('Simplifiée').click())
    act(() => (host.querySelector('input[value="reject"]') as HTMLInputElement).click())
    expect(submit()).toBe(false)
  })
})

describe('« Escalader »', () => {
  it('is offered until the file is escalated; then nothing is chosen ahead', () => {
    show()
    expect(labels().map((l) => l.split(/Pour|Avec|Prochaine/)[0])).toEqual([
      'Valider',
      'Demander un élément',
      'Refuser',
      'Escalader',
    ])
    expect((host.querySelector('input[value="approve"]') as HTMLInputElement).checked).toBe(true)
    show(true)
    expect(labels().some((l) => l.startsWith('Escalader'))).toBe(false)
    expect(
      [...host.querySelectorAll<HTMLInputElement>('input[name="decision"]')].some((i) => i.checked),
    ).toBe(false)
  })

  it('shows the second look the level kept, its review date, and asks no reason', () => {
    show(false, false, 'enhanced')
    expect(radio('Renforcée').getAttribute('aria-checked')).toBe('true')
    expect(host.querySelector('.iv-segmented')?.getAttribute('aria-disabled')).toBe('true')
    expect(labels()[0]?.includes('un an après') === true).toBe(true)
    expect(submit()).toBe(false)
  })

  it('locks every field while the decision waits', () => {
    show(false, true)
    expect((host.querySelector('fieldset') as HTMLFieldSetElement).disabled).toBe(true)
    expect(host.querySelector('.iv-segmented')?.getAttribute('aria-disabled')).toBe('true')
  })
})
