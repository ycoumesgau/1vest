import { describe, expect, it } from 'vitest'
import type { Payment } from './core'
import {
  cancelAgain,
  cancelBody,
  heldOf,
  modeOf,
  offPathMenu,
  personChoices,
  stepsOf,
  takeOverAgain,
  takeOverBody,
} from './offpath'

const say = (key: string, v?: Record<string, string>) =>
  v ? `${key}(${Object.values(v).join('|')})` : `<${key}>`

describe('« Autres actions » of a subscription (D3 v111, v114)', () => {
  it('offers the steps before the status to send back, and after it to force, never a draft nor an end', () => {
    expect(stepsOf({ channel: 'advised', status: 'under_review' }, 'back')).toEqual([
      'awaiting_investor',
      'awaiting_adviser',
      'awaiting_signature',
    ])
    // A direct order has no adviser to wait on.
    expect(stepsOf({ channel: 'direct', status: 'under_review' }, 'back')).toEqual([
      'awaiting_investor',
      'awaiting_signature',
    ])
    expect(stepsOf({ channel: 'advised', status: 'under_review' }, 'force')).toEqual([
      'approved',
      'funded',
    ])
    expect(stepsOf({ channel: 'institutional', status: 'kyb_in_progress' }, 'force')).toEqual([
      'compliance_approved',
      'signed',
    ])
    expect([
      stepsOf({ channel: 'advised', status: 'cancelled' }, 'back'),
      stepsOf({ channel: 'advised', status: 'awaiting_investor' }, 'back'),
    ]).toEqual([[], []])
  })

  it('sends core a step or a party, with the reason, and names what the form misses', () => {
    const form = { mode: 'back', step: 'awaiting_investor', person: '', reason: '  Deux champs.  ' }
    expect(takeOverBody(form)).toEqual({
      body: { reason: 'Deux champs.', to: 'awaiting_investor' },
    })
    expect(takeOverBody({ ...form, mode: 'force', step: 'approved' })).toEqual({
      body: { reason: 'Deux champs.', to: 'approved' },
    })
    expect(takeOverBody({ ...form, mode: 'person', person: 'adviser:u-ben' })).toEqual({
      body: { reason: 'Deux champs.', owner: 'adviser', ownerUserId: 'u-ben' },
    })
    expect(takeOverBody({ ...form, mode: 'person', person: 'investor' })).toEqual({
      body: { reason: 'Deux champs.', owner: 'investor' },
    })
    expect([
      takeOverBody({ ...form, reason: ' ' }),
      takeOverBody({ ...form, step: '' }),
      takeOverBody({ ...form, mode: 'person' }),
      takeOverBody({ ...form, mode: 'other' }),
    ]).toEqual([
      { error: 'invalid.reason_required' },
      { error: 'invalid.to.required' },
      { error: 'invalid.owner.required' },
      { error: 'invalid' },
    ])
    expect([modeOf('person'), modeOf('1'), modeOf(undefined)]).toEqual(['person', 'back', 'back'])
  })

  it('says the money received that a cancellation refunds, and when it last came', () => {
    const pay = (over: Partial<Payment>): Payment => ({
      id: 'p',
      status: 'expected',
      method: 'transfer',
      reference: 'R',
      expectedAmount: 5_000_000,
      receivedAmount: null,
      currency: 'EUR',
      dedicatedIban: null,
      plannedOn: null,
      clearsOn: null,
      receivedAt: null,
      matchedAt: null,
      ...over,
    })
    expect(heldOf([pay({}), pay({ status: 'cancelled', receivedAmount: 10 })])).toBeNull()
    expect(
      heldOf([
        pay({ status: 'matched', receivedAmount: 3_000_000, receivedAt: '2026-11-20T09:00:00Z' }),
        pay({ status: 'mismatch', receivedAmount: 2_000_000, receivedAt: '2026-11-24T09:00:00Z' }),
        pay({ status: 'received', receivedAmount: 900, direction: 'outgoing' }),
      ]),
    ).toEqual({ amount: 5_000_000, currency: 'EUR', at: '2026-11-24T09:00:00Z' })
    // A surplus already sent back is not refunded twice; a line received for nothing holds none.
    const matched = pay({ status: 'matched', receivedAmount: 6_000_000 })
    expect(
      heldOf([
        matched,
        pay({ status: 'refunded', direction: 'outgoing', expectedAmount: 1_000_000 }),
      ]),
    ).toEqual({ amount: 5_000_000, currency: 'EUR', at: null })
    expect([
      heldOf([pay({ status: 'received', receivedAmount: 0 })]),
      heldOf([
        matched,
        pay({ status: 'refunded', direction: 'outgoing', expectedAmount: 6_000_000 }),
      ]),
    ]).toEqual([null, null])
  })

  it('reopens a refused dialog on what was typed, and says why', () => {
    const back = '/souscriptions/s1?onglet=controle&fait=x'
    const reopened = new URL(
      takeOverAgain(
        back,
        { mode: 'person', step: '', person: 'adviser:u-ben', reason: 'Absent' },
        'conflict.gate.paper_waiting',
      ),
      'http://bo',
    ).searchParams
    expect(Object.fromEntries(reopened)).toEqual({
      onglet: 'controle',
      reprendre: 'person',
      personne: 'adviser:u-ben',
      motif: 'Absent',
      erreur: 'conflict.gate.paper_waiting',
    })
    const cancelled = new URL(
      cancelAgain(back, { reason: 'Doublon', sharedReason: 'Ordre en double' }, 'invalid'),
      'http://bo',
    ).searchParams
    expect(Object.fromEntries(cancelled)).toEqual({
      onglet: 'controle',
      annuler: '1',
      motif: 'Doublon',
      partage: 'Ordre en double',
      erreur: 'invalid',
    })
    expect([
      cancelBody({ reason: ' Doublon ', sharedReason: ' Ordre en double ' }),
      cancelBody({ reason: ' ', sharedReason: 'x' }),
      cancelBody({ reason: 'x', sharedReason: ' ' }),
    ]).toEqual([
      { body: { reason: 'Doublon', sharedReason: 'Ordre en double' } },
      { error: 'invalid.reason_required' },
      { error: 'invalid.sharedReason.required' },
    ])
  })

  it('lists the actions core offers, « Annuler » apart and last', () => {
    const links = { here: '/souscriptions/s1?onglet=controle', paper: '/p', enter: null }
    const labels = (
      actions: string[],
      paper: string | null = null,
      enter: 'open' | 'held' | null = null,
    ) =>
      offPathMenu({ actions }, { ...links, paper, enter }, say).map((e) =>
        e === 'separator'
          ? '—'
          : 'unavailable' in e
            ? `${e.label} (${e.unavailable})`
            : `${e.label} ${e.href}${e.danger ? ' !' : ''}`,
      )
    expect(labels(['take_over', 'cancel'], '/p')).toEqual([
      '<bo.paper.dlg.title> /p',
      '<bo.off.takeover> /souscriptions/s1?onglet=controle&reprendre=back',
      '—',
      '<bo.off.cancel> /souscriptions/s1?onglet=controle&annuler=1 !',
    ])
    expect([labels(['cancel']), labels(['check']), labels(['take_over'])]).toEqual([
      ['<bo.off.cancel> /souscriptions/s1?onglet=controle&annuler=1 !'],
      [],
      ['<bo.off.takeover> /souscriptions/s1?onglet=controle&reprendre=back'],
    ])
    // « Saisir pour le compte de » first, when the file takes an entry; unavailable while a
    // paper form waits (D3 v111 `BO-21-papier-390-actions`).
    expect([labels(['cancel'], null, 'open'), labels([], '/p', 'held')]).toEqual([
      [
        '<bo.enter.title> /souscriptions/s1?onglet=controle&saisir=1',
        '—',
        '<bo.off.cancel> /souscriptions/s1?onglet=controle&annuler=1 !',
      ],
      ['<bo.enter.title> (<bo.enter.paper>)', '<bo.paper.dlg.title> /p'],
    ])
  })

  it('words the parties an order may wait on, and who is told', () => {
    const people = [
      { role: 'middle_office' as const, userId: null, name: null, firmName: null, current: true },
      {
        role: 'adviser' as const,
        userId: 'u-ben',
        name: 'Benoît Lormel',
        firmName: 'Cabinet Lormel Conseil',
        current: false,
      },
      { role: 'investor' as const, userId: null, name: null, firmName: null, current: false },
    ]
    expect(
      personChoices(people, { me: 'Sarah B.', she: true, holder: 'Mathilde Aubrac' }, say),
    ).toEqual([
      {
        value: 'middle_office',
        label: '<bo.off.person.middle_office>',
        // The party it waits on now is said, and not offered.
        detail: 'bo.off.person.current(bo.off.person.middle_office.me(Sarah B.))',
        told: '<bo.off.takeover.told.team>',
        current: true,
      },
      {
        value: 'adviser:u-ben',
        label: '<bo.off.person.adviser>',
        detail: 'bo.off.person.adviser.firm(Benoît Lormel|Cabinet Lormel Conseil)',
        told: 'bo.off.takeover.told(Benoît Lormel)',
        current: false,
      },
      {
        value: 'investor',
        label: '<bo.off.person.investor.f>',
        detail: 'Mathilde Aubrac',
        told: 'bo.off.takeover.told(Mathilde Aubrac)',
        current: false,
      },
    ])
    expect(
      personChoices(
        people.slice(0, 1).map((p) => ({ ...p, current: false })),
        { me: null, she: false, holder: 'X' },
        say,
      )[0]?.detail,
    ).toBe('<bo.off.person.middle_office.team>')
  })
})
