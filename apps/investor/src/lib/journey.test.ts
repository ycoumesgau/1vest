import { describe, expect, it } from 'vitest'
import type { InvestorFile, Subscription } from './core'
import {
  flowOf,
  heldPathOf,
  journeySteps,
  nextOf,
  OFFLINE_STEP,
  offlineOf,
  oneBlock,
  resumeAt,
  situationHref,
  stepsOf,
} from './journey'
import type { Texts } from './text'

const order = (over: Partial<Subscription>) =>
  ({ declarationsAccepted: null, kidOpenedAt: null, ...over }) as Subscription

describe('where a client picks the journey up (D1 v178 `SuiviDirect`)', () => {
  it('is the first step the order shows undone', () => {
    expect(resumeAt(order({}))).toBe('informations')
    expect(resumeAt(order({ kidOpenedAt: '2026-11-25T09:10:00Z' }))).toBe('montant')
    expect(
      resumeAt(
        order({
          kidOpenedAt: '2026-11-25T09:10:00Z',
          declarationsAccepted: [{ key: 'risk', acceptedAt: '2026-11-25T09:20:00Z' }],
        }),
      ),
    ).toBe('declarations')
    expect(resumeAt(order({ declarationsAccepted: [] }))).toBe('informations')
  })

  it('is the signature once the order is completed (`awaiting_signature`)', () => {
    const accepted = [{ key: 'risk', acceptedAt: '2026-11-25T09:20:00Z' }]
    expect(resumeAt(order({ status: 'awaiting_signature', declarationsAccepted: accepted }))).toBe(
      'signature',
    )
    expect(resumeAt(order({ status: 'awaiting_investor', declarationsAccepted: accepted }))).toBe(
      'declarations',
    )
  })
})

describe('the rail an order runs (D1 `Rail`, « direct » or « retour »)', () => {
  const sub = (channel: Subscription['channel']) => ({ channel, createdAt: '2026-11-30T10:00:00Z' })
  it('is the direct one for a direct order while the holder has no file approved before it', () => {
    expect(flowOf(sub('direct'), { approvedAt: null })).toBe('direct')
    // A file approved on the way keeps the rail the client started.
    expect(flowOf(sub('direct'), { approvedAt: '2026-11-30T11:00:00Z' })).toBe('direct')
    // Approved before the order: a client already known, the return rail with the test.
    expect(flowOf(sub('direct'), { approvedAt: '2026-11-01T09:00:00Z' })).toBe('connu')
  })
  it('does not walk a file sent before the order again, and keeps one sent on the way', () => {
    const confirmed = (at: string) => [{ confirmedByHolderAt: at }] as InvestorFile['blocks']
    const file = (status: string, at: string) => ({
      approvedAt: null,
      status,
      blocks: confirmed(at),
    })
    expect(flowOf(sub('direct'), file('submitted', '2026-11-29T09:00:00Z'))).toBe('envoye')
    expect(flowOf(sub('direct'), file('submitted', '2026-11-30T10:30:00Z'))).toBe('direct')
    expect(flowOf(sub('direct'), file('draft', '2026-11-29T09:00:00Z'))).toBe('direct')
    expect(flowOf(sub('direct'), file('info_requested', '2026-11-29T09:00:00Z'))).toBe('direct')
  })
  it('puts the test before the amount on every direct rail', () => {
    for (const flow of ['direct', 'connu', 'envoye'] as const) {
      const steps = stepsOf(flow)
      expect([
        flow,
        steps.indexOf('test') >= 0,
        steps.indexOf('test') < steps.indexOf('montant'),
      ]).toEqual([flow, true, true])
    }
    expect(nextOf('o1', 'fonds', 'connu')).toBe('/souscrire/o1/test')
    expect(nextOf('o1', 'test', 'envoye')).toBe('/souscrire/o1/montant')
    expect(stepsOf('envoye').includes('recapitulatif')).toBe(false)
    expect(stepsOf('retour').includes('test')).toBe(false)
  })
  it('is the return one for an advised order, or with no file read', () => {
    expect(flowOf(sub('advised'), { approvedAt: null })).toBe('retour')
    expect(flowOf(sub('direct'), null)).toBe('retour')
  })
  it('walks the file before the order on the direct rail, with its twelve steps', () => {
    const x = { say: (key: string) => key } as unknown as Texts
    const steps = journeySteps('o1', 'identite', x, 'direct')
    expect(steps.length).toBe(12)
    expect(steps.map((s) => s.state).slice(0, 4)).toEqual(['done', 'done', 'current', 'todo'])
    expect(steps[1]?.href).toBe('/souscrire/o1/avant-de-commencer')
    expect(nextOf('o1', 'fonds', 'direct')).toBe('/souscrire/o1/avant-de-commencer')
    expect(nextOf('o1', 'recapitulatif', 'direct')).toBe('/souscrire/o1/montant')
    expect(nextOf('o1', 'fonds')).toBe('/souscrire/o1/montant')
  })
})

describe('the file made on its own (D1 v201 `Rail`, « dossier »)', () => {
  it('has seven steps under /dossier, no test, and ends at the home', () => {
    const x = { say: (key: string) => key } as unknown as Texts
    const steps = journeySteps('', 'situation', x, 'dossier')
    expect(steps.map((s) => s.label)).toEqual([
      'inv.journey.step.avant-de-commencer',
      'inv.journey.step.identite',
      'inv.journey.step.coordonnees',
      'inv.journey.step.situation',
      'inv.journey.step.residence-fiscale',
      'inv.journey.step.banque',
      'inv.journey.step.recapitulatif',
    ])
    expect(steps[2]?.href).toBe('/dossier/coordonnees')
    expect(nextOf('', 'banque', 'dossier')).toBe('/dossier/recapitulatif')
    expect(nextOf('', 'recapitulatif', 'dossier')).toBe('/')
  })

  it('reached for one block (#934): the rail links to no other step', () => {
    const x = { say: (key: string) => key } as unknown as Texts
    const steps = journeySteps('', 'coordonnees', x, 'dossier')
    expect(steps.some((s) => s.href)).toBe(true)
    const one = oneBlock(steps, '/profil/dossier/demandes/r-1')
    expect(one.some((s) => s.href !== undefined)).toBe(false)
    expect(one.map((s) => s.state)).toEqual(steps.map((s) => s.state))
    expect(oneBlock(steps, null)).toBe(steps)
  })
})

describe('an order held with the team (D1 v215 `DossierEnvoyeHorsLigne`)', () => {
  const x = { say: (key: string) => key } as unknown as Texts

  it('is what core says holds it, direct or advised; a missing field holds nothing', () => {
    expect(offlineOf({ blockedBy: ['us_person'] })).toEqual(['us_person'])
    expect(offlineOf({})).toEqual([])
    expect(offlineOf({ blockedBy: ['outside_eea', 'other' as 'us_person'] })).toEqual([
      'outside_eea',
    ])
  })

  it('stops a direct order at « Dossier envoyé », an advised one with the adviser (v217)', () => {
    const held = { id: 's-1', blockedBy: ['us_person' as const] }
    expect(heldPathOf({ ...held, channel: 'direct' })).toBe('/souscrire/s-1/dossier-envoye')
    expect(heldPathOf({ ...held, channel: 'advised' })).toBe('/souscrire/s-1/avec-votre-conseiller')
    expect(heldPathOf({ id: 's-1', channel: 'advised', blockedBy: [] })).toBeNull()
  })

  it('draws an advised order « Avec votre conseiller », its first steps done and not links', () => {
    const steps = journeySteps('s-1', OFFLINE_STEP, x, 'retour')
    expect(steps.map((s) => s.state)).toEqual(['done', 'done', 'na', 'na', 'na'])
    expect(steps.map((s) => s.href)).toEqual(Array(5).fill(undefined))
    expect(steps.slice(2).map((s) => s.meta)).toEqual(Array(3).fill('inv.journey.step.adviser'))
  })

  it('draws the file done, the order « Avec notre équipe », and no step current', () => {
    const steps = journeySteps('s-1', OFFLINE_STEP, x, 'direct')
    expect(steps.map((s) => s.state)).toEqual([...Array(9).fill('done'), 'na', 'na', 'na'])
    expect(steps[8]?.href).toBe('/souscrire/s-1/recapitulatif')
    expect(steps.slice(9).map((s) => [s.href, s.meta])).toEqual(
      Array(3).fill([undefined, 'inv.journey.step.team']),
    )
  })
})

describe('« Modifier ma situation financière » (#920)', () => {
  it('opens the step of the direct rail, the INV-101 card after an approval, nothing once sent', () => {
    expect(situationHref('direct', 's1')).toBe('/souscrire/s1/situation')
    expect(situationHref('connu', 's1')).toBe('/profil/dossier#c-situation')
    expect(situationHref('retour', 's1')).toBe('/profil/dossier#c-situation')
    expect(situationHref('envoye', 's1')).toBe(null)
    expect(situationHref('dossier', 's1')).toBe(null)
  })
})

describe('a company’s order, signed by its representative (D1 (suite) v64 4 c)', () => {
  const x = { say: (k: string) => k, l: 'fr' } as unknown as Texts
  it('runs from the fund, where the KID is read, without « Vos informations »', () => {
    expect(stepsOf('societe')).toEqual(['fonds', 'montant', 'declarations', 'signature'])
  })

  it('says, held, that the rest is with the adviser, as an advised order of hers', () => {
    const steps = journeySteps('s-1', 'montant', x, 'societe')
    expect(steps.map((s) => s.href)).toEqual([
      '/souscrire/s-1/fonds',
      undefined,
      undefined,
      undefined,
    ])
    const held = journeySteps('s-1', OFFLINE_STEP, x, 'societe')
    expect(held.filter((s) => s.state === 'na').map((s) => s.meta)).toEqual(
      Array(3).fill('inv.journey.step.adviser'),
    )
  })
})
