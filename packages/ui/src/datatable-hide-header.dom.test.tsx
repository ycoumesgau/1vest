// DataTable's `hideHeader` (D1 suite v52 `EquipeActions`): a column of row actions whose header is
// read by a screen reader and seen by no one, not even as a stacked card's label.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { DataTable } from './app/content'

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

describe('DataTable hideHeader', () => {
  it('keeps the header for screen readers only, and gives the stacked cell no label', () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() =>
      root?.render(
        <DataTable<{ name: string }>
          id="t-team"
          caption="Équipe"
          columns={[
            { key: 'who', header: 'Personne', cell: (r) => r.name },
            { key: 'actions', header: 'Actions', hideHeader: true, cell: () => '⋯' },
          ]}
          rows={[{ name: 'Nadège Fournel' }]}
          rowKey={(r) => r.name}
          stack
          locale="fr"
        />,
      ),
    )
    const headers = [...host.querySelectorAll('th')]
    expect(headers[0]?.textContent).toBe('Personne')
    expect(headers[1]?.querySelector('.iv-sr')?.textContent).toBe('Actions')
    const cells = [...host.querySelectorAll('tbody td')]
    expect(cells[0]?.getAttribute('data-label')).toBe('Personne')
    expect(cells[1]?.hasAttribute('data-label')).toBe(false)
  })
})
