import { describe, expect, it } from 'vitest'
import {
  type CheckContext,
  canMarkSeen,
  checkNote,
  checkText,
  checkTitle,
  commentOf,
  countsOf,
  leftOf,
  leftToDo,
  lineActions,
  lineActionsOf,
  pointsOf,
  readyToCheck,
  resultOf,
} from './checks'
import type { CheckLine } from './core'
import { formatsOf } from './formats'

// The words of a page, with the real catalogue and the real formats (Paris clock, euros).
const fr = formatsOf('fr')
const en = formatsOf('en')
const nb = (s: string) => s.replace(/[  ]/g, ' ')

const line = (
  n: number,
  code: string,
  result: CheckLine['result'],
  params: Record<string, string> = {},
): CheckLine => ({ n, code, result, params, seen: null })

const ADVISED: CheckContext = { channel: 'advised', shareClass: 'A' }
const DIRECT: CheckContext = { channel: 'direct', shareClass: 'A' }
const say = (l: CheckLine, context = ADVISED, f = fr) => checkText(l, f, context)

/**
 * Every code `core` gives each line (`apps/core/src/domain/subscriptions/checks.ts`), with the
 * params it sends: a null value is left out (`line()`), so a paper signature has no signatory,
 * a class with no direct fee no `capBp`, a session that does not read the file no `base`.
 */
const T = '2026-11-10T14:41:00.000Z'
const NINE = {
  holderName: 'Camille Vasseur',
  accountHolder: 'Camille Vasseur',
  ibanEnd: '0512',
}
const CORE: [CheckLine, CheckContext][] = [
  [line(1, 'met', 'ok', { amount: '2000000', minimum: '2000000', class: 'A' }), ADVISED],
  [line(1, 'met', 'ok', { amount: '2000000', class: 'A' }), ADVISED],
  [line(1, 'below', 'block', { amount: '1999950', minimum: '2000000', class: 'A' }), ADVISED],
  [line(1, 'minimum_unknown', 'block', { amount: '2000000', units: '658', class: 'A' }), ADVISED],
  [line(1, 'minimum_unknown', 'block', { amount: '2000000', units: '1', class: 'D' }), ADVISED],
  [
    line(1, 'met', 'ok', {
      amount: '30000000',
      minimum: '25000000',
      units: '1',
      nav: '250000.000000',
      navDate: '2026-11-13',
      class: 'D',
    }),
    ADVISED,
  ],
  // A minimum in units, at the NAV it was read at (#656, D3 v165 `BO-21-minimum-etats`).
  [
    line(1, 'met', 'ok', {
      amount: '10000000',
      minimum: '9870000',
      units: '658',
      nav: '150.000000',
      navDate: '2026-11-13',
      class: 'A',
    }),
    ADVISED,
  ],
  [
    line(1, 'below', 'block', {
      amount: '5000000',
      minimum: '9870000',
      units: '658',
      nav: '150.000000',
      navDate: '2026-11-13',
      class: 'A',
    }),
    ADVISED,
  ],
  [
    line(1, 'met', 'ok', {
      amount: '5000000',
      minimum: '9870000',
      units: '658',
      nav: '150.000000',
      navDate: '2026-11-13',
      basis: 'cumulated',
      heldUnits: '400.5',
      class: 'A',
    }),
    ADVISED,
  ],
  [
    line(1, 'below', 'block', {
      amount: '1000000',
      minimum: '9870000',
      units: '658',
      nav: '150.000000',
      navDate: '2026-11-13',
      basis: 'cumulated',
      heldUnits: '0',
      class: 'A',
    }),
    ADVISED,
  ],
  [
    line(1, 'met', 'ok', {
      amount: '500000',
      minimum: '9870000',
      units: '658',
      nav: '150.123456',
      navDate: '2026-11-13',
      basis: 'initial',
      class: 'A',
    }),
    ADVISED,
  ],
  [
    line(2, 'not_on_the_platform', 'block', {
      class: 'A',
      channel: 'advised',
      holder: 'person',
      routes: 'securities_account,pea_pme',
    }),
    ADVISED,
  ],
  [
    line(2, 'not_on_the_platform', 'block', {
      class: 'A',
      channel: 'advised',
      holder: 'legal_entity',
      routes: 'securities_account',
    }),
    ADVISED,
  ],
  [
    line(2, 'not_on_the_platform', 'block', {
      class: 'B',
      channel: 'advised',
      holder: 'person',
      subscribers: 'management_team',
    }),
    ADVISED,
  ],
  [line(1, 'missing', 'block', { minimum: '2000000', class: 'A' }), ADVISED],
  [
    line(1, 'met', 'ok', { amount: '500000', minimum: '2000000', basis: 'initial', class: 'A' }),
    ADVISED,
  ],
  [
    line(1, 'met', 'ok', { amount: '500000', minimum: '2000000', basis: 'cumulated', class: 'A' }),
    ADVISED,
  ],
  [
    line(1, 'below_access_floor', 'block', { amount: '5000000', minimum: '10000000', class: 'I' }),
    ADVISED,
  ],
  [line(2, 'met', 'ok', { class: 'A', channel: 'advised', eligibility: 'retail' }), ADVISED],
  [
    line(2, 'not_eligible', 'block', { class: 'I', channel: 'advised', eligibility: 'pro' }),
    ADVISED,
  ],
  [
    line(2, 'met', 'ok', {
      class: 'A',
      channel: 'advised',
      holder: 'legal_entity',
      subscribers: 'natural_person,legal_person',
    }),
    ADVISED,
  ],
  [
    line(2, 'holder_kind', 'block', {
      class: 'E',
      channel: 'advised',
      holder: 'person',
      subscribers: 'insurer',
    }),
    ADVISED,
  ],
  [
    line(2, 'not_eligible', 'block', {
      class: 'R',
      channel: 'institutional',
      subscribers: 'natural_person',
    }),
    { channel: 'institutional' },
  ],
  [
    line(2, 'professional_only', 'block', {
      class: 'A',
      channel: 'advised',
      subscribers: 'natural_person,legal_person',
    }),
    ADVISED,
  ],
  [
    line(2, 'not_on_the_platform', 'block', {
      class: 'C',
      channel: 'advised',
      subscribers: 'insurer',
    }),
    ADVISED,
  ],
  [line(3, 'open', 'ok', { status: 'open', nextDealing: T, dealingDate: '2026-12-03' }), ADVISED],
  [line(3, 'open_no_rule', 'ok', { status: 'open' }), ADVISED],
  [line(3, 'closed', 'block', { status: 'closed' }), ADVISED],
  [line(4, 'paper', 'ok', { signedAt: T }), ADVISED],
  [line(4, 'not_signed', 'block', { kidOpenedAt: T }), ADVISED],
  [line(4, 'not_signed', 'block'), ADVISED],
  [
    line(4, 'read', 'ok', {
      orderAt: T,
      kidOpenedAt: T,
      kidVersion: '2026-02',
      regulationVersion: '2d17212d-0af2-5f19-907a-099ba93f3c85',
      regulationReadAt: T,
      formReadAt: T,
      signedAt: T,
    }),
    ADVISED,
  ],
  [
    line(4, 'read', 'ok', {
      orderAt: T,
      given: 'kid,regulation',
      kidOpenedAt: T,
      kidReadAt: T,
      kidVersion: '2026-02',
      regulationVersion: '2d17212d-0af2-5f19-907a-099ba93f3c85',
      regulationEdition: '2026-10',
      regulationReadAt: T,
      formReadAt: T,
      signedAt: T,
    }),
    ADVISED,
  ],
  [line(4, 'not_read', 'block', { orderAt: T, kidOpenedAt: T, signedAt: T }), ADVISED],
  [
    line(4, 'not_read', 'block', {
      orderAt: T,
      given: 'kid,regulation',
      kidOpenedAt: T,
      kidVersion: '2026-02',
      formReadAt: T,
      signedAt: T,
    }),
    ADVISED,
  ],
  [line(5, 'paper', 'ok', { signedAt: T }), ADVISED],
  [line(5, 'accepted', 'ok', { count: '6', from: T, to: T }), ADVISED],
  [line(5, 'missing', 'block', { count: '4', missing: 'risks,costs' }), ADVISED],
  [line(5, 'missing', 'block', { count: '5', missing: 'risks' }), ADVISED],
  [line(6, 'electronic', 'ok', { method: 'email_code', signedAt: T, signatory: 'C. V' }), ADVISED],
  [line(6, 'electronic', 'ok', { method: 'email_code', signedAt: T }), ADVISED],
  [line(6, 'paper', 'ok', { method: 'offline_paper', signedAt: T }), ADVISED],
  [line(6, 'missing', 'block'), ADVISED],
  [line(6, 'stale', 'block'), ADVISED],
  [line(7, 'attested', 'ok', { at: T, by: 'Julien Abadie' }), ADVISED],
  [line(7, 'attested', 'ok', { at: T }), ADVISED],
  [line(7, 'not_attested', 'block'), ADVISED],
  [line(7, 'test', 'ok', { result: 'appropriate', at: T }), DIRECT],
  [line(7, 'test', 'ok', { result: 'warning', at: T, acknowledgedAt: T }), DIRECT],
  [line(7, 'eltif', 'ok', { result: 'appropriate', at: T, statement: 'd1' }), DIRECT],
  [line(7, 'test_missing', 'block', { result: 'inappropriate' }), DIRECT],
  [line(7, 'test_missing', 'block'), DIRECT],
  [line(7, 'eltif_missing', 'block', { result: 'appropriate' }), DIRECT],
  [line(8, 'within', 'ok', { entryFeeBp: '200', capBp: '400' }), ADVISED],
  [line(8, 'within', 'ok', { entryFeeBp: '200' }), ADVISED],
  [line(8, 'above_cap', 'block', { entryFeeBp: '500', capBp: '400' }), ADVISED],
  [line(8, 'within', 'ok', { entryFeeBp: '0' }), DIRECT],
  [line(8, 'above_cap', 'block', { entryFeeBp: '100' }), DIRECT],
  [line(8, 'within', 'ok', { entryFeeBp: '100', capBp: '100' }), DIRECT],
  [line(9, 'transfer', 'look', { ...NINE, paymentMethod: 'transfer' }), ADVISED],
  [
    line(9, 'mandate', 'look', { ...NINE, paymentMethod: 'direct_debit', mandate: 'RUM-1' }),
    ADVISED,
  ],
  [line(9, 'no_mandate', 'look', { ...NINE, paymentMethod: 'direct_debit' }), ADVISED],
  [line(9, 'no_account', 'look', { holderName: 'C. V', paymentMethod: 'transfer' }), ADVISED],
  // A reader of the holder's file gets the whole IBAN and the piece.
  [
    line(9, 'transfer', 'look', {
      ...NINE,
      iban: 'FR7600000000000000000000512',
      documentId: 'd9',
      paymentMethod: 'transfer',
    }),
    ADVISED,
  ],
  // Its piece read (#218): the holder and the IBAN read on the RIB, beside the file's (D3).
  [
    line(9, 'transfer', 'look', {
      ...NINE,
      iban: 'FR7600000000000000000000512',
      documentId: 'd9',
      ribHolder: 'Camille Vasseur',
      ribIban: 'FR7600000000000000000000512',
      paymentMethod: 'transfer',
    }),
    ADVISED,
  ],
]
// Lines 10 and 11, read (middle office) and unread (`base` and `band` left out by `core`).
for (const read of [true, false]) {
  const p = (base: string, more: Record<string, string> = {}) => ({
    amount: '2000000',
    threshold: '10',
    ...more,
    ...(read ? { base, band: '50k_to_100k' } : {}),
  })
  CORE.push(
    [line(10, 'under', 'ok', p('30000000')), ADVISED],
    [line(10, 'accepted', 'look', p('10000000', { acceptedAt: T })), ADVISED],
    [line(10, 'paper', 'look', p('10000000')), ADVISED],
    [line(10, 'not_accepted', 'look', p('10000000')), ADVISED],
    [line(11, 'under', 'ok', p('30000000')), ADVISED],
    [line(11, 'over', 'look', p('11000000')), ADVISED],
    [line(11, 'over', 'look', p('0')), ADVISED],
  )
}
CORE.push(
  [line(10, 'no_top', 'ok', { amount: '2000000', threshold: '10', band: 'over_1m' }), ADVISED],
  [line(10, 'no_top', 'ok', { amount: '2000000', threshold: '10' }), ADVISED],
  [line(10, 'not_declared', 'look', { amount: '2000000', threshold: '10' }), ADVISED],
  [line(11, 'not_declared', 'look', { threshold: '10' }), ADVISED],
  [line(12, 'none', 'ok'), ADVISED],
  [line(12, 'confirmed', 'ok', { count: '6', confirmedAt: T }), ADVISED],
  [line(12, 'confirmed', 'ok', { count: '1', confirmedAt: T }), ADVISED],
  [line(12, 'unconfirmed', 'block', { count: '3', unconfirmed: '2', kinds: 'a,b' }), ADVISED],
  [line(12, 'unconfirmed', 'block', { count: '3', unconfirmed: '1', kinds: 'a' }), ADVISED],
  [line(13, 'unchanged', 'ok', { days: '30' }), ADVISED],
  [line(13, 'changed', 'look', { changedAt: T, days: '30' }), ADVISED],
  [line(13, 'changed', 'look', { changedAt: T, days: '1' }), ADVISED],
  [line(14, 'not_eltif', 'info'), ADVISED],
  [line(14, 'eltif', 'info', { until: T, days: '14' }), ADVISED],
  [line(14, 'eltif_not_signed', 'info', { days: '14' }), ADVISED],
)

describe('the sentences of BO-21’s check lines (issue #182)', () => {
  it('says every code core sends, in both languages, with no value left unfilled', () => {
    for (const f of [fr, en])
      for (const [l, context] of CORE) {
        const text = say(l, context, f)
        const shown = [text.source, text.block ?? '', text.see, ...text.facts.map((x) => x.value)]
        expect([l.n, l.code, text.source.length > 0, shown.join(' ').includes('{{')]).toEqual([
          l.n,
          l.code,
          true,
          false,
        ])
      }
  })

  it('says each code with its own sentence: the whole catalogue, as the screen shows it', async () => {
    // One file lists every sentence of every case, in both languages: a variant that falls back
    // to the line's plain words, or a value written otherwise, changes it.
    const shown = CORE.flatMap(([l, context]) =>
      [fr, en].map((f) => {
        const text = say(l, context, f)
        const facts = text.facts.map((x) => `${x.label}: ${x.value}`).join(' | ')
        const params = JSON.stringify(l.params)
        return [
          `${l.n} ${l.code} ${context.channel} ${f.locale} ${params}`,
          `  source: ${nb(text.source)}`,
          ...(text.block ? [`  block: ${nb(text.block)}`] : []),
          ...(text.see !== text.source ? [`  see: ${nb(text.see)}`] : []),
          ...(facts ? [`  facts: ${nb(facts)}`] : []),
        ].join('\n')
      }),
    )
    await expect(`${shown.join('\n')}\n`).toMatchFileSnapshot('./checks.sentences.txt')
  })

  it('says why each blocking code blocks, never the generic words alone', () => {
    const generic = fr.say('bo.check.block')
    for (const [l, context] of CORE.filter(([l]) => l.result === 'block')) {
      const block = say(l, context).block
      expect([l.n, l.code, block !== null && block !== generic]).toEqual([l.n, l.code, true])
    }
    // A line that does not block says nothing of it, a line to look at neither.
    expect(say(line(1, 'met', 'ok', { amount: '100', class: 'A' })).block).toBe(null)
    expect(say(line(9, 'transfer', 'look', NINE)).block).toBe(null)
  })

  it('writes the values as D3 does: money, a fee as a percent, the share of the wealth', () => {
    const met = say(line(1, 'met', 'ok', { amount: '2000000', minimum: '2000000', class: 'A' }))
    expect(nb(met.source)).toBe('Ordre : 20 000 €. Minimum de la part A : 20 000 €.')
    const fee = say(line(8, 'within', 'ok', { entryFeeBp: '200', capBp: '400' }))
    expect(nb(fee.source)).toBe('Ordre : 2 %. Plafond de la part A : 4 %.')
    const share = say(
      line(11, 'over', 'look', { amount: '2000000', base: '11000000', threshold: '10' }),
    )
    expect(nb(share.source)).toBe('L’ordre représente 18 % du patrimoine financier déclaré.')
    const open = say(line(3, 'open', 'ok', { status: 'open', dealingDate: '2026-12-03' }))
    expect(nb(open.source)).toBe('Fonds ouvert. Prochaine centralisation : 03/12/2026.')
  })

  it('writes cents when an amount has some, and a share over its threshold above it', () => {
    const below = say(
      line(1, 'below', 'block', { amount: '1999950', minimum: '2000000', class: 'A' }),
    )
    expect(nb(below.source)).toBe('Ordre : 19 999,50 €. Minimum de la part A : 20 000 €.')
    const just = say(
      line(11, 'over', 'look', { amount: '1040000', base: '10000000', threshold: '10' }),
    )
    expect(nb(just.source)).toBe('L’ordre représente 10,4 % du patrimoine financier déclaré.')
  })

  it('writes line 4 as D3 does: the KID read before the order, then hours on that day', () => {
    const text = say(
      line(4, 'read', 'ok', {
        orderAt: '2026-11-10T14:46:00.000Z',
        kidOpenedAt: '2026-11-10T14:40:00.000Z',
        kidReadAt: '2026-11-10T14:41:00.000Z',
        kidVersion: '2026-02',
        regulationReadAt: '2026-11-10T14:54:00.000Z',
        formReadAt: '2026-11-10T15:00:00.000Z',
        signedAt: '2026-11-10T15:02:00.000Z',
      }),
    )
    expect(nb(text.source)).toBe(
      'Document d’informations clés, version de 02/2026 : lu le 10/11/2026 à 15:41, avant ' +
        'l’ordre saisi à 15:46. Règlement : lu à 15:54. Bulletin de souscription : lu à 16:00. ' +
        'Signature à 16:02.',
    )
  })

  it('says « avant l’ordre » for a KID read at the very time of the order, and no document id', () => {
    const at = '2026-11-10T14:41:00.000Z'
    const text = say(
      line(4, 'read', 'ok', {
        orderAt: at,
        kidReadAt: at,
        kidVersion: '2026-02',
        regulationReadAt: at,
        regulationVersion: '2d17212d-0af2-4c1e-9d8b-1f0f2a6b4c55',
        formReadAt: at,
        signedAt: at,
      }),
    )
    expect(nb(text.source)).toBe(
      'Document d’informations clés, version de 02/2026 : lu le 10/11/2026 à 15:41, avant ' +
        'l’ordre saisi à 15:41. Règlement : lu à 15:41. Bulletin de souscription : lu à 15:41. ' +
        'Signature à 15:41.',
    )
  })

  it('writes D3’s regulation month and says a document given and not read', () => {
    const read = say(
      line(4, 'read', 'ok', {
        orderAt: T,
        given: 'kid,regulation',
        kidReadAt: T,
        kidVersion: '2026-02',
        regulationVersion: '2d17212d-0af2-4c1e-9d8b-1f0f2a6b4c55',
        regulationEdition: '2026-10',
        regulationReadAt: T,
        formReadAt: T,
        signedAt: T,
      }),
    )
    expect(nb(read.source).includes('Règlement, version de 10/2026 : lu à 15:41.')).toBe(true)
    const late = say(
      line(4, 'not_read', 'block', {
        orderAt: T,
        given: 'kid,regulation',
        kidOpenedAt: T,
        kidVersion: '2026-02',
        formReadAt: T,
        signedAt: T,
      }),
    )
    expect(nb(late.source)).toBe(
      'Document d’informations clés, version de 02/2026 : ouvert le 10/11/2026 à 15:41, avant ' +
        'l’ordre saisi à 15:41. Pas lu jusqu’au bout avant la signature. Règlement : pas lu ' +
        'avant la signature. Bulletin de souscription : lu à 15:41. Signature à 15:41.',
    )
    // A fund with no KID file: the opening is its trace, nothing is missing.
    const opened = say(line(4, 'read', 'ok', { orderAt: T, kidOpenedAt: T, formReadAt: T }))
    expect(opened.source.includes('jusqu’au bout')).toBe(false)
  })

  it('gives line 9 the whole IBAN and its piece to a reader of the file, the end otherwise', () => {
    const full = say(
      line(9, 'transfer', 'look', {
        ...NINE,
        iban: 'FR7600000000000000000000512',
        documentId: 'd9',
      }),
    )
    expect([full.facts[0]?.value, full.piece]).toEqual([
      'FR76\u00a00000\u00a00000\u00a00000\u00a00000\u00a00000\u00a0512',
      'd9',
    ])
    const end = say(line(9, 'transfer', 'look', NINE))
    expect([nb(end.facts[0]?.value ?? ''), end.piece]).toEqual(['IBAN finissant par 0512', null])
    expect(say(line(10, 'under', 'ok', { documentId: 'd9' })).piece).toBe(null)
  })

  it('shows no placeholder when core leaves a value out (a draft with no amount)', () => {
    const lines = [
      line(10, 'under', 'ok', { threshold: '10', base: '100000000', band: '500k_to_1m' }),
      line(11, 'under', 'ok', { threshold: '10', base: '50000000', band: '500k_to_1m' }),
      line(11, 'over', 'look', { threshold: '10', base: '0', band: 'under_50k' }),
      line(14, 'eltif_not_signed', 'info'),
    ]
    for (const f of [fr, en])
      for (const l of lines) {
        const text = say(l, ADVISED, f)
        expect([l.n, [text.source, text.see].join(' ').includes('{{')]).toEqual([l.n, false])
      }
  })

  it('writes a date again whenever the day changes, in Paris', () => {
    // The adviser enters the order the day before; the holder reads and signs the next day.
    const later = say(
      line(4, 'read', 'ok', {
        orderAt: '2026-11-09T10:00:00.000Z',
        kidOpenedAt: '2026-11-10T14:41:00.000Z',
        formReadAt: '2026-11-10T15:00:00.000Z',
        signedAt: '2026-11-10T15:02:00.000Z',
      }),
    )
    expect(nb(later.source)).toBe(
      'Document d’informations clés : ouvert le 10/11/2026 à 15:41, après l’ordre saisi le ' +
        '09/11/2026 à 11:00. Bulletin de souscription : lu le 10/11/2026 à 16:00. ' +
        'Signature à 16:02.',
    )
    // 23:50 and 00:10 in Paris are two days, though both are 10/11 in UTC.
    const midnight = say(
      line(4, 'read', 'ok', {
        kidOpenedAt: '2026-11-10T22:50:00.000Z',
        formReadAt: '2026-11-10T23:10:00.000Z',
        signedAt: '2026-11-10T23:12:00.000Z',
      }),
    )
    expect(nb(midnight.source)).toBe(
      'Document d’informations clés : ouvert le 10/11/2026 à 23:50. ' +
        'Bulletin de souscription : lu le 11/11/2026 à 00:10. Signature à 00:12.',
    )
    // Line 5: one Paris day, between two hours; across Paris midnight, from a day to the next.
    const between = say(
      line(5, 'accepted', 'ok', {
        count: '6',
        from: '2026-11-10T14:52:00.000Z',
        to: '2026-11-10T14:58:00.000Z',
      }),
    )
    expect(nb(between.source)).toBe(
      'Déclarations : 6 sur 6, acceptées le 10/11/2026 entre 15:52 et 15:58.',
    )
    const span = say(
      line(5, 'accepted', 'ok', {
        count: '6',
        from: '2026-11-10T22:30:00.000Z',
        to: '2026-11-10T23:30:00.000Z',
      }),
    )
    expect(nb(span.source)).toBe('Déclarations : 6 sur 6, acceptées du 10/11/2026 au 11/11/2026.')
  })

  it('names no one where core names no one: a paper form, an attestation', () => {
    const paper = say(line(6, 'paper', 'ok', { method: 'offline_paper', signedAt: T }))
    expect(nb(paper.source)).toBe('Bulletin papier signé à la main le 10/11/2026.')
    const attested = say(line(7, 'attested', 'ok', { at: T }))
    expect(nb(attested.source)).toBe(
      'Canal conseillé : attestation et rapport d’adéquation déposés le 10/11/2026.',
    )
  })

  it('reads the direct channel’s fee, none when the class sets none', () => {
    const direct = say(line(8, 'within', 'ok', { entryFeeBp: '0' }), DIRECT)
    expect(nb(direct.source)).toBe('Ordre : 0 %. Droits du canal direct : 0 %.')
    const noCap = say(line(8, 'within', 'ok', { entryFeeBp: '300' }))
    expect(nb(noCap.source)).toBe('Ordre : 3 %. La part A n’a pas de plafond.')
  })

  it('says lines 10 and 11 without the band to a session that does not read the file', () => {
    const ten = say(line(10, 'under', 'ok', { amount: '2000000', threshold: '10' }))
    const eleven = say(line(11, 'over', 'look', { amount: '2000000', threshold: '10' }))
    expect([nb(ten.source), nb(eleven.source), nb(eleven.see)]).toEqual([
      'Ordre, situation déclarée. Pas d’alerte.',
      // `over` also means a band from 0, where no share is computed: the sentence claims none.
      'L’ordre est à rapprocher du patrimoine financier déclaré (repère : 10 %).',
      'L’ordre est à rapprocher du patrimoine financier déclaré (repère : 10 %).',
    ])
    expect(eleven.facts.some((f) => f.label === 'Bas de la tranche déclarée')).toBe(false)
    const accepted = say(
      line(10, 'accepted', 'look', { amount: '2000000', threshold: '10', acceptedAt: T }),
    )
    expect([accepted.see === accepted.source, accepted.see.includes('{{')]).toEqual([true, false])
  })

  it('compares the holder with the account’s holder, and lists each line’s own facts', () => {
    const nine = say(line(9, 'transfer', 'look', { ...NINE, paymentMethod: 'transfer' }))
    expect(nine.compare.map((pair) => pair.map((v) => [v.label, v.value]))).toEqual([
      [
        ['Porteur de la souscription', 'Camille Vasseur'],
        ['Titulaire du compte', 'Camille Vasseur'],
      ],
    ])
    expect(nine.facts.map((f) => [f.label, f.value])).toEqual([
      ['IBAN du dossier investisseur', 'IBAN finissant par 0512'],
    ])
    // Read on the RIB, the account's side and the facts say what the reading read (#218, D3).
    const read = say(
      line(9, 'transfer', 'look', {
        ...NINE,
        accountHolder: 'Camille Vasseur',
        ribHolder: 'C. Vasseur',
        iban: 'FR7600000000000000000000512',
        ribIban: 'FR7600000000000000000000513',
        paymentMethod: 'transfer',
      }),
    )
    expect(read.compare.map((pair) => pair.map((v) => [v.label, v.value]))).toEqual([
      [
        ['Porteur de la souscription', 'Camille Vasseur'],
        ['Titulaire du compte, lu sur le RIB', 'C. Vasseur'],
      ],
    ])
    // With no account on the file, the holder read on its piece is still set against the holder.
    const noAccount = say(
      line(9, 'no_account', 'look', {
        holderName: 'Camille Vasseur',
        ribHolder: 'C. Vasseur',
        paymentMethod: 'transfer',
      }),
    )
    expect(noAccount.compare.map((pair) => pair.map((v) => v.value))).toEqual([
      ['Camille Vasseur', 'C. Vasseur'],
    ])
    expect(read.facts.map((f) => [f.label, nb(f.value)])).toEqual([
      ['IBAN du dossier investisseur', 'FR76 0000 0000 0000 0000 0000 512'],
      ['IBAN lu sur le RIB', 'FR76 0000 0000 0000 0000 0000 513'],
    ])
    const eleven = say(
      line(11, 'over', 'look', { amount: '2000000', base: '11000000', threshold: '10' }),
    )
    expect(eleven.facts.map((f) => [f.label, nb(f.value)])).toEqual([
      ['Montant de l’ordre', '20 000 €'],
      ['Bas de la tranche déclarée', '110 000 €'],
      ['Part de l’ordre', '18 %'],
      ['Seuil', '10 %'],
    ])
  })

  it('says how many sections wait, and one in the singular', () => {
    const two = say(line(12, 'unconfirmed', 'block', { count: '3', unconfirmed: '2', kinds: 'a' }))
    const one = say(line(12, 'unconfirmed', 'block', { count: '3', unconfirmed: '1', kinds: 'a' }))
    expect([two.block?.startsWith('2 rubriques'), one.block?.startsWith('Une rubrique')]).toEqual([
      true,
      true,
    ])
    const confirmed = say(line(12, 'confirmed', 'ok', { count: '1', confirmedAt: T }))
    expect(nb(confirmed.source)).toBe(
      'Origine des champs : une rubrique saisie pour le compte du porteur, confirmée le 10/11/2026.',
    )
    const group = say(line(5, 'missing', 'block', { count: '5', missing: 'risks' }))
    expect(group.block?.startsWith('Un groupe de déclarations')).toBe(true)
    // The groups left are the ones `core` names, whatever the number of groups it counts.
    const groups = say(line(5, 'missing', 'block', { count: '5', missing: 'risks,costs' }))
    expect(groups.block?.startsWith('2 groupes de déclarations')).toBe(true)
    const day = say(line(13, 'changed', 'look', { changedAt: T, days: '1' }))
    expect(nb(day.see).includes('moins de 1 jour avant')).toBe(true)
  })
})

describe('the control’s counts and rights (BO-21)', () => {
  const lines: CheckLine[] = [
    line(1, 'met', 'ok'),
    line(9, 'transfer', 'look'),
    { ...line(10, 'accepted', 'look'), seen: { byName: 'S', at: T, comment: null } },
    line(12, 'unconfirmed', 'block'),
    line(14, 'not_eltif', 'info'),
  ]
  it('counts every line to look at in the tab, seen or not, as D3 does', () => {
    const counts = countsOf(lines)
    expect(pointsOf(counts)).toEqual({ block: 1, look: 2, info: 1 })
    expect(leftOf(counts)).toEqual({ block: 1, unseen: 1 })
  })

  it('holds « Valider » while a line is left, or when the lines could not be read', () => {
    const done = countsOf([
      line(1, 'met', 'ok'),
      { ...lines[1], seen: lines[2]?.seen ?? null } as CheckLine,
    ])
    expect(readyToCheck(true, done, 'advised')).toBe(true)
    expect(readyToCheck(false, done, 'advised')).toBe(false)
    expect(readyToCheck(true, countsOf(lines), 'advised')).toBe(false)
    expect(readyToCheck(true, null, 'advised')).toBe(false)
    expect(readyToCheck(true, null, 'institutional')).toBe(true)
  })

  it('says what is left in the head and beside « Valider », as D3 writes it', () => {
    const w = fr.say
    const left = (block: number, look: number, seen: number) =>
      ({ ok: 0, info: 0, block, look, seen }) as const
    const both = leftToDo(left(1, 3, 1), w)
    expect([both.done, nb(both.title), nb(both.text)]).toEqual([
      false,
      nb(w('bo.todo.left', { n: 3 })),
      nb(
        `${w('bo.todo.where', { what: w('bo.todo.both', { block: w('bo.todo.block.one', { n: 1 }), n: 2 }) })} ${w('bo.todo.stops.one')}`,
      ),
    ])
    const one = leftToDo(left(0, 1, 0), w)
    expect([one.title, one.text]).toEqual([
      w('bo.todo.left.one', { n: 1 }),
      w('bo.todo.where', { what: w('bo.todo.look.one', { n: 1 }) }),
    ])
    const blocks = leftToDo(left(2, 0, 0), w)
    expect(blocks.text).toBe(
      `${w('bo.todo.where', { what: w('bo.todo.block', { n: 2 }) })} ${w('bo.todo.stops')}`,
    )
    expect(leftToDo(left(0, 2, 2), w).done).toBe(true)
    expect(checkNote(left(0, 2, 2), true, w)).toBe(w('bo.sub.check.ready'))
    expect(checkNote(left(0, 2, 1), false, w)).toBe(w('bo.sub.check.wait'))
    expect(checkNote(left(1, 2, 1), false, w)).toBe(
      w('bo.sub.check.wait.block', {
        left: `${w('bo.sub.check.left.block.one', { n: 1 })}, ${w('bo.sub.check.left.unseen.one', { n: 1 })}`,
      }),
    )
    expect(checkNote(left(2, 0, 0), false, w)).toBe(
      w('bo.sub.check.wait.block', { left: w('bo.sub.check.left.block', { n: 2 }) }),
    )
  })

  it('sends a comment with its line breaks counted as the browser counted them', () => {
    expect(commentOf('a\r\nb')).toBe('a\nb')
    expect(commentOf('')).toBe(null)
  })

  it('offers « Marquer comme vu » to the middle office, under review, on a line to look at', () => {
    const mo = { status: 'under_review', actions: ['check', 'reject'] }
    const nine = lines[1] as CheckLine
    expect(canMarkSeen(mo, nine)).toBe(true)
    expect(canMarkSeen(mo, lines[0])).toBe(false)
    expect(canMarkSeen({ ...mo, status: 'approved' }, nine)).toBe(false)
    expect(canMarkSeen({ ...mo, actions: ['reject'] }, nine)).toBe(false)
    expect(canMarkSeen(mo, null)).toBe(false)
    // Once « Valider » is taken, a « vu » no longer changes what the decision was made on.
    expect(canMarkSeen({ ...mo, middleOfficeCheckedAt: T }, nine)).toBe(false)
    expect(resultOf(lines[3] as CheckLine)).toBe('block')
  })
})

describe('lineActions (#656, D3 v165 `BO-21-minimum-etats`)', () => {
  const FUND = '11111111-1111-4111-8111-111111111111'
  const lines = [
    line(1, 'minimum_unknown', 'block', { units: '658', class: 'A' }),
    line(2, 'not_on_the_platform', 'block', { class: 'A', routes: 'securities_account,pea_pme' }),
  ]
  it('sends line 1 without a NAV to BO-62, and line 2 without the pure registered form to BO-61', () => {
    expect(lineActions(lines, { fund: true, nav: true }, FUND, 'A', fr.say)).toEqual({
      1: {
        href: `/fonds/${FUND}/valeurs-liquidatives?part=A`,
        label: 'Saisir une valeur liquidative',
      },
      2: { href: `/fonds/${FUND}?part=A`, label: 'Voir la part' },
    })
  })
  it('gives no button, not the request, to a session without the right', () => {
    expect(lineActions(lines, { fund: false, nav: false }, FUND, 'A', fr.say)).toEqual({
      1: null,
      2: null,
    })
    expect(lineActions(lines, null, FUND, 'A', fr.say)).toEqual({ 1: null, 2: null })
    // Each by its own right: BO-62's `nav.manage`, BO-61's `fund.manage`.
    const fundOnly = lineActions(lines, { fund: true, nav: false }, FUND, 'A', fr.say)
    expect([fundOnly[1], fundOnly[2]?.label]).toEqual([null, 'Voir la part'])
    const navOnly = lineActions(lines, { fund: false, nav: true }, FUND, 'A', fr.say)
    expect([navOnly[1]?.label, navOnly[2]]).toEqual(['Saisir une valeur liquidative', null])
  })
  it('leaves every other blocking line to the request', () => {
    const others = [
      line(1, 'below', 'block', { units: '658', class: 'A' }),
      line(2, 'not_on_the_platform', 'block', { class: 'A', subscribers: 'management_team' }),
      line(2, 'not_on_the_platform', 'block', { class: 'A', routes: 'pure_registered' }),
      line(1, 'minimum_unknown', 'ok', { units: '658', class: 'A' }),
    ]
    expect(lineActions(others, { fund: true, nav: true }, FUND, 'A', fr.say)).toEqual({})
  })
})

describe('lineActionsOf, the rights read for the line buttons (#656)', () => {
  const FUND = '11111111-1111-4111-8111-111111111111'
  const unknown = line(1, 'minimum_unknown', 'block', { units: '658', class: 'A' })
  const routes = line(2, 'not_on_the_platform', 'block', {
    class: 'A',
    routes: 'securities_account',
  })
  const office = (may: { fund: boolean; nav: boolean }) => async () => ({ may })
  it('reads the rights only when a blocking line offers a button', async () => {
    let read = 0
    const count = async () => {
      read += 1
      return { may: { fund: true, nav: true } }
    }
    await lineActionsOf([line(1, 'met', 'ok', { class: 'A' })], count, FUND, 'A', fr.say)
    await lineActionsOf(
      [line(1, 'minimum_unknown', 'ok', { units: '1' })],
      count,
      FUND,
      'A',
      fr.say,
    )
    expect(read).toBe(0)
    await lineActionsOf([routes], count, FUND, 'A', fr.say)
    expect(read).toBe(1)
  })
  it('gives each button by the session’s own right, and none when core does not answer', async () => {
    const both = await lineActionsOf(
      [unknown, routes],
      office({ fund: true, nav: true }),
      FUND,
      'A',
      fr.say,
    )
    expect([both[1]?.label, both[2]?.label]).toEqual([
      'Saisir une valeur liquidative',
      'Voir la part',
    ])
    const none = await lineActionsOf(
      [unknown, routes],
      office({ fund: false, nav: false }),
      FUND,
      'A',
      fr.say,
    )
    expect(none).toEqual({ 1: null, 2: null })
    for (const answer of ['unavailable', null] as const)
      expect(await lineActionsOf([unknown, routes], async () => answer, FUND, 'A', fr.say)).toEqual(
        {
          1: null,
          2: null,
        },
      )
  })
})

describe('BO-22’s own lines (#721 point 29, D3 v174)', () => {
  const LP: CheckContext = { channel: 'institutional', shareClass: 'I' }

  it('says the category, the rule with who signed, and the payer as D3 v174 writes them', () => {
    expect(
      nb(
        say(
          line(15, 'retained', 'ok', {
            category: 'elective_professional',
            decidedAt: '2026-11-06T10:00:00.000Z',
          }),
          LP,
        ).source,
      ),
    ).toBe(
      'Dossier de l’entité. Client professionnel sur option, justificatif accepté par la conformité le 06/11/2026.',
    )
    expect(
      nb(
        say(line(15, 'per_se', 'ok', { category: 'per_se_professional', status: 'insurer' }), LP)
          .source,
      ),
    ).toBe(
      'Dossier de l’entité. Client professionnel par nature : statut réglementaire confirmé (entreprise d’assurance).',
    )
    expect(
      nb(
        say(
          line(16, 'met', 'ok', {
            rule: 'two_of_n',
            needed: '2',
            done: '2',
            signed: 'Hugues Montclar|Aurélie Montclar',
          }),
          LP,
        ).source,
      ),
    ).toBe(
      'Signature conjointe, deux signataires. Ont signé : Hugues Montclar et Aurélie Montclar. Reste à signer : personne.',
    )
    const left = say(
      line(16, 'remaining', 'block', {
        rule: 'two_of_n',
        needed: '2',
        done: '1',
        signed: 'Hugues Montclar',
        left: 'Aurélie Montclar',
      }),
      LP,
    )
    expect(nb(left.source)).toBe(
      'Signature conjointe, deux signataires. 1 sur 2. Reste à signer : Aurélie Montclar.',
    )
    expect(left.block).toBe('Les signatures de l’entité ne sont pas toutes réunies.')
    // Without the rule (a role that does not read the file, #1287), the line's plain words.
    expect(nb(say(line(16, 'met', 'ok', { signed: 'A B' }), LP).source)).toBe(
      'Signatures du bulletin.',
    )
    expect(
      nb(say(line(17, 'declared', 'look', { payer: 'Corbélie Participations SAS' }), LP).source),
    ).toBe('Dossier de l’entité, ordre. Payeur déclaré : Corbélie Participations SAS.')
    // In English too, every code.
    for (const [n, code] of [
      [15, 'not_retained'],
      [15, 'no_evidence'],
      [15, 'retail'],
      [16, 'paper'],
      [17, 'no_origin'],
      [17, 'no_payer'],
    ] as const) {
      const text = say(
        line(n, code, 'block', {
          category: 'retail',
          decidedAt: '2026-11-06',
          payer: 'X',
          rule: 'one_of_n',
        }),
        LP,
        en,
      )
      expect([n, code, text.source.includes('{{')]).toEqual([n, code, false])
    }
  })

  it('lets the middle office tick a line of a signed LP order it may accept, not before', () => {
    const look = line(17, 'declared', 'look', { payer: 'X' })
    const lp = { status: 'signed', actions: ['confirm_commitment', 'reject'] }
    expect(canMarkSeen(lp, look)).toBe(true)
    expect(canMarkSeen({ ...lp, actions: ['reject'] }, look)).toBe(false)
    expect(canMarkSeen({ ...lp, status: 'awaiting_signature' }, look)).toBe(false)
  })
})

describe('lines 1 and 8 on a maximum and on a class without a distribution fee (#790, D3 v186)', () => {
  const max = {
    amount: '10000000',
    minimum: '1000000',
    maximum: '24999900',
    basis: 'cumulated',
    class: 'A',
  }
  it('names the maximum in line 1’s title, only when the class has one', () => {
    expect(checkTitle(line(1, 'met', 'ok', max), fr.say)).toBe(
      'Montant entre le minimum et le maximum de la part',
    )
    expect(checkTitle(line(1, 'met', 'ok', { amount: '1' }), fr.say)).toBe(
      'Montant au moins égal au minimum de la part',
    )
  })
  it('says the amount already subscribed, the total, and the most the order may be', () => {
    const text = say(line(1, 'above_maximum', 'block', { ...max, held: '18000000' }))
    expect(nb(text.source)).toBe(
      'Ordre : 100 000 €. Déjà souscrit dans le fonds : 180 000 €, soit 280 000 € au total. Part A : de 10 000 € à 249 999 € au total souscrit dans le fonds, hors droits d’entrée.',
    )
    expect(nb(text.block ?? '')).toBe(
      'Avec cet ordre, le total souscrit dans le fonds dépasse le maximum de la part A. Cette ligne ne se coche pas : l’ordre se corrige, au plus 69 999 €, ou une demande est ouverte.',
    )
    // The class the rules start at the maximum (VFO 3 C), when core found one.
    const next = say(
      line(1, 'above_maximum', 'block', {
        ...max,
        held: '18000000',
        nextClass: 'C',
        nextFrom: '25000000',
      }),
    )
    expect(nb(next.block ?? '')).toBe(
      'Avec cet ordre, le total souscrit dans le fonds dépasse le maximum de la part A. Cette ligne ne se coche pas : l’ordre se corrige, au plus 69 999 €, ou une demande est ouverte. À partir de 250 000 € au total, c’est la part C.',
    )
    const met = say(line(1, 'met', 'ok', { ...max, amount: '5000000', held: '18000000' }))
    expect(nb(met.source)).toBe(
      'Ordre : 50 000 €. Déjà souscrit dans le fonds : 180 000 €, soit 230 000 € au total. Part A : de 10 000 € à 249 999 € au total souscrit dans le fonds, hors droits d’entrée.',
    )
    expect(nb(say(line(1, 'met', 'ok', { ...max, held: '0' })).source)).toBe(
      'Ordre : 100 000 €. Part A : de 10 000 € à 249 999 € au total souscrit dans le fonds, hors droits d’entrée.',
    )
  })
  it('names an AIF holder: confirmed on its day, or declared and the line waits (states 3, 4)', () => {
    const e = {
      amount: '20000000',
      minimum: '50000000',
      basis: 'initial',
      class: 'E',
      holderName: 'FPCI Brisenac Sélection',
    }
    const met = say(line(1, 'waived', 'ok', { ...e, aifSince: '2026-11-10' }))
    expect(nb(met.source)).toBe(
      'Ordre : 200 000 €. Part E : 500 000 €, sans minimum pour un fonds d’investissement alternatif. Porteur : FPCI Brisenac Sélection, fonds d’investissement alternatif confirmé par la conformité le 10/11/2026.',
    )
    const held = say(line(1, 'below', 'block', { ...e, aifDeclared: 'true' }))
    expect(nb(held.source)).toBe(
      'Ordre : 200 000 €. Part E : 500 000 €, sans minimum pour un fonds d’investissement alternatif. Porteur : FPCI Brisenac Sélection, fonds d’investissement alternatif déclaré, pas encore confirmé.',
    )
    expect(nb(held.block ?? '')).toContain('dès que le statut est confirmé.')
    const declared = [line(1, 'below', 'block', { ...e, aifDeclared: 'true' })]
    expect(lineActions(declared, null, 'f', 'E', fr.say, 'file-1')[1]).toEqual({
      href: '/conformite/entites/file-1',
      label: 'Voir le dossier de l’entité',
    })
    // BO-42 is served to compliance only: no link for whom it is not.
    expect(lineActions(declared, null, 'f', 'E', fr.say, null)[1]).toBeNull()
  })
  it('says line 8 on a class subscribed without a distribution fee, blocked or met', () => {
    const fee = { entryFeeBp: '200', class: 'E', noDistributionFee: 'true' }
    const blocked = say(line(8, 'no_distribution_fee', 'block', fee))
    expect(nb(blocked.source)).toBe(
      'Ordre : 2 %, canal conseillé. Part E : sans frais de commercialisation.',
    )
    expect(nb(blocked.block ?? '').startsWith('La part E se souscrit sans distributeur')).toBe(true)
    expect(nb(say(line(8, 'within', 'ok', { ...fee, entryFeeBp: '0' })).source)).toBe(
      'Ordre : 0 %, canal conseillé. Part E : sans frais de commercialisation.',
    )
  })
  it('says every new sentence in English too, with no value left unfilled', () => {
    for (const l of [
      line(1, 'above_maximum', 'block', { ...max, held: '18000000' }),
      line(1, 'above_maximum', 'block', { amount: '1', maximum: '2', class: 'A' }),
      line(1, 'waived', 'ok', { amount: '1', minimum: '2', class: 'E' }),
      line(8, 'no_distribution_fee', 'block', {
        entryFeeBp: '200',
        class: 'E',
        noDistributionFee: 'true',
      }),
    ]) {
      const t = say(l, ADVISED, en)
      expect([l.code, `${t.source} ${t.block ?? ''}`.includes('{{'), t.block === 'x']).toEqual([
        l.code,
        false,
        false,
      ])
    }
  })
})
