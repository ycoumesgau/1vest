import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Sheet, SheetClass } from '../../../../lib/funds'

// BO-61 and BO-62's writes (#572): what they ask `core`, only what changed, and where they come
// back. `core`, the fund read and Next's redirect and cache are stood in for.
const core = vi.hoisted(() => ({ write: vi.fn() }))
vi.mock('../../../../lib/core', () => core)
const reads = vi.hoisted(() => ({ fundSheet: vi.fn() }))
vi.mock('../../../../lib/funds', async (original) => ({
  ...(await original<typeof import('../../../../lib/funds')>()),
  fundSheet: reads.fundSheet,
}))
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }))
vi.mock('next/cache', () => cache)
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
const portal = vi.hoisted(() => ({
  PATHS: { signIn: '/connexion' },
  locale: vi.fn(async () => 'fr' as 'fr' | 'en'),
}))
vi.mock('@1vest/portal/server', () => portal)

const {
  addClassAction,
  addNavAction,
  fileFundDocument,
  prepareFundDocument,
  readKidAction,
  publishClassAction,
  saveClassAction,
  saveRedemptionsAction,
  saveVideoAction,
} = await import('./actions')

const FUND = '9d675f72-3fec-49c4-a04c-f4195305cee5'
const CLASS = '4b2e8c1a-63d0-4f7a-9e15-2c8a7d3b6f04'
const PAGE = `/fonds/${FUND}`

const cls: SheetClass = {
  id: CLASS,
  code: 'A',
  isin: 'FR1V63091634',
  currency: 'EUR',
  minimumAmount: 2_000_000,
  entryFeeCapBp: 400,
  entryFeeDirectBp: 400,
  subscriberKinds: ['natural_person', 'legal_person'],
  professionalOnly: false,
  minimumBasis: 'initial',
  minimumUnits: null,
  holdingRoutes: ['pure_registered', 'securities_account', 'pea_pme'],
  retrocessionKind: 'standard',
  eligibilitySource: '6.3',
  eligibilityDocumentId: null,
  eligibilityNotes: null,
  nominal: null,
  unitDecimals: 3,
  redemptionRounding: null,
  channels: ['advised', 'direct'],
  paymentMethods: ['direct_debit', 'transfer'],
  deliveryDays: 10,
  status: 'published',
  nav: null,
  fees: [],
  navHistory: [],
}
const sheet = {
  id: FUND,
  fundType: 'evergreen',
  isEltif: false,
  investorAccess: 'retail',
  lockUpYears: null,
  withdrawalPeriodDays: null,
  dealingCalendar: {
    subscriptionEnd: null,
    rule: { weekday: 4, time: '12:00', timeZone: 'Europe/Paris' },
  },
  shareClasses: [cls],
  documents: [],
} as unknown as Sheet

/** The form as BO-61 posts it, untouched. */
const untouched: [string, string][] = [
  ['fund', FUND],
  ['class', CLASS],
  ['code', 'A'],
  ['calendarWas', 'Chaque jeudi à 12 h, heure de Paris'],
  ['taxWas', 'proposed'],
  ['minimum', '20 000,00'],
  ['feeCap', '4,00'],
  ['feeDirect', '4,00'],
  ['kind', 'natural_person'],
  ['kind', 'legal_person'],
  ['minimumIn', 'amount'],
  ['minimumBasis', 'initial'],
  ['retrocession', 'standard'],
  ['route', 'pure_registered'],
  ['route', 'securities_account'],
  ['route', 'pea_pme'],
  ['sourceDocument', ''],
  ['sourceArticle', '6.3'],
  ['decimals', '3'],
  ['channel', 'advised'],
  ['channel', 'direct'],
  ['fundType', 'evergreen'],
  ['isEltif', 'false'],
  ['lockUp', ''],
  ['calendar', 'Chaque jeudi à 12 h, heure de Paris'],
  ['delivery', '10'],
  ['withdrawal', ''],
  ['tax', 'proposed'],
  ['payment', 'direct_debit'],
  ['payment', 'transfer'],
]

const form = (over: Record<string, string | string[]> = {}, base = untouched) => {
  const data = new FormData()
  for (const [k, v] of base) if (!(k in over)) data.append(k, v)
  for (const [k, v] of Object.entries(over))
    for (const one of Array.isArray(v) ? v : [v]) data.append(k, one)
  return data
}

const outcome = async (action: (f: FormData) => Promise<unknown>, data: FormData) => {
  try {
    await action(data)
  } catch (error) {
    return String((error as Error).message).replace(/^redirect /, '')
  }
  throw new Error('no redirect')
}

beforeEach(() => {
  core.write.mockReset()
  core.write.mockResolvedValue({ status: 200, body: {} })
  cache.revalidatePath.mockReset()
  reads.fundSheet.mockReset()
  reads.fundSheet.mockResolvedValue(sheet)
  portal.locale.mockResolvedValue('fr')
})

describe('saveClassAction', () => {
  it('sends nothing when nothing changed, and says it saved', async () => {
    expect(await outcome(saveClassAction, form())).toBe(`${PAGE}?part=A&fait=fund.saved`)
    expect(core.write).not.toHaveBeenCalled()
    expect(cache.revalidatePath).toHaveBeenCalledWith(PAGE)
  })

  it('sends nothing for « Aucune » and « Aucun », as the page shows a fund without them', async () => {
    await outcome(saveClassAction, form({ lockUp: 'Aucune', withdrawal: 'Aucun' }))
    expect(core.write).not.toHaveBeenCalled()
  })

  it("sends the class's changed fields to the class, and only them", async () => {
    await outcome(
      saveClassAction,
      form({ minimum: '25 000', feeDirect: '3,5', channel: 'advised', decimals: '0' }),
    )
    expect(core.write).toHaveBeenCalledTimes(1)
    expect(core.write).toHaveBeenCalledWith(
      `share-classes/${CLASS}`,
      { minimumAmount: 2_500_000, entryFeeDirectBp: 350, channels: ['advised'], unitDecimals: 0 },
      'PATCH',
    )
  })

  it('sends the subscribers checked as the kinds the class is open to (#615, #616)', async () => {
    await outcome(saveClassAction, form({ kind: ['natural_person'] }))
    expect(core.write).toHaveBeenCalledWith(
      `share-classes/${CLASS}`,
      { subscriberKinds: ['natural_person'] },
      'PATCH',
    )
  })

  it('sends « Qui peut souscrire » as changed, field by field (D3 v163)', async () => {
    const DOCUMENT = '0b7f3c2e-9a41-4d6e-8f15-3c2a7e9d4b10'
    await outcome(
      saveClassAction,
      form({
        kind: ['insurer', 'natural_person', 'retail'],
        professional: '1',
        minimumBasis: 'cumulated',
        retrocession: 'none',
        route: ['unit_linked', 'nowhere'],
        sourceDocument: DOCUMENT,
        sourceArticle: '6.3, alinéa 2',
      }),
    )
    expect(core.write).toHaveBeenCalledWith(
      `share-classes/${CLASS}`,
      {
        // In the order the form lists them, and only the ones `core` knows.
        subscriberKinds: ['natural_person', 'insurer'],
        professionalOnly: true,
        minimumBasis: 'cumulated',
        retrocessionKind: 'none',
        holdingRoutes: ['unit_linked'],
        eligibilityDocumentId: DOCUMENT,
        eligibilitySource: '6.3, alinéa 2',
      },
      'PATCH',
    )
  })

  it('keeps a source the list no longer offers, unless another is chosen', async () => {
    const GONE = '5c1e7a90-2b3d-4f68-9e04-7a1b2c3d4e5f'
    const REGULATION = '0b7f3c2e-9a41-4d6e-8f15-3c2a7e9d4b10'
    const was = { ...cls, eligibilityDocumentId: GONE }
    reads.fundSheet.mockResolvedValue({
      ...sheet,
      shareClasses: [was],
      documents: [{ id: REGULATION, category: 'regulation' }],
    } as unknown as Sheet)
    await outcome(saveClassAction, form())
    expect(core.write).not.toHaveBeenCalled()
    await outcome(saveClassAction, form({ sourceDocument: REGULATION }))
    expect(core.write).toHaveBeenCalledWith(
      `share-classes/${CLASS}`,
      { eligibilityDocumentId: REGULATION },
      'PATCH',
    )
    // Offered, « aucun » chosen clears it.
    reads.fundSheet.mockResolvedValue({
      ...sheet,
      shareClasses: [{ ...cls, eligibilityDocumentId: REGULATION }],
      documents: [{ id: REGULATION, category: 'regulation' }],
    } as unknown as Sheet)
    core.write.mockClear()
    await outcome(saveClassAction, form())
    expect(core.write).toHaveBeenCalledWith(
      `share-classes/${CLASS}`,
      { eligibilityDocumentId: null },
      'PATCH',
    )
  })

  it('refuses a number of units the class cannot hold, and sends nothing', async () => {
    const back = await outcome(
      saveClassAction,
      form({ minimumIn: 'units', minimum: '2 147 483 648' }),
    )
    expect(back).toContain('minimumUnits')
    expect(core.write).not.toHaveBeenCalled()
  })

  it('sends a minimum in units, the amount emptied, and back', async () => {
    await outcome(saveClassAction, form({ minimumIn: 'units', minimum: '10 parts' }))
    expect(core.write).toHaveBeenCalledWith(
      `share-classes/${CLASS}`,
      { minimumAmount: null, minimumUnits: 10 },
      'PATCH',
    )
  })

  it('refuses « Qui peut souscrire » without a subscriber, with units it cannot count, or a long article', async () => {
    const BACK = `${PAGE}?part=A&erreur=invalid`
    expect(await outcome(saveClassAction, form({ kind: [] }))).toBe(
      `${BACK}.subscriberKinds.required`,
    )
    expect(await outcome(saveClassAction, form({ kind: ['retail'] }))).toBe(
      `${BACK}.subscriberKinds.required`,
    )
    for (const units of ['0', '1,5', 'dix'])
      expect(await outcome(saveClassAction, form({ minimumIn: 'units', minimum: units }))).toBe(
        `${BACK}.minimumUnits.invalid`,
      )
    expect(await outcome(saveClassAction, form({ sourceArticle: 'x'.repeat(201) }))).toBe(
      `${BACK}.eligibilitySource.invalid`,
    )
    expect(core.write).not.toHaveBeenCalled()
  })

  it('sends an emptied rate as none, and « Autre nombre de décimales » as nothing', async () => {
    await outcome(saveClassAction, form({ feeDirect: '', decimals: 'other' }))
    expect(core.write).toHaveBeenCalledWith(
      `share-classes/${CLASS}`,
      { entryFeeDirectBp: null },
      'PATCH',
    )
  })

  it("sends the fund's changed terms to the fund, the calendar's other keys kept", async () => {
    await outcome(
      saveClassAction,
      form({
        fundType: 'closed_ended',
        isEltif: 'true',
        lockUp: '5 ans',
        withdrawal: '14 jours',
        tax: 'not_proposed',
        calendar: 'Chaque mercredi à 17 h',
      }),
    )
    expect(core.write).toHaveBeenCalledTimes(1)
    expect(core.write).toHaveBeenCalledWith(
      `funds/${FUND}`,
      {
        fundType: 'closed_ended',
        isEltif: true,
        lockUpYears: 5,
        withdrawalPeriodDays: 14,
        taxOption: 'not_proposed',
        dealingCalendar: {
          subscriptionEnd: null,
          rule: { weekday: 3, time: '17:00', timeZone: 'Europe/Paris' },
        },
      },
      'PATCH',
    )
  })

  it('sends no calendar when the sentence is rewritten to the same rule', async () => {
    await outcome(saveClassAction, form({ calendar: 'Every Thursday at 12:00' }))
    expect(core.write).not.toHaveBeenCalled()
  })

  it("keeps the stored rule's time zone when its sentence is rewritten", async () => {
    reads.fundSheet.mockResolvedValue({
      ...sheet,
      dealingCalendar: { rule: { weekday: 4, time: '12:00', timeZone: 'America/New_York' } },
    })
    await outcome(saveClassAction, form({ calendar: 'Chaque mercredi à 17 h' }))
    expect(core.write).toHaveBeenCalledWith(
      `funds/${FUND}`,
      {
        dealingCalendar: {
          rule: { weekday: 3, time: '17:00', timeZone: 'America/New_York' },
        },
      },
      'PATCH',
    )
  })

  it('refuses a rate or an amount with more decimals than its field holds, never rounds it', async () => {
    expect(await outcome(saveClassAction, form({ feeDirect: '0,125' }))).toBe(
      `${PAGE}?part=A&erreur=invalid.entryFeeDirectBp.invalid`,
    )
    expect(await outcome(saveClassAction, form({ minimum: '20 000,005' }))).toBe(
      `${PAGE}?part=A&erreur=invalid.minimumAmount.invalid`,
    )
    expect(core.write).not.toHaveBeenCalled()
  })

  it('removes the rule of an emptied calendar', async () => {
    await outcome(saveClassAction, form({ calendar: '' }))
    expect(core.write).toHaveBeenCalledWith(
      `funds/${FUND}`,
      { dealingCalendar: { subscriptionEnd: null } },
      'PATCH',
    )
  })

  it('refuses a calendar with no weekday or time, under the code core gives', async () => {
    expect(await outcome(saveClassAction, form({ calendar: 'Le jeudi' }))).toBe(
      `${PAGE}?part=A&erreur=invalid.dealingCalendar.invalid`,
    )
    expect(core.write).not.toHaveBeenCalled()
  })

  it('refuses an amount or a rate it cannot read, and a rate above 100 %', async () => {
    expect(await outcome(saveClassAction, form({ minimum: 'vingt mille' }))).toBe(
      `${PAGE}?part=A&erreur=invalid.minimumAmount.invalid`,
    )
    expect(await outcome(saveClassAction, form({ feeCap: '120' }))).toBe(
      `${PAGE}?part=A&erreur=invalid.entryFeeCapBp.invalid`,
    )
    expect(core.write).not.toHaveBeenCalled()
  })

  it("stops at the class's refusal, before the fund's terms", async () => {
    core.write.mockResolvedValueOnce({
      status: 400,
      body: { error: 'invalid', fields: { entryFeeDirectBp: 'above_cap' } },
    })
    expect(await outcome(saveClassAction, form({ feeDirect: '5', fundType: 'closed_ended' }))).toBe(
      `${PAGE}?part=A&erreur=invalid.entryFeeDirectBp.above_cap`,
    )
    expect(core.write).toHaveBeenCalledTimes(1)
  })

  it('says the read failed, and sends nothing, when core cannot answer', async () => {
    reads.fundSheet.mockResolvedValue('unavailable')
    expect(await outcome(saveClassAction, form({ feeDirect: '3' }))).toBe(
      `${PAGE}?part=A&erreur=failed`,
    )
    expect(core.write).not.toHaveBeenCalled()
  })

  it("compares with the page as read, so a colleague's change since is not undone", async () => {
    const { asRead } = await import('../../../../lib/funds')
    // The page showed 20 000 €; a colleague has saved 25 000 € since; this user changes a fee.
    const read = JSON.stringify(asRead(sheet, cls))
    reads.fundSheet.mockResolvedValue({
      ...sheet,
      lockUpYears: 3,
      shareClasses: [{ ...cls, minimumAmount: 2_500_000 }],
    })
    await outcome(saveClassAction, form({ was: read, feeDirect: '3,00' }))
    expect(core.write).toHaveBeenCalledTimes(1)
    expect(core.write).toHaveBeenCalledWith(
      `share-classes/${CLASS}`,
      { entryFeeDirectBp: 300 },
      'PATCH',
    )
  })

  it("reads an amount in the caller's language: « 25,000 » is 25 000 € in English", async () => {
    portal.locale.mockResolvedValue('en')
    await outcome(saveClassAction, form({ minimum: '25,000', feeCap: '4.00', feeDirect: '4.00' }))
    expect(core.write).toHaveBeenCalledWith(
      `share-classes/${CLASS}`,
      { minimumAmount: 2_500_000 },
      'PATCH',
    )
  })

  it('refuses a period in another unit than its own, before core', async () => {
    expect(await outcome(saveClassAction, form({ lockUp: '18 mois' }))).toBe(
      `${PAGE}?part=A&erreur=invalid.lockUpYears.invalid`,
    )
    expect(await outcome(saveClassAction, form({ withdrawal: '2 semaines' }))).toBe(
      `${PAGE}?part=A&erreur=invalid.withdrawalPeriodDays.invalid`,
    )
    expect(await outcome(saveClassAction, form({ delivery: '1,5' }))).toBe(
      `${PAGE}?part=A&erreur=invalid.deliveryDays.invalid`,
    )
    expect(core.write).not.toHaveBeenCalled()
  })

  it("keeps the class's change and says the fund's refusal, when only the terms are refused", async () => {
    core.write.mockResolvedValueOnce({ status: 200, body: {} }).mockResolvedValueOnce({
      status: 400,
      body: { error: 'invalid', fields: { lockUpYears: 'invalid' } },
    })
    expect(await outcome(saveClassAction, form({ feeDirect: '3', lockUp: '5 ans' }))).toBe(
      `${PAGE}?part=A&erreur=invalid.lockUpYears.invalid`,
    )
    expect(core.write.mock.calls.map((c) => c[0])).toEqual([
      `share-classes/${CLASS}`,
      `funds/${FUND}`,
    ])
  })

  it('sends an expired session to sign in', async () => {
    core.write.mockResolvedValue({ status: 401, body: { error: 'unauthenticated' } })
    expect(await outcome(saveClassAction, form({ feeDirect: '3' }))).toBe('/connexion')
  })

  it('answers « not found » for a class the fund does not have', async () => {
    expect(await outcome(saveClassAction, form({ class: 'autre' }))).toBe(
      `${PAGE}?part=A&erreur=notfound`,
    )
  })
})

/** The KID dropped first, which every class added takes (#584). */
const KID = '6a1f2c3d-4b5e-4f60-8a7b-9c0d1e2f3a4b'

describe('addClassAction', () => {
  const adding: [string, string][] = [
    ['fund', FUND],
    ['code', 'Part f'],
    ['isin', 'fr1v63091634'],
    ['currency', 'EUR'],
    ['nominal', '100'],
    ['minimum', ''],
    ['feeCap', '4'],
    ['kind', 'natural_person'],
    ['minimumIn', 'amount'],
    ['sourceArticle', ''],
    ['decimals', '0'],
    ['channel', 'advised'],
    ['kidDocumentId', KID],
  ]

  it('creates a draft class and opens it', async () => {
    core.write.mockResolvedValue({ status: 201, body: {} })
    expect(await outcome(addClassAction, form({}, adding))).toBe(
      `${PAGE}?part=F&fait=fund.classAdded`,
    )
    expect(core.write).toHaveBeenCalledWith(
      `funds/${FUND}/share-classes`,
      {
        code: 'F',
        currency: 'EUR',
        channels: ['advised'],
        isin: 'FR1V63091634',
        nominal: 10_000,
        entryFeeCapBp: 400,
        subscriberKinds: ['natural_person'],
        unitDecimals: 0,
        kidDocumentId: KID,
      },
      'POST',
    )
  })

  it("keeps the panel open on core's refusal", async () => {
    core.write.mockResolvedValue({
      status: 409,
      body: { error: 'wrong_status', status: 'code_taken' },
    })
    expect(await outcome(addClassAction, form({}, adding))).toBe(
      `${PAGE}?ajouter=1&erreur=conflict.wrong_status.code_taken`,
    )
  })
})

describe('addClassAction, refusals', () => {
  it('refuses an ISIN whose check digit does not hold, before core', async () => {
    expect(
      await outcome(
        addClassAction,
        form({ isin: 'FR0013301547' }, [
          ['fund', FUND],
          ['code', 'F'],
        ]),
      ),
    ).toBe(`${PAGE}?ajouter=1&erreur=invalid.isin.invalid`)
    expect(core.write).not.toHaveBeenCalled()
  })

  it('refuses a nominal, a minimum or a cap it cannot read, before core', async () => {
    const base: [string, string][] = [
      ['fund', FUND],
      ['code', 'F'],
      ['kind', 'natural_person'],
    ]
    for (const [field, key] of [
      ['nominal', 'nominal'],
      ['minimum', 'minimumAmount'],
      ['feeCap', 'entryFeeCapBp'],
    ] as const) {
      expect(await outcome(addClassAction, form({ [field]: 'cent' }, base))).toBe(
        `${PAGE}?ajouter=1&erreur=invalid.${key}.invalid`,
      )
    }
    expect(core.write).not.toHaveBeenCalled()
  })

  it('drops a subscriber it does not know, never a key of Object, and needs one it knows', async () => {
    const base: [string, string][] = [
      ['fund', FUND],
      ['code', 'F'],
    ]
    await outcome(
      addClassAction,
      form({ kind: ['__proto__', 'insurer'], kidDocumentId: KID }, base),
    )
    expect(core.write.mock.calls[0]?.[1]).toMatchObject({ subscriberKinds: ['insurer'] })
    core.write.mockClear()
    expect(
      await outcome(addClassAction, form({ kind: '__proto__', kidDocumentId: KID }, base)),
    ).toBe(`${PAGE}?ajouter=1&erreur=invalid.subscriberKinds.required`)
    expect(core.write).not.toHaveBeenCalled()
  })
})

describe('saveRedemptionsAction', () => {
  const terms = (over: Record<string, string>) =>
    form(over, [
      ['fund', FUND],
      ['frequencyWas', ''],
      ['capWas', ''],
      ['fromWas', ''],
      ['frequency', ''],
      ['cap', ''],
      ['from', ''],
    ])
  const BACK = `${PAGE}/rachats`

  it('sends nothing when nothing changed', async () => {
    expect(await outcome(saveRedemptionsAction, terms({}))).toBe(`${BACK}?fait=fund.redemptions`)
    expect(core.write).not.toHaveBeenCalled()
  })

  it('sends the changed terms only, the cap in basis points and the day as ISO', async () => {
    await outcome(
      saveRedemptionsAction,
      terms({ frequency: 'quarterly', cap: '5,00', from: '01/01/2027' }),
    )
    expect(core.write).toHaveBeenCalledWith(
      `funds/${FUND}`,
      { redemptionFrequency: 'quarterly', redemptionCapBp: 500, redemptionsFrom: '2027-01-01' },
      'PATCH',
    )
    core.write.mockClear()
    await outcome(
      saveRedemptionsAction,
      terms({ frequencyWas: 'quarterly', frequency: 'quarterly', capWas: '500', cap: '' }),
    )
    expect(core.write).toHaveBeenCalledWith(`funds/${FUND}`, { redemptionCapBp: null }, 'PATCH')
  })

  it('refuses a frequency, a cap or a day it cannot read, before core', async () => {
    expect(await outcome(saveRedemptionsAction, terms({ frequency: 'daily' }))).toBe(
      `${BACK}?erreur=invalid.redemptionFrequency.invalid`,
    )
    expect(await outcome(saveRedemptionsAction, terms({ cap: '0' }))).toBe(
      `${BACK}?erreur=invalid.redemptionCapBp.invalid`,
    )
    expect(await outcome(saveRedemptionsAction, terms({ from: '31/02/2027' }))).toBe(
      `${BACK}?erreur=invalid.redemptionsFrom.invalid`,
    )
    expect(core.write).not.toHaveBeenCalled()
  })
})

describe('saveRedemptionsAction, the terms as sentences (#585)', () => {
  const terms = (over: Record<string, string>) =>
    form(over, [
      ['fund', FUND],
      ['frequencyWas', 'monthly'],
      ['frequency', 'monthly'],
      ['capWas', '500'],
      ['cap', '5,00'],
      ['fromWas', ''],
      ['from', 'Aucun blocage'],
      ['cutOffWas', 'Dernier jour ouvré du mois, 17 h, heure de Paris'],
      ['cutOff', 'Dernier jour ouvré du mois, 17 h, heure de Paris'],
      ['noticeWas', 'Demandes reçues le mois précédent'],
      ['notice', 'Demandes reçues le mois précédent'],
      ['executionWas', 'À la valeur liquidative qui suit la centralisation'],
      ['execution', 'À la valeur liquidative qui suit la centralisation'],
      ['paymentWas', '1'],
      ['payment', '1'],
    ])
  const BACK = `${PAGE}/rachats`

  it('sends nothing for the page as read, « Aucun blocage » included', async () => {
    expect(await outcome(saveRedemptionsAction, terms({}))).toBe(`${BACK}?fait=fund.redemptions`)
    expect(core.write).not.toHaveBeenCalled()
  })

  it('reads each sentence changed, keeping the time zone the fund held', async () => {
    reads.fundSheet.mockResolvedValue({
      ...sheet,
      liquidity: {
        ...sheet.liquidity,
        cutOff: { day: 'last_business_day', time: '17:00', timeZone: 'Europe/Luxembourg' },
      },
    })
    await outcome(
      saveRedemptionsAction,
      terms({ cutOff: 'Dernier jour ouvré du mois, 12 h 30', notice: '', payment: '2 mois' }),
    )
    expect(core.write).toHaveBeenCalledWith(
      `funds/${FUND}`,
      {
        redemptionCutOff: {
          day: 'last_business_day',
          time: '12:30',
          timeZone: 'Europe/Luxembourg',
        },
        redemptionNotice: null,
        redemptionPaymentMonths: 2,
      },
      'PATCH',
    )
  })

  it('takes the sentences in English too', async () => {
    await outcome(
      saveRedemptionsAction,
      terms({
        noticeWas: '',
        notice: 'Requests received in the previous quarter',
        executionWas: '',
        execution: 'At the net asset value that follows the centralisation',
      }),
    )
    expect(core.write).toHaveBeenCalledWith(
      `funds/${FUND}`,
      { redemptionNotice: 'previous_period', redemptionExecution: 'next_nav' },
      'PATCH',
    )
  })

  it('refuses a sentence or a delay it cannot read, before core', async () => {
    for (const [field, typed, key] of [
      ['cutOff', 'Chaque jeudi à 12 h', 'redemptionCutOff'],
      ['cutOff', 'Dernier jour ouvré du mois, 5 pm', 'redemptionCutOff'],
      ['notice', 'Une semaine avant', 'redemptionNotice'],
      ['execution', 'À la clôture', 'redemptionExecution'],
      ['payment', '0', 'redemptionPaymentMonths'],
      ['payment', '13', 'redemptionPaymentMonths'],
      ['payment', '1 an', 'redemptionPaymentMonths'],
    ] as const) {
      expect(await outcome(saveRedemptionsAction, terms({ [field]: typed }))).toBe(
        `${BACK}?erreur=invalid.${key}.invalid`,
      )
    }
    expect(core.write).not.toHaveBeenCalled()
  })
})

describe('saveVideoAction, the poster (#585)', () => {
  const POSTER = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b'
  const video = (over: Record<string, string>) =>
    form(over, [
      ['fund', FUND],
      ['videoUrl', 'https://vimeo.com/123'],
      ['videoTitle', ''],
      ['posterWas', ''],
      ['poster', ''],
    ])

  it('sends the poster filed with the video, and only when it changed', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    await outcome(saveVideoAction, video({ poster: POSTER }))
    expect(core.write).toHaveBeenLastCalledWith(
      `funds/${FUND}`,
      { videoUrl: 'https://vimeo.com/123', videoTitle: null, videoPosterDocumentId: POSTER },
      'PATCH',
    )
    await outcome(saveVideoAction, video({ posterWas: POSTER, poster: POSTER }))
    expect(core.write).toHaveBeenLastCalledWith(
      `funds/${FUND}`,
      { videoUrl: 'https://vimeo.com/123', videoTitle: null },
      'PATCH',
    )
  })
})

describe('publishClassAction and saveVideoAction', () => {
  it('publishes the class', async () => {
    expect(await outcome(publishClassAction, form())).toBe(`${PAGE}?part=A&fait=fund.published`)
    expect(core.write).toHaveBeenCalledWith(`share-classes/${CLASS}/actions/publish`, {}, 'POST')
  })

  it('saves the address and the title, and removes the video', async () => {
    const video = (over: Record<string, string>) =>
      form(over, [
        ['fund', FUND],
        ['videoUrl', 'https://vimeo.com/123'],
        ['videoTitle', ''],
      ])
    expect(await outcome(saveVideoAction, video({}))).toBe(`${PAGE}/rachats?fait=fund.video`)
    expect(core.write).toHaveBeenLastCalledWith(
      `funds/${FUND}`,
      { videoUrl: 'https://vimeo.com/123', videoTitle: null },
      'PATCH',
    )
    expect(await outcome(saveVideoAction, video({ remove: '1' }))).toBe(
      `${PAGE}/rachats?fait=fund.videoRemoved`,
    )
    expect(core.write).toHaveBeenLastCalledWith(`funds/${FUND}`, { videoUrl: null }, 'PATCH')
  })
})

describe('addNavAction', () => {
  const nav = (over: Record<string, string>) =>
    form(over, [
      ['fund', FUND],
      ['code', 'A'],
      ['shareClassId', CLASS],
      ['date', '13/11/2026'],
      ['value', '158,51'],
      ['source', 'Publication du fonds'],
    ])
  const LIST = `${PAGE}/valeurs-liquidatives?part=A`

  it('sends the value as an exact decimal, its day as ISO', async () => {
    core.write.mockResolvedValue({ status: 201, body: {} })
    expect(await outcome(addNavAction, nav({}))).toBe(`${LIST}&fait=nav.added`)
    expect(core.write).toHaveBeenCalledWith('navs', {
      shareClassId: CLASS,
      date: '2026-11-13',
      value: '158.51',
      sourceText: 'Publication du fonds',
    })
  })

  it('sends the document joined as its source, the text then free', async () => {
    const DOC = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f'
    core.write.mockResolvedValue({ status: 201, body: {} })
    await outcome(addNavAction, nav({ source: '', sourceDocumentId: DOC }))
    expect(core.write).toHaveBeenCalledWith('navs', {
      shareClassId: CLASS,
      date: '2026-11-13',
      value: '158.51',
      sourceText: '',
      sourceDocumentId: DOC,
    })
  })

  it('comes back to the class the value was entered for', async () => {
    reads.fundSheet.mockResolvedValue({
      ...sheet,
      shareClasses: [cls, { ...cls, id: 'other-class', code: 'B' }],
    })
    core.write.mockResolvedValue({ status: 201, body: {} })
    expect(await outcome(addNavAction, nav({ shareClassId: 'other-class' }))).toBe(
      `${PAGE}/valeurs-liquidatives?part=B&fait=nav.added`,
    )
  })

  it('refuses a day, a value or a class it cannot read, before core', async () => {
    expect(await outcome(addNavAction, nav({ shareClassId: '' }))).toBe(
      `${LIST}&erreur=invalid.shareClassId.required`,
    )
    expect(await outcome(addNavAction, nav({ date: '31/02/2026' }))).toBe(
      `${LIST}&erreur=invalid.date.invalid`,
    )
    expect(await outcome(addNavAction, nav({ value: '158,5x' }))).toBe(
      `${LIST}&erreur=invalid.value.invalid`,
    )
    expect(core.write).not.toHaveBeenCalled()
  })

  it("says core's refusal of a second value at the same date", async () => {
    core.write.mockResolvedValue({
      status: 409,
      body: { error: 'wrong_status', status: 'nav_exists' },
    })
    expect(await outcome(addNavAction, nav({}))).toBe(
      `${LIST}&erreur=conflict.wrong_status.nav_exists`,
    )
  })
})

describe('the KID of « Ajouter une part » (#583, #584)', () => {
  const DOC = '0b7f3c2e-9a41-4d6e-8f15-3c2a7e9d4b10'

  it('sends the KID dropped first with the class', async () => {
    core.write.mockResolvedValue({ status: 201, body: {} })
    await outcome(
      addClassAction,
      form({ kidDocumentId: DOC }, [
        ['fund', FUND],
        ['code', 'F'],
        ['kind', 'natural_person'],
      ]),
    )
    expect(core.write.mock.calls[0]?.[1]).toMatchObject({ code: 'F', kidDocumentId: DOC })
  })

  it('sends the subscribers checked, and no « Institutionnel » at all (#615, #616)', async () => {
    core.write.mockResolvedValue({ status: 201, body: {} })
    // A field « institutional » posted, as the box of #584 did, is neither a kind nor a channel.
    await outcome(
      addClassAction,
      form({ kidDocumentId: DOC, institutional: '1' }, [
        ['fund', FUND],
        ['code', 'F'],
        ['kind', 'legal_person'],
        ['kind', 'insurer'],
        ['professional', '1'],
        ['minimumIn', 'units'],
        ['minimum', '1'],
        ['minimumBasis', 'initial'],
        ['route', 'pure_registered'],
        ['channel', 'advised'],
      ]),
    )
    const body = core.write.mock.calls[0]?.[1] as Record<string, unknown>
    expect(body).toMatchObject({
      subscriberKinds: ['legal_person', 'insurer'],
      professionalOnly: true,
      minimumUnits: 1,
      minimumBasis: 'initial',
      holdingRoutes: ['pure_registered'],
      channels: ['advised'],
    })
    for (const key of ['eligibility', 'institutional', 'minimumAmount', 'retrocessionKind'])
      expect(key in body).toBe(false)
  })

  it('adds no class without its KID, and says so', async () => {
    expect(
      await outcome(
        addClassAction,
        form({}, [
          ['fund', FUND],
          ['code', 'F'],
          ['kind', 'natural_person'],
        ]),
      ),
    ).toContain('erreur=invalid.kidDocumentId.required')
    expect(core.write).not.toHaveBeenCalled()
  })

  it("asks core for a fund's upload, and says the day's cap", async () => {
    core.write.mockResolvedValue({
      status: 201,
      body: { key: `funds/${FUND}/k`, url: 'https://u' },
    })
    expect(await prepareFundDocument(FUND, { mimeType: 'application/pdf', sizeBytes: 10 })).toEqual(
      { key: `funds/${FUND}/k`, url: 'https://u' },
    )
    expect(core.write).toHaveBeenCalledWith('documents/uploads', {
      fundId: FUND,
      mimeType: 'application/pdf',
      sizeBytes: 10,
    })
    core.write.mockResolvedValue({ status: 429, body: { error: 'daily_cap' } })
    expect(await prepareFundDocument(FUND, { mimeType: 'application/pdf', sizeBytes: 10 })).toEqual(
      { error: 'daily_cap' },
    )
  })

  it("files a fund's KID under its category, titled by the file's name", async () => {
    core.write.mockResolvedValue({ status: 201, body: { id: DOC, title: 'dic-f', pageCount: 3 } })
    expect(
      await fileFundDocument(
        FUND,
        { key: `funds/${FUND}/${DOC}`, mimeType: 'application/pdf', title: 'dic-f.pdf' },
        'kid',
      ),
    ).toEqual({ id: DOC, title: 'dic-f', pageCount: 3 })
    expect(core.write).toHaveBeenCalledWith('documents', {
      fundId: FUND,
      key: `funds/${FUND}/${DOC}`,
      mimeType: 'application/pdf',
      category: 'kid',
      title: 'dic-f',
    })
  })

  it('gives the fields read as the panel writes them, each with its page', async () => {
    core.write.mockResolvedValue({
      status: 200,
      body: {
        documentId: DOC,
        fields: {
          code: 'F',
          isin: 'FR1V63091634',
          currency: 'EUR',
          minimumAmount: 10_000_000,
          entryFeeCapBp: 300,
          // A KID's target market: legal persons and insurers, none a natural person (#615).
          subscriberKinds: ['legal_person', 'insurer'],
          professionalOnly: true,
        },
        pages: {
          code: 1,
          isin: 1,
          currency: 1,
          minimumAmount: 1,
          entryFeeCapBp: 2,
          subscriberKinds: 2,
          professionalOnly: 2,
        },
        pageCount: 3,
      },
    })
    expect(await readKidAction(FUND, DOC)).toEqual({
      values: {
        code: 'F',
        isin: 'FR1V63091634',
        currency: 'EUR',
        minimum: '100\u202f000,00',
        feeCap: '3,00',
        kinds: 'legal_person,insurer',
        professional: 'true',
      },
      pages: {
        code: 1,
        isin: 1,
        currency: 1,
        minimum: 1,
        feeCap: 2,
        kinds: 2,
        professional: 2,
      },
    })
    expect(core.write).toHaveBeenCalledWith(`funds/${FUND}/share-classes/kid-reading`, {
      documentId: DOC,
    })
  })

  it('proposes no ISIN whose check digit is wrong, nor a currency the panel does not offer', async () => {
    core.write.mockResolvedValue({
      status: 200,
      body: { fields: { code: 'F', isin: 'FR0013301547', currency: 'USD' }, pages: {} },
    })
    expect(await readKidAction(FUND, DOC)).toEqual({
      values: { code: 'F' },
      pages: { code: null },
    })
  })

  it('says a reading that read nothing, one that did not run, and the cap', async () => {
    core.write.mockResolvedValue({ status: 200, body: { fields: {}, pages: {} } })
    expect(await readKidAction(FUND, DOC)).toEqual({ error: 'empty' })
    core.write.mockResolvedValue({ status: 503, body: { error: 'reading_unavailable' } })
    expect(await readKidAction(FUND, DOC)).toEqual({ error: 'unavailable' })
    core.write.mockResolvedValue({ status: 429, body: { error: 'daily_cap' } })
    expect(await readKidAction(FUND, DOC)).toEqual({ error: 'daily_cap' })
  })

  it('asks nothing of core for an id that is none', async () => {
    expect(await readKidAction(FUND, 'x')).toEqual({ error: 'unavailable' })
    expect(core.write).not.toHaveBeenCalled()
  })
})
