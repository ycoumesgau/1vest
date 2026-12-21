import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TextArea } from './index'

describe('the optional mark after a label', () => {
  it('agrees with a feminine noun when asked (D3 v108 BO-26, « Note (facultative) »)', () => {
    const html = renderToStaticMarkup(<TextArea label="Note" optional="feminine" locale="fr" />)
    expect(html.includes('<small>(facultative)</small>')).toBe(true)
    expect(html.includes('(facultatif)')).toBe(false)
  })

  it('stays « (facultatif) » by default, and « (optional) » in English', () => {
    expect(
      renderToStaticMarkup(<TextArea label="Motif" optional locale="fr" />).includes(
        '<small>(facultatif)</small>',
      ),
    ).toBe(true)
    expect(
      renderToStaticMarkup(<TextArea label="Note" optional="feminine" locale="en" />).includes(
        '<small>(optional)</small>',
      ),
    ).toBe(true)
  })
})
