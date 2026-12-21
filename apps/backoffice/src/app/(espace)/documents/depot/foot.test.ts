import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// BO-71's step feet as D3 v204 draws them (#883): « Annuler le dépôt » last, a tertiary button
// that opens the same confirmation as step 1.
vi.mock('./actions', () => ({}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined }) }))

const { PublishFoot } = await import('./deposit')
const flat = (s: string) => s.replace(/[  ]/g, ' ')

describe('BO-71 step 3 foot', () => {
  it('ends with « Annuler le dépôt », after « Retour » and « Publier »', () => {
    const html = flat(
      renderToStaticMarkup(h(PublishFoot, { depositId: 'dep', count: 7, files: 8, locale: 'fr' })),
    )
    const back = html.indexOf('>Retour<')
    const publish = html.indexOf('Publier 7 documents')
    const cancel = html.indexOf('Annuler le dépôt')
    expect(back >= 0 && back < publish && publish < cancel).toBe(true)
    const button = html.slice(html.lastIndexOf('<button', cancel), cancel)
    expect(button.includes('iv-button--tertiary')).toBe(true)
    expect(button.includes('aria-haspopup="dialog"')).toBe(true)
  })
})
