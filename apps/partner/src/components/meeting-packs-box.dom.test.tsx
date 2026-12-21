// @vitest-environment happy-dom
// « Dossiers de rendez-vous » on a client's or a household's file (D2 v164 `PAR-71-etats-suite`
// state 7; « À régénérer », v168 13 c): newest first, each reopened, its state as a badge.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PackLine } from '../lib/meeting-pack-shape'

const packs = vi.hoisted(() => ({ ofClient: vi.fn(), ofHousehold: vi.fn() }))
vi.mock('../lib/meeting-pack', () => ({ meetingPacks: packs }))

const { MeetingPacksBox } = await import('./meeting-packs-box')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  packs.ofClient.mockReset()
  packs.ofHousehold.mockReset()
})
function show(node: ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}
const plain = (s: string | null | undefined) => (s ?? '').replace(/[  ]/g, ' ')

const line = (over: Partial<PackLine>): PackLine => ({
  id: 'p-1',
  purpose: 'annual_review',
  purposeText: null,
  funds: [],
  assembly: 'done',
  assembledAt: '2026-11-25T08:40:00.000Z',
  assembledBy: { id: 'u-1', name: 'Julien Abadie' },
  validatedAt: null,
  sharedAt: null,
  needsRegeneration: false,
  ...over,
})
const rows = (host: HTMLElement) =>
  [...host.querySelectorAll('.iv-listitem')].map((row) => ({
    href: row.getAttribute('href'),
    title: plain(row.querySelector('.iv-listitem__title')?.textContent),
    meta: plain(row.querySelector('.iv-listitem__meta')?.textContent),
    badge: plain(row.querySelector('.iv-badge')?.textContent),
    tone: row.querySelector('.iv-badge')?.className,
  }))

describe('« Dossiers de rendez-vous » (v164 state 7, v168 13 c)', () => {
  it('lists a client’s packs as core orders them, each with its state, and prepares a new one', async () => {
    packs.ofClient.mockResolvedValue([
      line({ id: 'p-1', sharedAt: '2026-11-25T10:00:00.000Z', needsRegeneration: true }),
      line({ id: 'p-2', needsRegeneration: true }),
      line({
        id: 'p-3',
        purpose: 'fund_presentation',
        funds: ['VCE 3'],
        assembledAt: '2026-10-12T14:05:00.000Z',
      }),
      line({ id: 'p-4', purpose: 'other', purposeText: 'Succession' }),
    ])
    const host = show(await MeetingPacksBox({ of: { kind: 'client', id: 'c-1' }, locale: 'fr' }))
    expect(packs.ofClient).toHaveBeenCalledWith('c-1')
    expect(plain(host.querySelector('h2')?.textContent)).toBe('Dossiers de rendez-vous')
    expect(host.querySelector('.iv-box > p') === null).toBe(true)
    const prepare = [...host.querySelectorAll('a')].find(
      (a) => a.textContent === 'Préparer un rendez-vous',
    )
    expect(prepare?.getAttribute('href')).toBe('/rendez-vous/nouveau/client/c-1')
    const found = rows(host)
    expect(found.map((r) => [r.href, r.title, r.badge])).toEqual([
      // Shared stays shared, whatever waits for « Régénérer » since (13 c).
      ['/rendez-vous/p-1', 'Point annuel', 'Partagé le 25/11/2026'],
      ['/rendez-vous/p-2', 'Point annuel', 'À régénérer'],
      ['/rendez-vous/p-3', 'Présentation d’un fonds : VCE 3', 'Brouillon'],
      ['/rendez-vous/p-4', 'Succession', 'Brouillon'],
    ])
    expect(found[0]?.meta).toBe('Assemblé le 25/11/2026 à 09:40 · par Julien Abadie')
    expect(found[0]?.tone?.includes('iv-badge--success')).toBe(true)
    expect(found[1]?.tone?.includes('iv-badge--warning')).toBe(true)
    expect(found[2]?.tone?.includes('iv-badge--plain')).toBe(true)
  })

  it('reads a household’s packs and prepares a new one for the household', async () => {
    packs.ofHousehold.mockResolvedValue([])
    const host = show(await MeetingPacksBox({ of: { kind: 'household', id: 'h-1' }, locale: 'fr' }))
    expect(packs.ofHousehold).toHaveBeenCalledWith('h-1')
    expect(packs.ofClient).not.toHaveBeenCalled()
    const prepare = [...host.querySelectorAll('a')].find(
      (a) => a.textContent === 'Préparer un rendez-vous',
    )
    expect(prepare?.getAttribute('href')).toBe('/rendez-vous/nouveau/foyer/h-1')
    expect(host.querySelectorAll('.iv-listitem').length).toBe(0)
    // D2 v182 15 g: with no pack yet, the block says so under its title and button.
    expect(plain(host.querySelector('.iv-box > p')?.textContent)).toBe(
      'Aucun dossier pour l’instant.',
    )
  })

  it('draws nothing when core does not read the client', async () => {
    packs.ofClient.mockResolvedValue(null)
    const host = show(await MeetingPacksBox({ of: { kind: 'client', id: 'c-x' }, locale: 'fr' }))
    expect(host.innerHTML).toBe('')
  })
})
