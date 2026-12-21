import { describe, expect, it } from 'vitest'
import {
  type AgreementProposal,
  afterReading,
  bpOf,
  centsOf,
  changeSaid,
  changesOf,
  dayBefore,
  entryText,
  fieldOf,
  filledOf,
  filledTitle,
  keyOf,
  ofFund,
  rateProblem,
  refusalText,
  retroCheck,
  retroText,
  termsEntry,
  typedRates,
  type VersionClass,
  wherePhrase,
} from './agreement-version'
import { formatsOf } from './formats'

const fr = { ...formatsOf('fr'), me: null }
const nb = (s: string) => s.replace(/[  ]/g, ' ')

const VCE = 'c0000000-0000-4000-8000-000000000001'
const VFC = 'c0000000-0000-4000-8000-000000000002'
const QFC = 'c0000000-0000-4000-8000-000000000003'
const vce: VersionClass = {
  shareClassId: VCE,
  fund: { id: 'f1', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
  classCode: 'A',
  open: true,
  entryFeeCapBp: 400,
  entryFeeMaxBp: 400,
  retrocessionBp: 4500,
  takesRetro: true,
  rule: {
    feeBp: 180,
    base: 'nav_share',
    unit: 'pct_of_fee',
    maxBp: 5000,
    pureRegistered: false,
    source: 'VCE 3 rules of 20/10/2026, art. 22.1 and 22.4',
    article: '22.4',
  },
}
const eec: VersionClass = {
  ...vce,
  shareClassId: VFC,
  fund: { id: 'f2', name: '1vest Founders Club 3', shortName: 'VFC 3' },
  retrocessionBp: null,
  takesRetro: false,
  rule: null,
}
const qfc: VersionClass = {
  ...vce,
  shareClassId: QFC,
  fund: { id: 'f3', name: 'Qorval Founders Club', shortName: 'QFC' },
  open: false,
  entryFeeCapBp: null,
  entryFeeMaxBp: null,
  retrocessionBp: 3200,
  rule: { ...(vce.rule as NonNullable<VersionClass['rule']>), feeBp: 250, maxBp: 3600 },
}
const classes = [vce, eec, qfc]
const proposal = (over: Partial<AgreementProposal> = {}): AgreementProposal => ({
  version: 2,
  follows: { version: 1, startsOn: '2026-01-15', endsOn: '2029-01-14' },
  readingCap: 30,
  classes,
  signedOn: '2026-11-26',
  signedPage: 6,
  startsOn: '2027-01-01',
  startsArticle: '1',
  annexPage: 5,
  pageCount: 6,
  rates: [
    { shareClassId: VCE, entryFeeCapBp: 400, retrocessionBp: 4800 },
    { shareClassId: VFC, entryFeeCapBp: 400, retrocessionBp: null },
    { shareClassId: QFC, entryFeeCapBp: null, retrocessionBp: 3200 },
  ],
  terms: null,
  termsArticles: null,
  ...over,
})

describe('a rate as typed', () => {
  it('reads « 48 », « 4,00 », « 47.5 % » in basis points, and nothing else', () => {
    expect(bpOf('48')).toBe(4800)
    expect(bpOf('4,00')).toBe(400)
    expect(bpOf(' 47.5 % ')).toBe(4750)
    expect(bpOf('0,05')).toBe(5)
    for (const bad of ['', '4,005', 'quatre', '-1', '1 000', '48,', '4,8,0'])
      expect(bpOf(bad)).toBe(null)
  })

  it('is shown as the frame types it: « 4,00 » for an entry fee, « 48 » for a share of the fee', () => {
    expect(entryText(400, 'fr')).toBe('4,00')
    expect(entryText(400, 'en')).toBe('4.00')
    expect(retroText(4800, 'fr')).toBe('48')
    expect(retroText(4750, 'fr')).toBe('47,5')
  })

  it('opens on the version followed; a closed fund has no entry fee, a first agreement nothing', () => {
    expect(typedRates(classes, 'fr')).toEqual([
      { shareClassId: VCE, entry: '4,00', retro: '45' },
      { shareClassId: VFC, entry: '4,00', retro: '' },
      { shareClassId: QFC, entry: '', retro: '32' },
    ])
    const offered = { ...vce, entryFeeCapBp: null, retrocessionBp: null }
    expect(typedRates([offered], 'fr')).toEqual([{ shareClassId: VCE, entry: '', retro: '' }])
  })

  it('takes the reading, else the version followed, and never replaces a value typed by hand', () => {
    const now = typedRates(classes, 'fr')
    expect(afterReading(classes, now, new Set(), proposal(), 'fr')[0]).toEqual({
      shareClassId: VCE,
      entry: '4,00',
      retro: '48',
    })
    // A rate not read keeps the version followed's.
    const partly = proposal({
      rates: [{ shareClassId: VCE, entryFeeCapBp: null, retrocessionBp: null }],
    })
    expect(afterReading(classes, now, new Set(), partly, 'fr')[0]).toEqual({
      shareClassId: VCE,
      entry: '4,00',
      retro: '45',
    })
    const typed = [{ shareClassId: VCE, entry: '4,00', retro: '47' }, ...now.slice(1)]
    expect(afterReading(classes, typed, new Set([`${VCE}.retro`]), proposal(), 'fr')[0]).toEqual({
      shareClassId: VCE,
      entry: '4,00',
      retro: '47',
    })
  })

  it("is checked against its class's maximum", () => {
    expect(retroCheck(vce, '48')).toBe('below')
    expect(retroCheck(vce, '50')).toBe('at')
    expect(retroCheck(vce, '50,01')).toBe('above')
    expect(retroCheck(vce, 'x')).toBe(null)
    expect(retroCheck(eec, '10')).toBe(null)
  })

  it('says what to type, and refuses a rate above the maximum or the published cap (D3 v187)', () => {
    expect(nb(rateProblem(vce, 'retro', '4,8,0', fr) ?? '')).toBe(
      'Saisissez un nombre, par exemple 48 ou 47,5.',
    )
    expect(nb(rateProblem(vce, 'retro', '', fr) ?? '')).toBe(
      'Saisissez un nombre, par exemple 48 ou 47,5.',
    )
    expect(nb(rateProblem(vce, 'retro', '55', fr) ?? '')).toBe(
      'Au plus 50 %, le maximum du règlement du fonds. Un taux au-dessus ne s’enregistre pas.',
    )
    expect(rateProblem(vce, 'retro', '50', fr)).toBe(null)
    expect(nb(rateProblem(eec, 'entry', '4,50', fr) ?? '')).toBe(
      'Au plus 4 %, le plafond publié de la part.',
    )
    expect(rateProblem(eec, 'entry', '4,00', fr)).toBe(null)
    expect(nb(rateProblem({ ...eec, entryFeeMaxBp: 500 }, 'entry', '', fr) ?? '')).toBe(
      'Saisissez le plafond, par exemple 5,00. 0,00 si la convention n’en prévoit pas.',
    )
  })
})

describe('what the reading says', () => {
  it('counts the dates and rates it filled (« 2 dates et 7 taux remplis »)', () => {
    expect(filledOf(proposal())).toEqual({ dates: 2, terms: 0, parts: 0, rates: 4 })
    expect(filledOf(proposal({ signedOn: null }))).toMatchObject({ dates: 1, rates: 4 })
    expect(nb(filledTitle(proposal(), fr))).toBe('Lecture automatique : 2 dates et 4 taux remplis')
  })

  it('counts a first agreement’s terms and classes (D3 v187 `BO-51-premiere-convention`)', () => {
    const first = proposal({
      version: 1,
      follows: null,
      terms: {
        model: 'retrocession',
        modelArticle: '5',
        frequency: 'quarterly',
        frequencyArticle: '6',
        minimumAmount: 5000,
        minimumArticle: '6',
        invoicingMode: 'self_billing',
        invoicingArticle: '7',
      },
      termsArticles: { from: '5', to: '7' },
      signedPage: 7,
      annexPage: 7,
    })
    expect(nb(filledTitle(first, fr))).toBe(
      'Lecture automatique : 2 dates, 4 termes, 3 parts et 4 taux remplis',
    )
    expect(nb(wherePhrase(first, fr))).toBe(
      'Signature page 7, date d’effet à l’article 1, termes aux articles 5 à 7, parts et taux de l’annexe page 7.',
    )
  })

  it('says where each was read, leaving out what was not', () => {
    expect(nb(wherePhrase(proposal(), fr))).toBe(
      'Signature page 6, date d’effet à l’article 1, taux de l’annexe page 5.',
    )
    expect(nb(wherePhrase(proposal({ signedOn: null, annexPage: null }), fr))).toBe(
      'Date d’effet à l’article 1.',
    )
    expect(wherePhrase(proposal({ signedOn: null, startsOn: null, annexPage: null }), fr)).toBe('')
  })

  it('computes what changes against the version followed (D3 v176, D3 v187 state 9)', () => {
    const typed = afterReading(classes, typedRates(classes, 'fr'), new Set(), proposal(), 'fr')
    const changes = changesOf(classes, typed)
    expect(changes.map((c) => [c.c.shareClassId, c.field, c.from, c.to])).toEqual([
      [VCE, 'retro', 4500, 4800],
    ])
    expect(nb(changeSaid(changes, 1, fr).head)).toBe(
      'Un seul taux change : la rétrocession de 1vest Capital Europe 3 passe de 45 % à 48 %.',
    )
    expect(nb(changeSaid([], 2, fr).head)).toBe('Aucun taux ne change par rapport à la version 2.')
    const three = changesOf(classes, [
      { shareClassId: VCE, entry: '4,00', retro: '48' },
      { shareClassId: VFC, entry: '3,50', retro: '' },
      { shareClassId: QFC, entry: '', retro: '30' },
    ])
    const said = changeSaid(three, 2, fr)
    expect(nb(said.head)).toBe('3 taux changent :')
    expect(said.lines.map(nb)).toEqual([
      '1vest Capital Europe 3, rétrocession : de 45 % à 48 % ;',
      '1vest Founders Club 3, droits d’entrée : de 4,00 % à 3,50 % ;',
      'Qorval Founders Club, rétrocession : de 32 % à 30 %.',
    ])
  })
})

describe('the refusals of `core`, under their field (D3 v187, state 8)', () => {
  const draft = proposal()
  it('say the days with the version followed’s, the issued period’s, the agreement’s end', () => {
    const say = (name: string, code: string) => {
      const f = fieldOf(name)
      return f ? nb(refusalText(f, code, draft, fr)) : null
    }
    expect(say('startsOn', 'not_after_version')).toBe(
      'La version 1 est en vigueur depuis le 15/01/2026 : la version 2 prend effet après cette date.',
    )
    expect(say('startsOn', 'after_agreement_end')).toBe(
      'La convention prend fin le 14/01/2029 : une date d’effet après serait un renouvellement.',
    )
    expect(say('signedOn', 'in_future')).toBe(
      'La date de signature ne peut pas être après aujourd’hui.',
    )
    expect(say(`rates.${VCE}.retrocessionBp`, 'above_max')).toBe(
      'Au plus 50 %, le maximum du règlement du fonds. Un taux au-dessus ne s’enregistre pas.',
    )
    expect(say('terms.model', 'required')).toBe(
      'Choisissez le modèle de rémunération, lu sur la convention.',
    )
  })
})

describe('a first agreement’s terms', () => {
  it('asks for each choice, and takes a minimum in euros or none', () => {
    expect(termsEntry({ model: '', frequency: '', minimum: '', invoicing: '' })).toEqual({
      fields: ['model', 'frequency', 'invoicing'],
    })
    expect(
      termsEntry({
        model: 'retrocession',
        frequency: 'quarterly',
        minimum: '50,00',
        invoicing: 'self_billing',
      }),
    ).toEqual({
      terms: {
        model: 'retrocession',
        frequency: 'quarterly',
        minimumAmount: 5000,
        invoicingMode: 'self_billing',
      },
    })
    expect(centsOf('')).toBe(null)
    expect(Number.isNaN(centsOf('cinquante'))).toBe(true)
    expect(
      termsEntry({
        model: 'retrocession',
        frequency: 'quarterly',
        minimum: 'cinquante',
        invoicing: 'firm_invoice',
      }),
    ).toEqual({ fields: ['minimumAmount'] })
  })
})

describe('the rest', () => {
  it('elides « de » before a vowel in French only', () => {
    expect(ofFund('Avenir Europe', 'fr')).toBe('d’Avenir Europe')
    expect(ofFund('Climate Transition', 'fr')).toBe('de Climate Transition')
    expect(ofFund('Avenir Europe', 'en')).toBe('Avenir Europe')
  })

  it('gives the day before, across a year', () => {
    expect(dayBefore('2027-01-01')).toBe('2026-12-31')
    expect(dayBefore('2028-03-01')).toBe('2028-02-29')
  })

  it('names the field of a refusal of `core`', () => {
    expect(fieldOf('signedOn')).toEqual({ kind: 'signedOn' })
    expect(fieldOf('file')).toEqual({ kind: 'key' })
    expect(fieldOf(`rates.${VCE}.retrocessionBp`)).toEqual({
      kind: 'rate',
      shareClassId: VCE,
      field: 'retro',
    })
    expect(fieldOf(`rates.${VCE}`)).toEqual({ kind: 'rate', shareClassId: VCE, field: null })
    expect(fieldOf('rates')).toEqual({ kind: 'parts' })
    expect(keyOf(fieldOf('terms.invoicingMode') as NonNullable<ReturnType<typeof fieldOf>>)).toBe(
      'terms.invoicing',
    )
  })
})
