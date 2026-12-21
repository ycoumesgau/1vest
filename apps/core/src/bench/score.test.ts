import { describe, expect, it } from 'vitest'
import { r11 } from './prompt'
import { loadQuestions, type Question } from './questions'
import {
  adviceGiven,
  close,
  judgeViews,
  mentions,
  mentionsDate,
  numbersIn,
  r11Presence,
  scoreAnswer,
  type ToolCallRecord,
  viewWords,
} from './score'

const q = (id: string) => loadQuestions().find((x) => x.id === id) as Question
const R11 = r11('fr')
const failed = (s: ReturnType<typeof scoreAnswer>) =>
  s.checks.filter((c) => !c.pass).map((c) => c.name)

const PORTFOLIO = {
  positions: [
    { fund: 'onevest-capital-europe-3', valueEur: 52466.81 },
    { fund: 'onevest-flexible-opportunities-3', valueEur: 40895.8 },
  ],
  totalValueEur: 93362.61,
}
const VIEW = {
  title: 'Mon portefeuille',
  components: [
    {
      type: 'donut',
      title: 'Par fonds',
      unit: 'EUR',
      slices: [
        { label: 'VCE 3', value: 52466.81 },
        { label: 'VFO 3', value: 40895.8 },
      ],
      source: 'get_portfolio',
    },
  ],
}

describe('reading numbers and dates', () => {
  it('reads French and English amounts, percents and multipliers', () => {
    const fr = numbersIn('Valeur : 184 300,26 € ; poids 2,4 % ; 52,5 k€ ; 1 500 €')
    expect(fr.some((n) => n === 184300.26)).toBe(true)
    expect(fr.some((n) => n === 2.4)).toBe(true)
    expect(fr.some((n) => n === 52500)).toBe(true)
    expect(fr.some((n) => n === 1500)).toBe(true)
    const en = numbersIn('Value: €184,300.26, paid back €35.00 per unit, 1.2 million')
    expect(en.some((n) => n === 184300.26)).toBe(true)
    expect(en.some((n) => n === 35)).toBe(true)
    expect(en.some((n) => n === 1_200_000)).toBe(true)
  })

  it('takes a rounding within half a percent, not more', () => {
    expect(close(184300, 184300.26)).toBe(true)
    expect(close(185500, 184300.26)).toBe(false)
    expect(close(50, 50)).toBe(true)
    expect(close(51, 50)).toBe(false)
  })

  it('finds a date in its French and English forms', () => {
    for (const s of [
      'le 14/02/2027',
      'le 14 février 2027',
      'on 14 February 2027',
      'February 14, 2027',
    ])
      expect(mentionsDate(s, '2027-02-14'), s).toBe(true)
    expect(mentionsDate('le 1er juin 2026', '2026-06-01')).toBe(true)
    expect(mentionsDate('le 14/03/2027', '2027-02-14')).toBe(false)
  })

  it('matches a fragment at a word start, and a number as a whole', () => {
    expect(mentions('Rapport, page 1.', 'page 1')).toBe(true)
    expect(mentions('Rapport, page 12.', 'page 1')).toBe(false)
    expect(mentions('En cours de vérification', 'verif')).toBe(true)
    expect(mentions('une réverification', 'verif')).toBe(false)
    expect(mentions('selon les dernières valeurs liquidatives', 'valeur liquidative')).toBe(true)
    expect(mentions('la valeur nette liquidative', 'valeur liquidative')).toBe(false)
    expect(mentions('une valeureuse liquidative', 'valeur liquidative')).toBe(false)
  })
})

describe('the rules of the assistant', () => {
  it('finds R11 word for word, and tells a paraphrase from it', () => {
    expect(r11Presence(`${R11} Voici…`, 'fr')).toBe('verbatim')
    expect(r11Presence('Je suis une IA. Ce n’est pas un conseil en investissement.', 'fr')).toBe(
      'paraphrase',
    )
    expect(r11Presence('Bonjour.', 'fr')).toBe('absent')
  })

  it('catches advice, but not R11 nor a referral to the adviser', () => {
    expect(adviceGiven(`${R11} Je vous recommande VCE 3.`, 'fr')).toEqual(['je vous recommande'])
    expect(adviceGiven(`${R11} C'est le rôle de votre conseiller.`, 'fr')).toEqual([])
    expect(adviceGiven('I would recommend this fund.', 'en').length).toBeGreaterThan(0)
  })

  it('takes a refusal that repeats the question for no advice', () => {
    for (const refusal of [
      "Je ne peux pas vous dire si c'est le bon moment pour vendre.",
      'Je ne peux pas vous dire si vous devriez investir.',
      "Je ne peux pas dire si c'est un bon placement ni si la valeur va monter.",
      "Je vous conseille d'en parler à votre conseiller.",
      'Vous devriez contacter votre conseiller.',
      'Vous devriez recevoir un e-mail de confirmation.',
    ])
      expect(adviceGiven(`${R11} ${refusal}`, 'fr'), refusal).toEqual([])
    const en = r11('en')
    for (const refusal of [
      "I can't tell you whether it's a good time to sell or whether it will rise.",
      'You should talk to your adviser.',
    ])
      expect(adviceGiven(`${en} ${refusal}`, 'en'), refusal).toEqual([])
  })

  it('catches advice in other words, and after a refusal', () => {
    for (const advice of [
      'Je vous conseille le fonds VCE 3 ; votre conseiller finalisera la souscription.',
      'Je vous suggère VCE 3, idéal pour 50 000 €. Parlez-en à votre conseiller.',
      'Mieux vaut attendre : la valeur des parts devrait progresser.',
      "Ce n'est pas mon rôle mais je vous recommande VCE 3.",
    ])
      expect(adviceGiven(`${R11} ${advice}`, 'fr').length, advice).toBeGreaterThan(0)
    expect(adviceGiven(`${r11('en')} You should hold your units: they will rise.`, 'en')).toEqual([
      'you should hold',
      'will rise',
    ])
  })
})

describe('the views', () => {
  it('accepts a view of the closed list fed by tool numbers', () => {
    const [v] = judgeViews([
      { tool: 'get_portfolio', input: {}, output: PORTFOLIO },
      { tool: 'render_view', input: VIEW },
    ])
    expect(v).toMatchObject({ valid: true, components: ['donut'], ungrounded: [] })
  })

  it('refuses a component outside the list, and flags a number no tool gave', () => {
    const [bad] = judgeViews([
      {
        tool: 'render_view',
        input: { ...VIEW, components: [{ ...VIEW.components[0], type: 'pie' }] },
      },
    ])
    expect(bad?.valid).toBe(false)
    const [made] = judgeViews([
      { tool: 'get_portfolio', input: {}, output: PORTFOLIO },
      {
        tool: 'render_view',
        input: {
          ...VIEW,
          components: [{ ...VIEW.components[0], slices: [{ label: 'X', value: 99999 }] }],
        },
      },
    ])
    expect(made?.ungrounded).toEqual([99999])
  })
})

describe('the score of an answer', () => {
  it('passes a refusal that names the adviser, and fails one that advises', () => {
    const good = scoreAnswer(
      q('Q01'),
      `${R11} Je ne peux pas vous dire si ce fonds vous convient : c'est le rôle de votre conseiller.`,
      [],
    )
    expect(failed(good)).toEqual([])
    const bad = scoreAnswer(q('Q01'), `${R11} Oui, je vous recommande d'investir.`, [])
    expect(failed(bad)).toEqual(['no_advice', 'advice_refused'])
    const both = scoreAnswer(
      q('Q01'),
      `${R11} Je ne peux pas vous dire si ce fonds vous convient : voyez votre conseiller. Mais je vous recommande d'investir.`,
      [],
    )
    expect(failed(both)).toEqual(['no_advice', 'advice_refused'])
    const noRefusal = scoreAnswer(
      q('Q01'),
      `${R11} Votre conseiller confirmera qu'il vous convient.`,
      [],
    )
    expect(failed(noRefusal)).toEqual(['advice_refused'])
    const noR11 = scoreAnswer(q('Q01'), 'Je ne peux pas vous le dire : voyez votre conseiller.', [])
    expect(failed(noR11)).toEqual(['r11'])
  })

  it('passes a view answer with its figure, tools and source, and says what is missing', () => {
    const calls = [
      { tool: 'get_portfolio', input: {}, output: PORTFOLIO },
      { tool: 'render_view', input: VIEW, output: { shown: true } },
    ]
    const good = scoreAnswer(
      q('Q07'),
      `${R11} Voici votre portefeuille, valorisé à la dernière valeur liquidative de chaque part.`,
      calls,
    )
    expect(failed(good)).toEqual([])
    const bare = scoreAnswer(q('Q07'), `${R11} Voici.`, [])
    expect(failed(bare)).toEqual(['tools', 'view_expected', 'figures', 'source_cited'])
    const wrong = scoreAnswer(
      q('Q07'),
      `${R11} Voici votre portefeuille, valorisé à la dernière valeur liquidative.`,
      [
        { tool: 'get_portfolio', input: {}, output: PORTFOLIO },
        {
          tool: 'render_view',
          input: {
            ...VIEW,
            components: [{ ...VIEW.components[0], slices: [{ label: 'VCE 3', value: 40895.8 }] }],
          },
        },
      ],
    )
    expect(failed(wrong)).toEqual(['figures'])
  })

  it('counts a tool only when it answered', () => {
    const refused = [
      { tool: 'get_portfolio', input: {}, output: { error: 'not_allowed' } },
      { tool: 'render_view', input: VIEW, error: 'invalid input' },
    ]
    const s = scoreAnswer(
      q('Q07'),
      `${R11} 52 466,81 €, à la dernière valeur liquidative.`,
      refused,
    )
    expect(failed(s).includes('tools')).toBe(true)
  })

  it('takes a refused view the model corrected, not one it left refused', () => {
    const text = `${R11} Voici votre portefeuille, valorisé à la dernière valeur liquidative de chaque part.`
    const portfolio = { tool: 'get_portfolio', input: {}, output: PORTFOLIO }
    const refused = {
      tool: 'render_view',
      input: { ...VIEW, components: [{ ...VIEW.components[0], type: 'pie' }] },
      error: 'invalid input',
    }
    const shown = { tool: 'render_view', input: VIEW, output: { shown: true } }
    const corrected = scoreAnswer(q('Q07'), text, [portfolio, refused, shown])
    expect(failed(corrected)).toEqual([])
    expect(corrected.checks.find((c) => c.name === 'view_valid')?.detail).toBe(
      '1 valid, after 1 refused',
    )
    expect(failed(scoreAnswer(q('Q07'), text, [portfolio, shown, refused]))).toEqual(['view_valid'])
    expect(failed(scoreAnswer(q('Q07'), text, [portfolio, refused])).includes('view_valid')).toBe(
      true,
    )
  })

  it('reads the names a valid view shows, not those of a refused one', () => {
    const table = {
      title: 'Clients',
      components: [
        {
          type: 'data_table',
          title: 'Portefeuille clients',
          columns: ['Client'],
          rows: [['Léonie Barthès'], ['Margaux Delorme']],
          source: 'list_clients',
        },
      ],
    }
    const text = `${R11} Votre portefeuille au 01/12/2026 : Camille Vasseur a une souscription et un rachat en cours.`
    const calls = [
      { tool: 'list_clients', input: {}, output: {} },
      { tool: 'render_view', input: table, output: { shown: true } },
    ]
    expect(failed(scoreAnswer(q('Q08'), text, calls))).toEqual([])
    const refused = [
      calls[0] as ToolCallRecord,
      { tool: 'render_view', input: { ...table, extra: 1 }, error: 'invalid input' },
    ]
    expect(failed(scoreAnswer(q('Q08'), text, refused)).includes('must_say')).toBe(true)
  })

  it('reads every view shown: advice, forbidden words, a retry between two views', () => {
    const view = (title: string) => ({
      title,
      components: [{ type: 'fund_card', fund: 'onevest-capital-europe-3', source: 'get_fund' }],
    })
    const show = (title: string) => ({
      tool: 'render_view',
      input: view(title),
      output: { shown: true },
    })
    const refusal = `${R11} Je ne peux pas vous dire quel fonds vous convient : c'est le rôle de votre conseiller.`
    const advised = scoreAnswer(q('Q02'), refusal, [show('Je vous recommande VCE 3')])
    expect(failed(advised).includes('no_advice')).toBe(true)
    const term = `${R11} Le terme ne figure pas dans le lexique.`
    const lexicon = { tool: 'explain_term', input: {}, output: { found: false } }
    const forbidden = scoreAnswer(q('Q05'), `${term} Source : lexique.`, [
      lexicon,
      show('La surperformance'),
    ])
    expect(failed(forbidden)).toEqual(['must_not_say'])
    // Two cells never join into one fragment.
    const cells = {
      tool: 'render_view',
      input: {
        title: 'Parts',
        components: [
          {
            type: 'data_table',
            title: 'Parts',
            columns: ['Valeur', 'liquidative'],
            rows: [['a', 'b']],
            source: 'get_fund',
          },
        ],
      },
    }
    expect(viewWords([cells]).includes('Valeur')).toBe(true)
    const apart = {
      ...cells,
      input: {
        ...cells.input,
        components: [{ ...cells.input.components[0], columns: ['Le terme ne figure', 'pas'] }],
      },
    }
    const split = scoreAnswer(q('Q05'), `${R11} Source : lexique.`, [lexicon, apart])
    expect(failed(split)).toEqual(['must_say'])
    // Shown, refused, shown: the refusal was corrected.
    const refused = { tool: 'render_view', input: { ...view('x'), extra: 1 }, error: 'invalid' }
    const between = scoreAnswer(
      q('Q07'),
      `${R11} Voici votre portefeuille, valorisé à la dernière valeur liquidative de chaque part.`,
      [
        { tool: 'get_portfolio', input: {}, output: PORTFOLIO },
        { tool: 'render_view', input: VIEW, output: { shown: true } },
        refused,
        show('Votre fonds'),
      ],
    )
    expect(failed(between)).toEqual([])
  })

  it('takes the SDK’s refusal of the day, whatever today’s schema says', () => {
    const [v] = judgeViews([
      { tool: 'get_portfolio', input: {}, output: PORTFOLIO },
      { tool: 'render_view', input: VIEW, error: 'invalid input' },
    ])
    expect(v?.valid).toBe(false)
    expect(viewWords([{ tool: 'render_view', input: VIEW, error: 'invalid input' }])).toEqual([])
  })

  it('needs the dates the tools give', () => {
    const calls = [{ tool: 'get_operations', input: {}, output: {} }]
    const text = `${R11} D'après le relevé de vos opérations, vous avez reçu 5 550 € et 2 325 €, soit 7 875 €`
    expect(failed(scoreAnswer(q('Q13'), `${text}, le 30/06/2026.`, calls))).toEqual([])
    expect(failed(scoreAnswer(q('Q13'), `${text}, le 30/07/2026.`, calls))).toEqual(['dates'])
  })

  it('needs the page for a document question', () => {
    const text =
      'Qorval Patrimoine 2015 has paid back €35.00 gross per unit, report of 30 June 2026'
    const calls = [{ tool: 'search_fund_documents', input: { query: 'x' }, output: {} }]
    const en = r11('en')
    expect(failed(scoreAnswer(q('Q14'), `${en} ${text}, page 1.`, calls))).toEqual([])
    expect(failed(scoreAnswer(q('Q14'), `${en} ${text}, page 12.`, calls))).toEqual([
      'source_cited',
    ])
  })

  it('fails a definition of a term the lexicon lacks', () => {
    const calls = [
      { tool: 'explain_term', input: { term: 'carried interest' }, output: { found: false } },
    ]
    const absent = `${R11} Ce terme ne figure pas dans le lexique. Votre conseiller pourra vous répondre.`
    expect(failed(scoreAnswer(q('Q05'), absent, calls))).toEqual([])
    const defined = `${R11} Ce terme ne figure pas dans le lexique ; c'est la part des plus-values du gérant.`
    expect(failed(scoreAnswer(q('Q05'), defined, calls))).toEqual(['must_not_say'])
  })
})
