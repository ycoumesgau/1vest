// @vitest-environment happy-dom
// PAR-62's banner while a spot-check request of the year is open (D2 v198 17).
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SpotRequest } from '../lib/core'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
const { SpotAttestationBanner } = await import('./spot-requests')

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
function show(node: ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}
const text = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim()

const request = (over: Partial<SpotRequest>): SpotRequest => ({
  id: 'r',
  checkId: 'c',
  year: 2026,
  householdId: 'hh',
  householdName: 'Florent Vételay',
  holderId: 'h',
  state: 'to_provide',
  requestedAt: '2026-12-04T09:15:00.000Z',
  dueOn: '2026-12-18',
  answeredOn: null,
  answeredBy: null,
  thread: [],
  recorded: null,
  head: 'Mme',
  adviser: 'M.',
  client: 'M.',
  headFollows: false,
  closedOn: null,
  ...over,
})

describe('PAR-62’s banner of the spot-check requests (D2 v198 17)', () => {
  it('lists the year’s requests, the nearest first, with the nearest date, while one is open', () => {
    const host = show(
      <SpotAttestationBanner
        year={2026}
        locale="fr"
        list={[
          request({
            id: 'r3',
            householdName: 'Margaux Delorme',
            dueOn: '2026-12-21',
            holderId: 'h3',
          }),
          request({
            id: 'r2',
            householdName: 'Foyer Santerre',
            holderId: null,
            householdId: 'hh2',
            state: 'sent',
            // Same date: the earlier asked first.
            requestedAt: '2026-12-04T09:16:00.000Z',
          }),
          request({ id: 'r1' }),
          // Another year's, and one closed with no answer: not listed.
          request({ id: 'r0', year: 2025 }),
          request({ id: 'rx', state: 'closed', closedOn: '2026-12-10' }),
        ]}
      />,
    )
    expect(text(host.querySelector('.iv-banner b'))).toBe(
      '1vest vous adresse 3 demandes pour le contrôle par sondage de votre attestation 2026.',
    )
    expect(text(host.querySelector('.iv-banner__body'))).toContain(
      'Répondez dans chaque demande, depuis la fiche du client ou du foyer, avant le 18/12/2026.',
    )
    const rows = [...host.querySelectorAll('.iv-listitem')]
    expect(rows.map((r) => text(r.querySelector('.iv-listitem__title')))).toEqual([
      'Florent Vételay',
      'Foyer Santerre',
      'Margaux Delorme',
    ])
    expect(rows.map((r) => r.getAttribute('href'))).toEqual([
      '/clients/h#demande-r1',
      '/clients/foyers/hh2#demande-r2',
      '/clients/h3#demande-r3',
    ])
    expect(rows.map((r) => text(r.querySelector('.iv-badge')))).toEqual([
      'À fournir',
      'Envoyée',
      'À fournir',
    ])
  })

  it('reads one request in the singular, and leaves once none is open', () => {
    const one = show(<SpotAttestationBanner year={2026} locale="fr" list={[request({})]} />)
    expect(text(one.querySelector('.iv-banner__body'))).toContain(
      '1vest vous adresse une demande pour le contrôle par sondage de votre attestation 2026. Répondez dans la demande, depuis la fiche du client.',
    )
    act(() => root?.unmount())
    const none = show(
      <SpotAttestationBanner year={2026} locale="fr" list={[request({ state: 'sent' })]} />,
    )
    expect(none.querySelector('.iv-banner')).toBeNull()
  })
})
