import { describe, expect, it, vi } from 'vitest'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { cutReason, finishedRows, lpRow, ongoingHref, ongoingRow } = await import(
  './subscriptions-list'
)
const { texts } = await import('./text')

import type { Fund, Payment, Position, Subscription, TimelineLine } from './core'
import type { Tunnel } from './tunnel'

const x = texts('fr')
const nbsp = (s: string) => s.replace(/[  ]/g, ' ')

const order = (over: Partial<Subscription>) =>
  ({
    id: 'o1',
    reference: 'SOUS-2026-00041',
    fundId: 'f1',
    shareClassId: 'c1',
    channel: 'advised',
    amount: 2_000_000,
    currency: 'EUR',
    entryFeeBp: 300,
    status: 'awaiting_signature',
    rejectionReasonShared: null,
    statusChangedAt: '2026-11-24T10:00:00Z',
    createdAt: '2026-11-24T10:00:00Z',
    ...over,
  }) as unknown as Subscription

const fund = (id: string, classes = 2) =>
  ({
    id,
    name: `Fonds ${id}`,
    legalForm: 'FCPR',
    fundType: 'evergreen',
    shareClasses: Array.from({ length: classes }, (_, i) => ({ id: `c${i + 1}`, code: 'AB'[i] })),
  }) as unknown as Fund

const position = (ops: { id: string; sub: string | null; amount: number; units: number }[]) =>
  ({
    id: 'p1',
    fund: { id: 'f1', name: '1vest Capital Europe 3', fundType: 'evergreen' },
    shareClass: { id: 'c1', code: 'A', unitDecimals: 0 },
    entryFees: 150_000,
    operations: ops.map((o) => ({
      id: o.id,
      type: 'subscription',
      unitsScaled: o.units,
      amount: o.amount,
      currency: 'EUR',
      valueDate: '2025-03-14',
      subscriptionId: o.sub,
    })),
  }) as unknown as Position

describe('INV-33 « Mes souscriptions »', () => {
  it('opens the tracking of each order in progress, which leads to the journey (D1 v176)', () => {
    expect(ongoingHref({ id: 'o1' })).toBe('/souscriptions/o1')
  })

  it('writes an order in progress as D1 draws it, the client’s turn in warning', () => {
    const row = ongoingRow(
      order({}),
      'VCE 3',
      'A',
      [{ key: 'signed', state: 'current', owner: 'me' } as never],
      x,
    )
    // The reference never breaks at its hyphens (D1: « SOUS‑2026‑00041 », non-breaking).
    expect(row.line).toBe('Part A · préparée par votre conseiller · SOUS\u20112026\u201100041')
    expect(nbsp(row.amount)).toBe('20 000,00 €')
    expect(row.status).toEqual({ label: 'À signer', tone: 'warning' })
    expect(row.owner.who).toBe('me')
    const theirs = ongoingRow(
      order({ status: 'awaiting_adviser' }),
      'VCE 3',
      'A',
      [{ key: 'attested', state: 'current', owner: 'adviser' } as never],
      x,
    )
    expect(theirs.owner).toEqual({ who: 'other', label: 'Votre conseiller' })
    expect(theirs.status.tone).toBe('info')
  })

  it('writes her own draft « commencée par vous », never « préparée par votre conseiller » (D1 v236)', () => {
    const mine = ongoingRow(
      order({
        status: 'draft',
        amount: null,
        initiatorUserId: 'u-me',
        adviserUserId: 'u-adv',
      } as Partial<Subscription>),
      'VCE 3',
      'A',
      [{ key: 'completed', state: 'current', owner: 'me' } as never],
      x,
    )
    expect(mine.line).toBe('Part A · commencée par vous · SOUS\u20112026\u201100041')
    expect(mine.amount).toBe('')
    // Handed to her adviser, it was never prepared by them.
    const handed = ongoingRow(
      order({
        status: 'awaiting_adviser',
        initiatorUserId: 'u-me',
        adviserUserId: 'u-adv',
      } as Partial<Subscription>),
      'VCE 3',
      'A',
      [],
      x,
      'u-me',
    )
    expect(handed.line).toBe('Part A · SOUS\u20112026\u201100041')
    // Entered by our team from her adviser's paper form: prepared by the adviser all the same.
    const paper = ongoingRow(
      order({ initiatorUserId: 'u-staff', adviserUserId: 'u-adv' } as Partial<Subscription>),
      'VCE 3',
      'A',
      [],
      x,
      'u-me',
    )
    expect(paper.line).toBe('Part A · préparée par votre conseiller · SOUS\u20112026\u201100041')
  })

  it('writes a signed order with its signature date, our team checking (D1 v175)', () => {
    const row = ongoingRow(
      order({ status: 'under_review', channel: 'direct', signedAt: '2026-11-25T10:00:00Z' }),
      'VCE 3',
      'A',
      [{ key: 'checked', state: 'current', owner: 'onevest' } as never],
      x,
    )
    expect(row.line).toBe('Part A · signée par vous le 25/11/2026')
    expect(row.status).toEqual({ label: 'Nos équipes vérifient', tone: 'info' })
    expect(row.owner).toEqual({ who: 'other', label: 'Nos équipes' })
    expect(row.href).toBe('/souscriptions/o1')
  })

  it('counts the entry fee in the amount paid of an issued subscription', () => {
    const sub = order({ id: 's1', status: 'units_issued', amount: 5_000_000 })
    const rows = finishedRows(
      [sub],
      [position([{ id: 'op1', sub: 's1', amount: 5_000_000, units: 331 }])],
      [fund('f1')],
      new Map(),
      x,
    )
    expect(rows).toHaveLength(1)
    expect(nbsp(rows[0]?.paid ?? '')).toBe('51 500,00 €')
    expect(rows[0]?.units).toBe('331')
    expect(rows[0]?.line).toBe('FCPR evergreen · part A')
    expect(rows[0]?.endedOn).toBe('14/03/2025')
  })

  it('takes the position’s fee for its one subscription whose order the list does not hold', () => {
    const rows = finishedRows(
      [],
      [position([{ id: 'op1', sub: 's9', amount: 5_000_000, units: 331 }])],
      [fund('f1', 1)],
      new Map(),
      x,
    )
    expect(nbsp(rows[0]?.paid ?? '')).toBe('51 500,00 €')
    expect(rows[0]?.line).toBe('FCPR evergreen')
  })

  it('takes no position fee for one of several subscriptions whose order it does not hold', () => {
    const rows = finishedRows(
      [order({ id: 's1', status: 'units_issued', amount: 5_000_000 })],
      [
        position([
          { id: 'op1', sub: 's1', amount: 5_000_000, units: 331 },
          { id: 'op2', sub: 's9', amount: 1_000_000, units: 60 },
        ]),
      ],
      [fund('f1')],
      new Map(),
      x,
    )
    expect(rows.map((r) => [r.key, nbsp(r.paid)])).toEqual([
      ['op1', '51 500,00 €'],
      ['op2', '10 000,00 €'],
    ])
  })

  it('lists an issued order once, from its operation, not again from the order', () => {
    const sub = order({ id: 's1', status: 'units_issued' })
    const rows = finishedRows(
      [sub],
      [position([{ id: 'op1', sub: 's1', amount: 2_000_000, units: 10 }])],
      [fund('f1')],
      new Map(),
      x,
    )
    expect(rows.map((r) => r.key)).toEqual(['op1'])
  })

  it('keeps a cancelled order with its reason and its tracking, a refused one refunded', () => {
    // As core writes them: the reason on the order, none on the line (`cancel`, `move`).
    const line = {
      id: 'l1',
      action: 'subscription.cancelled',
      actorUserId: 'me',
      onBehalfOfHolderId: null,
      reason: null,
      occurredAt: '2026-11-25T10:00:00Z',
    } as TimelineLine
    // As core writes them: a transfer of 12 000 € for an order of 10 200 €, its surplus of
    // 1 800 € sent back (an outgoing line, `refundSurplus`), then the rest at the refusal.
    const refunded = {
      direction: 'incoming',
      status: 'refunded',
      expectedAmount: 1_020_000,
      receivedAmount: 1_200_000,
    } as Payment
    const surplus = {
      direction: 'outgoing',
      status: 'expected',
      expectedAmount: 180_000,
      receivedAmount: null,
    } as Payment
    const rows = finishedRows(
      [
        order({
          id: 'c',
          status: 'cancelled',
          rejectionReasonShared: 'Je préfère attendre',
          statusChangedAt: '2026-11-25T10:00:00Z',
        }),
        order({
          id: 'r',
          reference: 'SOUS-2026-00012',
          status: 'rejected',
          rejectionReasonShared: 'votre justificatif n’a pas été reçu.',
          statusChangedAt: '2026-02-12T10:00:00Z',
        }),
      ],
      [],
      [fund('f1')],
      new Map([
        ['c', { timeline: [line], payments: [] }],
        ['r', { timeline: [], payments: [refunded, surplus] }],
      ]),
      x,
      'me',
    )
    const [cancelled, refused] = rows
    const said = (r?: { before: string; quote: string; after: string } | null) =>
      nbsp(r ? r.before + r.quote + r.after : '')
    expect(rows.map((r) => r.key)).toEqual(['c', 'r'])
    expect(cancelled?.line).toBe('Part A · SOUS\u20112026\u201100041')
    expect(said(cancelled?.reason)).toBe('Votre raison : « Je préfère attendre »')
    expect(cancelled?.reason?.quote).toBe('Je préfère attendre')
    expect([cancelled?.reason?.cut, cancelled?.reason?.oneLine]).toEqual([true, true])
    expect(cancelled?.href).toBe('/souscriptions/c')
    expect([cancelled?.paid, cancelled?.units, cancelled?.refunded]).toEqual([
      'Aucun',
      'Aucune',
      '',
    ])
    expect(cancelled?.status).toEqual({ label: 'Annulée', tone: 'neutral' })
    expect(said(refused?.reason)).toBe(
      'Raison donnée par 1vest : votre justificatif n’a pas été reçu.',
    )
    expect(refused?.reason?.cut).toBe(false)
    expect(refused?.href).toBe(null)
    expect(nbsp(refused?.paid ?? '')).toBe('10 200,00 €')
    expect(nbsp(refused?.refunded ?? '')).toBe('remboursés le 12/02/2026')
    expect(refused?.status).toEqual({ label: 'Refusée', tone: 'neutral' })
  })

  it('shows no « Votre raison » for an order ended after its signature', () => {
    const signed = (id: string) =>
      order({
        id,
        status: 'cancelled',
        signedAt: '2026-11-20T10:00:00Z',
        rejectionReasonShared: 'Je me rétracte',
      })
    const ended = (action: string) => ({
      timeline: [
        {
          action,
          actorUserId: 'me',
          onBehalfOfHolderId: null,
          occurredAt: '2026-11-25T10:00:00Z',
        } as TimelineLine,
      ],
      payments: [],
    })
    const rows = finishedRows(
      [signed('w'), signed('c')],
      [],
      [fund('f1')],
      new Map([
        ['w', ended('subscription.withdrawn')],
        ['c', ended('subscription.cancelled')],
      ]),
      x,
      'me',
    )
    expect(rows.map((r) => r.reason)).toEqual([null, null])
    // Ended after the signature, the order still leads to its tracking.
    expect(rows.map((r) => r.href)).toEqual(['/souscriptions/w', '/souscriptions/c'])
  })

  it('names who cancelled: the adviser, quoted with the link, or our team, in full (D1 v178)', () => {
    const by = (actorUserId: string, actorName: string) => ({
      timeline: [
        {
          id: 'l1',
          action: 'subscription.cancelled',
          actorUserId,
          actorName,
          onBehalfOfHolderId: null,
          reason: null,
          occurredAt: '2025-03-06T10:20:00Z',
        } as TimelineLine,
      ],
      payments: [],
    })
    const long =
      'Ordre saisi en double par erreur. Votre souscription du même jour, référence SOUS-2025-00103, est gardée.'
    const rows = finishedRows(
      [
        order({
          id: 'a',
          status: 'cancelled',
          adviserUserId: 'u-adviser',
          rejectionReasonShared: long,
          statusChangedAt: '2025-03-06T10:20:00Z',
        }),
        order({
          id: 'e',
          status: 'cancelled',
          adviserUserId: 'u-adviser',
          rejectionReasonShared: 'annulée à votre demande, lors de votre appel du 29/09/2025.',
          statusChangedAt: '2025-09-30T10:20:00Z',
        }),
      ],
      [],
      [fund('f1')],
      new Map([
        ['a', by('u-adviser', 'Julien Abadie')],
        ['e', by('u-staff', 'Nadia Ferrand')],
      ]),
      x,
      'me',
    )
    const said = (r?: { before: string; quote: string; after: string } | null) =>
      nbsp(r ? r.before + r.quote + r.after : '')
    const [staff, adviser] = rows
    expect(said(staff?.reason)).toBe(
      'Annulée par 1vest. Raison : annulée à votre demande, lors de votre appel du 29/09/2025.',
    )
    expect([staff?.reason?.cut, staff?.href]).toEqual([false, null])
    expect(said(adviser?.reason)).toBe(
      'Annulée par votre conseiller, Julien Abadie. Raison : « Ordre saisi en double par erreur… »',
    )
    expect([adviser?.reason?.cut, adviser?.reason?.oneLine, adviser?.href]).toEqual([
      true,
      false,
      '/souscriptions/a',
    ])
    expect(adviser?.status.label).toBe('Annulée')
  })

  it('says nothing of who cancelled when the client is not known, and names the adviser anyway', () => {
    const line = (actorUserId: string, actorName: string | null) => ({
      timeline: [
        {
          id: 'l1',
          action: 'subscription.cancelled',
          actorUserId,
          actorName,
          onBehalfOfHolderId: null,
          reason: null,
          occurredAt: '2025-03-06T10:20:00Z',
        } as TimelineLine,
      ],
      payments: [],
    })
    const cancelled = (id: string) =>
      order({
        id,
        status: 'cancelled',
        adviserUserId: 'u-adviser',
        adviser: { id: 'u-adviser', name: 'Julien Abadie' },
        rejectionReasonShared: 'Ordre saisi en double.',
      })
    const ended = new Map([
      ['s', line('u-staff', 'Nadia Ferrand')],
      ['a', line('u-adviser', null)],
    ])
    const [unknown] = finishedRows([cancelled('s')], [], [fund('f1')], ended, x, null)
    expect([unknown?.reason, unknown?.href]).toEqual([null, '/souscriptions/s'])
    // An LP team's cancelled order has no retail tracking to open (INV-34 opens its tunnel).
    const [lp] = finishedRows(
      [{ ...cancelled('s'), channel: 'institutional' }],
      [],
      [fund('f1')],
      ended,
      x,
      null,
    )
    expect(lp?.href).toBe(null)
    const [adviser] = finishedRows([cancelled('a')], [], [fund('f1')], ended, x, 'me')
    expect(nbsp(adviser?.reason?.before ?? '')).toBe(
      'Annulée par votre conseiller, Julien Abadie. Raison : « ',
    )
  })

  it('cuts a long reason at a word, inside its quotes (D1 v175)', () => {
    const long =
      'Finalement, je préfère attendre le devis de mes travaux avant d’investir. J’en reparlerai avec mon conseiller au printemps.'
    expect(cutReason(long)).toBe(
      'Finalement, je préfère attendre le devis de mes travaux avant d’investir…',
    )
    expect(cutReason('  Court.  ')).toBe('Court.')
    const [row] = finishedRows(
      [order({ id: 'c', status: 'cancelled', rejectionReasonShared: long })],
      [],
      [fund('f1')],
      new Map([
        [
          'c',
          {
            timeline: [
              {
                action: 'subscription.cancelled',
                actorUserId: 'me',
                onBehalfOfHolderId: null,
                occurredAt: '2026-11-25T10:00:00Z',
              } as TimelineLine,
            ],
            payments: [],
          },
        ],
      ]),
      x,
      'me',
    )
    expect(nbsp(row?.reason?.after ?? '')).toBe(' »')
    expect(row?.reason?.quote.endsWith('…')).toBe(true)
  })
})

describe('INV-33, an LP team’s order (D1 (suite) v11 `EntiteAChoisir`)', () => {
  const LP = '7d3c2a1e-0b4f-4c6a-9e8d-1f2a3b4c5d6e'
  const lpOrder = (over: Partial<Subscription>) =>
    order({
      id: LP,
      channel: 'institutional',
      status: 'invited',
      amount: null,
      shareClass: { id: 'c1', code: 'I' },
      createdAt: '2026-12-07T09:00:00Z',
      ...over,
    })
  const tunnel = (over: Partial<Tunnel>): Tunnel => ({
    subscriptionId: LP,
    reference: 'SOUS-CA4E0D44',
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
  const toChoose = 'Groupe Montclar, entité à choisir'

  it('one he started: « lancée par vous », the group to choose, « — », info, his turn, to INV-60', () => {
    const row = lpRow(
      lpOrder({ startedBy: { by: 'client', userId: 'u1', name: 'Hugues Montclar', at: '' } }),
      tunnel({}),
      toChoose,
      x,
      'u1',
    )
    expect(nbsp(row.line)).toBe('Part I · lancée par vous · Groupe Montclar, entité à choisir')
    expect(row.amount).toBe('—')
    expect(row.status).toEqual({ label: 'Entité à choisir', tone: 'info' })
    expect(row.owner.who).toBe('me')
    expect(row.href).toBe(`/engagement/${LP}/entite`)
    expect(row.since).toBe('07/12/2026')
  })

  it('the entity’s file refused: « Signature impossible », in error, its reason, nobody to act (#1009)', () => {
    const row = lpRow(
      lpOrder({ startedBy: { by: 'onevest' } }),
      tunnel({ expected: { party: 'none', suspended: 'file_rejected', rejectedAt: null } }),
      'Corbélie Participations SAS',
      x,
      'u1',
    )
    expect(row.status).toEqual({
      label: 'Signature impossible',
      tone: 'error',
      reason: 'dossier de l’entité refusé',
    })
    expect(row.owner.who).toBe('none')
    // Restricted, it keeps its status as before.
    expect(
      lpRow(
        lpOrder({}),
        tunnel({ expected: { party: 'none', suspended: 'file_restricted' } }),
        '',
        x,
      ).status.tone,
    ).toBe('info')
  })

  it('one 1vest proposed, a colleague to act: « proposée par 1vest », « À Paul Estève »', () => {
    const row = lpRow(
      lpOrder({ startedBy: { by: 'onevest' }, amount: 500_000_000 }),
      tunnel({
        expected: { party: 'colleague', phase: 'vehicle', names: ['Paul Estève'], since: '' },
      }),
      toChoose,
      x,
      'u1',
    )
    expect(nbsp(row.line)).toBe('Part I · proposée par 1vest · Groupe Montclar, entité à choisir')
    expect(nbsp(row.amount)).toBe('5 000 000,00 €')
    expect(row.owner).toEqual({ who: 'other', label: 'À Paul Estève' })
  })

  it('one a colleague started, the entity chosen, our team to act, to the open phase', () => {
    const row = lpRow(
      lpOrder({
        status: 'kyb_in_progress',
        startedBy: { by: 'client', userId: 'u2', name: 'Hugues Montclar', at: '' },
      }),
      tunnel({
        entity: { holderId: 'h', name: 'SC Montclar Patrimoine' },
        current: 'commitment',
        expected: { party: 'onevest', phase: 'entity_file', team: 'compliance', since: '' },
      }),
      'SC Montclar Patrimoine',
      x,
      'u1',
    )
    expect(nbsp(row.line)).toBe('Part I · lancée par Hugues Montclar · SC Montclar Patrimoine')
    expect(row.owner).toEqual({ who: 'other', label: 'Nos équipes' })
    expect(row.status.label).toBe('Dossier en cours')
    expect(row.href).toBe(`/engagement/${LP}/engagement`)
  })

  it('nothing awaited: no one to act; no origin nor entity known: the class alone', () => {
    const row = lpRow(lpOrder({}), tunnel({ expected: { party: 'none' } }), '', x, 'u1')
    expect(row.line).toBe('Part I')
    expect(row.owner.who).toBe('none')
  })
})
