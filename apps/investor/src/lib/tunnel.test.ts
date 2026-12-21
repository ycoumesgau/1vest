import { describe, expect, it } from 'vitest'
import { texts } from './text'
import { pathOf, phasesOf, type Tunnel, whoActsOf } from './tunnel'

const fr = texts('fr')
const ID = '7d3c2a1e-0b4f-4c6a-9e8d-1f2a3b4c5d6e'
const tunnel = (over: Partial<Tunnel>): Tunnel => ({
  subscriptionId: ID,
  reference: 'S-1',
  status: 'invited',
  fund: { id: 'f', name: '1vest Scale-up Fund IV' },
  entity: null,
  phases: [
    { key: 'vehicle', state: 'current', lockedBy: null },
    { key: 'entity_file', state: 'locked', lockedBy: 'vehicle' },
    { key: 'commitment', state: 'locked', lockedBy: 'vehicle' },
    { key: 'signatures', state: 'locked', lockedBy: 'file_approval' },
    { key: 'acceptance', state: 'locked', lockedBy: 'signatures' },
  ],
  current: 'vehicle',
  expected: { party: 'you', phase: 'vehicle', items: { vehicle: 1 } },
  ...over,
})

describe('the line « qui doit agir » (10.1)', () => {
  it('asks the reader for the entity while it is theirs to choose', () => {
    expect(whoActsOf(tunnel({}), fr)).toEqual({ who: 'me', children: '1 entité à choisir' })
  })

  it('counts the reader’s items in the frames’ order, singular and plural', () => {
    const line = whoActsOf(
      tunnel({
        expected: {
          party: 'you',
          phase: 'entity_file',
          items: { linksToValidate: 1, toProvide: 1, toReplace: 2 },
        },
      }),
      fr,
    )
    expect(line?.children).toBe('2 pièces à remplacer, 1 pièce à fournir, 1 lien à valider')
  })

  it('counts the commitment’s documents to open and groups of declarations to accept', () => {
    const line = whoActsOf(
      tunnel({
        expected: {
          party: 'you',
          phase: 'commitment',
          items: { commitment: ['opened:kid', 'declaration:risks', 'declaration:tax'] },
        },
      }),
      fr,
    )
    expect(line?.children).toBe('1 document à ouvrir, 2 groupes de déclarations à accepter')
  })

  it('counts 1vest’s amount to confirm first (D1 (suite) v11, #721 point 26)', () => {
    const line = whoActsOf(
      tunnel({
        expected: {
          party: 'you',
          phase: 'commitment',
          items: { commitment: ['amount_confirmation', 'opened:kid', 'declaration:risks'] },
        },
      }),
      fr,
    )
    expect(line?.children).toBe(
      '1 montant à confirmer, 1 document à ouvrir, 1 groupe de déclarations à accepter',
    )
  })

  it('names the colleagues who must act, with the signatures awaited', () => {
    const line = whoActsOf(
      tunnel({
        expected: {
          party: 'colleague',
          phase: 'signatures',
          names: ['Hugues Montclar', 'Aurélie Montclar'],
          since: '2026-12-15T09:00:00Z',
        },
      }),
      fr,
    )
    expect(line).toEqual({
      who: { name: 'Hugues Montclar et Aurélie Montclar' },
      children: '2 signatures à donner',
      since: '2026-12-15T09:00:00Z',
    })
  })

  it('writes 1vest’s compliance as a team, never a person, and nothing once confirmed', () => {
    const review = tunnel({
      expected: {
        party: 'onevest',
        phase: 'entity_file',
        team: 'compliance',
        since: '2026-11-24T09:00:00Z',
      },
    })
    expect(whoActsOf(review, fr)?.children).toBe('En revue par la conformité de 1vest')
    expect(whoActsOf(tunnel({ expected: { party: 'none' } }), fr)).toBeNull()
  })
})

describe('the line « qui doit agir » in D1 v270’s other states (#723 points 5 and 6)', () => {
  const colleague = (phase: 'entity_file' | 'commitment' | 'vehicle', names: string[]) =>
    whoActsOf(
      tunnel({ expected: { party: 'colleague', phase, names, since: '2026-12-15T09:00:00Z' } }),
      fr,
    )

  it('names a colleague’s phase by its action, with no count', () => {
    expect(colleague('entity_file', ['Paul Estève'])).toMatchObject({
      who: { name: 'Paul Estève' },
      children: 'compléter le dossier de l’entité',
    })
    expect(colleague('commitment', ['Paul Estève'])?.children).toBe('remplir l’engagement')
    expect(colleague('vehicle', ['Paul Estève'])?.children).toBe('1 entité à choisir')
  })

  it('joins two names, and gives the first and how many others from three', () => {
    expect(colleague('entity_file', ['Paul Estève', 'Lionel Faverolle'])?.who).toEqual({
      name: 'Paul Estève et Lionel Faverolle',
    })
    expect(
      colleague('entity_file', ['Paul Estève', 'Lionel Faverolle', 'Inès Kervella', 'Ana Roy'])
        ?.who,
    ).toEqual({
      name: 'Paul Estève et 3 autres personnes',
    })
  })

  it('names the sales contact before the file is sent, and 1vest alone without one', () => {
    const sales = {
      party: 'onevest',
      phase: 'vehicle',
      team: 'sales',
      since: '2026-12-15T09:00:00Z',
    } as const
    const contact = { name: 'Grégoire Aubertin-Lesueur', email: 'g@exemple.fr', phone: null }
    expect(whoActsOf({ ...tunnel({ expected: sales }), contact }, fr)).toEqual({
      who: { name: 'Grégoire Aubertin-Lesueur, 1vest' },
      children: 'envoyer le dossier',
    })
    expect(whoActsOf(tunnel({ expected: sales }), fr)?.who).toBe('onevest')
    // Sales completing the order later (its class or amount, phase 3): 1vest, not « envoyer ».
    const later = whoActsOf(
      { ...tunnel({ expected: { ...sales, phase: 'commitment' } }), contact },
      fr,
    )
    expect(later?.who).toBe('onevest')
    expect(later?.children === 'envoyer le dossier').toBe(false)
  })
})

describe('the five phases', () => {
  it('says why a locked phase is not open, and links an open one', () => {
    const phases = phasesOf(tunnel({}), fr) as unknown as {
      state: string
      href?: string
      why?: string
    }[]
    expect(phases[0]).toMatchObject({ state: 'current', href: `/engagement/${ID}/entite` })
    expect(phases[1]).toMatchObject({
      state: 'locked',
      why: 'Le dossier de l’entité s’ouvre une fois l’entité qui souscrit choisie.',
    })
    expect(phases.some((p) => p.state === 'locked' && p.href !== undefined)).toBe(false)
  })
})

describe('where an institutional order’s tracking opens (not the retail steps)', () => {
  it('opens the current phase’s screen', () => {
    expect(pathOf(tunnel({}))).toBe(`/engagement/${ID}/entite`)
  })

  it('opens the entity’s file while it is the current phase (INV-61), even with the commitment open', () => {
    const t = tunnel({})
    for (const states of [
      ['done', 'current', 'locked', 'locked', 'locked'],
      // As `core` gives `vehicle_selected`: the commitment open beside the file.
      ['done', 'current', 'open', 'locked', 'locked'],
    ] as const)
      expect(
        pathOf({
          ...t,
          current: 'entity_file',
          phases: t.phases.map((p, i) => ({ ...p, state: states[i] ?? 'locked' })),
        }),
      ).toBe(`/engagement/${ID}/dossier`)
  })

  it('opens the last phase with a screen while the current one has none', () => {
    const t = tunnel({})
    expect(
      pathOf({
        ...t,
        current: null,
        phases: t.phases.map((p, i) => ({
          ...p,
          state: (['done', 'done', 'open', 'locked', 'locked'] as const)[i] ?? 'locked',
        })),
      }),
    ).toBe(`/engagement/${ID}/engagement`)
  })

  it('falls back on « Engagements » when the tunnel is refused', () => {
    expect(pathOf(null)).toBe('/engagements')
  })
})
