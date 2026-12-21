// A step of the timeline whose label holds a marked word (a lexicon's term, D1 v141 `Suivi`): the
// step draws `shown`, and its text stays `label` for what reads it as text (keys, tests, partner).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { StatusTimeline } from './business/subscription'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
})

const draw = (node: React.ReactNode) => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}

describe('StatusTimeline with a marked word', () => {
  it('draws shown in place of the label, and the label alone without it', () => {
    const host = draw(
      <StatusTimeline
        steps={[
          { label: 'Paiement reçu', state: 'done' },
          {
            label: 'Parts émises à la date de prise en compte',
            shown: (
              <>
                Parts émises à la <button type="button">date de prise en compte</button>
              </>
            ),
            state: 'current',
          },
        ]}
        locale="fr"
      />,
    )
    const labels = [...host.querySelectorAll('.iv-tl__label')]
    expect(labels[0]?.textContent?.endsWith('Paiement reçu')).toBe(true)
    expect(labels[1]?.querySelector('button')?.textContent).toBe('date de prise en compte')
    expect(labels[1]?.textContent?.endsWith('Parts émises à la date de prise en compte')).toBe(true)
  })
})

describe('StatusTimeline with a blocked step (D1 suite v18 `DossierRefuseAppels`)', () => {
  it('draws it as current, said « Bloqué : »', () => {
    const host = draw(
      <StatusTimeline
        steps={[
          { label: 'À relire et à signer', state: 'current', blocked: true },
          { label: 'Parts émises', state: 'todo', blocked: true },
        ]}
        locale="fr"
      />,
    )
    const steps = [...host.querySelectorAll('.iv-tl')]
    expect(steps[0]?.className).toBe('iv-tl iv-tl--current')
    expect(steps[0]?.getAttribute('aria-current')).toBe('step')
    expect(steps[0]?.querySelector('.iv-sr')?.textContent).toBe('Bloqué : ')
    // Only the current step is blocked.
    expect(steps[1]?.querySelector('.iv-sr')?.textContent).toBe('À venir : ')
  })
})
