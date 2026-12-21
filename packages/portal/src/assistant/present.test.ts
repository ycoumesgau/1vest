// What a portal draws of one of Claire's answers (#436): its paragraphs, its views, its chips.
import { describe, expect, it } from 'vitest'
import { blocksOf, followUpsOf, offersOf, sourcesOf, viewsOf } from './present'
import type { Part } from './stream'

const tool = (name: string, output: unknown, state = 'output-available'): Part => ({
  type: `tool-${name}`,
  toolCallId: `${name}-1`,
  state,
  input: {},
  output,
})

describe('the paragraphs of an answer', () => {
  it('splits at blank lines, makes a block of each list item and keeps bold, nothing else', () => {
    const parts: Part[] = [
      { type: 'text', text: 'Je suis Claire.' },
      {
        type: 'text',
        text: 'Deux tâches sont à vous :\n- **Rapprocher le paiement.** 29 500 € reçus\n  pour 30 000 €.\n- Contrôler.\n\n<b>Fin</b> **ouvert',
      },
    ]
    expect(blocksOf(parts)).toEqual([
      { runs: [{ text: 'Je suis Claire.' }] },
      { runs: [{ text: 'Deux tâches sont à vous :' }] },
      {
        runs: [
          { text: 'Rapprocher le paiement.', bold: true },
          { text: ' 29 500 € reçus pour 30 000 €.' },
        ],
        item: true,
      },
      { runs: [{ text: 'Contrôler.' }], item: true },
      { runs: [{ text: '<b>Fin</b> ouvert' }] },
    ])
  })
})

describe('the views of an answer', () => {
  it('keeps the views core filled, never a refused one', () => {
    const view = { title: 'Exposition', components: [] }
    const parts = [
      tool('render_view', view),
      tool('render_view', { error: 'view_refused', reasons: ['x'] }),
      tool('render_view', undefined, 'input-available'),
    ]
    expect(viewsOf(parts)).toEqual([{ id: 'render_view-1', ...view }])
  })
})

const portfolio = tool('get_portfolio', {
  holders: [
    { positions: [{ figuresAt: '2026-10-30' }, { figuresAt: '2026-06-30' }] },
    { positions: [{ figuresAt: null }] },
  ],
})

describe('the chips of an answer', () => {
  it('names the portfolio at its latest date, the investor’s own and the others’ positions', () => {
    expect(sourcesOf([portfolio], 'investor')).toEqual([
      {
        icon: 'folder',
        key: 'assistant.source.portfolio',
        values: { date: '2026-10-30' },
        href: '/portefeuille',
      },
    ])
    expect(sourcesOf([portfolio], 'partner')[0]?.key).toBe('assistant.source.positions')
    expect(sourcesOf([tool('get_portfolio', { holders: [] })], 'investor')[0]?.key).toBe(
      'assistant.source.portfolio.undated',
    )
  })

  it('dates the meeting pack an adviser’s answer prepared, as PAR-70’s frame links them', () => {
    const HOLDER = '0b6f2c4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
    const FUND = '1c7e3d5f-2e3b-4d4c-8f9a-8b7c6d5e4f3a'
    const pack = (whom: unknown, sources: unknown) =>
      tool('prepare_meeting_pack', {
        screen: 'meeting_pack',
        id: 'p1',
        for: whom,
        assembly: 'done',
        sources,
      })
    const dated = {
      positionsAt: '2026-11-13',
      reports: [
        { fund: 'VCE 3', fundId: FUND, date: '2026-06-30' },
        { fund: 'VFO 3', fundId: '../admin', date: '2026-06-30' },
      ],
      fileApprovedOn: '2026-03-12',
    }
    expect(
      sourcesOf([pack({ kind: 'client', id: HOLDER, name: 'Camille Vasseur' }, dated)], 'partner'),
    ).toEqual([
      {
        icon: 'folder',
        key: 'assistant.source.positions',
        values: { date: '2026-11-13' },
        href: `/clients/${HOLDER}`,
      },
      {
        icon: 'folder',
        key: 'assistant.source.fund_report',
        values: { fund: 'VCE 3', date: '2026-06-30' },
        href: `/fonds/${FUND}`,
      },
      {
        icon: 'folder',
        key: 'assistant.source.file',
        values: { date: '2026-03-12' },
        href: `/clients/${HOLDER}`,
      },
    ])
    // A household's: its page; an odd id: the clients' list.
    const household = sourcesOf(
      [pack({ kind: 'household', id: HOLDER, name: 'Foyer Santerre' }, dated)],
      'partner',
    )
    expect(household[0]?.href).toBe(`/clients/foyers/${HOLDER}`)
    const odd = sourcesOf([pack({ kind: 'client', id: '../x', name: 'X' }, dated)], 'partner')
    expect(odd[0]?.href).toBe('/clients')
    // Not assembled: no date to give.
    const none = { positionsAt: null, reports: [], fileApprovedOn: null }
    expect(sourcesOf([pack({ kind: 'client', id: HOLDER }, none)], 'partner')).toEqual([])
    expect(sourcesOf([pack({ kind: 'client', id: HOLDER }, dated)], 'investor')).toEqual([])
  })

  it('gives each document of a search once, with its page, and opens it in the investor’s reader', () => {
    const search = tool('search_fund_documents', {
      passages: [
        { documentId: 'd1', document: 'Rapport CI 2018', page: 6 },
        { documentId: 'd1', document: 'Rapport CI 2018', page: 7 },
        { documentId: 'd2', document: 'Statuts', page: null },
        { documentId: null, document: 'Sans id', page: 1 },
      ],
    })
    expect(sourcesOf([search], 'investor')).toEqual([
      {
        icon: 'document',
        key: 'assistant.source.document.page',
        values: { title: 'Rapport CI 2018', page: '6' },
        href: '/documents/d1',
      },
      {
        icon: 'document',
        key: 'assistant.source.document',
        values: { title: 'Statuts' },
        href: '/documents/d2',
      },
    ])
    expect(sourcesOf([search], 'partner').map((c) => c.href)).toEqual(['/documents', '/documents'])
  })

  it('names each fund’s report of the look-through with its date and first page', () => {
    const look = tool('get_look_through', {
      funds: [
        {
          report: { document: 'Rapport VFO3', asOf: '2026-06-30' },
          companies: [{ page: null }, { page: 9 }],
        },
        { report: null, companies: [] },
      ],
    })
    expect(sourcesOf([look], 'investor')).toEqual([
      {
        icon: 'document',
        key: 'assistant.source.report.page',
        values: { title: 'Rapport VFO3', date: '2026-06-30', page: '9' },
        href: '/documents',
      },
    ])
  })

  it('opens the look-through’s report itself when its id is known, on the investor portal only', () => {
    const look = tool('get_look_through', {
      funds: [
        {
          report: { document: 'Rapport CI 2018', documentId: 'doc-oi', asOf: '2026-06-30' },
          companies: [{ page: 5 }],
        },
      ],
    })
    expect(sourcesOf([look], 'investor').map((c) => c.href)).toEqual(['/documents/doc-oi'])
    expect(sourcesOf([look], 'partner').map((c) => c.href)).toEqual(['/documents'])
  })

  it('dates the back office’s work queue at the answer, and gives nothing for a refusal or a failure', () => {
    expect(sourcesOf([tool('list_my_actions', {})], 'backoffice', '2026-11-12T08:40:00Z')).toEqual([
      {
        icon: 'check-circle',
        key: 'assistant.source.worklist',
        values: { date: '2026-11-12T08:40:00Z' },
        href: '/',
      },
    ])
    expect(sourcesOf([tool('get_portfolio', { error: 'forbidden' })], 'investor')).toEqual([])
    expect(sourcesOf([tool('get_portfolio', undefined, 'output-error')], 'investor')).toEqual([])
    expect(sourcesOf([tool('render_view', { title: 'x', components: [] })], 'investor')).toEqual([])
  })

  it('links the lexicon only to its published source on https, and each chip once', () => {
    const term = (url: string | null) =>
      tool('explain_term', {
        inLexicon: true,
        source: 'Lexique, « DPI »',
        publishedSource: url ? { url } : null,
      })
    expect(sourcesOf([term('https://example.test/dpi')], 'investor')).toEqual([
      {
        icon: 'info',
        key: 'assistant.source.raw',
        values: { text: 'Lexique, « DPI »' },
        href: 'https://example.test/dpi',
      },
    ])
    expect(sourcesOf([term('javascript:alert(1)')], 'investor')).toEqual([])
    expect(sourcesOf([term(null)], 'investor')).toEqual([])
    expect(
      sourcesOf([portfolio, { ...portfolio, toolCallId: 'other' } as Part], 'investor'),
    ).toHaveLength(1)
  })
})

describe('what an answer offers next (#448)', () => {
  const ID = '0b6f2c4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
  const open = (screen: string, id: string | null = null, filter: string | null = null) =>
    tool('open_screen', { screen, id, filter })

  it('maps each built screen of each portal to its route, with its id', () => {
    const hrefs = (audience: 'investor' | 'partner' | 'backoffice', parts: Part[]) =>
      offersOf(parts, audience).map((o) => [o.key, o.href])
    expect(hrefs('investor', [open('portfolio'), open('operations')])).toEqual([
      ['assistant.open.investor.portfolio', '/portefeuille'],
      ['assistant.open.investor.operations', '/portefeuille/operations'],
    ])
    expect(hrefs('investor', [open('documents'), open('subscription', ID)])).toEqual([
      ['assistant.open.investor.documents', '/documents'],
      ['assistant.open.investor.subscription', `/souscriptions/${ID}`],
    ])
    expect(hrefs('investor', [open('fund', ID)])).toEqual([
      ['assistant.open.investor.fund', `/souscrire/fonds/${ID}`],
    ])
    expect(hrefs('partner', [open('client', ID), open('household', ID)])).toEqual([
      ['assistant.open.partner.client', `/clients/${ID}`],
      ['assistant.open.partner.household', `/clients/foyers/${ID}`],
    ])
    expect(hrefs('partner', [open('subscriptions'), open('fund', ID)])).toEqual([
      ['assistant.open.partner.subscriptions', '/souscriptions'],
      ['assistant.open.partner.fund', `/fonds/${ID}`],
    ])
    expect(hrefs('backoffice', [open('worklist'), open('subscription', ID)])).toEqual([
      ['assistant.open.backoffice.worklist', '/'],
      ['assistant.open.backoffice.subscription', `/souscriptions/${ID}`],
    ])
    expect(
      hrefs('backoffice', [open('investor', ID), open('subscriptions', null, 'to_check')]),
    ).toEqual([
      ['assistant.open.backoffice.investor', `/investisseurs/${ID}`],
      ['assistant.open.backoffice.subscriptions', '/souscriptions?statut=under_review'],
    ])
  })

  it('reads the back office’s list filters as BO-20’s address does', () => {
    const href = (filter: string | null) =>
      offersOf([open('subscriptions', null, filter)], 'backoffice')[0]?.href
    expect([null, 'in_progress', 'awaiting_onevest', 'mine', 'all'].map(href)).toEqual([
      '/souscriptions',
      '/souscriptions',
      '/souscriptions?onevest=1',
      '/souscriptions?pour=moi',
      '/souscriptions?statut=tous',
    ])
  })

  it('draws nothing for a refusal, an unbuilt screen, a missing or odd id, a call under way', () => {
    expect(
      offersOf(
        [
          tool('open_screen', { error: 'not_found', note: 'No.' }),
          open('look_through'),
          open('subscription'),
          open('subscription', '../admin'),
          tool('open_screen', { screen: 'portfolio' }, 'input-available'),
          open('meeting_pack', ID),
        ],
        'investor',
      ),
    ).toEqual([])
    expect(offersOf([open('fund', ID)], 'backoffice')).toEqual([])
  })

  it('offers the meeting pack an adviser’s answer prepared, « Ouvrir le dossier » (PAR-70)', () => {
    const prepared = (output: unknown, state = 'output-available') =>
      tool('prepare_meeting_pack', output, state)
    const done = { screen: 'meeting_pack', id: ID, assembly: 'done' }
    expect(offersOf([prepared(done)], 'partner').map((o) => [o.key, o.href])).toEqual([
      ['assistant.open.partner.meeting_pack', `/rendez-vous/${ID}`],
    ])
    // The same pack offered again by `open_screen` is one button.
    expect(offersOf([prepared(done), open('meeting_pack', ID)], 'partner')).toHaveLength(1)
    expect(offersOf([open('meeting_pack', ID)], 'partner')[0]?.href).toBe(`/rendez-vous/${ID}`)
    // A failed assembly still opens the pack, where « Régénérer » is offered.
    expect(offersOf([prepared({ ...done, assembly: 'failed' })], 'partner')).toHaveLength(1)
    expect(
      offersOf(
        [
          prepared({ error: 'which_holder', note: 'Ask.' }),
          prepared(done, 'input-available'),
          prepared({ ...done, id: '../admin' }),
        ],
        'partner',
      ),
    ).toEqual([])
    expect(offersOf([prepared(done)], 'investor')).toEqual([])
  })

  it('offers each screen once, two at most (D0 v103 « un ou deux boutons »)', () => {
    expect(offersOf([open('portfolio'), open('portfolio')], 'investor')).toHaveLength(1)
    expect(
      offersOf([open('portfolio'), open('operations'), open('documents')], 'investor'),
    ).toHaveLength(2)
  })

  it('takes no name of an object’s own machinery for a screen or a filter', () => {
    expect(offersOf([open('toString'), open('constructor')], 'investor')).toEqual([])
    expect(offersOf([open('subscriptions', null, 'toString')], 'backoffice')).toEqual([])
  })

  it('reads up to three follow-ups, trimmed, each once', () => {
    expect(
      followUpsOf([
        tool('suggest_follow_ups', { questions: [' Quand signer ? ', 'Quand signer ?', 3] }),
        tool('suggest_follow_ups', { questions: ['A ?', 'B ?', 'C ?'] }),
      ]),
    ).toEqual(['Quand signer ?', 'A ?', 'B ?'])
    expect(followUpsOf([tool('suggest_follow_ups', { error: 'x' })])).toEqual([])
  })
})
