import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { formatsOf } from '../../../../../lib/formats'
import type { Ownership } from '../../../../../lib/ownership'

vi.mock('./actions', () => ({ ownershipAction: vi.fn() }))
const { OwnersBlock, OwnershipBlock } = await import('./ownership')

/**
 * BO-42 blocks 1 and 2 (D3 v174): a gesture is offered only while the file is decided, never one
 * `core` would refuse (#897); the box of the node chosen tells its links and their source.
 */
const w = { ...formatsOf('fr'), me: { user: { id: 'isabelle' } } } as unknown as Parameters<
  typeof OwnersBlock
>[0]['w']
const who = (u: { id: string; name: string | null } | null) =>
  u?.id === 'isabelle' ? 'vous' : (u?.name ?? '')
const ownership = (decidable: boolean): Ownership => ({
  decidable,
  subject: 'sas',
  nodes: [
    {
      id: 'sas',
      kind: 'organisation',
      name: 'Corbélie Participations SAS',
      legalForm: null,
      place: null,
      subscriber: true,
    },
    {
      id: 'h',
      kind: 'person',
      name: 'Hugues Montclar',
      firstNames: 'Hugues',
      lastName: 'Montclar',
      civility: 'M.',
    },
    {
      id: 'a',
      kind: 'person',
      name: 'Aurélie Montclar',
      firstNames: 'Aurélie',
      lastName: 'Montclar',
      civility: 'Mme',
    },
    {
      id: 'b',
      kind: 'person',
      name: 'Bastien Montclar',
      firstNames: 'Bastien',
      lastName: 'Montclar',
      civility: 'M.',
    },
  ],
  links: [
    {
      id: 'l1',
      from: 'h',
      to: 'sas',
      type: 'owns_capital',
      percentBp: 6800,
      status: 'validated',
      proposedBy: null,
      source: { documentId: 'd', title: 'Table de capitalisation', page: 1 },
      validatedBy: { id: 'isabelle', name: 'Isabelle K.' },
      validatedAt: '2026-11-04T10:00:00.000Z',
      corrected: null,
      reopens: [],
      added: null,
      declared: null,
      refused: null,
      correctedByClient: null,
    },
    {
      id: 'l2',
      from: 'a',
      to: 'sas',
      type: 'owns_capital',
      percentBp: 3000,
      status: 'validated',
      proposedBy: null,
      source: null,
      validatedBy: null,
      validatedAt: null,
      corrected: null,
      reopens: [],
      added: null,
      declared: null,
      refused: null,
      correctedByClient: null,
    },
    {
      id: 'l3',
      from: 'b',
      to: 'sas',
      type: 'owns_capital',
      percentBp: 200,
      status: 'proposed',
      proposedBy: 'staff',
      source: null,
      validatedBy: null,
      validatedAt: null,
      corrected: null,
      reopens: [],
      added: null,
      declared: null,
      refused: null,
      correctedByClient: null,
    },
  ],
  beneficialOwners: [
    {
      personId: 'h',
      name: 'Hugues Montclar',
      path: ['l1'],
      paths: [['l1']],
      sharePercentBp: 6800,
      capitalBp: 6800,
      votesBp: 6800,
      basis: 'capital',
      legalRepresentative: true,
      decision: 'confirmed',
      decidedBy: { id: 'isabelle', name: 'Isabelle K.' },
      decidedAt: '2026-11-04T10:00:00.000Z',
      reason: null,
      reopened: null,
      cancelled: null,
    },
    {
      personId: 'a',
      name: 'Aurélie Montclar',
      path: ['l2'],
      paths: [['l2']],
      sharePercentBp: 3000,
      capitalBp: 3000,
      votesBp: 3000,
      basis: 'capital',
      legalRepresentative: false,
      decision: 'candidate',
      decidedBy: null,
      decidedAt: null,
      reason: null,
      reopened: null,
      cancelled: null,
    },
  ],
  setAside: [],
  proposals: { validated: 0, corrected: 0, setAside: 0, open: 1 },
  declarations: { toDecide: 0, withClient: 0, accepted: 0 },
  pending: [{ personId: 'b', name: 'Bastien Montclar' }],
  open: decidable ? { links: 1, owners: 1 } : { links: 0, owners: 0 },
})
const html = (decidable: boolean) => {
  const o = ownership(decidable)
  return [
    renderToStaticMarkup(
      createElement(OwnershipBlock, {
        ownership: o,
        name: 'Corbélie Participations SAS',
        fileId: 'f',
        ended: !decidable,
        who,
        w,
      }),
    ),
    renderToStaticMarkup(
      createElement(OwnersBlock, { ownership: o, fileId: 'f', ended: !decidable, who, w }),
    ),
  ].join('')
}

describe('blocks 1 and 2 of the entity’s review', () => {
  it('offers « Valider », « Confirmer » and « Annuler » while the file is decided', () => {
    const page = html(true)
    for (const gesture of [
      'validate_link',
      'confirm_beneficial_owner',
      'cancel_beneficial_owner',
    ]) {
      expect(page.includes(`value="${gesture}"`)).toBe(true)
    }
    expect(page.includes('1 à valider')).toBe(true)
    expect(page.includes('1 à confirmer')).toBe(true)
    expect(page.includes('Confirmé par vous le 04/11/2026')).toBe(true)
  })

  it('offers no gesture once the file is out of review, and says what was left undecided', () => {
    const page = html(false)
    expect(page.includes('name="action"')).toBe(false)
    expect(page.includes('1 à valider')).toBe(false)
    // Aurélie Montclar was left undecided: not « Fait », « Pas décidée avant la fin de la revue ».
    expect(page.includes('Fait')).toBe(false)
    expect(page.includes('Pas décidée avant la fin de la revue.')).toBe(true)
  })

  it('tells a preparer’s proposal as declared, not read by the assistant, and the box of the owner', () => {
    const page = html(true)
    expect(page.includes('Déclaré par le préparateur du dossier.')).toBe(true)
    expect(page.includes('Lu sur')).toBe(false)
    expect(page.includes('Table de capitalisation, page 1. Validé par vous le 04/11/2026')).toBe(
      true,
    )
    expect(page.includes('Bastien Montclar n’est pas encore candidat : son lien est proposé')).toBe(
      true,
    )
  })
})
