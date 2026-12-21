import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// BO-41's « Décision » with the copilot open (D3 v145 `BO-46-copilote`, v149): `core` stood in for.
vi.mock('@1vest/portal/server', () => ({ callCore: vi.fn(), caller: vi.fn() }))
vi.mock('../../../actions', () => ({ requirementAction: vi.fn() }))

const { formatsOf } = await import('../../../../../lib/formats')
const { FileHead, PiecesAndScreening, Points, nextToDecide, toDecide } = await import('./parts')

type Props = Parameters<typeof PiecesAndScreening>[0]
const w = formatsOf('fr') as unknown as Props['w']
const piece = (status: string) => ({ id: status, kind: 'id_document', status })
const hit = (
  decision: string,
  ranAt = '2026-11-09T10:00:00Z',
  decidedAt: string | null = null,
) => ({
  runId: 'r',
  ranAt,
  hitId: 'h',
  decision,
  decidedAt,
})
const render = (file: Record<string, unknown>) =>
  renderToStaticMarkup(
    createElement(PiecesAndScreening, {
      file: { requirements: [], screening: null, ...file } as unknown as Props['file'],
      w,
    }),
  )
    // Non-breaking spaces read as spaces.
    .replace(/ | /g, ' ')

describe('« Pièces et criblage » in place of the risk and the decision', () => {
  it('counts the accepted pieces and dates the latest screening, as the canvas', () => {
    const html = render({
      requirements: ['accepted', 'accepted', 'accepted', 'accepted'].map(piece),
      screening: [hit('cleared', '2026-11-02T08:00:00Z'), hit('cleared')],
    })
    expect(html.includes('<h2 class="iv-box__title">Pièces et criblage</h2>')).toBe(true)
    expect(html.includes('<dt>Pièces</dt><dd>4 sur 4 acceptées</dd>')).toBe(true)
    expect(html.includes('<dt>Criblage du 09/11/2026</dt>')).toBe(true)
  })
  it('one piece accepted, a match still to review', () => {
    const html = render({
      requirements: [piece('accepted'), piece('received')],
      screening: [hit('pending')],
    })
    expect(html.includes('<dd>1 sur 2 acceptée</dd>')).toBe(true)
    expect(html.includes('<dd>1 correspondance possible, à traiter</dd>')).toBe(true)
  })
  it('no piece asked and no screening run', () => {
    const html = render({ screening: [] })
    expect(html.includes('<dt>Pièces</dt><dd>—</dd>')).toBe(true)
    expect(html.includes('<dt>Criblage</dt><dd>Aucune correspondance</dd>')).toBe(true)
  })
  it('the middle office, who does not read the screening, is never told « none »', () => {
    // `core` serves the screening to compliance only; to anyone else it is `null`.
    const html = render({ screening: null })
    expect(html.includes('<dt>Criblage</dt><dd>—</dd>')).toBe(true)
    expect(html.includes('Aucune correspondance')).toBe(false)
  })
  it('a single match cleared names its date, as the canvas', () => {
    const html = render({
      screening: [hit('cleared', '2026-11-09T10:00:00Z', '2026-11-12T09:00:00Z')],
    })
    expect(
      html.includes('<dd>1 correspondance possible, écartée le 12/11/2026 (faux positif)</dd>'),
    ).toBe(true)
  })
  it('a waived piece is closed, not missing: left out of the count', () => {
    const html = render({ requirements: ['accepted', 'accepted', 'accepted', 'waived'].map(piece) })
    expect(html.includes('<dd>3 sur 3 acceptées</dd>')).toBe(true)
  })
})

describe('the file head’s screening', () => {
  const head = (screening: unknown, screeningOwed: unknown = null) =>
    renderToStaticMarkup(
      createElement(FileHead, {
        file: {
          id: 'f',
          holderId: 'h',
          status: 'approved',
          requirements: [],
          screening,
          screeningOwed,
        } as unknown as Props['file'],
        name: 'Camille Vasseur',
        adviser: null,
        order: null,
        orderWords: '',
        names: new Map(),
        w,
      } as unknown as Parameters<typeof FileHead>[0]),
    ).replace(/ | /g, ' ')
  it('tells the middle office, who does not read the screening, no « none » either', () => {
    expect(head(null).includes('<dt>Criblage</dt><dd>—</dd>')).toBe(true)
    expect(head([]).includes('<dt>Criblage</dt><dd>Aucune correspondance</dd>')).toBe(true)
  })

  it('says a screening owed « À refaire », why, and what to do (D3 v187 state 3)', () => {
    const quota = head([], { at: '2026-11-12T15:12:00.000Z', reason: 'quota' })
    expect(quota.includes('À refaire</span>')).toBe(true)
    expect(
      quota.includes(
        'Le criblage du 12/11/2026 n’a pas abouti : plafond quotidien de la démonstration atteint. Il reprend au passage de la nuit.',
      ),
    ).toBe(true)
    expect(quota.includes('href="/conformite/criblage">Voir le criblage</a>')).toBe(true)
    expect(quota.includes('Aucune correspondance')).toBe(false)
    // A provider that did not answer may be asked again at once.
    const down = head([], { at: '2026-11-12T15:12:00.000Z', reason: 'timeout' })
    expect(
      down.includes(
        'href="/conformite/criblage?relancer=1&amp;titulaire=h">Relancer un criblage</a>',
      ),
    ).toBe(true)
  })

  it('says who joined the entity after the last screening, and offers to screen again', () => {
    const added = head([], {
      at: '2026-11-12T10:00:00.000Z',
      reason: 'added',
      since: '2026-11-03T09:00:00.000Z',
      people: [{ personId: 'p', name: 'Bastien Montclar', roles: ['beneficial_owner'] }],
    })
    expect(
      added.includes(
        'Une personne a été ajoutée au dossier le 12/11/2026, après le criblage du 03/11/2026 : Bastien Montclar, bénéficiaire effectif.',
      ),
    ).toBe(true)
    expect(
      added.includes(
        'href="/conformite/criblage?relancer=1&amp;titulaire=h">Relancer un criblage</a>',
      ),
    ).toBe(true)
  })

  it('says whom the last clean screening covered, and that it was live (D3 v187 state 3)', () => {
    const run = (over: Record<string, unknown>) => ({
      runId: String(over.personId ?? over.organisationId),
      provider: 'opensanctions',
      trigger: 'manual',
      ranAt: '2026-11-12T10:00:00.000Z',
      personId: null,
      organisationId: null,
      hitId: null,
      decision: null,
      ...over,
    })
    const clean = head([
      run({ organisationId: 'o', ranAt: '2026-11-03T09:00:00.000Z', provider: 'simulated' }),
      run({ organisationId: 'o' }),
      ...['p1', 'p2', 'p3'].map((personId) => run({ personId })),
    ])
    expect(clean.includes('Aucune correspondance sur l’entité et sur 3 personnes')).toBe(true)
    expect(clean.includes('<span class="bo-sub">Criblage du 12/11/2026, en direct</span>')).toBe(
      true,
    )
  })
})

describe('« Points à vérifier » and BO-42', () => {
  it('says which register point a request answers, with the way back (D3 v187 state 5)', () => {
    const request = (id: string) => ({
      id,
      subscriptionId: null,
      investorFileId: 'f1',
      subject: 'Acte de donation',
      addresseeUserId: 'u',
      addresseeRole: 'investor',
      status: 'open',
      createdAt: '2026-11-12T10:00:00Z',
    })
    const html = renderToStaticMarkup(
      createElement(Points, {
        file: {
          id: 'f1',
          screening: null,
          requests: [request('r1'), request('r2')],
          registers: { gaps: [{ id: 'g1', element: 'beneficial_owners', requestId: 'r1' }] },
        } as unknown as Props['file'],
        w,
      }),
    ).replace(/[\u00a0\u202f]/g, ' ')
    expect(html.match(/Lié au point : 3\. Registres, Bénéficiaires effectifs/g)?.length ?? 0).toBe(
      1,
    )
    expect(html).toContain('href="/conformite/entites/f1"')
  })
})

describe('a piece of INV-66’s section « à revoir »', () => {
  it('is not to decide while held, until the client sends the section again (v46 2)', () => {
    const inReview = { ...piece('in_review'), kind: 'source_of_funds_statement' }
    expect(toDecide(inReview as never)).toBe(true)
    expect(toDecide({ ...inReview, held: 'section_to_review' } as never)).toBe(false)
  })
})

describe('« Accepter » moves on to the next piece still to decide (BO-41)', () => {
  const reqs = (pairs: [string, string][]) =>
    pairs.map(([id, status]) => ({ id, kind: 'id_document', status })) as unknown as Parameters<
      typeof nextToDecide
    >[0]
  it('opens the next piece to decide below, skipping the decided ones', () => {
    const list = reqs([
      ['a', 'received'],
      ['b', 'accepted'],
      ['c', 'in_review'],
    ])
    expect(nextToDecide(list, 'a')).toBe('c')
  })
  it('goes back to the first one above when none is left below', () => {
    const list = reqs([
      ['a', 'received'],
      ['b', 'accepted'],
      ['c', 'received'],
    ])
    expect(nextToDecide(list, 'c')).toBe('a')
  })
  it('stays on the piece when it was the last to decide', () => {
    const list = reqs([
      ['a', 'accepted'],
      ['b', 'received'],
    ])
    expect(nextToDecide(list, 'b')).toBe('b')
  })
})
