// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { StatusChoice } from './status-choice'

/** « Non retenu » makes « Motif » required at once, before any click on « Enregistrer » (#897). */
let host: HTMLDivElement
afterEach(() => host.remove())

describe('StatusChoice', () => {
  it('turns the reason required when « Non retenu » is chosen, and back', async () => {
    host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () =>
      root.render(
        h(StatusChoice, {
          legend: 'Statut',
          confirm: 'FIA, confirmé',
          confirmHelp: '',
          setAside: 'Non retenu',
          setAsideHelp: '',
          reasonLabel: 'Motif',
          initial: null,
          reason: '',
          locale: 'fr',
        }),
      ),
    )
    const reason = () => host.querySelector('textarea') as HTMLTextAreaElement
    const radio = (v: string) => host.querySelector(`input[value="${v}"]`) as HTMLInputElement
    expect(reason().required).toBe(false)
    await act(async () => radio('set_aside').click())
    expect(reason().required).toBe(true)
    await act(async () => radio('confirm').click())
    expect(reason().required).toBe(false)
    await act(async () => root.unmount())
  })
})
