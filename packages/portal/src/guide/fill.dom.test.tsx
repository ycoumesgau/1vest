// @vitest-environment happy-dom
// « Remplir avec un exemple » (DL-08) on the pages of J2: a select set as a choice, a field that
// keeps its own value handed it on its hidden input, and the blocks of a page that saves as it is
// typed handed on the window. Nothing is submitted.
import { FILL_BLOCK_EVENT, FILL_EVENT } from '@1vest/ui'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyField, fillBlocks, fillExample, formGesture } from './journey'

afterEach(() => {
  document.body.innerHTML = ''
})

/** A field that saves when it is left, from what React holds (J3's amount, INV-50). */
function Amount({ saved }: { saved: string[] }) {
  const [text, setText] = useState('')
  return (
    <form>
      <input
        name="amount"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => saved.push(text)}
      />
    </form>
  )
}

describe('the example on the kit’s own fields', () => {
  it('fills a side panel by its form, never another panel nor a modal dialog', async () => {
    // BO-42's « Clore le point » (`aria-modal="false"`) beside « Refuser le lien », whose
    // `reason` is not the example's, and the guide's own modal dialogs.
    document.body.innerHTML = `<div role="dialog" aria-modal="false"><form id="panel">
        <input type="radio" name="outcome" value="corrected" />
        <input type="radio" name="outcome" value="explained" />
        <textarea name="reason"></textarea>
      </form></div>
      <div role="dialog" aria-modal="false"><form id="other"><textarea name="reason"></textarea></form></div>
      <div role="dialog" aria-modal="true"><textarea name="note"></textarea></div>`
    const form = await fillExample({
      '#panel outcome': 'explained',
      '#panel reason': 'Why',
      reason: 'Not here',
      note: 'No',
    })
    const value = (s: string) => (document.querySelector(s) as HTMLTextAreaElement).value
    expect([
      (document.querySelector('[value="explained"]') as HTMLInputElement).checked,
      value('#panel [name="reason"]'),
      value('#other [name="reason"]'),
      value('[name="note"]'),
      form?.id,
    ]).toEqual([true, 'Why', '', '', 'panel'])
  })

  it('points the panel’s empty field, then its form, before filling', () => {
    document.body.innerHTML = `<main><div role="dialog" aria-modal="false"><form id="panel">
        <input type="radio" name="outcome" value="explained" />
        <textarea name="reason"></textarea>
      </form></div></main>`
    // happy-dom draws no box: every element counts as shown.
    for (const e of document.querySelectorAll('*'))
      Object.defineProperty(e, 'getClientRects', { value: () => [{}] })
    const example = { fields: { '#panel outcome': 'explained', '#panel reason': 'Why' } }
    expect([
      formGesture(example, false)?.getAttribute('name'),
      emptyField(example)?.getAttribute('name'),
    ]).toEqual(['outcome', 'outcome'])
  })

  it('sets a select as a choice, and hands a hidden field the value to take', async () => {
    document.body.innerHTML = `<form>
      <select name="civility"><option value="M.">M.</option><option value="Mme">Mme</option></select>
      <input type="hidden" name="nationality" value="" />
    </form>`
    const select = document.querySelector('select') as HTMLSelectElement
    const hidden = document.querySelector('input[type="hidden"]') as HTMLInputElement
    const changed = vi.fn()
    select.addEventListener('change', changed)
    const taken: unknown[] = []
    hidden.addEventListener(FILL_EVENT, (e) => taken.push((e as CustomEvent).detail))
    const submitted = vi.fn()
    document.querySelector('form')?.addEventListener('submit', submitted)
    const form = await fillExample({ civility: 'Mme', nationality: 'FR' })
    expect([select.value, changed.mock.calls.length, taken, hidden.value]).toEqual([
      'Mme',
      1,
      ['FR'],
      '',
    ])
    expect([form === document.querySelector('form'), submitted.mock.calls.length]).toEqual([
      true,
      0,
    ])
  })

  it('makes a choice first, then fills the fields it opens once they are drawn', async () => {
    // J2's « Saisir les informations »: its fields come after the click, as React draws them.
    document.body.innerHTML = `<main><form>
      <input type="radio" name="entryMode" value="upload" checked />
      <input type="radio" name="entryMode" value="type" />
    </form></main>`
    const form = document.querySelector('form') as HTMLFormElement
    const typed = document.querySelector('input[value="type"]') as HTMLInputElement
    typed.addEventListener('click', () =>
      window.setTimeout(() => form.insertAdjacentHTML('beforeend', '<input name="lastName" />')),
    )
    expect(await fillExample({ entryMode: 'type', lastName: 'Arnevault' })).toBe(form)
    const last = document.querySelector('input[name="lastName"]') as HTMLInputElement
    expect([typed.checked, last.value]).toEqual([true, 'Arnevault'])
  })

  it('leaves each field it typed: a page that saves a field on leaving it saves the value given', async () => {
    // J3's amount (INV-50): saved on leaving the field, « Continuer » waited for it.
    const saved: string[] = []
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    flushSync(() => root.render(<Amount saved={saved} />))
    await fillExample({ amount: '30 000' })
    expect(saved).toEqual(['30 000'])
    root.unmount()
  })

  it('marks the page’s main column when the fields filled are in no form', async () => {
    // INV-79 « Demande de rachat »: « Tout » already chosen, outside any form.
    document.body.innerHTML = `<main><input type="radio" name="rachat" value="all" checked /></main>`
    expect(await fillExample({ rachat: 'all' })).toBe(document.querySelector('main'))
    expect(await fillExample({ other: 'x' })).toBe(null)
  })

  it('hands each block of the page its values, and marks the page’s main column', () => {
    document.body.innerHTML = '<main><p>INV-42</p></main>'
    const given: unknown[] = []
    const take = (e: Event) => given.push((e as CustomEvent).detail)
    window.addEventListener(FILL_BLOCK_EVENT, take)
    try {
      const blocks = [
        { kind: 'tax_residence', data: { usPerson: false } },
        { kind: 'pep_status', data: { isPep: false } },
      ]
      expect(fillBlocks(blocks)).toBe(document.querySelector('main'))
      expect(given).toEqual(blocks)
    } finally {
      window.removeEventListener(FILL_BLOCK_EVENT, take)
    }
  })
})
