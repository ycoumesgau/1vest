import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Tunnel, Vehicle, VehicleEntity } from '@/lib/tunnel'

// INV-60 as a page (D1 v271 `Vehicule`, `VehiculeEtats`, `VehiculeLecture`): the reader who
// chooses, the choice once saved, and the colleague who follows the one who chooses.

const read = vi.hoisted(() => ({ tunnel: null as unknown, vehicle: null as unknown }))
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
  notFound: () => {
    throw new Error('not found')
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('./actions', () => ({ choose: vi.fn() }))
vi.mock('@/lib/tunnel', async (load) => {
  const real = await load<typeof import('@/lib/tunnel')>()
  return {
    ...real,
    readTunnel: async () => read.tunnel,
    readVehicle: async () => read.vehicle,
  }
})
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
const { default: Page } = await import('./page')

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const nb = ' '
const entity = (over: Partial<VehicleEntity>): VehicleEntity => ({
  holderId: 'h-sas',
  name: 'Corbélie Participations SAS',
  legalForm: 'Société par actions simplifiée',
  registration: { number: '900000017', siren: true },
  registeredOn: '2014-05-14',
  address: { line1: '8 quai des Célestins', postalCode: '69002', city: 'Lyon' },
  officers: [],
  file: null,
  kind: null,
  proposed: { kind: 'holding', from: 'holding_activity' },
  open: true,
  withheld: false,
  ...over,
})
const SC = entity({
  holderId: 'h-sc',
  name: 'SC Montclar Patrimoine',
  legalForm: 'Société civile',
  file: {
    status: 'approved',
    approvedAt: '2025-06-12T10:00:00Z',
    nextReviewAt: '2028-06-12',
    sentAt: null,
    rejectedAt: null,
  },
  kind: 'holding',
  open: false,
})
const IMMO = entity({
  holderId: 'h-immo',
  name: 'Montclar Immobilier',
  file: {
    status: 'restricted',
    approvedAt: null,
    nextReviewAt: null,
    sentAt: null,
    rejectedAt: null,
  },
  open: false,
})
const tunnel = (expected: Tunnel['expected']): Tunnel => ({
  subscriptionId: ID,
  reference: 'S-1',
  status: 'invited',
  fund: { id: 'f-1', name: '1vest Scale-up Fund IV' },
  entity: null,
  phases: [{ key: 'vehicle', state: 'current', lockedBy: null }],
  current: 'vehicle',
  expected,
  administrators: [{ name: 'Hugues Montclar', civility: 'M.', you: false }],
})
const vehicle = (over: Partial<Vehicle>): Vehicle => ({
  subscriptionId: ID,
  chosen: null,
  chosenAt: null,
  chosenBy: null,
  chosenByYou: false,
  choosing: true,
  entities: [entity({}), SC, IMMO],
  ...over,
})
const page = async (t: Tunnel, v: Vehicle) => {
  read.tunnel = t
  read.vehicle = v
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ id: ID }) }))
  document.body.innerHTML = html
  return document.body
}
const text = (node: Element | null | undefined) => node?.textContent?.replaceAll(nb, ' ').trim()
const radios = (body: HTMLElement) =>
  [...body.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((r) => [
    r.value,
    r.checked,
    r.disabled,
  ])
const you = { party: 'you', phase: 'vehicle', items: { vehicle: 1 } } as const

describe('INV-60, the reader who chooses', () => {
  it('lets every entity but a restricted one be chosen, and saves nothing yet', async () => {
    const body = await page(tunnel(you), vehicle({}))
    expect(radios(body)).toEqual([
      ['h-sas', true, false],
      ['h-sc', false, false],
      ['h-immo', false, true],
    ])
    expect(body.querySelector('.iv-save')).toBeNull()
    expect(text(body.querySelector('.iv-whoacts__text'))).toBe('À vous : 1 entité à choisir')
  })
})

describe('INV-60, an entity whose file compliance refused (D1 v276)', () => {
  it('shows its card with the day of the refusal, never chosen', async () => {
    const refused = entity({
      holderId: 'h-nrj',
      name: 'Montclar Énergies SAS',
      file: {
        status: 'rejected',
        approvedAt: null,
        nextReviewAt: null,
        sentAt: null,
        rejectedAt: '2026-11-18T09:30:00Z',
      },
      open: false,
    })
    const body = await page(tunnel(you), vehicle({ entities: [entity({}), refused] }))
    expect(radios(body)).toEqual([
      ['h-sas', true, false],
      ['h-nrj', false, true],
    ])
    const card = body.querySelectorAll('.iv-radiocard')[1]
    expect(text(card?.querySelector('.iv-badge--error'))).toBe('Dossier refusé')
    expect(text(card)).toContain(
      'La conformité de 1vest a refusé le dossier de cette entité le 18/11/2026. Elle ne peut pas souscrire. Votre contact chez 1vest vous en dit plus.',
    )
  })
})

describe('INV-60, the kind asked of a file to put together only', () => {
  const asked = async (file: VehicleEntity['file'], kind: VehicleEntity['kind']) => {
    const body = await page(
      tunnel(you),
      vehicle({ entities: [entity({ file, kind, open: true })] }),
    )
    return [
      body.querySelector('.inv-vehicle-kind') !== null,
      body.textContent?.includes('Repris du registre public'),
      body.textContent?.includes('Ces informations viennent du dossier'),
    ]
  }
  const file = (status: string) => ({
    status,
    approvedAt: null,
    nextReviewAt: null,
    sentAt: null,
    rejectedAt: null,
  })

  it('asks it for no file, a draft, or a file that declares none', async () => {
    expect(await asked(null, null)).toEqual([true, true, false])
    expect(await asked(file('draft'), 'holding')).toEqual([true, true, false])
    expect(await asked(file('info_requested'), null)).toEqual([true, true, false])
  })

  it("asks no kind of a draft its reader may not fill, and keeps the register's mark", async () => {
    const body = await page(
      tunnel(you),
      vehicle({ entities: [entity({ file: file('draft'), kind: null, open: false })] }),
    )
    expect([
      body.querySelector('.inv-vehicle-kind') !== null,
      body.textContent?.includes('Repris du registre public'),
      body.textContent?.includes('Ces informations viennent du dossier'),
    ]).toEqual([false, true, false])
  })

  it('reads it on its line from a file asked for more or due for review', async () => {
    expect(await asked(file('info_requested'), 'holding')).toEqual([false, false, true])
    expect(await asked(file('update_due'), 'holding')).toEqual([false, false, true])
  })
})

describe('INV-60, the choice saved', () => {
  it('shows the choice and when it was saved, nothing to change', async () => {
    const body = await page(
      tunnel({ party: 'none' }),
      vehicle({
        choosing: false,
        chosen: 'h-sc',
        chosenAt: '2026-12-06T08:52:00Z',
        chosenBy: 'Lionel Faverolle',
      }),
    )
    expect(text(body.querySelector('.iv-save.iv-save--done[role="status"]'))).toBe(
      'Choix enregistré à 09:52',
    )
    expect(radios(body)).toEqual([
      ['h-sas', false, true],
      ['h-sc', true, true],
      ['h-immo', false, true],
    ])
  })
  // The entity's file (phase 2) has no screen yet: « Continuer » leads to the commitment that
  // `core` opens beside it, never home.
  it('continues to the entity’s file, phase 2 (INV-61)', async () => {
    read.tunnel = tunnel({ party: 'none' })
    read.vehicle = vehicle({ choosing: false, chosen: 'h-sc', chosenAt: '2026-12-06T08:52:00Z' })
    const tree = await Page({ params: Promise.resolve({ id: ID }) })
    // The step's « Continuer » target, as the page hands it over.
    const nextOf = (node: unknown): unknown => {
      if (!node || typeof node !== 'object') return undefined
      const props = (node as { props?: Record<string, unknown> }).props
      if (props && typeof props.next === 'string' && 'kinds' in props) return props.next
      const kids = props?.children
      for (const kid of Array.isArray(kids) ? kids : [kids]) {
        const found = nextOf(kid)
        if (found !== undefined) return found
      }
      return undefined
    }
    expect(nextOf(tree)).toBe(`/engagement/${ID}/dossier`)
  })

  it('reads the kind of an approved file on its line, from the file', async () => {
    const body = await page(
      tunnel({ party: 'none' }),
      vehicle({ choosing: false, chosen: 'h-sc', chosenAt: '2026-12-06T08:52:00Z' }),
    )
    const rows = [...body.querySelectorAll('.iv-box dl dt')].map((dt) => [
      text(dt),
      text(dt.nextElementSibling),
    ])
    expect(rows).toContainEqual([
      'Nature de l’entité',
      'Holding patrimoniale ou familialeConfirmée au dossier validé le 12/06/2025',
    ])
    // From the file, not the register: no « Repris du registre public », no list to choose in.
    expect(body.textContent?.includes('Repris du registre public')).toBe(false)
    expect(body.querySelector('.inv-vehicle-kind')).toBeNull()
    expect(text(body.querySelector('.iv-box .iv-note'))).toBe(
      'Ces informations viennent du dossier de l’entité. Pour les changer, mettez à jour le dossier (Entités).',
    )
  })
})

describe('INV-60 read only, while a colleague chooses', () => {
  const colleague: Tunnel['expected'] = {
    party: 'colleague',
    phase: 'vehicle',
    names: ['Paul Estève'],
    since: '2026-12-01T09:00:00Z',
  }

  it('says who chooses, checks nothing, and leads home', async () => {
    const body = await page(tunnel(colleague), vehicle({ choosing: false }))
    expect(text(body.querySelector('.iv-whoacts__text'))).toBe('À Paul Estève : 1 entité à choisir')
    expect(text(body.querySelector('.iv-journey__head .iv-badge--plain'))).toBe('En lecture')
    expect(text(body.querySelector('legend small'))).toBe(
      'Paul Estève choisit l’entité qui souscrit. Vous verrez son choix ici, sans pouvoir le modifier.',
    )
    expect(radios(body).every(([, checked, disabled]) => !checked && disabled)).toBe(true)
    expect(body.querySelector('#inv-vehicle-entity')).toBeNull()
    expect(
      [...body.querySelectorAll('.iv-journey__foot button, .iv-journey__foot a')].map(text),
    ).toEqual(['Revenir à l’accueil'])
  })

  it('invents no file state for a viewer, who may not see it', async () => {
    const hidden = { file: null, withheld: true, kind: null, open: false }
    const body = await page(
      tunnel(colleague),
      vehicle({
        choosing: false,
        entities: [entity(hidden), entity({ ...hidden, holderId: 'h-sc', name: 'SC' })],
      }),
    )
    expect(body.querySelectorAll('.iv-radiocard .iv-badge').length).toBe(0)
    expect(body.textContent?.includes('Dossier à constituer')).toBe(false)
    // Chosen: its facts are the register's, nothing said of a file the reader does not see.
    const chosen = await page(
      tunnel({ party: 'none' }),
      vehicle({ choosing: false, chosen: 'h-sas', entities: [entity(hidden)] }),
    )
    expect(chosen.textContent?.includes('Repris du registre public')).toBe(true)
    expect(chosen.textContent?.includes('Ces informations viennent du dossier')).toBe(false)
  })

  it('says it of several, and goes home when no one is named', async () => {
    const two = await page(
      tunnel({ ...colleague, names: ['Paul Estève', 'Lionel Faverolle'] } as Tunnel['expected']),
      vehicle({ choosing: false }),
    )
    expect(text(two.querySelector('legend small'))).toBe(
      'Paul Estève et Lionel Faverolle choisissent l’entité qui souscrit. Vous verrez leur choix ici, sans pouvoir le modifier.',
    )
    // Nothing to read: no entity the reader reaches.
    await expect(
      page(tunnel(colleague), vehicle({ choosing: false, entities: [] })),
    ).rejects.toThrow('redirect /')
    await expect(
      page(tunnel({ ...colleague, names: [] } as Tunnel['expected']), vehicle({ choosing: false })),
    ).rejects.toThrow('redirect /')
  })
})
