import { describe, expect, it, vi } from 'vitest'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { byClient, stepsOf, changeAskedOf: changeAsked } = await import('./steps')
const { texts } = await import('./text')

import type { Subscription } from './core'

const order = (status: string, channel = 'advised', over: Partial<Subscription> = {}) =>
  ({
    status,
    channel,
    adviserUserId: 'u-adviser',
    createdAt: '2026-11-25T09:05:00Z',
    signedAt: null,
    paymentMethod: { method: 'transfer' },
    dealing: null,
    ...over,
  }) as unknown as Subscription

describe('INV-34 the steps of an order', () => {
  it('puts the adviser’s attestation after the file completed, current while it waits', () => {
    const steps = stepsOf(order('awaiting_adviser'), [], texts('fr'), null, { tracking: false })
    expect(steps.map((s) => `${s.key}:${s.state}`).slice(0, 3)).toEqual([
      'completed:done',
      'attested:current',
      'signed:todo',
    ])
  })

  it('has no attestation for an order without an adviser', () => {
    const steps = stepsOf(order('awaiting_signature', 'direct'), [], texts('fr'))
    expect(steps.some((s) => s.key === 'attested')).toBe(false)
  })
})

const line = (action: string, at: string, after?: string, before?: string) => ({
  id: `${action}-${at}`,
  action,
  actorUserId: null as string | null,
  actorName: null as string | null,
  onBehalfOfHolderId: null,
  source: 'investor',
  before: before ? { status: before } : null,
  after: after ? { status: after } : null,
  reason: action === 'subscription.ask_change' ? 'Le montant, plutôt 15 000 €.' : null,
  occurredAt: at,
})

describe('INV-34 once the client asked a change (D1 v171 `SuiviModification`)', () => {
  const asked = [
    line('subscription.attest', '2026-11-24T10:00:00Z', 'awaiting_signature', 'awaiting_adviser'),
    line(
      'subscription.ask_change',
      '2026-11-25T08:49:00Z',
      'awaiting_adviser',
      'awaiting_signature',
    ),
  ]

  it('says the change asked, then the adviser at work, and the form to sign to come', () => {
    expect(changeAsked(order('awaiting_adviser'), asked)?.reason).toBe(
      'Le montant, plutôt 15 000 €.',
    )
    const steps = stepsOf(order('awaiting_adviser'), asked, texts('fr'))
    expect(steps.map((s) => `${s.key}:${s.state}`)).toEqual([
      'attested:done',
      'completed:done',
      'asked:done',
      'changing:current',
      'signed:todo',
      'checked:todo',
      'approved:todo',
      'issued:todo',
    ])
    const changing = steps.find((s) => s.key === 'changing')
    expect(changing?.label).toBe('Votre conseiller modifie votre souscription')
    expect(changing?.owner).toBe('adviser')
    expect(changing?.meta).toBe('Depuis le 25/11/2026 à 09:49')
    expect(steps.find((s) => s.key === 'asked')?.meta).toBe(
      'Par vous, le 25/11/2026 à 09:49, avec votre message',
    )
  })

  it('is over once the adviser attested again, or for a first preparation', () => {
    const again = [
      ...asked,
      line('subscription.attest', '2026-11-26T10:00:00Z', 'awaiting_signature', 'awaiting_adviser'),
    ]
    expect(changeAsked(order('awaiting_signature'), again)).toBe(null)
    // Back with the adviser after a send back, then completed: not a change asked.
    const first = [
      line(
        'subscription.complete',
        '2026-11-24T09:00:00Z',
        'awaiting_adviser',
        'awaiting_investor',
      ),
    ]
    expect(changeAsked(order('awaiting_adviser'), first)).toBe(null)
    expect(changeAsked(order('awaiting_signature'), asked)).toBe(null)
  })

  it('is over once the adviser sent it back and the client completed it again', () => {
    const resent = [
      ...asked,
      line(
        'subscription.send_back',
        '2026-11-26T09:00:00Z',
        'awaiting_investor',
        'awaiting_adviser',
      ),
      line(
        'subscription.complete',
        '2026-11-26T10:00:00Z',
        'awaiting_adviser',
        'awaiting_investor',
      ),
    ]
    expect(changeAsked(order('awaiting_adviser'), resent)).toBe(null)
  })

  it('keeps the general path for the home page’s dots (D1 `Accueil`: seven)', () => {
    const tracked = stepsOf(order('awaiting_adviser'), asked, texts('fr'))
    const home = stepsOf(order('awaiting_adviser'), asked, texts('fr'), null, { tracking: false })
    expect(tracked.length).toBe(8)
    expect(home.map((s) => s.key)).toEqual([
      'completed',
      'attested',
      'signed',
      'checked',
      'approved',
      'funded',
      'issued',
    ])
    const toSign = stepsOf(order('awaiting_signature'), [], texts('fr'), null, { tracking: false })
    expect(toSign.length).toBe(7)
    expect(toSign.findIndex((s) => s.state === 'current')).toBe(2)
  })
})

const by = (l: ReturnType<typeof line>, actorUserId: string, actorName = 'Julien Abadie') => ({
  ...l,
  actorUserId,
  actorName,
})

describe('INV-34 an advised order to read and sign (D1 v176 `SuiviASigner`)', () => {
  const created = by(line('subscription.created', '2026-11-24T09:00:00Z', 'draft'), 'u-adviser')
  it('says the attestation, the preparation, then the client’s turn to read and sign', () => {
    const steps = stepsOf(
      order('awaiting_signature'),
      [created, line('subscription.attest', '2026-11-24T10:00:00Z', 'awaiting_signature')],
      texts('fr'),
    )
    expect(steps.map((s) => `${s.key}:${s.state}`)).toEqual([
      'attested:done',
      'completed:done',
      'signed:current',
      'checked:todo',
      'approved:todo',
      'issued:todo',
    ])
    expect(steps[1]?.label).toBe('Souscription préparée')
    expect(steps[1]?.meta).toBe('Par votre conseiller, le 24/11/2026')
    expect([steps[2]?.label, steps[2]?.owner]).toEqual(['À relire et à signer', 'me'])
  })

  it('is the same screen before the client completed it, with no attestation yet (D1 v178)', () => {
    const steps = stepsOf(order('awaiting_investor'), [created], texts('fr'))
    expect(steps.map((s) => `${s.key}:${s.state}`)).toEqual([
      'completed:done',
      'signed:current',
      'checked:todo',
      'approved:todo',
      'issued:todo',
    ])
    // Started by the client themselves: no preparation to tell.
    const own = stepsOf(order('awaiting_investor'), [by(created, 'u-camille')], texts('fr'))
    expect(own.map((s) => s.key)).toEqual(['signed', 'checked', 'approved', 'issued'])
  })
})

describe('INV-34 the adviser checks the completed file (D1 v178 `SuiviConseiller`)', () => {
  it('says the preparation, the client’s confirmation, then the adviser’s turn', () => {
    const steps = stepsOf(
      order('awaiting_adviser'),
      [
        by(line('subscription.created', '2026-11-24T09:00:00Z', 'draft'), 'u-adviser'),
        line(
          'subscription.complete',
          '2026-11-25T08:58:00Z',
          'awaiting_adviser',
          'awaiting_investor',
        ),
      ],
      texts('fr'),
    )
    expect(steps.map((s) => `${s.key}:${s.state}`)).toEqual([
      'completed:done',
      'completed:done',
      'checking:current',
      'signed:todo',
      'checked:todo',
      'approved:todo',
      'issued:todo',
    ])
    expect(steps.map((s) => s.meta)).toEqual([
      'Par votre conseiller, Julien Abadie, le 24/11/2026',
      'Confirmé par vous le 25/11/2026 à 09:58',
      'Depuis le 25/11/2026 à 09:58',
      'Une fois votre dossier vérifié, avec un code reçu par e-mail',
      undefined,
      undefined,
      undefined,
    ])
    expect([steps[2]?.label, steps[2]?.owner]).toEqual([
      'Votre conseiller vérifie votre dossier',
      'adviser',
    ])
    expect(steps[3]?.label).toBe('Bulletin à signer')
  })
})

describe('INV-34 a direct order not finished (D1 v178 `SuiviDirect`)', () => {
  it('says it was started, then what is left to the client, and a debit to come', () => {
    const steps = stepsOf(
      order('awaiting_investor', 'direct', {
        paymentMethod: { method: 'direct_debit' } as Subscription['paymentMethod'],
      }),
      [by(line('subscription.created', '2026-11-25T09:05:00Z', 'draft'), 'u-ines', 'Inès')],
      texts('fr'),
    )
    expect(steps.map((s) => `${s.label} · ${s.meta ?? ''}`)).toEqual([
      'Souscription commencée · Par vous, le 25/11/2026 à 10:05',
      'À compléter et à signer · Montant et frais, déclarations, puis le bulletin, avec un code reçu par e-mail',
      'Nos équipes vérifient votre dossier · ',
      'Validée, prélevée sur votre compte · ',
      'Parts émises · ',
    ])
    expect(steps[1]?.owner).toBe('me')
    const transfer = stepsOf(order('awaiting_signature', 'direct'), [], texts('fr'))
    expect(transfer[3]?.label).toBe('Validée, en attente de votre règlement')
  })
})

describe('INV-34 a draft she started, advised (D1 v236 `SuiviBrouillon`)', () => {
  it('says she started it, then what is left to her and her adviser, never « Dossier complété »', () => {
    const steps = stepsOf(
      order('draft', 'advised', {
        paymentMethod: { method: 'direct_debit' } as Subscription['paymentMethod'],
      }),
      [by(line('subscription.created', '2026-12-01T08:12:00Z', 'draft'), 'u-me', 'Camille')],
      texts('fr'),
    )
    expect(steps.map((s) => `${s.label} · ${s.meta ?? ''}`)).toEqual([
      'Souscription commencée · Par vous, le 01/12/2026 à 09:12',
      'À compléter et à signer · Le montant et vos déclarations. Votre conseiller fixe ensuite vos frais d’entrée et valide, puis vous signez le bulletin.',
      'Nos équipes vérifient votre dossier · ',
      'Validée, prélevée sur votre compte · ',
      'Parts émises · ',
    ])
    expect(steps[1]?.owner).toBe('me')
  })
})

describe('INV-34 an order cancelled (D1 v174 `SuiviAnnulee`)', () => {
  const lived = (actor: string | null) => [
    line('subscription.attest', '2026-11-24T10:00:00Z', 'awaiting_signature', 'awaiting_adviser'),
    line(
      'subscription.declarations_accepted',
      '2026-11-25T08:41:00Z',
      'awaiting_signature',
      'awaiting_signature',
    ),
    line(
      'subscription.ask_change',
      '2026-11-25T08:49:00Z',
      'awaiting_adviser',
      'awaiting_signature',
    ),
    {
      ...line('subscription.cancelled', '2026-11-25T09:12:00Z', 'cancelled', 'awaiting_adviser'),
      actorUserId: actor,
    },
  ]

  it('tells what the order went through, in order, then « Souscription annulée », by you', () => {
    const steps = stepsOf(order('cancelled'), lived('u-camille'), texts('fr'), 'u-camille')
    expect(steps.map((s) => `${s.key}:${s.state}`)).toEqual([
      'attested:done',
      'completed:done',
      'asked:done',
      'cancelled:done',
    ])
    expect(steps[2]?.meta).toBe('Par vous, le 25/11/2026 à 09:49')
    expect(steps[3]?.label).toBe('Souscription annulée')
    expect(steps[3]?.meta).toBe('Par vous, le 25/11/2026 à 10:12')
  })

  it('names who else cancelled: the adviser, or our team (D1 v178)', () => {
    const theirs = lived('u-adviser').map((l) => ({ ...l, actorName: 'Julien Abadie' }))
    const steps = stepsOf(order('cancelled'), theirs, texts('fr'), 'u-camille')
    expect(steps.at(-1)?.meta).toBe('Par votre conseiller, Julien Abadie, le 25/11/2026 à 10:12')
    const staff = stepsOf(order('cancelled'), lived('u-staff'), texts('fr'), 'u-camille')
    expect(staff.at(-1)?.meta).toBe('Par 1vest, le 25/11/2026 à 10:12')
    // The line without its author's name: the order's adviser is named, as on the banner.
    const unnamed = lived('u-adviser').map((l) => ({ ...l, actorName: null }))
    const named = order('cancelled', 'advised', {
      adviser: { id: 'u-adviser', name: 'Julien Abadie' },
    })
    expect(stepsOf(named, unnamed, texts('fr'), 'u-camille').at(-1)?.meta).toBe(
      'Par votre conseiller, Julien Abadie, le 25/11/2026 à 10:12',
    )
    // The client not known: nothing is said of who.
    expect(stepsOf(order('cancelled'), lived('u-staff'), texts('fr'), null).at(-1)?.meta).toBe(
      'Le 25/11/2026 à 10:12',
    )
    // After a signature, `core` withdraws rather than cancels: no author is guessed.
    const signed = order('cancelled', 'advised', { signedAt: '2026-11-25T09:00:00Z' })
    expect(stepsOf(signed, lived('u-staff'), texts('fr'), 'u-camille').at(-1)?.meta).toBe(
      'Le 25/11/2026 à 10:12',
    )
  })

  it('tells the preparation when the adviser cancelled before the client completed it', () => {
    const steps = stepsOf(
      order('cancelled'),
      [
        by(line('subscription.created', '2025-03-05T09:00:00Z', 'draft'), 'u-adviser'),
        by(
          line('subscription.cancelled', '2025-03-06T10:20:00Z', 'cancelled', 'awaiting_investor'),
          'u-adviser',
        ),
      ],
      texts('fr'),
      'u-camille',
    )
    expect(steps.map((s) => `${s.label} · ${s.meta}`)).toEqual([
      'Souscription préparée · Par votre conseiller, Julien Abadie, le 05/03/2025',
      'Souscription annulée · Par votre conseiller, Julien Abadie, le 06/03/2025 à 11:20',
    ])
  })
})

describe('« Par vous »: a line the signed-in client wrote for themselves', () => {
  const mine = { actorUserId: 'me', onBehalfOfHolderId: null } as never
  it('is theirs only when they wrote it, and not on behalf of a holder', () => {
    expect(byClient(mine, 'me')).toBe(true)
    expect(byClient(mine, 'other')).toBe(false)
    expect(byClient(mine, null)).toBe(false)
    expect(byClient(undefined, 'me')).toBe(false)
    expect(byClient({ actorUserId: 'me', onBehalfOfHolderId: 'h1' } as never, 'me')).toBe(false)
  })
})
