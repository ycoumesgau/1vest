import { describe, expect, it } from 'vitest'
import {
  adviserEmpty,
  captionLines,
  captionTotal,
  clientMatches,
  clientsIn,
  closedLine,
  contactSaid,
  type FirmClient,
  type FirmIssued,
  firmOrders,
  keptText,
  pageLines,
  readsIssued,
  showsParts,
  unitsAt,
} from './firms'
import { formatsOf } from './formats'
import type { Words } from './say'

const fr = { ...formatsOf('fr'), me: null } as unknown as Words

const client = (over: Partial<FirmClient> = {}): FirmClient => ({
  id: 'h1',
  type: 'person',
  name: 'Aurore Delvaux',
  household: { id: 'f1', name: 'Foyer Delvaux', holders: 3 },
  referent: { id: 'a1', name: 'Lucie Arnavon' },
  fileStatus: 'approved',
  held: true,
  assets: null,
  direct: null,
  inProgress: 0,
  ...over,
})
const none = { q: '', adviser: '', file: '' }

describe('clientMatches, BO-51 « Clients »', () => {
  it('finds a client by its name or its household, ignoring case and accents', () => {
    expect(clientMatches(client({ name: 'Maïwenn Corlay' }), { ...none, q: 'maiwenn' })).toBe(true)
    expect(clientMatches(client(), { ...none, q: 'FOYER delvaux' })).toBe(true)
    expect(clientMatches(client(), { ...none, q: 'Corlay' })).toBe(false)
  })

  it('keeps the clients of one adviser', () => {
    expect(clientMatches(client(), { ...none, adviser: 'a1' })).toBe(true)
    expect(clientMatches(client(), { ...none, adviser: 'a2' })).toBe(false)
    expect(clientMatches(client({ referent: null }), { ...none, adviser: 'a1' })).toBe(false)
  })

  it('reads a submitted file as « En revue », and no file as « Pas encore de dossier »', () => {
    expect(clientMatches(client({ fileStatus: 'submitted' }), { ...none, file: 'in_review' })).toBe(
      true,
    )
    expect(clientMatches(client({ fileStatus: null }), { ...none, file: 'none' })).toBe(true)
    expect(clientMatches(client(), { ...none, file: 'none' })).toBe(false)
  })
})

describe('the words of the firm’s tabs', () => {
  it('counts clients and households in the singular and the plural', () => {
    expect(clientsIn(1, 1, fr)).toBe('1 client en 1 foyer')
    expect(clientsIn(14, 13, fr)).toBe('14 clients en 13 foyers')
  })

  it('counts a filtered list out of the firm’s clients, then says the filter (D3 v179, 18)', () => {
    const all = [
      client({ id: 'p1' }),
      client({ id: 'p2' }),
      client({ id: 'p3', household: null }),
      client({ id: 'p4', household: null }),
      client({ id: 'c1', type: 'legal_entity', name: 'Alcyon Invest SAS' }),
    ]
    // Two persons with no household: two households, not one.
    expect(keptText(all.slice(0, 4), all, ' de Lucie Arnavon', fr)).toBe(
      '4 clients sur 4, en 3 foyers : ceux de Lucie Arnavon.',
    )
    expect(
      keptText(
        [all[0], all[4]].flatMap((c) => (c ? [c] : [])),
        all,
        ' de L',
        fr,
      ),
    ).toBe('1 client sur 4, en 1 foyer, et 1 société : ceux de L.')
    expect(keptText(all.slice(4), all, ' dont le nom contient « Alcyon »', fr)).toBe(
      '1 société, aucun client sur 4 : celles dont le nom contient « Alcyon ».',
    )
  })

  it('totals the lines given, and says « aucune pour l’instant » when none has a value', () => {
    const v = (amount: number) => ({ amount, currency: 'EUR' as const, navTo: '2026-11-13' })
    const lines = [client({ assets: v(41_200_050) }), client({ assets: v(25_000_000) })]
    expect(captionTotal(lines)).toEqual({ amount: 66_200_050, any: true, unpublished: false })
    expect(captionTotal(lines.slice(1))).toMatchObject({ amount: 25_000_000 })
    expect(captionTotal([client({ held: true })]).unpublished).toBe(true)
    expect(captionTotal([client({ held: false })]).unpublished).toBe(false)
  })

  it('gives the lines a page shows, the last one short (D3 v179, 22)', () => {
    expect(pageLines(2, 57, 20)).toEqual({ from: 21, to: 40, total: 57 })
    expect(pageLines(3, 57, 20)).toEqual({ from: 41, to: 57, total: 57 })
  })

  it('gives the units issued and the NAV they were issued at, or nothing without a NAV', () => {
    const issued = {
      unitsScaled: 250000,
      unitDecimals: 3,
      nav: '158.140000',
      currency: 'EUR',
    } as FirmIssued
    expect(unitsAt(issued, fr)?.replace(/\s/g, ' ')).toBe('250 parts à 158,14 €')
    expect(unitsAt({ ...issued, nav: null }, fr)).toBe(null)
  })
})

describe('firmOrders, BO-51 « Souscriptions »', () => {
  const order = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    adviserFirmId: 'firm-1',
    channel: 'advised',
    status: 'under_review',
    createdAt: `2026-11-0${id}T10:00:00Z`,
    ...over,
  })
  const all = [
    order('1'),
    order('2', { status: 'units_issued' }),
    order('3', { status: 'cancelled' }),
    order('4', { status: 'draft' }),
    order('5', { adviserFirmId: 'firm-2' }),
    order('6', { channel: 'direct' }),
    order('7', { status: 'rejected' }),
  ]

  it('keeps the firm’s own orders, never a direct one, the latest first', () => {
    expect(firmOrders(all, 'firm-1').mine.map((s) => s.id)).toEqual(['7', '4', '3', '2', '1'])
  })

  it('files them as « En cours » and « Refusées ou annulées »', () => {
    const { open, ended } = firmOrders(all, 'firm-1')
    expect(open.map((s) => s.id)).toEqual(['1'])
    expect(ended.map((s) => s.id)).toEqual(['7', '3'])
  })
})

describe('contactSaid, BO-51 « Contact 1vest »', () => {
  const contact = { name: 'Grégoire Aubertin-Lesueur', civility: 'M.' as const, role: null }
  it('names a colleague as the canvas does, by their role and civility', () => {
    expect(contactSaid({ ...contact, role: 'sales' }, fr)).toBe('Grégoire A., commercial')
    expect(contactSaid({ ...contact, civility: 'Mme', role: 'sales' }, fr)).toBe(
      'Grégoire A., commerciale',
    )
    expect(contactSaid({ ...contact, role: 'middle_office' }, fr)).toBe(
      'Grégoire A., middle office',
    )
    expect(contactSaid({ ...contact, civility: null, role: 'sales' }, fr)).toBe(
      'Grégoire A., ventes',
    )
  })
  it('names them alone once they hold no role', () => {
    expect(contactSaid(contact, fr)).toBe('Grégoire A.')
  })
})

describe('closedLine, BO-51 « Souscriptions » (D3 v179, 19 and 20)', () => {
  const order = (status: string, reason: string | null = null) => ({
    id: 's1',
    status,
    statusChangedAt: '2026-10-02T09:00:00Z',
    rejectionReasonShared: reason,
  })
  it('says the day and the reason the firm received, under a refused or cancelled order', () => {
    expect(
      closedLine(
        order('rejected', 'horizon de placement plus court que la durée du fonds'),
        [],
        fr,
      ),
    ).toEqual({
      line: 'Le 02/10/2026. Motif : horizon de placement plus court que la durée du fonds',
    })
    expect(closedLine(order('cancelled'), [], fr)).toEqual({ line: 'Le 02/10/2026' })
  })
  it('gives units issued their day and amount, and nothing to an open order', () => {
    const issued = {
      subscriptionId: 's1',
      reference: 'SOUS-1',
      holder: { id: 'h1', name: 'Maëlle Quintrel' },
      adviser: null,
      fund: { id: 'f1', name: 'VCE 3', shortName: 'VCE 3' },
      classCode: 'A',
      amount: 3_953_500,
      currency: 'EUR',
      unitsScaled: 250_000_000,
      unitDecimals: 6,
      nav: '158.14',
      issuedOn: '2026-10-16',
    }
    expect(closedLine(order('units_issued'), [issued], fr)).toEqual({
      line: 'Le 16/10/2026',
      amount: '39\u00a0535,00\u00a0€',
    })
    // Each order its own issue: another one's day and amount never.
    const other = { ...issued, subscriptionId: 's0', amount: 400_000, issuedOn: '2026-10-01' }
    expect(closedLine(order('units_issued'), [other, issued], fr)?.amount).toBe(
      '39\u00a0535,00\u00a0€',
    )
    expect(closedLine(order('units_issued'), [other], fr)).toEqual({ line: 'Le 02/10/2026' })
    expect(closedLine(order('in_review'), [issued], fr)).toBeUndefined()
  })
})

describe('the choices of BO-51\u2019s tabs (D3 v179, 12, 15, 18, 20)', () => {
  it('totals the lines shown under a filter, and the firm\u2019s otherwise', () => {
    expect(captionLines(true, [1, 2, 3], [2])).toEqual([2])
    expect(captionLines(false, [1, 2, 3], [2])).toEqual([1, 2, 3])
  })
  it('reads the units issued for « Toutes » and « Parts émises » only', () => {
    expect(['cours', 'emises', 'closes', 'toutes'].filter(readsIssued)).toEqual([
      'emises',
      'toutes',
    ])
  })
  it('says « Aucun » and « 0 » for an adviser with no client', () => {
    expect(adviserEmpty({ clients: 0, held: false, inProgress: 0 })).toEqual({
      assets: 'bo.firm.advisers.assets.none',
      ordersAsNumber: true,
    })
    expect(adviserEmpty({ clients: 2, held: true, inProgress: 0 })).toEqual({
      assets: 'bo.firms.assets.none',
      ordersAsNumber: false,
    })
    expect(adviserEmpty({ clients: 2, held: false, inProgress: 1 }).assets).toBe(
      'bo.firm.clients.position.none',
    )
  })
  it('hides « Parts ouvertes au cabinet » without an agreement', () => {
    expect(showsParts({ agreement: { status: 'none' } })).toBe(false)
    expect(
      showsParts({
        agreement: { status: 'in_force', since: '2026-10-01', endsOn: null, version: null },
      }),
    ).toBe(true)
  })
})
