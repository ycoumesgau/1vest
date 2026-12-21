// INV-54, advised channel: « Ce que reçoit le cabinet de votre conseiller » (D1 suite v36
// `SignatureRemuneration`, #148), its two lines always there and the sentence of each case.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { texts } = await import('../lib/text')
const { FirmPay } = await import('./firm-pay')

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

const x = texts('fr')
const text = () => (document.body.textContent ?? '').replace(/\s/g, ' ')
// 20 000 € on VCE 3 part A, as the frame draws it.
const box = (over: {
  fee?: number
  feeBp?: number
  shareBp?: number | null
  mgmt?: number | null
}) => {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <FirmPay
        firm="Hélianthe Patrimoine"
        amount={2_000_000}
        fee={over.fee ?? 40_000}
        feeBp={over.feeBp ?? 200}
        shareBp={over.shareBp === undefined ? 81 : over.shareBp}
        managementFeeBp={over.mgmt === undefined ? 180 : over.mgmt}
        currency="EUR"
        x={x}
      />,
    ),
  )
}

describe('INV-54 « Ce que reçoit le cabinet de votre conseiller » (D1 suite v36)', () => {
  it('gives the entry fee and the yearly share with its part of the management fee (1)', () => {
    box({})
    expect(document.querySelector('h2')?.textContent).toBe(
      'Ce que reçoit le cabinet de votre conseiller',
    )
    expect(text()).toContain('Frais d’entrée, une seule fois400,00 €2 % du montant investi')
    expect(text()).toContain(
      'Part des frais de gestion du fonds, chaque annéeEnviron 162 € par an0,81 % de la valeur de vos parts, soit 45 % des frais de gestion',
    )
    expect(text()).toContain(
      'Hélianthe Patrimoine reçoit ces sommes pour son conseil. Elles sont comprises dans vos frais d’entrée et dans les frais de gestion du fonds : vous ne payez rien de plus.',
    )
  })

  it('stops at the rate when the class publishes no management fee (2)', () => {
    box({ mgmt: null })
    expect(text()).toContain('0,81 % de la valeur de vos parts')
    expect(text()).not.toContain('soit')
  })

  it('says « Aucune » when the agreement sets no rate, the sentence on the fee alone (3)', () => {
    box({ shareBp: null })
    expect(text()).toContain(
      'AucuneLe cabinet ne reçoit pas de part des frais de gestion sur cette part du fonds.',
    )
    expect(text()).toContain(
      'Hélianthe Patrimoine reçoit cette somme pour son conseil. Elle est comprise dans vos frais d’entrée : vous ne payez rien de plus.',
    )
  })

  it('keeps the fee line at zero, the sentence on the management fee alone (4)', () => {
    box({ fee: 0, feeBp: 0 })
    expect(text()).toContain(
      '0,00 €Votre conseiller n’applique pas de frais d’entrée sur cette souscription.',
    )
    expect(text()).toContain('Elle est comprise dans les frais de gestion du fonds')
  })

  it('keeps both lines when the firm receives nothing, and says so (5)', () => {
    box({ fee: 0, feeBp: 0, shareBp: null })
    expect(text()).toContain('Frais d’entrée, une seule fois')
    expect(text()).toContain('Aucune')
    expect(text()).toContain(
      'Hélianthe Patrimoine ne reçoit rien de 1vest sur cette souscription : ni frais d’entrée, ni part des frais de gestion du fonds.',
    )
  })
})
