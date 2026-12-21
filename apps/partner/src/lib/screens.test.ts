import { describe, expect, it } from 'vitest'
import type { HolderLine, Request, Subscription, TimelineLine } from './core'
import { hrefOf, orderHref, scopeOf } from './dashboard'
import { mayAnswerForClient, mayAttest, mayAttestNow } from './guards'
import { afterAmount, parseEuros, parsePercent } from './journey'
import { changeAsked, changedTerms, changeHandled, eventRows } from './lines'
import { ownerOf } from './owner'
import { progress } from './progress'

const ME = 'user-me'
const sub = (over: Partial<Subscription>): Subscription =>
  ({
    id: 's1',
    status: 'awaiting_investor',
    ownerRole: 'investor',
    ownerUserId: 'user-client',
    actions: [],
    ...over,
  }) as Subscription
const request = (over: Partial<Request>): Request =>
  ({
    id: 'r1',
    subject: 'Justificatif de domicile',
    status: 'open',
    addresseeRole: 'investor',
    createdAt: '2026-11-24T15:05:00.000Z',
    ...over,
  }) as Request
const line = (action: string, occurredAt = '2026-11-23T15:52:00.000Z'): TimelineLine => ({
  id: action,
  action,
  actorUserId: null,
  actorName: 'Lucie Montagnac',
  onBehalfOfHolderId: null,
  source: 'in_app',
  before: null,
  after: null,
  reason: null,
  occurredAt,
})

describe('who an order waits on (« Action attendue de »)', () => {
  it('names the adviser for a draft and for an order the adviser owns', () => {
    expect(
      ownerOf(sub({ status: 'draft', ownerRole: 'initiator', ownerUserId: null }), ME, 'fr').who,
    ).toBe('me')
    expect(ownerOf(sub({ ownerUserId: ME }), ME, 'fr').who).toBe('me')
  })
  it('gives the turn of another adviser of the firm to that adviser, as core does', () => {
    const theirs = { ownerUserId: 'user-colleague' }
    expect(ownerOf(sub({ ...theirs, status: 'draft', ownerRole: 'initiator' }), ME, 'fr').who).toBe(
      'adviser',
    )
    const asked = sub({ ...theirs, status: 'info_requested', ownerRole: 'request_addressee' })
    expect(ownerOf(asked, ME, 'fr', [request({ addresseeRole: 'adviser' })]).who).toBe('adviser')
  })
  it('names the client, or 1vest while it checks', () => {
    expect(ownerOf(sub({}), ME, 'fr').label).toBe('Votre client')
    expect(ownerOf(sub({ status: 'under_review', ownerRole: 'middle_office' }), ME, 'fr').who).toBe(
      'onevest',
    )
  })
  it('gives an order waiting on a request to the request’s addressee', () => {
    const asked = sub({ status: 'info_requested', ownerRole: 'request_addressee' })
    expect(ownerOf(asked, ME, 'fr', [request({})]).who).toBe('client')
    const toMe = { ...asked, ownerUserId: ME }
    expect(ownerOf(toMe, ME, 'fr', [request({ addresseeRole: 'adviser' })]).who).toBe('me')
    // A request answered no longer holds the order.
    expect(ownerOf(asked, ME, 'fr', [request({ status: 'answered' })]).who).toBe('onevest')
  })
})

describe('the progress of an order (PAR-33 « Avancement »)', () => {
  const lines = [
    line('subscription.created'),
    line('subscription.attest'),
    line('subscription.signed'),
  ]
  const states = (steps: ReturnType<typeof progress>) => steps.map((s) => [s.label, s.state])

  it('puts the request asked as the current step, the rest to come', () => {
    const steps = progress('info_requested', lines, request({}), true, 'fr')
    expect(states(steps)).toEqual([
      ['Souscription préparée et envoyée', 'done'],
      ['Adéquation attestée', 'done'],
      ['Bulletin signé', 'done'],
      ['Contrôle chez 1vest commencé', 'done'],
      ['Élément demandé', 'current'],
      ['Validée, en attente des fonds', 'todo'],
      ['Fonds reçus', 'todo'],
      ['Parts émises', 'todo'],
    ])
    expect(steps[4]?.meta).toBe(
      'Justificatif de domicile, demandé à la cliente · 24/11/2026, 16:05',
    )
  })
  it('puts the attestation back as the step to do once the client asked a change', () => {
    const asked = [
      line('subscription.created'),
      line('subscription.attest'),
      line('subscription.ask_change'),
    ]
    const steps = progress('awaiting_adviser', asked, undefined, true, 'fr')
    expect(steps.filter((s) => s.state === 'current').map((s) => s.label)).toEqual([
      'Adéquation attestée',
    ])
  })
  it('names the newest attestation, and none on the attestation to do again', () => {
    const at = (day: number) => `2026-11-${day}T09:00:00.000Z`
    const again = [
      line('subscription.created', at(20)),
      line('subscription.attest', at(21)),
      line('subscription.ask_change', at(24)),
    ]
    const todo = progress('awaiting_adviser', again, undefined, true, 'fr')
    expect(todo.find((s) => s.label === 'Adéquation attestée')?.meta).toBe(undefined)
    const done = progress(
      'awaiting_signature',
      [...again, line('subscription.attest', at(26))],
      undefined,
      true,
      'fr',
    )
    expect(done.find((s) => s.label === 'Adéquation attestée')?.meta).toBe(
      'Lucie Montagnac · 26/11/2026, 10:00',
    )
  })
  it('puts the change asked as the step under way, before the attestation (D2 v116 state 8)', () => {
    const asked = [line('subscription.created'), line('subscription.ask_change')]
    const change = { at: '2026-11-24T17:12:00.000Z', by: 'Léonie Barthès' }
    const steps = progress('awaiting_adviser', asked, undefined, true, 'fr', change)
    expect(steps.slice(0, 3).map((s) => [s.label, s.state, s.meta ?? null])).toEqual([
      ['Souscription préparée et envoyée', 'done', 'Lucie Montagnac · 23/11/2026, 16:52'],
      ['Modification demandée par la cliente', 'current', 'Léonie Barthès · 24/11/2026, 18:12'],
      ['Adéquation attestée', 'todo', null],
    ])
  })
  it('keeps the checks current while 1vest checks', () => {
    const steps = progress('under_review', lines, undefined, false, 'fr')
    expect(steps.filter((s) => s.state === 'current').map((s) => s.label)).toEqual([
      'Contrôle chez 1vest commencé',
    ])
  })
  it('has one current step at most, and none once the units are issued', () => {
    for (const status of ['draft', 'awaiting_signature', 'approved', 'funded']) {
      const current = progress(status, lines, undefined, false, 'fr').filter(
        (s) => s.state === 'current',
      )
      expect([status, current.length]).toEqual([status, 1])
    }
    const issued = progress('units_issued', lines, undefined, false, 'fr')
    expect(issued.every((s) => s.state === 'done')).toBe(true)
  })
  it('ends a cancelled order with its cancellation, nothing to come', () => {
    const steps = progress(
      'cancelled',
      [line('subscription.created'), line('subscription.cancelled')],
      undefined,
      false,
      'fr',
    )
    // A draft cancelled was never sent (#244).
    expect(states(steps)).toEqual([
      ['Souscription préparée', 'done'],
      ['Annulée', 'refused'],
    ])
    const sent = progress(
      'cancelled',
      [
        line('subscription.created'),
        line('subscription.send_to_client'),
        line('subscription.cancelled'),
      ],
      undefined,
      false,
      'fr',
    )
    expect(states(sent)[0]).toEqual(['Souscription préparée et envoyée', 'done'])
  })
})

describe('where a line opens', () => {
  it('opens a draft in its journey, an order to attest at the attestation, else its tracking', () => {
    expect(orderHref({ id: 'a', status: 'draft' })).toBe('/souscriptions/a/montant')
    expect(orderHref({ id: 'a', status: 'awaiting_adviser' })).toBe('/souscriptions/a/attestation')
    expect(orderHref({ id: 'a', status: 'info_requested' })).toBe('/souscriptions/a')
  })
  it('opens a request of 1vest at its thread', () => {
    expect(
      hrefOf({ kind: 'request_from_onevest', subscriptionId: 'a', requestId: 'r' } as never),
    ).toBe('/souscriptions/a#demande-r')
  })
  it('shows the firm to its head by default, the adviser’s own clients otherwise', () => {
    expect(scopeOf(undefined, true)).toBe('firm')
    expect(scopeOf(undefined, false)).toBe('mine')
    expect(scopeOf('cabinet', false)).toBe('firm')
    expect(scopeOf('mes-clients', true)).toBe('mine')
  })
})

describe('the amounts typed in the journey (PAR-31)', () => {
  it('reads euros and percents the French way, in cents and basis points', () => {
    expect(parseEuros('20 000')).toBe(2_000_000)
    expect(parseEuros('1 234,5')).toBe(123_450)
    expect(parseEuros('')).toBe(null)
    expect(parsePercent('2,5')).toBe(250)
    expect(parsePercent('')).toBe(null)
    // Only digits, with two decimals at most: what `Number` would read otherwise is refused.
    for (const bad of ['1e5', '0x10', '12,345', '-5', '1.2.3', 'Infinity']) {
      expect([bad, Number.isNaN(parseEuros(bad)), Number.isNaN(parsePercent(bad))]).toEqual([
        bad,
        true,
        true,
      ])
    }
  })
})

describe('what the journey writes only while the order or request allows it', () => {
  it('files the attestation report only while the order offers « attest »', () => {
    expect(mayAttest({ actions: ['attest', 'cancel'] })).toBe(true)
    expect(mayAttest({ actions: ['cancel'] })).toBe(false)
    expect(mayAttest({ actions: [] })).toBe(false)
    expect(mayAttest(null)).toBe(false)
  })

  it('attests only once no change the client asked is left open, and never on an unread timeline', () => {
    const waiting = { actions: ['attest'], status: 'awaiting_adviser' }
    const ask = {
      ...line('subscription.ask_change'),
      before: { status: 'awaiting_signature' },
      after: { status: 'awaiting_adviser' },
      reason: 'Plutôt 2 %.',
    }
    expect(mayAttestNow(waiting, [])).toBe(true)
    expect(mayAttestNow(waiting, [ask])).toBe(false)
    expect(mayAttestNow(waiting, null)).toBe(false)
    // The draft's first attestation needs no timeline.
    expect(mayAttestNow({ actions: ['attest'], status: 'draft' }, null)).toBe(true)
    expect(mayAttestNow({ actions: [], status: 'awaiting_adviser' }, [])).toBe(false)
    expect(mayAttestNow(null, [])).toBe(false)
  })

  it('answers for the client only an open request of this order, made to the client', () => {
    const open = { status: 'open', subscriptionId: 'o1', addresseeRole: 'investor' }
    expect(mayAnswerForClient(open, 'o1')).toBe(true)
    expect(mayAnswerForClient({ ...open, status: 'answered' }, 'o1')).toBe(false)
    expect(mayAnswerForClient(open, 'o2')).toBe(false)
    expect(mayAnswerForClient({ ...open, subscriptionId: null }, 'o1')).toBe(false)
    expect(mayAnswerForClient({ ...open, addresseeRole: 'adviser' }, 'o1')).toBe(false)
    expect(mayAnswerForClient(null, 'o1')).toBe(false)
  })
})

describe('the fee and the amount a filling changed', () => {
  const filled = (before: Record<string, unknown>, after: Record<string, unknown>) =>
    changedTerms({ ...line('subscription.filled'), before, after }, 'fr')?.replace(/\s/g, ' ')
  it('reads no fee as 0 % on an order whose amount was set, and a first amount as no change', () => {
    expect(filled({ amount: 1, entryFeeBp: null }, { amount: 1, entryFeeBp: 200 })).toBe(
      'Frais d’entrée passés de 0,00 % à 2,00 %',
    )
    // A fee of 0 cleared, or no fee set to 0: nothing changed.
    expect(filled({ amount: 1, entryFeeBp: 0 }, { amount: 1, entryFeeBp: null })).toBe(undefined)
    expect(filled({ amount: 1, entryFeeBp: null }, { amount: 1, entryFeeBp: 0 })).toBe(undefined)
    // The first amount and fee of a draft are not a change.
    expect(filled({ amount: null, entryFeeBp: null }, { amount: 1_000_000, entryFeeBp: 250 })).toBe(
      undefined,
    )
  })
})

describe('the change the client asked before signing (INV-52)', () => {
  const moved = (
    action: string,
    from: string,
    to: string,
    at: string,
    reason: string | null = null,
  ): TimelineLine => ({
    ...line(action, at),
    before: { status: from },
    after: { status: to },
    reason,
  })
  const asked = (at: string, reason: string | null = 'Plutôt 15 000 €, merci.') =>
    moved('subscription.ask_change', 'awaiting_signature', 'awaiting_adviser', at, reason)
  const on = (day: number) => `2026-11-${day}T10:00:00.000Z`

  it('gives the newest message while the order waits on the adviser for it', () => {
    const lines = [
      asked(on(25), 'Plus tard.'),
      moved('subscription.attest', 'awaiting_adviser', 'awaiting_signature', on(26)),
      asked(on(27)),
      // A line that keeps the status (the signature asked again) leaves the change open.
      {
        ...line('subscription.signature_invalidated', on(28)),
        before: { status: 'awaiting_adviser' },
        after: { status: 'awaiting_adviser' },
      },
      // A filling that leaves the amount and the fee as they were leaves the change open.
      {
        ...line('subscription.filled', on(28)),
        before: { amount: 1, entryFeeBp: 250, answers: {} },
        after: { amount: 1, entryFeeBp: 250, answers: { taxToDiscuss: true } },
      },
    ]
    expect(changeAsked('awaiting_adviser', lines)).toEqual({
      reason: 'Plutôt 15 000 €, merci.',
      by: 'Lucie Montagnac',
      at: on(27),
    })
  })

  it('gives nothing once anything moved the order on since', () => {
    const lines = [asked(on(27))]
    const after = [
      // Attested again.
      [moved('subscription.attest', 'awaiting_adviser', 'awaiting_signature', on(28))],
      // Sent back with the adviser's comment, then completed by the client.
      [
        moved(
          'subscription.send_back',
          'awaiting_adviser',
          'awaiting_investor',
          on(28),
          'Voir p. 2',
        ),
        moved('subscription.complete', 'awaiting_investor', 'awaiting_adviser', on(29)),
      ],
      // Taken over by the middle office, then completed.
      [
        moved('subscription.taken_over', 'awaiting_adviser', 'awaiting_investor', on(28)),
        moved('subscription.complete', 'awaiting_investor', 'awaiting_adviser', on(29)),
      ],
    ]
    // The fee removed (the field emptied).
    after.push([
      {
        ...line('subscription.filled', on(28)),
        before: { amount: 5_000_000, entryFeeBp: 250 },
        after: { amount: 5_000_000, entryFeeBp: null },
      },
    ])
    // A fee set on an order that had none (0 %).
    after.push([
      {
        ...line('subscription.filled', on(28)),
        before: { amount: 5_000_000, entryFeeBp: null },
        after: { amount: 5_000_000, entryFeeBp: 200 },
      },
    ])
    // A fee set where there was none, by a filling of the fee alone (#232): core counts it too.
    after.push([
      {
        ...line('subscription.filled', on(28)),
        before: { entryFeeBp: null },
        after: { entryFeeBp: 150 },
      },
    ])
    // The adviser changed the fee or the amount the client asked about (D2 v116 state 5).
    for (const key of ['entryFeeBp', 'amount'])
      after.push([
        {
          ...line('subscription.filled', on(28)),
          before: { amount: 5_000_000, entryFeeBp: 250, [key]: 1 },
          after: { amount: 5_000_000, entryFeeBp: 250, [key]: 2 },
        },
      ])
    // Taken over straight back to the adviser, with the middle office's own reason.
    after.push([
      moved('subscription.taken_over', 'awaiting_adviser', 'awaiting_investor', on(28)),
      moved('subscription.taken_over', 'awaiting_investor', 'awaiting_adviser', on(29), 'Repris'),
    ])
    for (const more of after)
      expect(changeAsked('awaiting_adviser', [...lines, ...more])).toBe(null)
    expect(changeAsked('awaiting_signature', lines)).toBe(null)
    expect(changeAsked('awaiting_adviser', [asked(on(27), null)])).toBe(null)
    expect(changeAsked('awaiting_adviser', [line('subscription.created')])).toBe(null)
  })

  it("links a change asked to its order in the client's activity, and tells a fee changed", () => {
    const fund = { id: 'f', name: '1vest Capital Europe 3', shortName: 'VCE 3' }
    // Core sends the class on every order line of the holder's timeline (#204).
    const shareClass = { id: 'c', code: 'A', isin: null }
    const rows = eventRows(
      [
        {
          ...line('subscription.filled', on(28)),
          before: { amount: 5_000_000, entryFeeBp: 250 },
          after: { amount: 5_000_000, entryFeeBp: 200 },
          subject: { type: 'subscription', id: 'o 1', fund, shareClass },
        },
        {
          ...asked(on(27)),
          subject: { type: 'subscription', id: 'o 1', fund, shareClass },
          onBehalfOfName: null,
        },
        {
          ...moved(
            'subscription.send_back',
            'awaiting_adviser',
            'awaiting_investor',
            on(28),
            'Voir p. 2',
          ),
          subject: { type: 'subscription', id: 'o 1', fund, shareClass },
          onBehalfOfName: null,
        },
        // Another order's request, then its attestation: attested again (D2 v118, PAR-21 state 5).
        {
          ...asked(on(29)),
          subject: { type: 'subscription', id: 'o 2', fund, shareClass },
          onBehalfOfName: null,
        },
        {
          ...moved('subscription.attest', 'awaiting_adviser', 'awaiting_signature', on(30)),
          subject: { type: 'subscription', id: 'o 2', fund, shareClass },
          onBehalfOfName: null,
        },
        {
          ...moved('subscription.attest', 'awaiting_adviser', 'awaiting_signature', on(26)),
          subject: { type: 'subscription', id: 'o 2', fund, shareClass },
          onBehalfOfName: null,
        },
        // A fee alone set where there was none (#232): a change of the order.
        {
          ...line('subscription.filled', on(21)),
          before: { entryFeeBp: null },
          after: { entryFeeBp: 150 },
          subject: { type: 'subscription', id: 'o 1', fund, shareClass },
        },
        // A first amount is no change: the line keeps its own words.
        {
          ...line('subscription.filled', on(20)),
          before: { amount: null, entryFeeBp: null },
          after: { amount: 5_000_000, entryFeeBp: 250 },
          subject: { type: 'subscription', id: 'o 1', fund, shareClass },
        },
      ] as unknown as HolderLine[],
      { id: 'h', name: 'Léonie Barthès', female: true },
      'fr',
    )
    expect(rows.map((r) => [r.label.replace(/\s/g, ' '), r.href])).toEqual([
      ['Souscription modifiée : frais d’entrée passés de 2,50 % à 2,00 %', null],
      // Answered since: PAR-33 still shows the message, « Traitée » (D2 v118 state 11).
      ['Modification demandée, VCE 3, part A', '/souscriptions/o%201'],
      ['Renvoyée au client, VCE 3, part A', null],
      ['Modification demandée, VCE 3, part A', '/souscriptions/o%202'],
      ['Adéquation attestée de nouveau, souscription renvoyée à la cliente', null],
      ['Adéquation attestée, VCE 3, part A', null],
      ['Souscription modifiée : frais d’entrée passés de 0,00 % à 1,50 %', null],
      ['Souscription modifiée, VCE 3, part A', null],
    ])
  })
})

describe('where « Montant et règlement » leads once saved', () => {
  it('to « Envoi » for a draft, back to the attestation for an order with the adviser', () => {
    expect(afterAmount('o1', 'draft')).toBe('/souscriptions/o1/envoi')
    expect(afterAmount('o1', 'awaiting_adviser')).toBe('/souscriptions/o1/attestation')
  })
})

describe('the change the client asked, once answered (D2 v118, PAR-33 state 11)', () => {
  const at = (day: number, hour = 10) => `2026-11-${day}T${hour}:00:00.000Z`
  const ask: TimelineLine = {
    ...line('subscription.ask_change', at(24)),
    actorName: 'Léonie Barthès',
    before: { status: 'awaiting_signature' },
    after: { status: 'awaiting_adviser' },
    reason: 'Nous avions parlé de 2 %.',
  }
  const fee: TimelineLine = {
    ...line('subscription.filled', at(24, 11)),
    actorName: 'Julien Abadie',
    before: { amount: 5_000_000, entryFeeBp: 250 },
    after: { amount: 5_000_000, entryFeeBp: 200 },
  }
  const attest: TimelineLine = {
    ...line('subscription.attest', at(24, 12)),
    actorName: 'Julien Abadie',
    before: { status: 'awaiting_adviser' },
    after: { status: 'awaiting_signature' },
  }
  const clean = (h: ReturnType<typeof changeHandled>) =>
    h && { ...h, done: h.done.map((d) => d.replace(/\s/g, ' ')) }

  it('says the fee changed and the attestation again, by whom and when, back to the client', () => {
    expect(clean(changeHandled([ask, fee, attest], 'fr'))).toEqual({
      reason: 'Nous avions parlé de 2 %.',
      by: 'Léonie Barthès',
      at: at(24),
      answer: null,
      closedAt: at(24, 12),
      closedBy: 'Julien Abadie',
      done: ['frais d’entrée passés de 2,50 % à 2,00 %', 'adéquation attestée de nouveau'],
      back: true,
    })
  })

  it('keeps the answer without a change in the thread', () => {
    const back: TimelineLine = {
      ...line('subscription.send_back', at(25)),
      actorName: 'Julien Abadie',
      before: { status: 'awaiting_adviser' },
      after: { status: 'awaiting_investor' },
      reason: 'Les frais restent à 2,50 %.',
    }
    const done = changeHandled([ask, back], 'fr')
    expect([done?.answer?.text, done?.done, done?.back]).toEqual([
      'Les frais restent à 2,50 %.',
      ['réponse envoyée sans modification'],
      true,
    ])
  })

  it('counts a change not yet attested as handled, and nothing while open or never asked', () => {
    const changed = changeHandled([ask, fee], 'fr')
    expect([changed?.closedAt, changed?.back]).toEqual([at(24, 11), false])
    expect(changeHandled([ask], 'fr')).toBe(null)
    expect(changeHandled([fee, attest], 'fr')).toBe(null)
  })

  it('shows no handled thread once the order was cancelled or refused meanwhile', () => {
    for (const to of ['cancelled', 'rejected']) {
      const end: TimelineLine = {
        ...line('subscription.cancel', at(25)),
        actorName: 'Léonie Barthès',
        before: { status: 'awaiting_adviser' },
        after: { status: to },
      }
      expect(changeHandled([ask, end], 'fr')).toBe(null)
    }
  })
  it('names the order’s class in the client’s activity (#204): « Bulletin signé, VCE 3, part A »', () => {
    const fund = { id: 'f', name: '1vest Capital Europe 3', shortName: 'VCE 3' }
    const signed = (shareClass: unknown) =>
      ({
        ...line('subscription.signed'),
        subject: { type: 'subscription', id: 'o1', fund, shareClass },
        onBehalfOfName: null,
      }) as unknown as HolderLine
    const label = (shareClass: unknown) =>
      eventRows([signed(shareClass)], { id: 'h', name: 'Léonie Barthès' }, 'fr')[0]?.label
    expect(label({ id: 'c', code: 'A', isin: 'FR0000000000' })).toBe(
      'Bulletin signé, VCE 3, part A',
    )
    expect(label(null)).toBe('Bulletin signé, VCE 3')
  })
})

describe('a client’s confirmation in her activity (#709)', () => {
  it('is one line, not one per block, and a later one is kept', () => {
    const holder = { id: 'h', name: 'Corentin Le Bihan' }
    const rows = eventRows(
      [
        { ...line('file.block_confirmed', '2026-12-05T10:12:40.000Z'), id: 'a' },
        { ...line('file.block_confirmed', '2026-12-05T10:12:20.000Z'), id: 'b' },
        { ...line('file.block_confirmed', '2026-12-05T10:12:05.000Z'), id: 'c' },
        { ...line('file.block_confirmed', '2026-12-04T09:00:00.000Z'), id: 'd' },
      ] as never,
      holder,
      'fr',
    )
    expect(rows.map((r) => r.id)).toEqual(['a', 'd'])
  })

  it('keeps two lines of the same words in the same minute by another person or another order', () => {
    const holder = { id: 'h', name: 'Corentin Le Bihan' }
    const at = '2026-12-05T10:12:40.000Z'
    const fund = { id: 'f', name: '1vest Capital Europe 3', shortName: 'VCE 3' }
    const order = (id: string) => ({ type: 'subscription', id, fund, shareClass: null })
    const rows = eventRows(
      [
        { ...line('file.block_confirmed', at), id: 'a' },
        { ...line('file.block_confirmed', at), id: 'b', actorName: 'Julien Abadie' },
        { ...line('subscription.ask_change', at), id: 'c', subject: order('o1') },
        { ...line('subscription.ask_change', at), id: 'd', subject: order('o2') },
      ] as never,
      holder,
      'fr',
    )
    expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('the client’s completion in her activity (#276)', () => {
  it('says « Dossier confirmé par la cliente » when she completed it, the adviser’s words for them', () => {
    const holder = { id: 'h', name: 'Corentin Le Bihan', female: true }
    const rows = eventRows(
      [
        { ...line('subscription.complete', '2026-12-05T10:12:00.000Z'), id: 'own' },
        {
          ...line('subscription.complete', '2026-12-04T10:12:00.000Z'),
          id: 'for',
          onBehalfOfHolderId: 'h',
        },
      ] as never,
      holder,
      'fr',
    )
    expect(rows.map((r) => r.label)).toEqual([
      'Dossier confirmé par la cliente',
      'Données complétées pour le client',
    ])
    const own = [line('subscription.complete', '2026-12-05T10:12:00.000Z')] as never
    const label = (who: { female?: boolean; company?: boolean }) =>
      eventRows(own, { id: 'h', name: 'X', ...who }, 'fr')[0]?.label
    expect(label({})).toBe('Dossier confirmé par le client')
    // A company's order has no such step in « Avancement » (D2 PAR-33 states 6 and 7).
    expect(label({ company: true })).toBe('Données complétées pour le client')
  })
})
