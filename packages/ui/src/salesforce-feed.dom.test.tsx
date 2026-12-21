// SalesforceFeed (D0 v133, #823) in a DOM (happy-dom): the current step's updates, « Plus tôt »
// folded then open with the earlier steps newest first, a step with no update, the pill's count,
// the phone's strip on the latest update.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SalesforceFeed } from './business/salesforce-feed'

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

const updates = [['Opportunité créée.', 'Tâche créée.'], ['KYB en cours.'], [], []]

function draw(props: Partial<Parameters<typeof SalesforceFeed>[0]> = {}) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  const onFold = vi.fn()
  act(() => root?.render(<SalesforceFeed step={2} updates={updates} onFold={onFold} {...props} />))
  return { host, onFold }
}

describe('SalesforceFeed', () => {
  it('says the current step’s updates, the earlier ones folded under their count', () => {
    const { host } = draw()
    expect(host.querySelector('.iv-crmfeed__when')?.textContent).toBe('À l’instant · étape 2')
    expect([...host.querySelectorAll('.iv-crmfeed__nowlist li')].map((l) => l.textContent)).toEqual(
      ['KYB en cours.'],
    )
    const before = host.querySelector<HTMLButtonElement>('.iv-crmfeed__beforebtn')
    expect(before?.textContent).toBe('Plus tôt · 2 mises à jour')
    expect(before?.getAttribute('aria-expanded')).toBe('false')
    expect(host.querySelector('.iv-crmfeed__before') === null).toBe(true)
    act(() => before?.click())
    expect(before?.getAttribute('aria-expanded')).toBe('true')
    expect(host.querySelector('.iv-crmfeed__logstep')?.textContent).toBe('Étape 1')
    expect(host.querySelectorAll('.iv-crmfeed__log ul li').length).toBe(2)
  })

  it('says a step with no update, newest earlier steps first', () => {
    const { host } = draw({ step: 4, updates: [['Un.'], ['Deux.'], [], []] })
    expect(host.querySelector('.iv-crmfeed__none')?.textContent).toBe(
      'Pas de mise à jour à cette étape.',
    )
    act(() => host.querySelector<HTMLButtonElement>('.iv-crmfeed__beforebtn')?.click())
    expect([...host.querySelectorAll('.iv-crmfeed__logstep')].map((p) => p.textContent)).toEqual([
      'Étape 2',
      'Étape 1',
    ])
  })

  it('has no « Plus tôt » at the first step', () => {
    const { host } = draw({ step: 1 })
    expect(host.querySelector('.iv-crmfeed__beforebtn') === null).toBe(true)
  })

  it('folds into its pill, with the step’s count, and opens again', () => {
    const { host, onFold } = draw({ step: 1, folded: true })
    expect(host.querySelector('.iv-crmfeed') === null).toBe(true)
    const pill = host.querySelector<HTMLButtonElement>('.iv-crmpill')
    expect(pill?.querySelector('.iv-crmpill__count')?.textContent).toBe('2 mises à jour')
    act(() => pill?.click())
    expect(onFold).toHaveBeenCalledWith(false)
  })

  it('is a strip on the phone’s sheet, on the latest update, and opens with « Plus tôt » open', () => {
    const { host } = draw({ folded: true, sheet: true })
    expect(host.querySelector('.iv-crmstrip')?.getAttribute('aria-label')).toBe(
      'Afficher les mises à jour Salesforce : KYB en cours.',
    )
    act(() => root?.render(<SalesforceFeed step={2} updates={updates} sheet onFold={vi.fn()} />))
    expect(host.querySelector('.iv-crmfeed--sheet') === null).toBe(false)
    expect(host.querySelector('.iv-crmfeed__beforebtn')?.getAttribute('aria-expanded')).toBe('true')
  })
})
