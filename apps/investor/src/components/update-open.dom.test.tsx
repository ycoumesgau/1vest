// An update she opened herself (#974, D1 suite v16 `MiseAJourOuverte`) in a DOM (happy-dom): the
// badge of the block she changes turns « Modifiée » at her save, and « Annuler mes changements »
// puts her former declaration back, then reads the page again.

import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BLOCK_SAVED_EVENT } from './file/use-block'
import { DiscardChanges, EditBadge } from './update-open'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }))

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  refresh.mockClear()
})
const mount = (node: ReactNode) => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
}
const text = () => document.body.textContent ?? ''
const saved = (kind: string) =>
  act(async () => {
    window.dispatchEvent(new CustomEvent(BLOCK_SAVED_EVENT, { detail: { kind } }))
  })
const TEXTS = { editing: 'En modification', changed: 'Modifiée' }

describe('EditBadge', () => {
  it('« En modification » until her save of this block, then « Modifiée »', async () => {
    mount(<EditBadge kind="wealth_and_source_of_funds" changed={false} texts={TEXTS} />)
    expect(text()).toBe('En modification')
    await saved('contact')
    expect(text()).toBe('En modification')
    await saved('wealth_and_source_of_funds')
    expect(text()).toBe('Modifiée')
  })

  it('saved before this visit, « Modifiée » at once', () => {
    mount(<EditBadge kind="wealth_and_source_of_funds" changed texts={TEXTS} />)
    expect(text()).toBe('Modifiée')
  })
})

describe('DiscardChanges', () => {
  const texts = {
    go: 'Annuler mes changements',
    failed: 'Vos changements n’ont pas pu être annulés. Réessayez.',
  }
  const click = () =>
    act(async () => {
      ;[...document.querySelectorAll('button')]
        .find((b) => b.textContent === 'Annuler mes changements')
        ?.click()
    })

  it('puts her former declaration back, then reads the page again', async () => {
    const run = vi.fn(async () => ({ ok: true }))
    mount(<DiscardChanges run={run} texts={texts} locale="fr" />)
    // The button alone: the foot of the block it sits in carries her save (D1 suite v19).
    expect(document.querySelector('.iv-box__foot')).toBeNull()
    await click()
    expect(run).toHaveBeenCalledTimes(1)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('refused, says so and reads nothing again', async () => {
    const run = vi.fn(async () => ({ ok: false, status: 500 }))
    mount(<DiscardChanges run={run} texts={texts} locale="fr" />)
    await click()
    expect(text()).toContain('Vos changements n’ont pas pu être annulés. Réessayez.')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('refused by the file as it stands now (409): the page is read again', async () => {
    const run = vi.fn(async () => ({ ok: false, status: 409 }))
    mount(<DiscardChanges run={run} texts={texts} locale="fr" />)
    await click()
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})
