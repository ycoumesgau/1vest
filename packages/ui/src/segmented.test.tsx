import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SegmentedControl } from './app/inputs'

describe('SegmentedControl', () => {
  it('writes an option’s count after its label, as a tab’s (D3 v176 « En cours 4 »)', () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Statut des souscriptions"
        value="open"
        onChange={() => {}}
        options={[
          { value: 'open', label: 'En cours', count: 4 },
          { value: 'issued', label: 'Parts émises' },
        ]}
      />,
    )
    expect(html.includes('En cours <span class="iv-apptab__count">4</span></button>')).toBe(true)
    expect(html.includes('>Parts émises</button>')).toBe(true)
  })
})
