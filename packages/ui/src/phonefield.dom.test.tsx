// PhoneField in a DOM (happy-dom), D0 v114 (#620): France by default, a number typed freely,
// a number with its code sets its country, the list and its keys, the sheet under 600 px, the
// check on leaving the field and on submit, the number the form posts.
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PhoneField } from './app/phonefield'
import type { PhoneValue } from './phone-number'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function mount(node: ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}

/** Under 600 px, or not. */
function narrow(on: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: on && query === '(max-width: 599.98px)',
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  )
}

const posted = new FormData()
function Form({
  onChange,
  locale,
  ...rest
}: {
  onChange?: (value: PhoneValue, number: string) => void
  locale?: 'fr' | 'en'
} & Partial<Parameters<typeof PhoneField>[0]>) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        for (const [key, value] of new FormData(event.currentTarget)) posted.set(key, value)
      }}
    >
      <PhoneField id="p" name="phone" locale={locale} onChange={onChange} {...rest} />
      <button type="submit">go</button>
    </form>
  )
}

const number = () => document.getElementById('p') as HTMLInputElement
const button = () => document.getElementById('p-c') as HTMLButtonElement
const search = () => document.querySelector('input[type="search"]') as HTMLInputElement
const options = () => [...document.querySelectorAll('[role="option"]')]
const line = (id: string) => document.getElementById(id)?.textContent
const hidden = () =>
  (document.querySelector('input[name="phone"]') as HTMLInputElement | null)?.value

function type(text: string, input: HTMLInputElement = number()) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    set?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
function press(name: string, target: HTMLElement = search()) {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  act(() => {
    target.dispatchEvent(event)
  })
  return event
}
const leave = (target: HTMLElement = number()) =>
  act(() => {
    target.focus()
    target.blur()
  })
const openList = () => act(() => button().click())
const flush = () => act(() => vi.runAllTimers())

describe('the field', () => {
  it('starts on France, with the help under the number', () => {
    mount(<Form />)
    expect(button().textContent).toBe('FR+33, France. Changer l’indicatif')
    expect(button().getAttribute('aria-haspopup')).toBe('dialog')
    expect(button().getAttribute('aria-expanded')).toBe('false')
    expect(number().type).toBe('tel')
    expect(number().getAttribute('inputmode')).toBe('tel')
    expect(number().getAttribute('autocomplete')).toBe('tel')
    expect(line('p-help')).toBe('Avec ou sans le 0 au début.')
    expect(document.querySelector('label')?.textContent).toBe('Numéro de mobile')
    expect(number().getAttribute('aria-describedby')).toBe('p-help')
    expect(hidden()).toBe('')
  })

  it('speaks English when asked', () => {
    mount(<Form locale="en" />)
    expect(document.querySelector('label')?.textContent).toBe('Mobile number')
    expect(button().textContent).toBe('FR+33, France. Change the country code')
    expect(line('p-help')).toBe('With or without the leading 0.')
  })

  it('posts the number for core, the national 0 off, and never the typed text', () => {
    const seen: [PhoneValue, string][] = []
    mount(<Form onChange={(value, number) => seen.push([value, number])} />)
    type('06 27 50 09 70')
    expect(hidden()).toBe('+33627500970')
    expect(number().value).toBe('06 27 50 09 70') // no mask, no reformatting
    expect(seen.at(-1)).toEqual([{ country: 'FR', text: '06 27 50 09 70' }, '+33627500970'])
    expect(document.querySelectorAll('input[name]').length).toBe(1)
    act(() => (document.querySelector('button[type="submit"]') as HTMLButtonElement).click())
    expect(posted.get('phone')).toBe('+33627500970')
  })

  it('starts on a known number, its country and its national part', () => {
    mount(<Form defaultValue="+32475123456" />)
    expect(button().textContent?.startsWith('BE+32')).toBe(true)
    expect(number().value).toBe('475 12 34 56')
    expect(hidden()).toBe('+32475123456')
  })

  it('is read-only: the code a text, the number without its 0', () => {
    mount(<Form defaultValue="+33627500970" readOnly />)
    expect(document.querySelector('button')?.id).not.toBe('p-c')
    expect(document.querySelector('.iv-phonefield__country--static')?.textContent).toBe(
      'FR+33, France',
    )
    expect(number().readOnly).toBe(true)
    expect(number().value).toBe('6 27 50 09 70')
    expect(document.querySelector('.iv-field--readonly')).not.toBeNull()
  })

  it('is disabled: the button, the number and the posted field', () => {
    mount(<Form defaultValue="+33627500970" disabled />)
    expect(button().disabled).toBe(true)
    expect(number().disabled).toBe(true)
    expect((document.querySelector('input[name="phone"]') as HTMLInputElement).disabled).toBe(true)
    expect(document.querySelector('.iv-field--disabled')).not.toBeNull()
  })
})

describe('a number written with its country code', () => {
  it('sets the country, loses its code in the field and says so', () => {
    mount(<Form />)
    type('+32 475 12 34 56')
    expect(button().textContent?.startsWith('BE+32')).toBe(true)
    expect(number().value).toBe('475 12 34 56')
    expect(line('p-help')).toBe('Indicatif réglé sur Belgique (+32) d’après le numéro collé.')
    expect(document.getElementById('p-help')?.getAttribute('role')).toBe('status')
    expect(hidden()).toBe('+32475123456')
  })

  it('reads « 00 » and « (0) » as well', () => {
    mount(<Form />)
    type('0041 78 123 45 67')
    expect(button().textContent?.startsWith('CH+41')).toBe(true)
    expect(number().value).toBe('78 123 45 67')
    mount(<Form />)
    type('+33 (0)6 12 34 56 78')
    expect(button().textContent?.startsWith('FR+33')).toBe(true)
    expect(number().value).toBe('6 12 34 56 78')
    // France was the country already: nothing to say
    expect(line('p-help')).toBe('Avec ou sans le 0 au début.')
  })

  it('tells the country of a shared code from the number, Canada from the United States', () => {
    mount(<Form />)
    type('+1 604 555 0100')
    expect(button().textContent?.startsWith('CA+1')).toBe(true)
    expect(number().value).toBe('604 555 0100')
  })

  it('waits when a shared code does not yet tell its country, then takes the first on leaving', () => {
    vi.useFakeTimers()
    mount(<Form />)
    type('+1 20')
    expect(button().textContent?.startsWith('FR+33')).toBe(true)
    expect(number().value).toBe('+1 20')
    leave()
    expect(button().textContent?.startsWith('FR')).toBe(false)
    expect(button().textContent?.includes('+1')).toBe(true)
    expect(number().value).toBe('20')
  })

  it('is announced', () => {
    vi.useFakeTimers()
    mount(<Form />)
    type('+32 475 12 34 56')
    flush()
    expect(document.querySelector('[aria-live="polite"]:not([role])')?.textContent).toBe(
      'Indicatif réglé sur Belgique (+32) d’après le numéro collé.',
    )
  })

  it('leaves a text whose code is not offered to the check', () => {
    mount(<Form countries={['FR', 'BE']} />)
    type('+41 78 123 45 67')
    expect(button().textContent?.startsWith('FR')).toBe(true)
    leave()
    expect(line('p-error')).toContain('mobile de France')
  })
})

describe('the check', () => {
  it('is made on leaving the field, not while typing', () => {
    mount(<Form />)
    type('06 27 50 09')
    expect(document.getElementById('p-error')).toBeNull()
    leave()
    expect(line('p-error')).toBe(
      'Ce numéro ne correspond pas à un mobile de France (+33). Exemple : 06 12 34 56 78.',
    )
    expect(number().getAttribute('aria-invalid')).toBe('true')
    expect(number().getAttribute('aria-describedby')).toBe('p-error')
    expect(document.querySelector('.iv-field--error')).not.toBeNull()
    // typing lets the error go until the next check
    type('06 27 50 09 7')
    expect(document.getElementById('p-error')).toBeNull()
    type('06 27 50 09 70')
    leave()
    expect(document.getElementById('p-error')).toBeNull()
  })

  it('asks for a number when it is required, and not when the field is optional', () => {
    mount(<Form />)
    leave()
    expect(line('p-error')).toBe('Saisissez votre numéro de mobile.')
    mount(<Form optional />)
    leave()
    expect(document.getElementById('p-error')).toBeNull()
    expect(document.querySelector('label small')?.textContent).toBe('(facultatif)')
  })

  it('is made on submit', () => {
    mount(<Form />)
    act(() => (document.querySelector('button[type="submit"]') as HTMLButtonElement).click())
    expect(line('p-error')).toBe('Saisissez votre numéro de mobile.')
  })

  it('does not run when the focus goes to the code’s button', () => {
    mount(<Form />)
    act(() => {
      number().focus()
      button().focus()
    })
    expect(document.getElementById('p-error')).toBeNull()
  })

  it('gives the example of the country chosen, in English too', () => {
    mount(<Form locale="en" defaultValue="+41781234567" country="CH" />)
    type('078 123 45')
    leave()
    expect(line('p-error')).toBe(
      'This is not a mobile number for Switzerland (+41). Example: 078 123 45 67.',
    )
  })

  it('shows the screen’s error over its own', () => {
    mount(<Form error="Refusé." />)
    leave()
    expect(line('p-error')).toBe('Refusé.')
  })
})

describe('the list on the desktop', () => {
  it('opens under the field with the search focused, « Les plus courants » first', () => {
    vi.useFakeTimers()
    mount(<Form />)
    openList()
    flush()
    expect(button().getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(search())
    expect(document.getElementById('p-pop')?.hasAttribute('hidden')).toBe(false)
    expect(document.querySelector('.iv-phonefield--open')).not.toBeNull()
    const groups = [...document.querySelectorAll('.iv-phonefield__group')].map((g) => g.textContent)
    expect(groups).toEqual(['Les plus courants', 'Tous les pays'])
    const texts = options().map((o) => o.querySelector('.iv-combo__text')?.textContent)
    expect(texts.slice(0, 9)).toEqual([
      'France',
      'Belgique',
      'Suisse',
      'Luxembourg',
      'Monaco',
      'Allemagne',
      'Espagne',
      'Italie',
      'Royaume-Uni',
    ])
    expect(options()[0]?.getAttribute('aria-selected')).toBe('true')
    expect(options()[0]?.querySelector('.iv-combo__check')).not.toBeNull()
    expect(options()[1]?.querySelector('.iv-combo__meta')?.textContent).toBe('+32')
    expect(texts.length > 200).toBe(true)
    expect(search().getAttribute('role')).toBe('combobox')
    expect(search().getAttribute('aria-controls')).toBe('p-list')
  })

  it('searches by name, the typed start in bold', () => {
    mount(<Form />)
    openList()
    type('Bel', search())
    expect(options().map((o) => o.textContent)).toEqual(['Belgique+32', 'Belize+501'])
    expect(options()[0]?.querySelector('b')?.textContent).toBe('Bel')
    expect(options()[0]?.classList.contains('is-active')).toBe(true)
    expect(search().getAttribute('aria-activedescendant')).toBe(options()[0]?.id)
    expect(document.querySelectorAll('.iv-phonefield__group').length).toBe(0)
  })

  it('searches by code, in bold', () => {
    mount(<Form />)
    openList()
    for (const text of ['+32', '32', '0032']) {
      type(text, search())
      expect(
        options().map((o) => o.textContent),
        text,
      ).toEqual(['Belgique+32'])
      expect(options()[0]?.querySelector('.iv-combo__meta b')?.textContent).toBe('+32')
    }
  })

  it('says when no country is found', () => {
    mount(<Form />)
    openList()
    type('zz', search())
    expect(options().length).toBe(0)
    expect(document.getElementById('p-list')?.hasAttribute('hidden')).toBe(true)
    expect(line('p-none')).toBe(
      'Aucun pays pour « zz ».Tapez le nom du pays ou son indicatif, par exemple « +32 ».',
    )
    expect(document.getElementById('p-none')?.hasAttribute('hidden')).toBe(false)
  })

  it('chooses with ↓ and Enter, then returns to the number', () => {
    vi.useFakeTimers()
    mount(<Form defaultValue="0627500970" />)
    openList()
    flush()
    press('ArrowDown')
    press('ArrowDown')
    expect(search().getAttribute('aria-activedescendant')).toBe('p-o1')
    const enter = press('Enter')
    expect(enter.defaultPrevented).toBe(true)
    flush()
    expect(button().textContent?.startsWith('BE+32')).toBe(true)
    expect(document.getElementById('p-pop')?.hasAttribute('hidden')).toBe(true)
    expect(document.activeElement).toBe(number())
    // the national part stays, the country is Belgium's now
    expect(hidden()).toBe('+32627500970')
    // a change of country is no pasted number: no line, but it is announced
    expect(line('p-help')).toBe('Avec ou sans le 0 au début.')
    expect(document.querySelector('[aria-live="polite"]:not([role])')?.textContent).toBe(
      'Indicatif : Belgique (+32).',
    )
  })

  it('chooses with a click on a country', () => {
    vi.useFakeTimers()
    mount(<Form />)
    openList()
    const swiss = options().find((o) => o.textContent?.startsWith('Suisse')) as HTMLElement
    act(() => {
      swiss.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    })
    flush()
    expect(button().textContent?.startsWith('CH+41')).toBe(true)
  })

  it('closes with Escape and returns to the button, and the list is as it was', () => {
    vi.useFakeTimers()
    mount(<Form />)
    openList()
    type('Bel', search())
    const pressed = press('Escape')
    expect(pressed.defaultPrevented).toBe(true)
    flush()
    expect(document.getElementById('p-pop')?.hasAttribute('hidden')).toBe(true)
    expect(document.activeElement).toBe(button())
    expect(button().textContent?.startsWith('FR+33')).toBe(true)
    openList()
    expect(search().value).toBe('')
  })

  it('closes with Tab, with no change and no error, the focus going on to the number', () => {
    vi.useFakeTimers()
    mount(<Form />)
    openList()
    flush()
    const pressed = press('Tab')
    flush()
    expect(pressed.defaultPrevented).toBe(true)
    expect(button().getAttribute('aria-expanded')).toBe('false')
    expect(button().textContent?.startsWith('FR+33')).toBe(true)
    expect(document.activeElement).toBe(number())
    expect(document.getElementById('p-error')).toBeNull()
  })

  it('closes with Shift+Tab back to the button', () => {
    vi.useFakeTimers()
    mount(<Form />)
    openList()
    flush()
    const event = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    })
    act(() => {
      search().dispatchEvent(event)
    })
    flush()
    expect(button().getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(button())
  })

  it('writes autocomplete « tel » by default, and what a screen asks for', () => {
    mount(<Form />)
    expect(number().getAttribute('autocomplete')).toBe('tel')
    mount(<Form autoComplete="off" />)
    expect(number().getAttribute('autocomplete')).toBe('off')
  })

  it('closes with a click elsewhere, and with the button again', () => {
    mount(<Form />)
    openList()
    act(() => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(button().getAttribute('aria-expanded')).toBe('false')
    openList()
    openList()
    expect(button().getAttribute('aria-expanded')).toBe('false')
  })

  it('never submits the form with Enter in the search', () => {
    mount(<Form />)
    openList()
    const submitted = vi.fn()
    document.querySelector('form')?.addEventListener('submit', submitted)
    press('Enter')
    expect(submitted).not.toHaveBeenCalled()
  })

  it('offers the countries it was given, and only those', () => {
    mount(<Form countries={['FR', 'BE', 'CH']} />)
    openList()
    expect(
      options()
        .map((o) => o.querySelector('.iv-combo__text')?.textContent)
        .sort(),
    ).toEqual(['Belgique', 'Belgique', 'France', 'France', 'Suisse', 'Suisse'])
  })

  it('speaks English', () => {
    mount(<Form locale="en" />)
    openList()
    expect(
      [...document.querySelectorAll('.iv-phonefield__group')].map((g) => g.textContent),
    ).toEqual(['Most used', 'All countries'])
    expect(search().placeholder).toBe('Country or code')
    expect(options()[8]?.querySelector('.iv-combo__text')?.textContent).toBe('United Kingdom')
  })
})

describe('the list under 600 px', () => {
  it('opens in a full-screen sheet titled « Indicatif du pays », with the search and the list', () => {
    narrow(true)
    vi.useFakeTimers()
    mount(<Form />)
    openList()
    flush()
    const sheet = document.querySelector('.iv-sheet--full.iv-phonefield__sheet') as HTMLElement
    expect(sheet.getAttribute('role')).toBe('dialog')
    expect(sheet.querySelector('h2')?.textContent).toBe('Indicatif du pays')
    expect(sheet.querySelector('input[type="search"]')).not.toBeNull()
    expect(sheet.querySelectorAll('[role="option"]').length > 200).toBe(true)
    expect(document.querySelector('.iv-phonefield__pop')).toBeNull()
    expect(document.activeElement).toBe(search())
  })

  it('opens with no error under an empty field, though the focus leaves the button', () => {
    narrow(true)
    vi.useFakeTimers()
    mount(<Form />)
    openList()
    // The sheet is out of the field's tree: the button loses the focus to the search.
    act(() => {
      button().dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: search() }))
    })
    flush()
    expect(document.getElementById('p-error')).toBeNull()
    expect(button().hasAttribute('aria-controls')).toBe(false)
  })

  it('closes on a choice and returns the focus to the number', () => {
    narrow(true)
    vi.useFakeTimers()
    mount(<Form />)
    openList()
    flush()
    type('+41', search())
    press('Enter')
    flush()
    expect(document.querySelector('.iv-phonefield__sheet')).toBeNull()
    expect(button().textContent?.startsWith('CH+41')).toBe(true)
    expect(document.activeElement).toBe(number())
  })

  it('closes with « Fermer » and returns to the button', () => {
    narrow(true)
    vi.useFakeTimers()
    mount(<Form />)
    openList()
    flush()
    act(() =>
      (document.querySelector('.iv-phonefield__sheet .iv-iconbtn') as HTMLButtonElement).click(),
    )
    flush()
    expect(document.querySelector('.iv-phonefield__sheet')).toBeNull()
    expect(button().textContent?.startsWith('FR+33')).toBe(true)
  })
})
