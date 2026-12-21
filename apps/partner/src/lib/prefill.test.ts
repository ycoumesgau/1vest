import { describe, expect, it } from 'vitest'
import {
  accept,
  agreed,
  asRead,
  blocksOf,
  counted,
  type Entry,
  entriesOf,
  fromReading,
  leftToComplete,
  type PrefillReading,
  typed,
  undo,
} from './prefill'

/** PAR-23 (D2 v153): the review of what `core` read, value by value. */
const at = <T>(value: T, page: number, clear = true) => ({
  value,
  page,
  confidence: clear ? ('clear' as const) : ('uncertain' as const),
})
const READING: PrefillReading = {
  readingId: '00000000-0000-4000-8000-000000000001',
  pageCount: 4,
  pages: [],
  fields: {
    civility: at('M.' as const, 1),
    lastName: at('Rouvière', 1),
    firstNames: at('Étienne', 1),
    birthDate: at('1981-07-22', 1, false),
    birthPlace: at('Annecy', 1),
    birthCountry: at('FR', 1),
    nationality: at('FR', 1),
    profession: null,
    address: at(
      {
        line1: "8 rue de l'Exemple",
        line2: null,
        postalCode: '69001',
        city: 'Lyon',
        country: 'FR',
      },
      2,
    ),
    email: at('demo.mailbox+prefill@example.test', 2),
    mobilePhone: null,
  },
}
const WORDS = { 'M.': 'Monsieur', Mme: 'Madame' }
const start = () => entriesOf(READING, WORDS)
const get = (all: Entry[], field: Entry['field']) => all.find((e) => e.field === field) as Entry
const change = (all: Entry[], field: Entry['field'], f: (e: Entry) => Entry) =>
  all.map((e) => (e.field === field ? f(e) : e))
const acceptAll = (all: Entry[]) => all.map((e) => (e.state === 'proposed' ? accept(e) : e))

describe('the review of a reading', () => {
  it('proposes what was read as the screen shows it, and leaves to type what was not', () => {
    const all = start()
    expect(get(all, 'civility')).toMatchObject({ state: 'proposed', value: 'Monsieur', page: 1 })
    expect(get(all, 'birthDate')).toMatchObject({ value: '22/07/1981', confidence: 'uncertain' })
    expect(get(all, 'postalCode')).toMatchObject({ value: '69001', page: 2 })
    expect(get(all, 'profession')).toMatchObject({ state: 'unread', value: '', read: null })
  })

  it('moves a value from proposed to accepted, corrected, left empty, and back', () => {
    const e = get(start(), 'birthDate')
    expect(accept(e).state).toBe('accepted')
    expect(undo(accept(e))).toMatchObject({ state: 'proposed', value: '22/07/1981' })
    expect(typed(e, '22/07/1984')).toMatchObject({ state: 'corrected', read: '22/07/1981' })
    expect(typed(e, '')).toMatchObject({ state: 'empty', value: '' })
    expect(typed(typed(e, '22/07/1984'), '22/07/1981').state).toBe('accepted')
    // Nothing read: what is typed stays the adviser's own.
    expect(typed(get(start(), 'profession'), 'Dentiste').state).toBe('unread')
  })

  it('counts the address as one information, accepted when all its parts are', () => {
    const all = start()
    expect(counted(all)).toEqual({ accepted: 0, total: 9 })
    const one = change(all, 'addressLine', accept)
    expect(counted(one).accepted).toBe(0)
    expect(counted(acceptAll(all))).toEqual({ accepted: 9, total: 9 })
  })

  it('saves only what the adviser agreed to, and asks for what core needs', () => {
    const none = agreed(start())
    expect(none.values).toEqual({})
    expect(none.refused).toEqual({
      civility: 'unsettled',
      lastName: 'unsettled',
      firstNames: 'unsettled',
      email: 'unsettled',
    })
    const done = agreed(change(acceptAll(start()), 'profession', (e) => typed(e, 'Dentiste')))
    expect(done.refused).toEqual({})
    expect(done.values).toMatchObject({
      civility: 'M.',
      birthDate: '1981-07-22',
      profession: 'Dentiste',
      postalCode: '69001',
    })
    expect('mobilePhone' in done.values).toBe(false)
    const wrong = agreed(change(acceptAll(start()), 'birthDate', (e) => typed(e, '31/02/1981')))
    expect(wrong.refused).toEqual({ birthDate: 'invalid' })
  })

  it('keeps « À compléter » what was left empty or never read', () => {
    const left = leftToComplete(change(acceptAll(start()), 'birthPlace', (e) => typed(e, '')))
    expect(left.map((e) => [e.field, e.state])).toEqual([
      ['birthPlace', 'empty'],
      ['profession', 'unread'],
      ['mobilePhone', 'unread'],
    ])
  })

  it('fills the blocks of the file, the address whole or not at all', () => {
    const values = agreed(acceptAll(start())).values
    expect(blocksOf(values)).toEqual([
      {
        kind: 'identity',
        data: {
          civility: 'M.',
          lastName: 'Rouvière',
          firstNames: 'Étienne',
          birthDate: '1981-07-22',
          birthPlace: 'Annecy',
          birthCountry: 'FR',
          nationalities: ['FR'],
        },
        fields: [
          'civility',
          'lastName',
          'firstNames',
          'birthDate',
          'birthPlace',
          'birthCountry',
          'nationality',
        ],
      },
      {
        kind: 'contact',
        data: {
          address: {
            line1: "8 rue de l'Exemple",
            postalCode: '69001',
            city: 'Lyon',
            country: 'FR',
          },
        },
        fields: ['addressLine', 'postalCode', 'city', 'addressCountry'],
      },
    ])
    const { city: _, ...noCity } = values
    expect(blocksOf(noCity).map((b) => b.kind)).toEqual(['identity'])
  })

  it('keeps the second address line read, and refuses a line core would not take', () => {
    const two: PrefillReading = {
      ...READING,
      fields: {
        ...READING.fields,
        address: at(
          {
            line1: "8 rue de l'Exemple",
            line2: 'Bâtiment B',
            postalCode: '69001',
            city: 'Lyon',
            country: 'FR',
          },
          2,
        ),
      },
    }
    const all = acceptAll(entriesOf(two, WORDS))
    expect(get(all, 'addressLine').value).toBe("8 rue de l'Exemple, Bâtiment B")
    const { values } = agreed(all, two)
    expect(blocksOf(values)[1]?.data).toEqual({
      address: {
        line1: "8 rue de l'Exemple",
        line2: 'Bâtiment B',
        postalCode: '69001',
        city: 'Lyon',
        country: 'FR',
      },
    })
    // Corrected, the line is the adviser's: one line, as typed.
    const fixed = change(all, 'addressLine', (e) => typed(e, '9 rue de l’Exemple'))
    expect(agreed(fixed, two).values.addressLine2 === undefined).toBe(true)
    const long = change(all, 'addressLine', (e) => typed(e, 'x'.repeat(201)))
    expect(agreed(long, two).refused).toEqual({ addressLine: 'invalid' })
  })

  it('names a write the reading’s proposal only when all its values were accepted as read', () => {
    const all = change(acceptAll(start()), 'profession', (e) => typed(e, 'Dentiste'))
    const fixed = change(all, 'birthDate', (e) => typed(e, '22/07/1984'))
    const [identity, contact, wealth] = blocksOf(agreed(fixed).values)
    expect(
      [identity, contact, wealth].map((b) => fromReading(b?.fields ?? [], asRead(fixed))),
    ).toEqual([
      false, // the birth date corrected
      true, // the address accepted as read
      false, // the profession typed, nothing read
    ])
    expect(fromReading(blocksOf(agreed(all).values)[0]?.fields ?? [], asRead(all))).toBe(true)
    expect(fromReading([], asRead(all))).toBe(false)
  })
})

describe('the « Situation » page read (D2 v208 `PAR-23-situation`)', () => {
  const SITUATION: PrefillReading = {
    ...READING,
    fields: {
      ...READING.fields,
      incomeBand: { ...at('150k_to_300k', 3), written: '180 000 €' },
      netWealthBand: { ...at('over_1m', 3), written: '1 400 000 €' },
      financialAssetsBand: null,
      sourceOfFunds: {
        ...at(['professional_income', 'savings'], 3),
        written: 'revenus professionnels, épargne',
      },
    },
  }
  const entries = () => entriesOf(SITUATION, WORDS)

  it('proposes the brackets and the origins read, with the words of the page', () => {
    const all = entries()
    expect(get(all, 'incomeBand')).toMatchObject({
      state: 'proposed',
      value: '150k_to_300k',
      page: 3,
      written: '180 000 €',
    })
    expect(get(all, 'sourceOfFunds').value).toBe('professional_income,savings')
    expect(get(all, 'financialAssetsBand').state).toBe('unread')
    // Each field of the page counts for one.
    expect(counted(all).total).toBe(counted(start()).total + 3)
  })

  it('leaves « À compléter » the situation read, even emptied; keeps what it did not give', () => {
    const all = change(acceptAll(entries()), 'incomeBand', (e) => typed(e, ''))
    const left = leftToComplete(all).filter((e) =>
      ['incomeBand', 'netWealthBand', 'financialAssetsBand', 'sourceOfFunds'].includes(e.field),
    )
    expect(left.map((e) => [e.field, e.state])).toEqual([['financialAssetsBand', 'unread']])
  })

  it('writes the brackets and the origins agreed to in the file’s situation', () => {
    let all = acceptAll(entries())
    all = change(all, 'netWealthBand', (e) => typed(e, '300k_to_1m'))
    expect(get(all, 'netWealthBand').state).toBe('corrected')
    const { values } = agreed(all, SITUATION)
    const wealth = blocksOf(values).find((b) => b.kind === 'wealth_and_source_of_funds')
    expect(wealth?.data).toEqual({
      incomeBand: '150k_to_300k',
      netWealthBand: '300k_to_1m',
      sourceOfFunds: ['professional_income', 'savings'],
    })
    // Corrected, the situation is no more the reading's proposal.
    expect(fromReading(wealth?.fields ?? [], asRead(all))).toBe(false)
    // Every origin unticked: nothing is written of them.
    const none = change(all, 'sourceOfFunds', (e) => typed(e, ''))
    const kept = blocksOf(agreed(none, SITUATION).values).find(
      (b) => b.kind === 'wealth_and_source_of_funds',
    )
    expect(kept?.data && 'sourceOfFunds' in kept.data).toBe(false)
  })
})
