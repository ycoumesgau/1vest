// « Souscriptions en cours » on an LP team's home (D1 v236 `AccueilInstit`), before the entity is
// chosen: the card names the group, « Groupe Montclar, entité à choisir », with the group's icon
// (D1 v270 `AccueilInstitCarteEtats`, #723 point 5), and only for an order the group's entities
// may take. Its button: « Reprendre » to whom chooses, « Ouvrir » to INV-60 in reading for a
// colleague (v271 point 11), none before the sales contact sends the file (#723 point 7).

import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Subscription } from '@/lib/core'
import { texts } from '@/lib/text'
import type { Tunnel, Vehicle } from '@/lib/tunnel'

vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('next/link', () => ({
  default: ({ children, ...rest }: { href: string; children: ReactNode }) => (
    <a {...rest}>{children}</a>
  ),
}))
const ID = '7d3c2a1e-0b4f-4c6a-9e8d-1f2a3b4c5d6e'
const read = vi.hoisted(() => ({
  holders: ['h-sas'] as string[],
  expected: null as unknown,
  contact: null as unknown,
}))
vi.mock('@/lib/tunnel', async (load) => {
  const real = await load<typeof import('@/lib/tunnel')>()
  const tunnel: Tunnel = {
    subscriptionId: '7d3c2a1e-0b4f-4c6a-9e8d-1f2a3b4c5d6e',
    reference: 'S-1',
    status: 'invited',
    fund: { id: 'f', name: '1vest Scale-up Fund IV' },
    entity: null,
    phases: real.PHASE_KEYS.map((key, i) => ({
      key,
      state: i === 0 ? 'current' : 'locked',
      lockedBy: i === 0 ? null : 'vehicle',
    })),
    current: 'vehicle',
    expected: { party: 'you', phase: 'vehicle', items: { vehicle: 1 } },
  }
  return {
    ...real,
    readTunnel: async (): Promise<Tunnel> => ({
      ...tunnel,
      ...(read.expected ? { expected: read.expected as Tunnel['expected'] } : {}),
      ...(read.contact ? { contact: read.contact as Tunnel['contact'] } : {}),
    }),
    readVehicle: async (): Promise<Vehicle> => ({
      subscriptionId: tunnel.subscriptionId,
      chosen: null,
      chosenAt: null,
      chosenBy: null,
      chosenByYou: false,
      choosing: true,
      entities: read.holders.map((holderId) => ({ holderId, name: 'x' }) as Vehicle['entities'][0]),
    }),
  }
})

const { TeamSubscriptions } = await import('./team-subscriptions')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  document.body.innerHTML = ''
  read.holders = ['h-sas']
  read.expected = null
  read.contact = null
})

const sub = { id: ID, channel: 'institutional', status: 'invited' } as unknown as Subscription

async function mountHome(): Promise<HTMLElement> {
  const tree = (await TeamSubscriptions({
    subs: [sub],
    group: { name: 'Groupe Montclar', holders: ['h-sas', 'h-sc'] },
    x: texts('fr'),
  })) as ReactNode
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(tree))
  return host
}
const home = async () => (await mountHome()).querySelector('.iv-subcard__entity')?.textContent ?? ''
const icon = (host: HTMLElement) =>
  host.querySelector('.iv-subcard__entity .iv-i')?.getAttribute('style') ?? ''
const since = '2026-12-07T08:00:00Z'

describe('the home’s card before the entity is chosen (D1 v270, #723 point 5)', () => {
  it('names the group, entity to choose', async () => {
    expect(await home()).toBe('Groupe Montclar, entité à choisir')
  })

  it('names nothing when the order’s entities are not the group’s', async () => {
    read.holders = ['h-other']
    expect(await home()).toBe('')
  })
})

describe('the home’s card, its button (D1 v270 points 6-7, v271 point 11)', () => {
  it('« Reprendre », main, to the reader who chooses, with the group’s icon', async () => {
    const host = await mountHome()
    const button = host.querySelector('a.iv-button') as HTMLAnchorElement
    expect(button.textContent).toBe('Reprendre')
    expect(button.className).toBe('iv-button iv-button--primary')
    expect(button.getAttribute('href')).toBe(`/engagement/${ID}/entite`)
    expect(icon(host).includes('--iv-icon-graph')).toBe(true)
    expect(host.querySelector('.iv-whoacts__text')?.textContent).toBe(
      'À vous\u00a0: 1 entité à choisir',
    )
  })

  it('« Ouvrir », secondary, to INV-60 in reading when a colleague chooses; no date', async () => {
    read.expected = { party: 'colleague', phase: 'vehicle', names: ['Paul Estève'], since }
    const host = await mountHome()
    const button = host.querySelector('a.iv-button') as HTMLAnchorElement
    expect(button.textContent).toBe('Ouvrir')
    expect(button.className).toBe('iv-button iv-button--secondary')
    expect(button.getAttribute('href')).toBe(`/engagement/${ID}/entite`)
    expect(host.querySelector('.iv-whoacts__text')?.textContent).toBe(
      'À Paul Estève\u00a0: 1 entité à choisir',
    )
    // The person icon, never an avatar (v270, #721 point 18).
    const line = host.querySelector('p.iv-whoacts') as HTMLElement
    expect(line.querySelector('.iv-avatar') === null).toBe(true)
    expect(
      line.querySelector('.iv-i')?.getAttribute('style')?.includes('icon-person') === true,
    ).toBe(true)
  })

  it('no card for a colleague’s choice when the step has no entity to read, or nobody to name', async () => {
    read.expected = { party: 'colleague', phase: 'vehicle', names: ['Paul Estève'], since }
    read.holders = []
    expect((await mountHome()).querySelector('.iv-subcard')).toBe(null)
    act(() => root?.unmount())
    read.holders = ['h-sas']
    read.expected = { party: 'colleague', phase: 'vehicle', names: [], since }
    expect((await mountHome()).querySelector('.iv-subcard')).toBe(null)
  })

  it('no button before the sales contact sends the file, who is named', async () => {
    read.expected = { party: 'onevest', phase: 'vehicle', team: 'sales', since }
    read.contact = { name: 'Grégoire Aubertin-Lesueur', email: 'g@example.test', phone: null }
    const host = await mountHome()
    expect(host.querySelector('.iv-subcard')).not.toBe(null)
    expect(host.querySelector('.iv-button')).toBe(null)
    expect(host.querySelector('.iv-whoacts__text')?.textContent).toBe(
      'À Grégoire Aubertin-Lesueur, 1vest\u00a0: envoyer le dossier',
    )
  })

  it('no card for the sales state without a named contact', async () => {
    read.expected = { party: 'onevest', phase: 'vehicle', team: 'sales', since }
    expect((await mountHome()).querySelector('.iv-subcard')).toBe(null)
  })
})

describe('the home’s card once 1vest refused the entity’s file (D1 (suite) v19, #1009)', () => {
  it('« Signature impossible » in place of who acts, « Ouvrir » to the phase that says why', async () => {
    read.expected = { party: 'none', suspended: 'file_rejected', rejectedAt: since }
    const host = await mountHome()
    expect(host.querySelector('.iv-whoacts')).toBe(null)
    expect(host.querySelector('.iv-badge--error')?.parentElement?.textContent).toBe(
      'Signature impossible dossier de l’entité refusé',
    )
    const open = host.querySelector('a.iv-button') as HTMLAnchorElement
    expect(open.className).toBe('iv-button iv-button--secondary')
    expect(open.textContent).toBe('Ouvrir')
    expect(open.getAttribute('href')).toBe(`/engagement/${ID}/signatures`)
  })

  it('still no card for an order restricted or with nobody else to act', async () => {
    read.expected = { party: 'none', suspended: 'file_restricted' }
    expect((await mountHome()).querySelector('.iv-subcard')).toBe(null)
    act(() => root?.unmount())
    read.expected = { party: 'none' }
    expect((await mountHome()).querySelector('.iv-subcard')).toBe(null)
  })
})
