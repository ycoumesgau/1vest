// « Être mis en relation » on the firm's side (PAR-20-relation, D2 v123; #253 as proposed).
import { describe, expect, it } from 'vitest'
import type { AdviserRequest } from './core'
import { proposedMessage, relationState, relationSteps, salutationOf } from './relation'

const request = (over: Partial<AdviserRequest> = {}): AdviserRequest => ({
  id: 'r1',
  status: 'proposed',
  holderId: 'h1',
  person: { civility: 'Mme', firstNames: 'Inès', lastName: 'Kervella', email: 'x@example.test' },
  requestedAt: '2026-11-12T07:52:00Z',
  proposedAt: '2026-11-12T08:46:00Z',
  proposalMessage: null,
  adviser: { id: 'u1', name: 'Benoît Lormel' },
  invitation: null,
  ...over,
})
const invitation = (status: NonNullable<AdviserRequest['invitation']>['status']) => ({
  id: 'i1',
  status,
  sentAt: '2026-11-12T10:20:00Z',
  sentBy: 'Benoît Lormel',
  answeredAt: null,
})

describe('PAR-20-relation, its state', () => {
  it('trusts the request’s own answer when the invitation is not served with it', () => {
    expect(relationState(request({ status: 'accepted' }))).toBe('accepted')
    expect(relationState(request({ status: 'declined', invitation: invitation('revoked') }))).toBe(
      'declined',
    )
  })

  it('asks to invite, and again once the invitation is revoked', () => {
    expect(relationState(request())).toBe('to_invite')
    expect(relationState(request({ invitation: invitation('revoked') }))).toBe('to_invite')
  })

  it('follows the invitation: pending, expired, accepted, declined', () => {
    expect(relationState(request({ status: 'invited', invitation: invitation('pending') }))).toBe(
      'invited',
    )
    expect(relationState(request({ status: 'invited', invitation: invitation('expired') }))).toBe(
      'expired',
    )
    expect(relationState(request({ status: 'accepted', invitation: invitation('accepted') }))).toBe(
      'accepted',
    )
    // The request goes back to 1vest's queue when she declines: the firm still reads it so.
    expect(
      relationState(request({ status: 'requested', invitation: invitation('declined') })),
    ).toBe('declined')
  })
})

describe('PAR-20-relation, « La demande »', () => {
  it('draws asked, proposed, the invitation to send, then her acceptance to come', () => {
    const steps = relationSteps(request(), 'to_invite', 'fr')
    expect(steps.map((s) => [s.label, s.state])).toEqual([
      ['Demandée par la cliente', 'done'],
      ['Vous êtes proposé par 1vest', 'done'],
      ['Invitation à envoyer', 'current'],
      ['Acceptée par la cliente', 'todo'],
    ])
    expect(steps[0]?.meta).toBe('Depuis son espace 1vest · 12/11/2026, 08:52')
  })

  it('draws the invitation sent, by whom and when, then her answer, in the masculine for M.', () => {
    const steps = relationSteps(
      request({
        person: {
          firstNames: 'Hugo',
          lastName: 'Kervella',
          email: 'x@example.test',
          civility: 'M.',
        },
        invitation: invitation('pending'),
      }),
      'invited',
      'fr',
    )
    expect(steps.map((s) => [s.label, s.state])).toEqual([
      ['Demandée par le client', 'done'],
      ['Vous êtes proposé par 1vest', 'done'],
      ['Invitation envoyée', 'done'],
      ['Réponse du client', 'current'],
    ])
    expect(steps[2]?.meta).toBe('Benoît Lormel · 12/11/2026, 11:20')
  })
})

describe('« La demande » once she answered (reviewer-prototype, round 1)', () => {
  const base = {
    id: 'r',
    status: 'accepted',
    holderId: 'h',
    person: { civility: 'Mme', firstNames: 'Inès', lastName: 'Kervella', email: 'i@exemple.fr' },
    requestedAt: '2026-11-12T07:52:00Z',
    proposedAt: '2026-11-12T08:46:00Z',
    adviser: { id: 'a', name: 'Benoît Lormel' },
  }
  const inv = (status: string) => ({
    id: 'i',
    status,
    sentAt: '2026-11-12T10:20:00Z',
    sentBy: 'Benoît Lormel',
    answeredAt: '2026-11-13T17:04:00Z',
  })
  it('closes the timeline on her answer, never « Invitation à envoyer »', () => {
    for (const [state, last] of [
      ['accepted', 'Acceptée par la cliente'],
      ['declined', 'Invitation déclinée'],
      ['expired', 'Invitation expirée'],
    ] as const) {
      const steps = relationSteps({ ...base, invitation: inv(state) } as never, state, 'fr')
      expect(steps.map((s) => s.state)).toEqual(['done', 'done', 'done', 'done'])
      expect(steps.at(-1)?.label).toBe(last)
      // Her answer is dated, so the firm reads when she gave it.
      expect(String(steps.at(-1)?.meta).startsWith('13/11/2026')).toBe(true)
      expect(steps.some((s) => s.label === 'Invitation à envoyer')).toBe(false)
    }
  })
})

describe('PAR-20-relation, the proposed message', () => {
  it('greets her by civility once known, else by her names, never « Monsieur » by default', () => {
    const who = (civility: string | null) => ({
      civility,
      firstNames: 'Lise',
      lastName: 'Marvand',
      email: 'x@example.test',
    })
    expect([
      salutationOf(who('Mme'), 'fr'),
      salutationOf(who('M.'), 'fr'),
      salutationOf(who(null), 'fr'),
      salutationOf(who('Mme'), 'en'),
    ]).toEqual(['Madame', 'Monsieur', 'Lise', 'Mrs'])
    // The message the page proposes: never « Monsieur » for a civility not known yet.
    const unknown = proposedMessage(who(null), 'Benoît Lormel', 'Cabinet Lormel Conseil', 'fr')
    expect(unknown.includes('Lise')).toBe(true)
    expect(unknown.includes('Monsieur')).toBe(false)
    expect(proposedMessage(who('Mme'), 'Benoît Lormel', 'X', 'fr').includes('Madame')).toBe(true)
  })
})
