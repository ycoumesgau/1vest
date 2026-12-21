import { describe, expect, it } from 'vitest'
import type { AgendaItem } from './agenda'
import { daysOf, horizonOf, monthEntries, monthOf } from './agenda-month'

/**
 * PAR-27 « Mois » (D2 v153 `PAR-27-mois`, D0 v107 MonthCalendar on the adviser's side): the month
 * an address reads, how far the end text looks, and the grid's entries.
 */

const nb = (s: string | undefined) => (s ?? '').replace(/[  ]/g, ' ')
const CI2018 = { id: 'f-ci2018', name: 'Cap Innovation 2018', shortName: null }
const VCE3 = { id: 'f-vce3', name: '1vest Capital Europe 3', shortName: null }
const item = (over: Partial<AgendaItem> & { key: string }): AgendaItem => ({
  kind: 'distribution',
  date: '2026-12-15',
  status: 'to_receive',
  subjectId: 'e-1',
  holder: { id: 'h-camille', name: 'Camille Vasseur', gender: 'female' },
  fund: CI2018,
  amount: 370_000,
  currency: 'EUR',
  perUnit: '100.00',
  units: null,
  tranche: null,
  first: false,
  example: true,
  reason: null,
  adviser: null,
  restricted: false,
  ...over,
})
const LEONIE = { id: 'h-leonie', name: 'Léonie Barthès', gender: 'female' as const }

describe('the month an address reads', () => {
  it('a month, or the current one when unreadable or more than ten years away', () => {
    expect(monthOf('2027-03', '2026-11-27')).toBe('2027-03')
    expect(monthOf('2027-13', '2026-11-27')).toBe('2026-11')
    expect(monthOf(undefined, '2026-11-27')).toBe('2026-11')
    expect(monthOf('2036-11', '2026-11-27')).toBe('2036-11')
    expect(monthOf('2016-11', '2026-11-27')).toBe('2016-11')
    // One month past ten years, either way: the current month.
    expect(monthOf('2036-12', '2026-11-27')).toBe('2026-11')
    expect(monthOf('2016-10', '2026-11-27')).toBe('2026-11')
    expect(monthOf('9999-12', '2026-11-27')).toBe('2026-11')
    expect(monthOf('0050-06', '2026-11-27')).toBe('2026-11')
  })

  it('its first and last days', () => {
    expect(daysOf('2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' })
    expect(daysOf('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })
})

describe('how far the end text looks', () => {
  it('the period’s end while the month is before it (D2: December, « d’ici au 28/02/2027 »)', () => {
    expect(horizonOf('2026-12', '3-mois', '2026-11-27')).toBe('2027-02-28')
  })

  it('three months after the month once it reaches the period’s end, or after « Passées »', () => {
    // February ends on the period's last day: the end text looks past it, not at its own end.
    expect(horizonOf('2027-02', '3-mois', '2026-11-27')).toBe('2027-05-31')
    expect(horizonOf('2027-03', '3-mois', '2026-11-27')).toBe('2027-06-30')
    expect(horizonOf('2026-12', 'passees', '2026-11-27')).toBe('2027-03-31')
  })
})

describe('the grid’s entries: one per day, kind and fund (D0 v107)', () => {
  it('two clients: one entry, their sum, each read with her amount, leading to their rows', () => {
    const [entry, ...rest] = monthEntries(
      [item({ key: 'a' }), item({ key: 'b', holder: LEONIE, amount: 240_000 })],
      'fr',
    )
    expect(rest).toEqual([])
    expect(nb(entry?.amount)).toBe('6 100,00 €')
    expect(entry?.count).toBe(2)
    expect(entry?.holders).toEqual(['h-camille', 'h-leonie'])
    expect(entry?.href).toBeUndefined()
    expect(entry?.short).toBe('Distribution')
    expect(nb(entry?.clients)).toBe(
      '2 clients : Camille Vasseur 3 700,00 €, Léonie Barthès 2 400,00 €',
    )
  })

  it('one client: her amount, read with her name, leading where her row does', () => {
    const [entry] = monthEntries([item({ key: 'a' })], 'fr')
    expect(entry?.count).toBe(1)
    expect(nb(entry?.clients)).toBe('1 client : Camille Vasseur 3 700,00 €')
    expect(entry?.href !== undefined).toBe(true)
  })

  it('two funds, or a cancelled date, the same day: entries of their own', () => {
    const entries = monthEntries(
      [
        item({ key: 'a' }),
        item({ key: 'b', fund: VCE3, holder: LEONIE }),
        item({ key: 'c', holder: LEONIE, status: 'cancelled' }),
      ],
      'fr',
    )
    expect(entries.length).toBe(3)
    expect(entries.map((e) => e.count)).toEqual([1, 1, 1])
  })

  it('a cancelled date for two clients: no sum, and no client read with an amount', () => {
    // core sends a cancelled line's amount: the cell must not read it as money still to come.
    const [entry, ...rest] = monthEntries(
      [
        item({ key: 'a', status: 'cancelled' }),
        item({ key: 'b', holder: LEONIE, amount: 240_000, status: 'cancelled' }),
      ],
      'fr',
    )
    expect(rest).toEqual([])
    expect(entry?.count).toBe(2)
    expect(entry?.amount).toBeUndefined()
    expect(nb(entry?.clients)).toBe('2 clients : Camille Vasseur, Léonie Barthès')
  })

  it('no sum as soon as one amount is to confirm', () => {
    const [entry] = monthEntries(
      [item({ key: 'a' }), item({ key: 'b', holder: LEONIE, amount: null })],
      'fr',
    )
    expect(entry?.amount).toBeUndefined()
    expect(entry?.toConfirm).toBe(true)
    // The client whose amount is fixed keeps it; the other is named alone.
    expect(nb(entry?.clients)).toBe('2 clients : Camille Vasseur 3 700,00 €, Léonie Barthès')
  })

  it('no sum of units for several clients’ redemption: classes may differ', () => {
    const redemption = (key: string, holder = item({ key }).holder) =>
      item({
        key,
        kind: 'redemption',
        status: 'redemption_requested',
        fund: VCE3,
        amount: 100_000,
        holder,
        units: { scaled: 12_500_000, decimals: 6 },
      })
    const [entry] = monthEntries([redemption('a'), redemption('b', LEONIE)], 'fr')
    expect(entry?.amount).toBeUndefined()
    expect(entry?.short).toBe('Rachat')
  })

  it('a file update’s short words, the whole nature read', () => {
    const [entry] = monthEntries(
      [
        item({
          key: 'a',
          kind: 'file_update',
          status: 'to_do',
          fund: null,
          amount: null,
          reason: 'review',
        }),
      ],
      'fr',
    )
    expect(entry?.short).toBe('Mise à jour')
    expect(entry?.kind).toBe('Mise à jour du dossier')
  })
})

describe('a day’s direct debits (D2 v207 `PAR-27-prelevement`)', () => {
  const debit = (key: string, over: Partial<AgendaItem> = {}) =>
    item({
      key,
      kind: 'debit',
      status: 'debit_planned',
      subjectId: `s-${key}`,
      fund: VCE3,
      subscription: { shareClass: 'A', signedOn: '2026-12-11' },
      amount: 2_080_000,
      perUnit: null,
      example: false,
      ...over,
    })

  it('one entry whatever their funds, the clients counted, « Prévu » while one is planned', () => {
    const entries = monthEntries(
      [debit('a'), debit('b', { holder: LEONIE, fund: CI2018, status: 'debit_collected' })],
      'fr',
    )
    expect(entries.length).toBe(1)
    const [entry] = entries
    expect([entry?.short, entry?.count, entry?.amount, entry?.href]).toEqual([
      'Prélèvement',
      2,
      'Prévu',
      undefined,
    ])
    expect(nb(entry?.clients).includes('Camille Vasseur, Léonie Barthès')).toBe(true)
    const [done] = monthEntries([debit('c', { status: 'debit_collected' })], 'fr')
    expect(done?.amount).toBe('Prélevé')
  })
})
