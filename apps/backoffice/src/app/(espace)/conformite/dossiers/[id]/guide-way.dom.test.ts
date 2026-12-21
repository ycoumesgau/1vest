// @vitest-environment happy-dom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// BO-41's « Pièces » as a guided journey walks it (J2, J3, J10): `core` stood in for.
vi.mock('@1vest/portal/server', () => ({ callCore: vi.fn(), caller: vi.fn() }))
vi.mock('../../../actions', () => ({ requirementAction: vi.fn() }))

const { formatsOf } = await import('../../../../../lib/formats')
const { Pieces } = await import('./parts')

type Props = Parameters<typeof Pieces>[0]
const w = formatsOf('fr') as unknown as Props['w']

/** The pieces' part of the compliance steps' gesture, in its order (`REVIEW` in core's `steps.ts`). */
const WAY = [
  '.iv-review__decide button[value="accept"]',
  '.iv-review__item[data-open]:not([aria-current])',
] as const

const show = (statuses: string[], selected: number) => {
  const requirements = statuses.map((status, i) => ({ id: `p${i}`, kind: 'id_document', status }))
  document.body.innerHTML = renderToStaticMarkup(
    createElement(Pieces, {
      file: { requirements, blocks: [] } as unknown as Props['file'],
      selected: requirements[selected] as unknown as Props['selected'],
      here: '/conformite/dossiers/f1?onglet=pieces',
      canDecide: true,
      canWaive: true,
      conflict: false,
      entity: 'Corbélie Participations SAS',
      namer: () => null,
      w,
    }),
  )
  const way = WAY.find((s) => document.querySelector(s) !== null)
  return [way ?? null, way ? document.querySelector(way)?.getAttribute('href') : null]
}

describe('the guide’s way through the pieces of a file', () => {
  it('accepts the piece shown, then opens the next one to decide, and stops once none is left', () => {
    // The piece shown, received: its « Accepter ».
    expect(show(['received', 'received', 'requested'], 0)).toEqual([WAY[0], null])
    // Accepted, its form comes back to it: the next piece to decide, never one still requested.
    expect(show(['accepted', 'received', 'requested'], 0)).toEqual([
      WAY[1],
      '/conformite/dossiers/f1?onglet=pieces&piece=p1',
    ])
    // None left to decide: the pieces ask nothing more (the tabs lead on).
    expect(show(['accepted', 'accepted', 'requested'], 1)).toEqual([null, null])
    // A waiver the team asked has no piece to accept: never the guide's next one (#1000).
    expect(show(['accepted', 'waiver_requested', 'requested'], 0)).toEqual([null, null])
  })
})
