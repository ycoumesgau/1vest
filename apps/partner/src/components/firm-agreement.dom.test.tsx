// @vitest-environment happy-dom
// PAR-60 « Convention de distribution » (D2 v145): its days, and while a version is to come, the
// end of the one in force and the next (D2 v188 `PAR-51-a-venir`, 7 b).
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FirmView } from '../lib/core'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
const { Agreement } = await import('./firm-agreement')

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

const firm = (agreement: FirmView['agreement']): FirmView =>
  ({
    id: 'f',
    legalName: 'Hélianthe Patrimoine',
    registrationNumber: null,
    role: 'firm_admin',
    agreement,
    regulatory: { status: null, number: null, association: null },
    contact: { address: null, phone: null, website: null },
    team: [],
  }) as unknown as FirmView
const pairs = (host: Element) =>
  [...host.querySelectorAll('dt')].map((dt) => [text(dt), text(dt.nextElementSibling)])

describe('PAR-60, the distribution agreement', () => {
  const next = { version: 2, signedOn: '2026-11-20', startsOn: '2027-01-01' }
  const inForce = {
    signedOn: '2026-01-15',
    validUntil: '2026-12-31',
    inForce: true,
    startsOn: null,
    next,
  }

  it('says when the version in force ends, and the next, with a link for the firm head (7 b)', () => {
    const host = show(<Agreement firm={firm(inForce)} head genders={{}} locale="fr" />)
    expect(text(host.querySelector('.iv-box__head .iv-badge'))).toBe('En vigueur')
    expect(pairs(host)).toEqual([
      ['Signée le', '15/01/2026'],
      ['En vigueur jusqu’au', '31/12/2026'],
      [
        'Version suivante',
        'Avenant n° 1, signé le 20/11/2026, en vigueur à partir du 01/01/2027 · Voir dans Documents',
      ],
    ])
    expect(host.querySelector('dd a')?.getAttribute('href')).toBe('/documents#h-docs-firm')
  })

  it('gives an adviser the dates without the link (rule 5)', () => {
    const host = show(<Agreement firm={firm(inForce)} head={false} genders={{}} locale="fr" />)
    expect(pairs(host).at(-1)?.[1]).toBe(
      'Avenant n° 1, signé le 20/11/2026, en vigueur à partir du 01/01/2027',
    )
    expect(host.querySelector('dd a')).toBeNull()
  })

  it('keeps « Valable jusqu’au » without a version to come, and reads a first one to come', () => {
    const now = show(
      <Agreement
        firm={firm({ ...inForce, validUntil: '2029-01-14', next: null })}
        head
        genders={{}}
        locale="fr"
      />,
    )
    expect(pairs(now)).toEqual([
      ['Signée le', '15/01/2026'],
      ['Valable jusqu’au', '14/01/2029'],
    ])
    act(() => root?.unmount())
    const first = show(
      <Agreement
        firm={firm({
          signedOn: '2026-11-24',
          validUntil: null,
          inForce: false,
          startsOn: '2027-01-01',
          next: null,
        })}
        head
        genders={{}}
        locale="fr"
      />,
    )
    expect(text(first.querySelector('.iv-box__head .iv-badge'))).toBe('À venir')
    expect(pairs(first)).toEqual([
      ['Signée le', '24/11/2026'],
      ['En vigueur à partir du', '01/01/2027'],
    ])
  })
  it('says no class opens before a first agreement’s first day, with the PDF for the head (#820)', () => {
    const first = {
      signedOn: '2026-11-24',
      validUntil: null,
      inForce: false,
      startsOn: '2027-01-01',
      next: null,
    }
    const head = show(<Agreement firm={firm(first)} head genders={{}} locale="fr" />)
    const note = head.querySelector('.par-firm__upcoming')
    expect(text(note)).toBe(
      'Aucune part n’est ouverte au cabinet avant le 01/01/2027. Voir la convention signée',
    )
    expect(note?.querySelector('a')?.getAttribute('href')).toBe('/documents#h-docs-firm')
    act(() => root?.unmount())
    const adviser = show(<Agreement firm={firm(first)} head={false} genders={{}} locale="fr" />)
    expect(text(adviser.querySelector('.par-firm__upcoming'))).toBe(
      'Aucune part n’est ouverte au cabinet avant le 01/01/2027.',
    )
    expect(adviser.querySelector('.par-firm__upcoming a')).toBeNull()
    act(() => root?.unmount())
    // In force: no such note.
    const now = show(<Agreement firm={firm(inForce)} head genders={{}} locale="fr" />)
    expect(now.querySelector('.par-firm__upcoming')).toBeNull()
  })
})
