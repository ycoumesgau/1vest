import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { GroupEntity, GroupLine, GroupView, PendingCommitment } from '@/lib/group'

// A commitment of an LP team not yet confirmed, in its three states (D1 v257
// `GroupeEngagementEtats`, #644): to complete before signing (nobody can sign, never « 0
// signature sur 2 »), to sign, signed and awaiting 1vest's acceptance; and D1 v258
// `GroupeEngagementCas`'s four cases.

vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
const { texts } = await import('@/lib/text')
const { unconfirmed } = await import('@/lib/group')
const { bannerOf, commitmentsFact, entityCommitments, GroupFigureTable, homeCard, valueFact } =
  await import('./group-figures')

const x = texts('fr')
const pending = (over: Partial<PendingCommitment>): PendingCommitment => ({
  subscriptionId: 's1',
  fund: { id: 'f1', name: '1vest Scale-up Fund IV' },
  amount: 500_000_000,
  currency: 'EUR',
  state: 'to_sign',
  missing: null,
  signatures: {
    needed: 2,
    done: 0,
    yoursAt: null,
    youLeft: false,
    left: [],
    lastAt: null,
    lastBy: null,
  },
  ...over,
})
const entity = (p: PendingCommitment): GroupEntity => ({
  holderId: 'h1',
  name: 'Corbélie Participations SAS',
  legalForm: 'SAS',
  registration: null,
  city: 'Lyon',
  file: null,
  committed: 0,
  pending: [p],
  value: 0,
  unitsHeld: false,
  people: 4,
})
const zero = {
  unvalued: [],
  committed: 0,
  called: 0,
  uncalled: 0,
  paidIn: 0,
  distributed: 0,
  value: 0,
  dpi: null,
  rvpi: null,
  tvpi: null,
  yearlyReturnBp: null,
}
const row = (p: PendingCommitment) => {
  const view: GroupView = {
    group: { id: 'g1', name: 'Groupe Montclar' },
    reader: { groupRole: 'team_admin' },
    figuresAt: null,
    today: '2026-12-16',
    entities: [entity(p)],
    lines: [],
    byEntity: [],
    total: zero,
    simulated: false,
    contact: null,
  }
  const html = renderToStaticMarkup(
    <GroupFigureTable view={view} exportHref="/groupe/export" x={x} />,
  )
  return (/<td colSpan="9"[^>]*>([^<]*)</i.exec(html)?.[1] ?? '').replace(/\s/g, ' ')
}
const flat = (s: string) => s.replace(/\s/g, ' ')

describe('a commitment not yet confirmed', () => {
  const incomplete = pending({
    state: 'to_complete',
    missing: { documents: 2, declarations: 1, shareClass: false, amount: false },
  })
  const signed = pending({
    state: 'to_accept',
    signatures: {
      ...pending({}).signatures,
      done: 2,
      lastAt: '2026-12-16T10:00:00Z',
      lastBy: { name: 'Aurélie Montclar', you: false },
    },
  })

  it('is « à compléter avant signature » with what it lacks, never « 0 signature sur 2 »', () => {
    const banner = bannerOf(entity(incomplete), incomplete, x)
    expect([banner.icon, banner.title]).toEqual(['edit', 'À compléter avant signature'])
    expect(flat(banner.body)).toBe(
      '1vest Scale-up Fund IV, pour Corbélie Participations SAS. Avant les signatures : 2 documents du fonds à ouvrir et 1 groupe de déclarations à accepter.',
    )
    expect(row(incomplete)).toBe(
      'Aucun engagement confirmé. Un engagement de 5 000 000 € dans 1vest Scale-up Fund IV est à compléter avant signature : 2 documents à ouvrir, 1 groupe de déclarations.',
    )
    expect(`${banner.title} ${row(incomplete)}`.includes('signature sur')).toBe(false)
  })

  it('is « À signer : 1 signature sur 2 » once its signatures open', () => {
    const one = pending({ signatures: { ...pending({}).signatures, done: 1 } })
    expect(flat(bannerOf(entity(one), one, x).title)).toBe('À signer : 1 signature sur 2')
    expect(row(one)).toContain('est à signer : 1 signature sur 2.')
  })

  it('waits for 1vest once signed by all, and says it counts once accepted', () => {
    const banner = bannerOf(entity(signed), signed, x)
    expect([banner.icon, banner.title]).toEqual([
      'hourglass',
      'Signé, en attente d’acceptation par 1vest',
    ])
    expect(flat(banner.body)).toBe(
      '1vest Scale-up Fund IV, pour Corbélie Participations SAS : 2 signatures sur 2, la dernière le 16/12/2026. 1vest examine l’engagement et vous écrit dès qu’il est confirmé. Rien n’est à faire de votre côté.',
    )
    expect(row(signed)).toBe(
      'Aucun engagement confirmé. Un engagement de 5 000 000 € dans 1vest Scale-up Fund IV est signé, en attente d’acceptation par 1vest. Il compte dans les chiffres une fois accepté.',
    )
  })

  it('counts every commitment in « Engagements », each state under it, and on its card', () => {
    const confirmed = {
      ...entity(pending({ state: 'to_sign' })),
      committed: 300_000_000,
      pending: [],
    }
    for (const [p, sub, card] of [
      [
        incomplete,
        'dont 5 000 000,00 € à compléter avant signature',
        '5 000 000,00 €, à compléter avant signature',
      ],
      [
        signed,
        'dont 5 000 000,00 € en attente d’acceptation par 1vest',
        '5 000 000,00 €, signé, en attente d’acceptation par 1vest',
      ],
    ] as const) {
      const fact = commitmentsFact([confirmed, entity(p)], x)
      expect([flat(fact.value), flat(fact.sub ?? '')]).toEqual(['8 000 000,00 €', sub])
      expect(flat(entityCommitments(entity(p), x))).toBe(card)
    }
    expect(commitmentsFact([confirmed], x).sub).toBe(undefined)
    expect(flat(entityCommitments(confirmed, x))).toBe('3 000 000,00 €, confirmé')
  })

  it('says only « à compléter » when neither a document nor a declaration is left', () => {
    const bare = pending({
      state: 'to_complete',
      missing: { documents: 0, declarations: 0, shareClass: false, amount: false },
    })
    expect(row(bare)).toBe(
      'Aucun engagement confirmé. Un engagement de 5 000 000 € dans 1vest Scale-up Fund IV est à compléter avant signature.',
    )
  })

  it('writes one signature on paper as its date', () => {
    const one = pending({
      state: 'to_accept',
      signatures: { ...pending({}).signatures, needed: 1, done: 1, lastAt: '2026-12-16T10:00:00Z' },
    })
    expect(flat(bannerOf(entity(one), one, x).body)).toContain(
      'pour Corbélie Participations SAS : signé le 16/12/2026. Une seule signature engage',
    )
  })
})

// D1 v258 `GroupeEngagementCas`, its sentences word for word (the frame's straight apostrophes
// typeset as the kit's).
const SC = 'SC Montclar Patrimoine'
const sc = (p: PendingCommitment[], committed = 300_000_000): GroupEntity => ({
  ...entity(p[0] as PendingCommitment),
  holderId: 'h2',
  name: SC,
  committed,
  pending: p,
})
const line = { ...zero, committed: 300_000_000, called: 135_000_000, value: 141_200_000 }
/** The rows of `Engagements`' table (entity and fund), as « name | text ». */
const table = (entities: GroupEntity[]) => {
  const view: GroupView = {
    group: { id: 'g1', name: 'Groupe Montclar' },
    reader: { groupRole: 'team_admin' },
    figuresAt: { from: '2026-09-30', to: '2026-09-30' },
    today: '2026-12-16',
    entities,
    lines: [
      {
        ...line,
        calls: 3,
        distributions: 1,
        confirmedAt: null,
        holderId: 'h2',
        fund: { id: 'pd8', name: '1vest Direct Lending VIII', shortName: null },
        figuresAt: '2026-09-30',
        simulated: true,
      },
    ],
    byEntity: [{ ...line, holderId: 'h2' }],
    total: line,
    simulated: true,
    contact: null,
  }
  const html = renderToStaticMarkup(
    <GroupFigureTable view={view} funds exportHref="/groupe/export" x={x} />,
  )
  const body = /<tbody>(.*)<\/tbody>/.exec(html)?.[1] ?? ''
  return [
    ...body.matchAll(/<tr[^>]*><th scope="row">(?:<a[^>]*>)?([^<]*)(?:<\/a>)?<\/th>(.*?)<\/tr>/g),
  ].map(([, name, rest]) => {
    const text = /<td colSpan="9"[^>]*>([^<]*)</.exec(rest ?? '')?.[1]
    return flat(`${name} | ${text ?? 'figures'}`)
  })
}
const PB = { id: 'pb', name: '1vest Climate Transition' }

describe('D1 v258: four more cases before confirmation', () => {
  it('says what is left to give while no signature is given, never « 0 signature sur 2 »', () => {
    const open = pending({
      signatures: { ...pending({}).signatures, youLeft: true, left: ['Aurélie Montclar'] },
    })
    const banner = bannerOf(entity(open), open, x)
    expect(flat(banner.title)).toBe('À signer : 2 signatures à donner')
    expect(flat(banner.body)).toBe(
      '1vest Scale-up Fund IV, pour Corbélie Participations SAS. Votre signature et celle d’Aurélie Montclar sont attendues ; chacun signe sur son appareil, dans l’ordre qu’il veut.',
    )
    expect(row(open)).toBe(
      'Aucun engagement confirmé. Un engagement de 5 000 000 € dans 1vest Scale-up Fund IV est à signer : 2 signatures à donner.',
    )
    expect(flat(commitmentsFact([sc([], 300_000_000), entity(open)], x).sub ?? '')).toBe(
      'dont 5 000 000,00 € à signer',
    )
    expect(flat(entityCommitments(entity(open), x))).toBe('5 000 000,00 €, à signer')
    // Hers to give alone, or more signatories than signatures left.
    const mine = pending({ signatures: { ...pending({}).signatures, done: 1, youLeft: true } })
    expect(flat(bannerOf(entity(mine), mine, x).body)).toContain('Votre signature est attendue.')
    const any = pending({
      signatures: {
        ...pending({}).signatures,
        needed: 1,
        youLeft: true,
        left: ['Aurélie Montclar'],
      },
    })
    expect(flat(bannerOf(entity(any), any, x).title)).toBe('À signer : 1 signature à donner')
    expect(flat(bannerOf(entity(any), any, x).body)).toContain(
      'Une seule signature suffit : vous ou Aurélie Montclar.',
    )
  })

  // D1 v260 `GroupeEngagementPhrases`: what is left, as the reader reads it.
  it('names who must sign to a reader who does not, and who signed', () => {
    const both = ['Hugues Montclar', 'Aurélie Montclar']
    const sentence = (signatures: Partial<PendingCommitment['signatures']>) => {
      const p = pending({ signatures: { ...pending({}).signatures, ...signatures } })
      return flat(bannerOf(entity(p), p, x).body)
    }
    expect(sentence({ left: both })).toBe(
      '1vest Scale-up Fund IV, pour Corbélie Participations SAS. Doivent signer : Hugues Montclar et Aurélie Montclar.',
    )
    const signed = { done: 1, lastAt: '2026-12-15T10:00:00Z' }
    expect(
      sentence({
        ...signed,
        left: ['Aurélie Montclar'],
        lastBy: { name: 'Hugues Montclar', you: false },
      }),
    ).toBe(
      '1vest Scale-up Fund IV, pour Corbélie Participations SAS. Hugues Montclar a signé le 15/12/2026. Reste à signer : Aurélie Montclar.',
    )
    expect(
      sentence({ ...signed, youLeft: true, lastBy: { name: 'Aurélie Montclar', you: false } }),
    ).toBe(
      '1vest Scale-up Fund IV, pour Corbélie Participations SAS. Aurélie Montclar a signé le 15/12/2026. Votre signature est attendue.',
    )
    expect(sentence({ needed: 1, left: both })).toBe(
      '1vest Scale-up Fund IV, pour Corbélie Participations SAS. Une seule signature suffit : Hugues Montclar ou Aurélie Montclar.',
    )
  })

  it('says who signed and when when one signature is enough, and its fund row', () => {
    const at = '2026-12-16T10:00:00Z'
    const mine = pending({
      fund: PB,
      amount: 200_000_000,
      state: 'to_accept',
      signatures: {
        ...pending({}).signatures,
        needed: 1,
        done: 1,
        lastAt: at,
        lastBy: { name: 'Hugues Montclar', you: true },
      },
    })
    const entitySc = sc([mine])
    expect(flat(bannerOf(entitySc, mine, x).body)).toBe(
      '1vest Climate Transition, pour SC Montclar Patrimoine : signé par vous le 16/12/2026. Une seule signature engage cette entité. 1vest examine l’engagement et vous écrit dès qu’il est confirmé. Rien n’est à faire de votre côté.',
    )
    const hers = {
      ...mine,
      signatures: { ...mine.signatures, lastBy: { name: 'Aurélie Montclar', you: false } },
    }
    expect(flat(bannerOf(entitySc, hers, x).body)).toContain(
      ': signé par Aurélie Montclar le 16/12/2026.',
    )
    expect(flat(entityCommitments(entitySc, x))).toBe(
      '3 000 000,00 €, confirmé ; 2 000 000,00 €, signé, en attente d’acceptation par 1vest',
    )
    expect(table([entitySc])).toEqual([
      `${SC} | figures`,
      '1vest Direct Lending VIII | figures',
      '1vest Climate Transition | Engagement de 2 000 000 € signé, en attente d’acceptation par 1vest. Il compte dans les chiffres une fois accepté.',
    ])
  })

  it('lists two states in the key fact, the banners waiting on the team first', () => {
    const accept = pending({
      subscriptionId: 's2',
      fund: PB,
      amount: 200_000_000,
      state: 'to_accept',
      signatures: {
        ...pending({}).signatures,
        needed: 1,
        done: 1,
        lastAt: '2026-12-16T10:00:00Z',
        lastBy: { name: 'Hugues Montclar', you: true },
      },
    })
    const incomplete = pending({
      state: 'to_complete',
      missing: { documents: 2, declarations: 1, shareClass: false, amount: false },
    })
    const entities = [sc([accept]), entity(incomplete)]
    const fact = commitmentsFact(entities, x)
    expect([flat(fact.value), flat(fact.sub ?? '')]).toEqual([
      '10 000 000,00 €',
      'dont 7 000 000,00 € pas encore confirmés : 5 000 000,00 € à compléter avant signature, 2 000 000,00 € en attente d’acceptation par 1vest',
    ])
    const open = unconfirmed(entities)
    expect(open.map((o) => o.pending.state)).toEqual(['to_complete', 'to_accept'])
    // A commitment the reader has signed waits on the others: after the reader's own actions.
    const signed = pending({
      subscriptionId: 's3',
      signatures: {
        ...pending({}).signatures,
        done: 1,
        youLeft: false,
        left: ['Aurélie Montclar'],
      },
    })
    const mine = pending({
      subscriptionId: 's4',
      signatures: { ...pending({}).signatures, youLeft: true, left: ['Aurélie Montclar'] },
    })
    expect(
      unconfirmed([sc([accept, signed]), entity(mine)]).map((o) => o.pending.subscriptionId),
    ).toEqual(['s4', 's3', 's2'])
    const short = open.map((o) => flat(bannerOf(o.entity, o.pending, x, open.length > 1).body))
    expect(short).toEqual([
      '1vest Scale-up Fund IV, pour Corbélie Participations SAS. Avant les signatures : 2 documents du fonds à ouvrir et 1 groupe de déclarations à accepter.',
      '1vest Climate Transition, pour SC Montclar Patrimoine : signé par vous le 16/12/2026. Rien n’est à faire de votre côté.',
    ])
    // The entity with figures first, its commitment under its funds, then the other.
    expect(table(entities)).toEqual([
      `${SC} | figures`,
      '1vest Direct Lending VIII | figures',
      '1vest Climate Transition | Engagement de 2 000 000 € signé, en attente d’acceptation par 1vest. Il compte dans les chiffres une fois accepté.',
      'Corbélie Participations SAS | Aucun engagement confirmé. Un engagement de 5 000 000 € dans 1vest Scale-up Fund IV est à compléter avant signature : 2 documents à ouvrir, 1 groupe de déclarations.',
    ])
  })

  it('always says what is left, and writes or counts no amount not yet set', () => {
    const unset = pending({
      state: 'to_complete',
      amount: null,
      missing: { documents: 0, declarations: 0, shareClass: true, amount: true },
    })
    const banner = bannerOf(entity(unset), unset, x)
    expect(flat(banner.body)).toBe(
      '1vest Scale-up Fund IV, pour Corbélie Participations SAS. Avant les signatures : la part et le montant de l’engagement à confirmer.',
    )
    const fact = commitmentsFact([sc([]), entity(unset)], x)
    expect([flat(fact.value), flat(fact.sub ?? '')]).toEqual([
      '3 000 000,00 €',
      'plus 1 engagement à compléter avant signature, montant à confirmer',
    ])
    expect(flat(entityCommitments(entity(unset), x))).toBe(
      'Montant à confirmer, à compléter avant signature',
    )
    expect(row(unset)).toBe(
      'Aucun engagement confirmé. Un engagement dans 1vest Scale-up Fund IV est à compléter avant signature : part et montant à confirmer.',
    )
    const amountOnly = pending({
      state: 'to_complete',
      amount: null,
      missing: { documents: 1, declarations: 0, shareClass: false, amount: true },
    })
    expect(row(amountOnly)).toBe(
      'Aucun engagement confirmé. Un engagement dans 1vest Scale-up Fund IV est à compléter avant signature : 1 document à ouvrir, montant à confirmer.',
    )
    expect(flat(bannerOf(entity(amountOnly), amountOnly, x).body)).toContain(
      'Avant les signatures : 1 document du fonds à ouvrir et le montant de l’engagement à confirmer.',
    )
    // 1vest's amount alone left to confirm (#721 point 26): never an empty list.
    const toConfirm = pending({
      state: 'to_complete',
      missing: {
        documents: 0,
        declarations: 0,
        shareClass: false,
        amount: false,
        amountConfirmation: true,
      },
    })
    expect(row(toConfirm).endsWith('à compléter avant signature : montant à confirmer.')).toBe(true)
  })
})

// D1 v257 `GroupeSansValeur` (#647): a value not communicated stays empty, never 0,00 €.
describe('figures before a fund communicates a value', () => {
  const PD8 = { id: 'pd8', name: '1vest Direct Lending VIII' }
  const G4 = { id: 'g4', name: '1vest Scale-up Fund IV' }
  const nothing = (name: string, holderId: string): GroupEntity => ({
    ...entity(pending({})),
    holderId,
    name,
    pending: [],
  })
  const unvalued = (fund: typeof PD8, committed: number, called: number) => ({
    ...zero,
    committed,
    called,
    uncalled: committed - called,
    paidIn: called,
    value: null,
    unvalued: [fund],
    dpi: 0,
  })
  /** Each row of the table, its cells' text (a screen reader's included), and the notes. */
  const render = (view: GroupView) => {
    const html = renderToStaticMarkup(
      <GroupFigureTable view={view} funds exportHref="/groupe/export" x={x} />,
    )
    const text = (h: string) =>
      flat(h.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '’'))
        .replace(/\s+/g, ' ')
        .trim()
    const rows = [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)]
      .slice(1)
      .map(([, row]) =>
        [...(row ?? '').matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map(([, c]) => text(c ?? '')),
      )
    const caption = text(/<caption[^>]*>(.*?)<\/caption>/.exec(html)?.[1] ?? '')
    const notes = [
      ...(/iv-perf__notes">(.*?)<\/div>/.exec(html)?.[1] ?? '').matchAll(/<p>(.*?)<\/p>/g),
    ].map(([, p]) => text(p ?? ''))
    return { rows, caption, notes, html }
  }
  const WAITS = '— pas encore calculé'

  it('says « Pas encore communiquée » before any value, with the sums of the day', () => {
    const line = unvalued(PD8, 300_000_000, 60_000_000)
    const view: GroupView = {
      group: { id: 'g1', name: 'Groupe Montclar' },
      reader: { groupRole: 'team_admin' },
      figuresAt: null,
      today: '2025-08-20',
      entities: [
        nothing('Corbélie Participations SAS', 'h1'),
        { ...nothing(SC, 'h2'), committed: 300_000_000 },
      ],
      lines: [
        {
          ...line,
          calls: 1,
          distributions: 0,
          confirmedAt: null,
          holderId: 'h2',
          fund: { ...PD8, shortName: null },
          figuresAt: null,
          simulated: false,
        },
      ],
      byEntity: [{ ...line, holderId: 'h2' }],
      total: line,
      simulated: false,
      contact: null,
    }
    const value = valueFact(view, x)
    expect([flat(value.value), value.sub]).toEqual([
      'Pas encore communiquée',
      'aucun fonds n’a encore communiqué de valeur',
    ])
    const facts = commitmentsFact(view.entities, x, 1)
    expect([flat(facts.value), facts.sub]).toEqual(['3 000 000,00 €', '1 engagement confirmé'])
    const cells = [
      '3 000 000 €',
      '600 000 €',
      '2 400 000 €',
      '0 €',
      'Non communiquée',
      '0,00x',
      WAITS,
      WAITS,
      WAITS,
    ]
    const { rows, caption, notes } = render(view)
    expect(caption).toBe('Chiffres par entité et par fonds, au 20/08/2025')
    expect(rows).toEqual([
      [SC, ...cells],
      ['1vest Direct Lending VIII', ...cells],
      ['Corbélie Participations SAS', 'Aucun engagement.'],
      ['Total du groupe', ...cells],
    ])
    expect(notes).toEqual([
      'Chiffres nets de frais, au 20/08/2025. Aucun fonds n’a encore communiqué de valeur : la valeur restante, le RVPI, le TVPI et le TRI net s’affichent avec la première valeur communiquée. Les autres chiffres reposent sur les sommes appelées et distribuées.',
      'Les performances passées ne préjugent pas des performances futures.',
    ])
    const card = homeCard(view, x)
    expect([flat(card.value), flat(card.meta)]).toEqual([
      'Pas encore communiquée',
      '1 fonds, qui n’a pas encore communiqué de valeur. Appelé à ce jour : 600 000,00 €.',
    ])
  })

  it('counts no fund on the home before any confirmed line', () => {
    const view: GroupView = {
      group: { id: 'g1', name: 'Groupe Montclar' },
      reader: { groupRole: 'team_admin' },
      figuresAt: null,
      today: '2026-12-16',
      entities: [nothing(SC, 'h2')],
      lines: [],
      byEntity: [{ ...zero, value: null, holderId: 'h2' }],
      total: { ...zero, value: null },
      simulated: false,
      contact: null,
    }
    // D1 v260 `AccueilInstitValeurEtats`: no confirmed commitment, the pending ones said.
    const card = (entities: GroupEntity[]) => {
      const c = homeCard({ ...view, entities }, x)
      return [flat(c.value), flat(c.meta)]
    }
    expect(card([entity(pending({}))])).toEqual([
      'Aucun engagement confirmé',
      '5 000 000,00 € à signer pour Corbélie Participations SAS. La valeur arrive avec le premier engagement accepté par 1vest.',
    ])
    expect(
      card([
        entity(pending({})),
        sc([pending({ fund: PB, amount: 200_000_000, state: 'to_accept' })], 0),
      ]),
    ).toEqual([
      'Aucun engagement confirmé',
      '7 000 000,00 € en attente : 5 000 000,00 € à signer, 2 000 000,00 € en attente d’acceptation par 1vest. La valeur arrive avec le premier engagement accepté par 1vest.',
    ])
    expect(card([nothing(SC, 'h2')])).toEqual([
      'Aucun engagement confirmé',
      'La valeur arrive avec le premier engagement accepté par 1vest.',
    ])
  })

  it('counts the funds that communicated one, names the others, and waits for their ratios', () => {
    const debt = {
      ...zero,
      committed: 300_000_000,
      called: 135_000_000,
      uncalled: 165_000_000,
      paidIn: 135_000_000,
      distributed: 2_700_000,
      value: 141_200_000,
      dpi: 0.02,
      rvpi: 1.05,
      tvpi: 1.07,
      yearlyReturnBp: 830,
    }
    const growth = unvalued(G4, 500_000_000, 75_000_000)
    const view: GroupView = {
      group: { id: 'g1', name: 'Groupe Montclar' },
      reader: { groupRole: 'team_admin' },
      figuresAt: { from: '2026-09-30', to: '2026-09-30' },
      today: '2027-01-15',
      entities: [
        { ...nothing('Corbélie Participations SAS', 'h1'), committed: 500_000_000 },
        { ...nothing(SC, 'h2'), committed: 300_000_000 },
      ],
      lines: [
        {
          ...growth,
          calls: 1,
          distributions: 0,
          confirmedAt: null,
          holderId: 'h1',
          fund: { ...G4, shortName: null },
          figuresAt: null,
          simulated: false,
        },
        {
          ...debt,
          calls: 3,
          distributions: 1,
          confirmedAt: null,
          holderId: 'h2',
          fund: { ...PD8, shortName: null },
          figuresAt: '2026-09-30',
          simulated: false,
        },
      ],
      byEntity: [
        { ...growth, holderId: 'h1' },
        { ...debt, holderId: 'h2' },
      ],
      total: {
        ...debt,
        committed: 800_000_000,
        called: 210_000_000,
        uncalled: 590_000_000,
        paidIn: 210_000_000,
        dpi: 0.01,
        rvpi: null,
        tvpi: null,
        yearlyReturnBp: null,
        unvalued: [G4],
      },
      simulated: false,
      contact: null,
    }
    const value = valueFact(view, x)
    expect([flat(value.value), flat(value.sub ?? '')]).toEqual([
      '1 412 000,00 €',
      'au 30/09/2026, 1 fonds sur 2 : 1vest Scale-up Fund IV n’a pas encore communiqué de valeur',
    ])
    // The home's card (D1 v260 `AccueilInstitValeurEtats`).
    expect(flat(homeCard(view, x).meta)).toBe(
      '1 fonds sur 2, à la dernière valeur communiquée, datée du 30/09/2026. 1vest Scale-up Fund IV n’a pas encore communiqué de valeur.',
    )
    const waiting = (funds: { id: string; name: string }[]) =>
      flat(
        homeCard(
          {
            ...view,
            lines: [
              ...view.lines,
              ...funds.map((f) => ({
                ...(view.lines[0] as GroupLine),
                fund: { ...f, shortName: null },
              })),
            ],
            total: { ...view.total, unvalued: funds },
          },
          x,
        ).meta,
      )
    expect(waiting([G4, PB])).toBe(
      '1 fonds sur 3, à la dernière valeur communiquée, datée du 30/09/2026. Pas encore de valeur pour 1vest Scale-up Fund IV et 1vest Climate Transition.',
    )
    const four = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: `Fonds ${id}` }))
    expect(waiting(four)).toBe(
      '2 fonds sur 6, à la dernière valeur communiquée, datée du 30/09/2026. Pas encore de valeur pour 4 fonds.',
    )
    expect(commitmentsFact(view.entities, x, 2).sub).toBe('tous confirmés')
    const { rows, caption, notes, html } = render(view)
    // The amount shown, the funds it leaves out read only (D1 v257 `GroupeSansValeur`).
    expect(
      /<td class="is-num">1.412.000.€<span class="iv-sr">, sans 1vest Scale-up Fund IV<\/span><\/td>/.test(
        html,
      ),
    ).toBe(true)
    expect(caption).toBe(
      'Chiffres par entité et par fonds : sommes au 15/01/2027, valeurs au 30/09/2026',
    )
    const growthCells = [
      '5 000 000 €',
      '750 000 €',
      '4 250 000 €',
      '0 €',
      'Non communiquée',
      '0,00x',
      WAITS,
      WAITS,
      WAITS,
    ]
    expect(rows.at(-1)).toEqual([
      'Total du groupe',
      '8 000 000 €',
      '2 100 000 €',
      '5 900 000 €',
      '27 000 €',
      // The funds left out are read, not shown (`iv-sr`).
      '1 412 000 € , sans 1vest Scale-up Fund IV',
      '0,01x',
      WAITS,
      WAITS,
      WAITS,
    ])
    expect(rows.slice(0, 2)).toEqual([
      [
        SC,
        '3 000 000 €',
        '1 350 000 €',
        '1 650 000 €',
        '27 000 €',
        '1 412 000 €',
        '0,02x',
        '1,05x',
        '1,07x',
        '8,3 %',
      ],
      [
        '1vest Direct Lending VIII',
        '3 000 000 €',
        '1 350 000 €',
        '1 650 000 €',
        '27 000 €',
        '1 412 000 €',
        '0,02x',
        '1,05x',
        '1,07x',
        '8,3 %',
      ],
    ])
    expect(rows.slice(2, 4)).toEqual([
      ['Corbélie Participations SAS', ...growthCells],
      ['1vest Scale-up Fund IV', ...growthCells],
    ])
    expect(notes.slice(0, 2)).toEqual([
      'Chiffres nets de frais. Valeurs : la dernière communiquée par chaque fonds, datée du 30/09/2026. 1vest Scale-up Fund IV n’a pas encore communiqué de valeur : la valeur restante du groupe ne le compte pas, et le RVPI, le TVPI et le TRI net du groupe s’affichent quand chaque fonds a communiqué la sienne.',
      'Les rendements sont à date tant qu’un fonds n’a pas tout distribué : ils reposent en partie sur une valeur, pas seulement sur des sommes versées.',
    ])
  })
})

describe('« Voir cette entité » (INV-70, D1 v269 `Groupe`, `GroupeEngagementEtats`)', () => {
  it('leads to the signatures of a commitment not yet confirmed, else to « Portefeuille »', async () => {
    const { seeHref } = await import('@/lib/group')
    for (const state of ['to_complete', 'to_sign', 'to_accept'] as const)
      expect(seeHref(entity(pending({ subscriptionId: 's9', state })))).toBe(
        '/engagement/s9/signatures',
      )
    // Two at once: the one that waits on the team first.
    const both = {
      ...entity(pending({})),
      pending: [
        pending({ subscriptionId: 'later', state: 'to_accept' }),
        pending({ subscriptionId: 'first', state: 'to_complete' }),
      ],
    }
    expect(seeHref(both)).toBe('/engagement/first/signatures')
    // Everything confirmed: its detail in « Portefeuille »; no commitment at all: no button.
    expect(seeHref({ ...entity(pending({})), pending: [], committed: 300_000_000 })).toBe(
      '/engagements?entite=h1',
    )
    expect(seeHref({ ...entity(pending({})), pending: [] })).toBeNull()
  })

  it('opens « Dossier de l’entité » by its holder once the entity has a file (v275 `Groupe`)', async () => {
    const { dossierHref } = await import('@/lib/group')
    expect(dossierHref(entity(pending({})))).toBeNull()
    const filed = {
      ...entity(pending({})),
      file: { status: 'draft', approvedAt: null, nextReviewAt: null },
    }
    expect(dossierHref(filed)).toBe('/entites/h1/dossier')
  })
})
