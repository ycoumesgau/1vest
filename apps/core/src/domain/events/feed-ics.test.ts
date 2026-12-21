import { describe, expect, it } from 'vitest'
import type { CalendarItem } from './calendar'
import { entriesOf, escapeText, feedFile, feedItems, fold, parisDay, previewOf } from './feed-ics'

// The calendar feed's file (#101): D1 v236 `CalendrierAgenda`, D2 v153 `PAR-27-etats` 7.
const item = (over: Partial<CalendarItem>): CalendarItem => ({
  key: 'event:e-1:h-1',
  kind: 'distribution',
  date: '2026-12-15',
  status: 'to_receive',
  subjectId: 'e-1',
  holder: { id: 'h-1', name: 'Camille Vasseur', gender: 'female' },
  fund: { id: 'f-oi', name: 'Cap Innovation 2018', shortName: null },
  subscription: null,
  amount: 370_000,
  currency: 'EUR',
  perUnit: '100.00',
  commitmentShareBp: null,
  units: null,
  tranche: null,
  first: false,
  example: true,
  reason: null,
  adviser: null,
  restricted: false,
  ...over,
})
const now = new Date('2026-12-02T09:00:00Z')
const investor = (items: CalendarItem[]) =>
  feedFile({
    audience: 'investor',
    locale: 'fr',
    spaceUrl: 'https://investor.test/',
    items,
    now,
  })
const unfold = (file: string) => file.replace(/\r\n /g, '')

describe('an investor’s feed', () => {
  it('an entry per line: the day, the kind, the demonstration mark, a link; no amount, no fund', () => {
    const file = unfold(
      investor([item({}), item({ key: 'redemption:r-1', kind: 'redemption', example: false })]),
    )
    expect(file.includes('DTSTART;VALUE=DATE:20261215\r\nDTEND;VALUE=DATE:20261216')).toBe(true)
    expect(file.includes('SUMMARY:1vest : distribution (Exemple de démonstration)\r\n')).toBe(true)
    expect(file.includes('SUMMARY:1vest : rachat\r\n')).toBe(true)
    expect(file.includes('Voir dans votre espace : https://investor.test/')).toBe(true)
    expect(file.includes('Cap Innovation')).toBe(false)
    expect(file.includes('3 700')).toBe(false)
    expect(file.includes('Camille')).toBe(false)
    expect(file.match(/BEGIN:VEVENT/g)?.length).toBe(2)
    // Every description says the entry comes from a demonstration (PRD INV-27).
    expect(file.match(/plateforme de démonstration\./g)?.length).toBe(2)
  })

  it('names a first distribution « distribution », and agrees « annulé » with the kind', () => {
    const file = unfold(
      investor([
        item({ first: true, example: false }),
        item({ key: 'redemption:r-1', kind: 'redemption', status: 'cancelled', example: false }),
      ]),
    )
    expect(file.includes('SUMMARY:1vest : distribution\r\n')).toBe(true)
    expect(file.includes('première')).toBe(false)
    expect(file.includes('SUMMARY:1vest : rachat\\, annulé\r\n')).toBe(true)
  })

  it('keeps an entry’s identity across reads, and marks a cancelled one', () => {
    const a = entriesOf({
      audience: 'investor',
      locale: 'fr',
      spaceUrl: '',
      items: [item({})],
      now,
    })
    const b = entriesOf({
      audience: 'investor',
      locale: 'fr',
      spaceUrl: '',
      items: [item({ date: '2026-12-22', status: 'cancelled' })],
      now,
    })
    expect(a[0]?.uid).toBe(b[0]?.uid)
    expect(b[0]?.cancelled).toBe(true)
    expect(b[0]?.title).toBe('1vest : distribution, annulée (Exemple de démonstration)')
    expect(unfold(investor([item({ status: 'cancelled' })])).includes('STATUS:CANCELLED')).toBe(
      true,
    )
  })

  it('an ended feed’s answer: a calendar with no entry', () => {
    const file = investor([])
    expect(file.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(file.includes('VEVENT')).toBe(false)
    expect(file.includes('X-WR-CALNAME:1vest : vos échéances')).toBe(true)
  })
})

describe('a firm’s feed', () => {
  const firm = (items: CalendarItem[]) =>
    entriesOf({ audience: 'partner', locale: 'fr', spaceUrl: 'https://p.test/agenda', items, now })

  it('one entry per day and kind: the fund, the number of clients, their names', () => {
    const entries = firm([
      item({}),
      item({ key: 'k2', holder: { id: 'h-2', name: 'Léonie Barthès', gender: 'female' } }),
    ])
    expect(entries.length).toBe(1)
    expect(entries[0]?.title).toBe(
      '1vest : distribution, Cap Innovation 2018, 2 clients (Exemple de démonstration)',
    )
    expect(entries[0]?.description.startsWith('Camille Vasseur, Léonie Barthès\n')).toBe(true)
    expect(entries[0]?.description.endsWith('plateforme de démonstration.')).toBe(true)
  })

  it('several funds the same day: « distributions, 2 fonds, 4 clients », each fund then its clients', () => {
    const other = { id: 'f-ip', name: 'Qorval Patrimoine 2020', shortName: null }
    const entries = firm([
      item({}),
      item({ key: 'k2', holder: { id: 'h-2', name: 'Léonie Barthès', gender: 'female' } }),
      item({
        key: 'k3',
        fund: other,
        holder: { id: 'h-3', name: 'Florent Vételay', gender: 'male' },
      }),
      item({
        key: 'k4',
        fund: other,
        holder: { id: 'h-4', name: 'Antoine Mercadier', gender: 'male' },
      }),
    ])
    expect(entries[0]?.title).toBe(
      '1vest : distributions, 2 fonds, 4 clients (Exemple de démonstration)',
    )
    const cancelled = firm([
      item({ status: 'cancelled' }),
      item({ key: 'k3', fund: other, status: 'cancelled', example: false }),
    ])
    expect(cancelled[0]?.title).toBe(
      '1vest : distributions, 2 fonds, 1 client, annulées (Exemple de démonstration)',
    )
    expect(
      entries[0]?.description.startsWith(
        'Cap Innovation 2018 : Camille Vasseur, Léonie Barthès\nQorval Patrimoine 2020 : Antoine Mercadier, Florent Vételay',
      ),
    ).toBe(true)
  })

  it('a day with one line cancelled and one standing stays confirmed', () => {
    const entries = firm([
      item({ status: 'cancelled' }),
      item({ key: 'k2', holder: { id: 'h-2', name: 'Léonie Barthès', gender: 'female' } }),
    ])
    expect(entries[0]?.cancelled).toBe(false)
    expect(entries[0]?.title.includes('annul')).toBe(false)
  })

  it('a first distribution, one client; another kind another entry', () => {
    const entries = firm([
      item({ first: true, example: false }),
      item({ key: 'f:1', kind: 'file_update', fund: null, example: false }),
    ])
    expect(entries.map((e) => e.title)).toEqual([
      '1vest : première distribution, Cap Innovation 2018, 1 client',
      '1vest : mise à jour de dossier, 1 client',
    ])
  })
})

describe('« Ce que votre agenda affichera »', () => {
  it('counts « coming » from the day in Paris, not in UTC', () => {
    expect(parisDay(new Date('2026-12-01T23:30:00Z'))).toBe('2026-12-02')
    expect(parisDay(new Date('2026-07-01T21:59:00Z'))).toBe('2026-07-01')
    expect(parisDay(new Date('2026-07-01T22:00:00Z'))).toBe('2026-07-02')
  })

  const file = (audience: 'investor' | 'partner', items: CalendarItem[]) => ({
    audience,
    locale: 'fr' as const,
    spaceUrl: '',
    items,
    now,
  })
  it('an investor: the first two coming entries, then the other kinds to come', () => {
    const preview = previewOf(
      file('investor', [
        item({ key: 'a', date: '2026-11-20' }),
        item({ key: 'b', date: '2026-12-04', status: 'cancelled' }),
        item({ key: 'c', date: '2026-12-04' }),
        item({ key: 'd', date: '2026-12-15' }),
        item({ key: 'e', date: '2026-12-22' }),
        item({ key: 'f', date: '2026-12-31', kind: 'redemption', example: false }),
        item({ key: 'g', date: '2027-02-14', kind: 'file_update', example: false }),
      ]),
      '2026-12-02',
    )
    // D1 v236 `CalendrierAgenda`: past and cancelled entries are not shown.
    expect(preview.entries).toEqual([
      {
        date: '2026-12-04',
        title: '1vest : distribution (Exemple de démonstration)',
        detail: '',
      },
      {
        date: '2026-12-15',
        title: '1vest : distribution (Exemple de démonstration)',
        detail: '',
      },
    ])
    expect(preview.more).toEqual(['redemption', 'file_update'])
  })
  it('a date of today is still coming, for an investor and a firm', () => {
    for (const audience of ['investor', 'partner'] as const) {
      const preview = previewOf(
        file(audience, [
          item({ key: 'a', date: '2026-12-01' }),
          item({ key: 'b', date: '2026-12-02', kind: 'capital_call' }),
          item({ key: 'c', date: '2026-12-15' }),
        ]),
        '2026-12-02',
      )
      expect([audience, preview.entries.map((e) => e.date)]).toEqual([
        audience,
        ['2026-12-02', '2026-12-15'],
      ])
    }
  })
  it('a firm: an entry per day and kind, its clients as the detail', () => {
    const preview = previewOf(
      file('partner', [
        item({ key: 'a' }),
        item({ key: 'b', holder: { id: 'h-2', name: 'Léonie Barthès', gender: 'female' } }),
      ]),
      '2026-12-02',
    )
    expect(preview.entries).toEqual([
      {
        date: '2026-12-15',
        title: '1vest : distribution, Cap Innovation 2018, 2 clients (Exemple de démonstration)',
        detail: 'Camille Vasseur, Léonie Barthès',
      },
    ])
    expect(preview.more).toEqual([])
  })
})

describe('RFC 5545', () => {
  it('escapes a backslash, a semicolon, a comma and a line break', () => {
    expect(escapeText('a\\b;c,d\ne')).toBe('a\\\\b\\;c\\,d\\ne')
  })
  it('turns a lone carriage return into a line break, and drops other control characters', () => {
    expect(escapeText('Zoé\rX-INJECTED:1\r\nfin\u0007')).toBe('Zoé\\nX-INJECTED:1\\nfin')
  })
  it('folds past 75 octets, never inside a character', () => {
    const line = `SUMMARY:${'é'.repeat(60)}`
    const folded = fold(line).split('\r\n ')
    expect(folded.every((l, i) => Buffer.byteLength(l) <= (i === 0 ? 75 : 74))).toBe(true)
    expect(folded.join('')).toBe(line)
  })
})

describe('a subscription’s direct debit in a feed (the owner, 14 December 2026)', () => {
  const debit = (over: Partial<CalendarItem> = {}) =>
    item({
      key: 'debit:p-1:h-1',
      kind: 'debit',
      status: 'debit_planned',
      amount: 2_500_000,
      example: false,
      ...over,
    })

  it('an investor’s entry names the debit, never its amount nor its fund', () => {
    const [entry] = entriesOf({
      audience: 'investor',
      locale: 'fr',
      spaceUrl: '',
      items: [debit()],
      now,
    })
    expect(entry?.title).toBe('1vest : prélèvement de votre souscription')
    const file = unfold(investor([debit()]))
    expect(file.includes('SUMMARY:1vest : prélèvement de votre souscription\r\n')).toBe(true)
    expect(file.includes('Objectif')).toBe(false)
    expect(file.includes('25 000') || file.includes('25000')).toBe(false)
  })

  it('a firm’s entry counts the clients, and names none', () => {
    const [entry] = entriesOf({
      audience: 'partner',
      locale: 'fr',
      spaceUrl: '',
      items: [
        debit(),
        debit({
          key: 'debit:p-2:h-2',
          holder: { id: 'h-2', name: 'Léonie Barthès', gender: 'female' },
        }),
      ],
      now,
    })
    // D2 v207 `PAR-27-prelevement`: neither amount, nor fund, nor name.
    expect(entry?.title).toBe('1vest : prélèvements de souscriptions de 2 clients')
    expect(entry?.description.includes('Objectif')).toBe(false)
    expect(entry?.description.includes('Barthès')).toBe(false)
    expect(entry?.description.includes('Vasseur')).toBe(false)
  })

  it('keeps a suspended debit, and drops one not completed', () => {
    const kept = feedItems([
      debit(),
      debit({ key: 'debit:p-2:h-1', status: 'debit_suspended' }),
      debit({ key: 'debit:p-3:h-1', status: 'debit_rejected' }),
    ])
    expect(kept.map((i) => i.status)).toEqual(['debit_planned', 'debit_suspended'])
  })
})
