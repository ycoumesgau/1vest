// @vitest-environment happy-dom
// BO-63's « Le poids est une part de » (D3 v152, v157): asked once a weight is typed at a date
// with no basis yet; a date whose weights were cleared has its report's basis chosen in advance.
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { BasisField } from './basis'
import { SaveWhenChanged } from './save'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: ReturnType<typeof createRoot> | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const OPTIONS = [
  { value: 'nav', label: 'L’actif net' },
  { value: 'portfolio_value', label: 'La valeur du portefeuille' },
  { value: 'portfolio_cost', label: 'Le coût du portefeuille' },
] as const

function mount(over: { refused?: boolean; asOf?: string } = {}) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  const sent: string[] = []
  act(() =>
    root?.render(
      h(
        'form',
        {
          id: 'f',
          onSubmit: (event: Event) => {
            event.preventDefault()
            sent.push('sent')
          },
        },
        [
          h(BasisField, {
            key: 'b',
            form: 'f',
            dates: [
              { asOf: '2026-06-30', basis: 'portfolio_value', basisRead: null },
              { asOf: '2026-03-31', basis: null, basisRead: 'nav' },
              { asOf: '2026-01-31', basis: null, basisRead: null },
            ],
            label: 'Le poids est une part de',
            help: 'Aucune ligne du {{date}} n’a encore de poids',
            cleared: 'Les poids du {{date}} ont été effacés. Le rapport importé dit « {{basis}} »',
            error: 'Choisissez de quoi le poids est une part',
            options: [...OPTIONS],
            locale: 'fr',
            refused: over.refused,
          }),
          h('input', { key: 'd', name: 'asOf', defaultValue: over.asOf ?? '' }),
          h('input', { key: 'w', name: 'weight', defaultValue: '' }),
          h('button', { key: 's', type: 'submit' }, 'Enregistrer'),
        ],
      ),
    ),
  )
  const field = (name: string) =>
    document.querySelector(`input[name="${name}"]`) as HTMLInputElement
  const typeIn = (name: string, value: string) =>
    act(() => {
      const input = field(name)
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const type = (value: string) => typeIn('asOf', value)
  const weigh = (value: string) => typeIn('weight', value)
  const shown = () => document.querySelector('fieldset') !== null
  const help = () => document.querySelector('fieldset .iv-field__help')?.textContent
  const posted = () => new FormData(document.querySelector('form') as HTMLFormElement).get('basis')
  const submit = () =>
    act(() => {
      ;(document.querySelector('form') as HTMLFormElement).requestSubmit()
    })
  return { type, weigh, shown, help, posted, submit, sent }
}

describe('BasisField', () => {
  it('shows once a weight is typed at a date with no basis, and goes with the weight', () => {
    const { type, weigh, shown, help } = mount()
    expect(shown()).toBe(false)
    type('31/12/2026')
    // No weight: nothing to ask (D3 v157, 3).
    expect(shown()).toBe(false)
    weigh('2,5')
    expect(shown()).toBe(true)
    expect(help()).toBe('Aucune ligne du 31/12/2026 n’a encore de poids')
    weigh(' ')
    expect(shown()).toBe(false)
    weigh('2,5')
    // A date of weighted lines: its basis, nothing to ask.
    type('30/06/2026')
    expect(shown()).toBe(false)
    // A date whose lines have no weight asks too.
    type('31/01/2026')
    expect(shown()).toBe(true)
    type('30/06/2026')
    expect(shown()).toBe(false)
    type('2026-09-30')
    expect(shown()).toBe(true)
    type('hier')
    expect(shown()).toBe(false)
  })

  it('chooses in advance the basis a cleared date’s report gave, and says so', () => {
    const { type, weigh, help, posted } = mount()
    weigh('4')
    type('31/03/2026')
    expect(help()).toBe(
      'Les poids du 31/03/2026 ont été effacés. Le rapport importé dit « L’actif net »',
    )
    expect(posted()).toBe('nav')
    const value = [...document.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('valeur'),
    )
    act(() => value?.click())
    expect(posted()).toBe('portfolio_value')
  })

  it('holds « Enregistrer » without a choice, saying why, then sends once chosen', () => {
    const { type, weigh, submit, sent, posted } = mount()
    type('31/12/2026')
    weigh('4')
    submit()
    expect(sent).toEqual([])
    const group = document.querySelector('fieldset') as HTMLFieldSetElement
    expect(group.getAttribute('aria-invalid')).toBe('true')
    expect(document.querySelector('.iv-field__error')?.textContent).toBe(
      'Choisissez de quoi le poids est une part',
    )
    expect(group.getAttribute('aria-describedby')?.split(' ').length).toBe(2)
    expect(document.activeElement?.getAttribute('role')).toBe('radio')
    const nav = [...document.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('actif'),
    )
    act(() => nav?.click())
    expect(document.querySelector('.iv-field__error')).toBeNull()
    submit()
    expect(sent).toEqual(['sent'])
    expect(posted()).toBe('nav')
  })

  it('says core’s refusal under the field, at the form’s date, holding only a weight', () => {
    const { shown, weigh, submit, sent } = mount({ refused: true, asOf: '31/01/2026' })
    expect(shown()).toBe(true)
    const group = document.querySelector('fieldset') as HTMLFieldSetElement
    expect(group.getAttribute('aria-invalid')).toBe('true')
    expect(document.querySelector('.iv-field__error')?.textContent).toBe(
      'Choisissez de quoi le poids est une part',
    )
    // No weight typed again: nothing asks for a basis, the form goes.
    submit()
    expect(sent).toEqual(['sent'])
    weigh('4')
    submit()
    expect(sent).toEqual(['sent'])
  })

  it('lets another action of the form go, as « Réessayer la traduction »', () => {
    const { type, weigh, sent } = mount()
    type('31/12/2026')
    weigh('4')
    const retry = document.createElement('button')
    retry.type = 'submit'
    retry.formNoValidate = true
    document.querySelector('form')?.append(retry)
    act(() => {
      ;(document.querySelector('form') as HTMLFormElement).requestSubmit(retry)
    })
    expect(sent).toEqual(['sent'])
    expect(document.querySelector('.iv-field__error')).toBeNull()
  })

  it('says core’s refusal that comes back to a field already mounted', () => {
    const props = (refused: boolean) =>
      h(BasisField, {
        key: 'b',
        form: 'g',
        asOf: '2026-01-31',
        dates: [{ asOf: '2026-01-31', basis: null, basisRead: null }],
        label: 'Le poids est une part de',
        help: 'Aucune ligne du {{date}} n’a encore de poids',
        error: 'Choisissez de quoi le poids est une part',
        options: [...OPTIONS],
        locale: 'fr',
        refused,
      })
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() =>
      root?.render(
        h('form', { id: 'g' }, [
          props(false),
          h('input', { key: 'd', name: 'asOf', defaultValue: '31/01/2026' }),
        ]),
      ),
    )
    act(() =>
      root?.render(
        h('form', { id: 'g' }, [
          props(true),
          h('input', { key: 'd', name: 'asOf', defaultValue: '31/01/2026' }),
        ]),
      ),
    )
    expect(document.querySelector('.iv-field__error')?.textContent).toBe(
      'Choisissez de quoi le poids est une part',
    )
  })

  it('posts the basis chosen, and nothing before a choice', () => {
    const { type, weigh, posted } = mount()
    type('31/12/2026')
    weigh('4')
    expect(posted()).toBe('')
    const cost = [...document.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('coût'),
    )
    act(() => cost?.click())
    expect(posted()).toBe('portfolio_cost')
  })
})

// D3 v154: « Corriger » on a date whose lines were all added by hand shows its basis, to change.
describe('BasisField in « Corriger »', () => {
  function mountCorrect() {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() =>
      root?.render(
        h('div', null, [
          h('form', { id: 'c', key: 'f' }, [
            h(BasisField, {
              key: 'b',
              form: 'c',
              initial: 'nav',
              label: 'Le poids est une part de',
              help: 'Base de toutes les lignes du 31/12/2026…',
              options: [...OPTIONS],
              locale: 'fr',
            }),
            h('input', { key: 'd', name: 'asOf', defaultValue: '31/12/2026' }),
          ]),
          h(SaveWhenChanged, { key: 's', form: 'c', label: 'Enregistrer' }),
        ]),
      ),
    )
    const posted = () =>
      new FormData(document.querySelector('form') as HTMLFormElement).get('basis')
    const option = (text: string) =>
      [...document.querySelectorAll('fieldset button')].find((b) =>
        b.textContent?.includes(text),
      ) as HTMLButtonElement
    const save = () =>
      [...document.querySelectorAll('button')].find((b) => b.textContent === 'Enregistrer')
    return { posted, option, save }
  }

  it("shows the date's basis whatever the date, and posts none until it changes", () => {
    const { posted, option } = mountCorrect()
    expect(document.querySelector('fieldset') !== null).toBe(true)
    expect(posted()).toBe('')
    expect(option('actif').getAttribute('aria-checked')).toBe('true')
    // The date emptied while typing: the basis is still that of the line's date.
    const date = document.querySelector('input[name="asOf"]') as HTMLInputElement
    act(() => {
      date.value = ''
      date.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(document.querySelector('fieldset') !== null).toBe(true)
  })

  it('opens « Enregistrer » on a new basis, and shuts it back on the first', () => {
    const { posted, option, save } = mountCorrect()
    expect(save()?.getAttribute('aria-disabled')).toBe('true')
    act(() => option('valeur').click())
    expect(posted()).toBe('portfolio_value')
    expect(save()?.hasAttribute('aria-disabled')).toBe(false)
    act(() => option('actif').click())
    expect(posted()).toBe('')
    expect(save()?.getAttribute('aria-disabled')).toBe('true')
  })
})
