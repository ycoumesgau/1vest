import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Fund, Subscription, TimelineLine } from '@/lib/core'
import type { Signatories, Tunnel, Vehicle } from '@/lib/tunnel'

// INV-68 « Récapitulatif et signatures » as a page (D1 v269 `SignaturesEntite`,
// `…Engagement`, `…Acceptation`, `…Confirme`): the summary, the signatories with the rule, the
// reader's own reading and signature when it is theirs, the signed form after the last one.

const read = vi.hoisted(() => ({
  tunnel: null as unknown,
  vehicle: null as unknown,
  signatories: null as unknown,
  sub: null as unknown,
  readings: null as unknown,
  fund: null as unknown,
  timeline: [] as unknown[],
}))
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
vi.mock('@1vest/portal/native/server', () => ({
  signingDevice: async () => null,
  faceIdConfirmation: vi.fn(),
  challengeFor: vi.fn(),
  registerDevice: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
  notFound: () => {
    throw new Error('not found')
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('./actions', () => ({
  recordReading: vi.fn(),
  requestCode: vi.fn(),
  sign: vi.fn(),
  signWithFaceId: vi.fn(),
}))
vi.mock('@/lib/download', () => ({ downloadUrl: vi.fn() }))
vi.mock('@/lib/tunnel', async (load) => {
  const real = await load<typeof import('@/lib/tunnel')>()
  return {
    ...real,
    readTunnel: async () => read.tunnel,
    readVehicle: async () => read.vehicle,
    readSignatories: async () => read.signatories,
  }
})
vi.mock('@/lib/core', async (load) => {
  const real = await load<typeof import('@/lib/core')>()
  return {
    ...real,
    api: {
      ...real.api,
      subscription: async () => read.sub,
      timeline: async () => read.timeline as TimelineLine[],
      fund: async () => read.fund,
      readings: async () => read.readings,
    },
  }
})
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
const { default: Page } = await import('./page')

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const nb = /[\u00a0\u202f]/g
const GROUPS = [
  'risks',
  'documents',
  'capital_calls',
  'tax',
  'source_of_funds',
  'investor_category',
]
type Phase = Tunnel['phases'][number]
const phases = (signatures: Phase['state'], acceptance: Phase['state']): Phase[] => [
  { key: 'vehicle', state: 'done', lockedBy: null },
  { key: 'entity_file', state: 'done', lockedBy: null },
  { key: 'commitment', state: signatures === 'locked' ? 'current' : 'done', lockedBy: null },
  {
    key: 'signatures',
    state: signatures,
    lockedBy: signatures === 'locked' ? 'commitment' : null,
  },
  {
    key: 'acceptance',
    state: acceptance,
    lockedBy: acceptance === 'locked' ? 'signatures' : null,
  },
]
const tunnel = (over: Partial<Tunnel> = {}): Tunnel => ({
  subscriptionId: ID,
  reference: 'S-1',
  status: 'compliance_approved',
  fund: { id: 'f-1', name: '1vest Scale-up Fund IV' },
  entity: { holderId: 'h-sas', name: 'Corbélie Participations SAS' },
  phases: phases('current', 'locked'),
  current: 'signatures',
  commitment: { complete: true, missing: [] },
  expected: { party: 'you', phase: 'signatures', items: { toRead: 1, signature: 1 } },
  contact: { name: 'Grégoire Aubertin-Lesueur', email: 'g@exemple.fr', phone: null },
  ...over,
})
const signer = (over: Partial<Signatories['signers'][number]>) => ({
  name: 'Hugues Montclar',
  role: 'president',
  civility: 'M.',
  you: false,
  state: 'signed' as const,
  signedAt: '2026-12-15T15:02:00Z',
  method: 'face_id' as const,
  ...over,
})
const signatories = (over: Partial<Signatories> = {}): Signatories => ({
  rule: { needed: 2, done: 1 },
  signers: [
    signer({}),
    signer({
      name: 'Aurélie Montclar',
      role: 'chief_executive',
      civility: 'Mme',
      you: true,
      state: 'to_sign',
      signedAt: null,
      method: null,
    }),
  ],
  engagement: {
    amountConfirmedBy: { name: 'Paul Estève', at: '2026-12-01T10:00:00Z' },
    categoryDecidedAt: '2026-12-14T10:00:00Z',
    declarationsAcceptedAt: '2026-12-16T09:11:00Z',
    declarationsAcceptedBy: { name: 'Aurélie Montclar', you: true },
  },
  paper: null,
  signedForm: null,
  acceptance: null,
  ...over,
})
const vehicle = {
  subscriptionId: ID,
  chosen: 'h-sas',
  chosenAt: '2026-11-23T10:00:00Z',
  chosenBy: 'Paul Estève',
  chosenByYou: false,
  entities: [
    {
      holderId: 'h-sas',
      name: 'Corbélie Participations SAS',
      file: { status: 'approved', approvedAt: '2026-12-14T10:00:00Z', sentAt: null },
    },
  ],
} as unknown as Vehicle
const sub = {
  id: ID,
  fundId: 'f-1',
  shareClassId: 'c-i',
  channel: 'institutional',
  amount: 500_000_000,
  currency: 'EUR',
  status: 'compliance_approved',
  declarationsAccepted: GROUPS.map((key) => ({
    key,
    acceptedAt: '2026-12-02T10:05:00Z',
    version: '2026-12',
  })),
  updatedAt: '2026-12-16T09:58:00Z',
  actions: [],
} as unknown as Subscription
const declared = (name: string, groups: readonly string[], at = '2026-12-02T10:05:00Z') => ({
  id: `t-${name}-${groups.join('-')}`,
  action: 'subscription.declarations_accepted',
  actorUserId: undefined,
  actorName: name,
  actorSide: 'investor',
  onBehalfOfHolderId: null,
  source: 'investor',
  before: null,
  after: { groups: [...groups] },
  reason: null,
  occurredAt: at,
})
const reading = (category: string, readAt: string | null) => ({
  category,
  documentId: category === 'subscription_form' ? null : `d-${category}`,
  title: category,
  version: 'v1',
  pages: 9,
  page: readAt ? 9 : 0,
  readAt,
})

beforeEach(() => {
  read.timeline = []
  read.tunnel = tunnel()
  read.vehicle = vehicle
  read.signatories = signatories()
  read.sub = sub
  read.fund = {
    id: 'f-1',
    name: '1vest Scale-up Fund IV',
    horizonYears: 10,
    shareClasses: [{ id: 'c-i', code: 'I' }],
    documents: [],
  } as unknown as Fund
  read.readings = [
    reading('kid', '2026-12-16T08:58:00Z'),
    reading('regulation', '2026-12-16T09:04:00Z'),
    reading('subscription_form', null),
  ]
})
const page = async () => {
  document.body.innerHTML = renderToStaticMarkup(
    await Page({ params: Promise.resolve({ id: ID }) }),
  )
  return document.body
}
const text = (node: Element | null | undefined) => node?.textContent?.replace(nb, ' ').trim()

describe('INV-68, a signatory with their signature to give (D1 v269 `SignaturesEntite`)', () => {
  it('says what is left, and the rule', async () => {
    const body = await page()
    expect(text(body.querySelector('.iv-journey__title'))).toBe('Récapitulatif et signatures')
    expect(text(body.querySelector('.inv-tunnel > .iv-t-subhead'))).toBe(
      '1vest a approuvé le dossier de Corbélie Participations SAS le 14/12/2026. Les statuts de l’entité demandent deux signataires : il reste votre signature.',
    )
    expect(text(body.querySelector('.iv-sign__rule'))).toBe(
      'Signature conjointe : deux signataires requis. 1 signature sur 2.',
    )
    const band = body.querySelector('.iv-whoacts--band')
    expect(text(band)).toBe('À vous : 1 document à lire, 1 signature à donner Lire le document')
    expect(band?.querySelector('a')?.getAttribute('href')).toBe('#h-sign')
  })

  it('lists each signatory, how and when they signed', async () => {
    const body = await page()
    const rows = [...body.querySelectorAll('.iv-signer')].map((row) =>
      ['.iv-signer__name', '.iv-signer__meta', '.iv-badge'].map((c) => text(row.querySelector(c))),
    )
    expect(rows).toEqual([
      ['Hugues Montclar', 'Président. Signé le 15/12/2026 à 16:02, avec Face ID', 'Signé'],
      ['Aurélie Montclar', 'Directrice générale. À vous de signer', 'À signer'],
    ])
  })

  it('reads before signing: the form left, the gesture locked', async () => {
    const body = await page()
    const titles = [...body.querySelectorAll('.iv-list--toread .iv-docrow__title')].map(text)
    expect(titles).toEqual([
      'Document d’informations clés Lu',
      'Règlement du fonds Lu',
      'Bulletin de souscription',
    ])
    expect(text(body.querySelector('.iv-sign__count'))).toBe('Encore 1 document à lire')
    expect(body.querySelector('.iv-sign__go .iv-button')?.getAttribute('aria-disabled')).toBe(
      'true',
    )
  })

  it('shows the commitment as it is signed', async () => {
    read.timeline = [declared('Aurélie Montclar', GROUPS)]
    const body = await page()
    const kv = text(body.querySelector('[aria-labelledby="h-eng"] .iv-kv'))
    expect(kv).toContain('Corbélie Participations SASChoisie par Paul Estève, le 23/11/2026')
    expect(kv).toContain('5 000 000,00 €Indiqué par 1vest')
    expect((kv ?? '').includes('confirmé par')).toBe(false)
    expect(kv).toContain('Décidée par 1vest le 14/12/2026')
    expect(text(body.querySelector('.iv-confirm__done'))).toBe(
      'Déclarations acceptées par vous, au nom de l’entité, le 16/12/2026 à 10:11 : risques et durée, documents, appels de fonds, fiscalité, origine des fonds, catégorie d’investisseur. Chaque signature les confirme.',
    )
    expect(text(body.querySelector('[aria-labelledby="h-dos"] .iv-badge'))).toBe(
      'Validé par 1vest le 14/12/2026',
    )
  })

  it('says a co-signatory their signature confirms the preparer’s declarations (#927)', async () => {
    read.timeline = [declared('Paul Estève', GROUPS)]
    const by = { name: 'Paul Estève', you: false }
    read.signatories = signatories({
      engagement: { ...signatories().engagement, declarationsAcceptedBy: by },
    })
    const said = async () => text((await page()).querySelector('.iv-confirm__done'))
    expect(await said()).toBe(
      'Déclarations acceptées au nom de l’entité par Paul Estève le 16/12/2026 à 10:11 : risques et durée, documents, appels de fonds, fiscalité, origine des fonds, catégorie d’investisseur. Votre signature les confirme.',
    )
    // A reader who signs nothing: each signature confirms them.
    read.signatories = signatories({
      signers: [signer({})],
      engagement: { ...signatories().engagement, declarationsAcceptedBy: by },
    })
    expect((await said())?.endsWith('Chaque signature les confirme.')).toBe(true)
  })

  it('names no one for the declarations when the groups were accepted by two people', async () => {
    read.timeline = [
      declared('Aurélie Montclar', GROUPS.slice(0, 5)),
      declared('Aurélie Montclar', GROUPS.slice(5), '2026-12-02T10:05:00Z'),
    ].map((l, i) => (i === 1 ? { ...l, actorName: 'Paul Estève' } : l))
    const body = await page()
    expect(text(body.querySelector('.iv-confirm__done'))).toBe(
      'Déclarations acceptées le 16/12/2026 : risques et durée, documents, appels de fonds, fiscalité, origine des fonds, catégorie d’investisseur',
    )
  })
})

describe('INV-68, a reader who does not sign here', () => {
  it('shows the signatories and no gesture', async () => {
    read.tunnel = tunnel({
      expected: {
        party: 'colleague',
        phase: 'signatures',
        names: ['Aurélie Montclar'],
        since: '2026-12-15',
      },
    })
    read.signatories = signatories({
      signers: signatories().signers.map((s) => ({ ...s, you: false })),
    })
    const body = await page()
    expect(body.querySelector('.iv-list--toread')).toBeNull()
    expect(body.querySelector('.iv-sign__go')).toBeNull()
    expect(text(body.querySelector('.inv-tunnel > .iv-t-subhead'))).toContain(
      'il reste la signature de Aurélie Montclar.',
    )
  })
})

describe('INV-68, the commitment not complete yet (`SignaturesEntiteEngagement`)', () => {
  it('says the signatures wait, and leads back to the commitment', async () => {
    read.tunnel = tunnel({
      phases: phases('locked', 'locked'),
      current: 'commitment',
      commitment: {
        complete: false,
        missing: ['opened:kid', 'declaration:tax', 'declaration:risks'],
      },
      expected: {
        party: 'you',
        phase: 'commitment',
        items: { commitment: ['opened:kid', 'declaration:tax', 'declaration:risks'] },
      },
    })
    read.signatories = signatories({
      rule: { needed: 2, done: 0 },
      signers: signatories().signers.map((s) => ({
        ...s,
        state: 'not_open' as const,
        signedAt: null,
        method: null,
      })),
    })
    read.sub = { ...sub, declarationsAccepted: sub.declarationsAccepted?.slice(0, 4) }
    const body = await page()
    expect(text(body.querySelector('.inv-tunnel > .iv-t-subhead'))).toBe(
      '1vest a approuvé le dossier de Corbélie Participations SAS le 14/12/2026. Les signatures s’ouvrent une fois l’engagement complet.',
    )
    expect(text(body.querySelector('.iv-sign__rule'))).toBe(
      'Signature conjointe : deux signataires requis. 0 signature sur 2.',
    )
    expect([...body.querySelectorAll('.iv-signer .iv-badge')].map(text)).toEqual([
      'Pas encore ouverte',
      'Pas encore ouverte',
    ])
    const banner = body.querySelector('[aria-labelledby="h-sign"] .iv-banner')
    expect(text(banner)).toContain(
      'Il reste 1 document à ouvrir et 2 groupes de déclarations à accepter. Les signataires reçoivent leur invitation dès que l’engagement est complet.',
    )
    expect(banner?.querySelector('a')?.getAttribute('href')).toBe(`/engagement/${ID}/engagement`)
    expect(text(body.querySelector('[aria-labelledby="h-eng"] .iv-t-footnote'))).toBe(
      'Engagement à compléter Déclarations : 4 groupes acceptés sur 6. Compléter l’engagement',
    )
    expect(body.querySelector('.iv-sign__go')).toBeNull()
  })

  it('counts 1vest’s amount to confirm when it alone is left (#721 point 26)', async () => {
    read.tunnel = tunnel({
      phases: phases('locked', 'locked'),
      current: 'commitment',
      commitment: { complete: false, missing: ['amount_confirmation'] },
      expected: {
        party: 'you',
        phase: 'commitment',
        items: { commitment: ['amount_confirmation'] },
      },
    })
    const body = await page()
    expect(text(body.querySelector('[aria-labelledby="h-sign"] .iv-banner'))).toContain(
      'Il reste 1 montant à confirmer. Les signataires reçoivent',
    )
  })

  it('goes back to the tunnel’s current screen for another lock', async () => {
    read.tunnel = tunnel({
      phases: phases('locked', 'locked').map((p) =>
        p.key === 'signatures' ? { ...p, lockedBy: 'file_approval' as const } : p,
      ),
      current: 'commitment',
    })
    await expect(page()).rejects.toThrow(`redirect /engagement/${ID}/engagement`)
  })
})

describe('INV-68, after the last signature (`SignaturesEntiteAcceptation`, `…Confirme`)', () => {
  const allSigned = signatories({
    rule: { needed: 2, done: 2 },
    signers: [
      signer({}),
      signer({
        name: 'Aurélie Montclar',
        role: 'chief_executive',
        civility: 'Mme',
        you: true,
        signedAt: '2026-12-16T09:14:00Z',
        method: 'email_code',
      }),
    ],
    signedForm: { documentId: 'd-form', pages: 9, signedAt: '2026-12-16T09:14:00Z' },
    acceptance: { since: '2026-12-16T09:14:00Z', confirmedAt: null },
  })

  it('says 1vest reviews it, and gives the signed form', async () => {
    read.tunnel = tunnel({
      phases: phases('done', 'current'),
      current: 'acceptance',
      expected: {
        party: 'onevest',
        phase: 'acceptance',
        team: 'middle_office',
        since: '2026-12-16',
      },
    })
    read.signatories = allSigned
    const body = await page()
    expect(text(body.querySelector('.iv-whoacts--band'))).toContain(
      '1vest examine votre engagement depuis le 16/12/2026',
    )
    expect(text(body.querySelector('.iv-sign__rule'))).toBe(
      'Signature conjointe : 2 signatures sur 2.',
    )
    expect(text(body.querySelector('.iv-confirm__done'))).toContain(
      'Déclarations acceptées le 16/12/2026, confirmées par chaque signataire en signant',
    )
    expect(text(body.querySelector('.iv-docrow__title'))).toBe('Bulletin de souscription signé')
    expect(text(body.querySelector('.iv-docrow__meta'))).toBe('PDF · 9 pages · signé le 16/12/2026')
    expect(text(body)).toContain('Cette page se lit seulement : plus rien ne s’y modifie.')
    expect(body.querySelector('.iv-docrow button')?.getAttribute('aria-label')).toBe(
      'Télécharger Bulletin de souscription signé',
    )
    expect(body.querySelector('.iv-sign__go')).toBeNull()
  })

  it('names who entered an amount the team changed, never « Indiqué par 1vest »', async () => {
    read.timeline = [
      {
        id: 't1',
        action: 'subscription.amount_set',
        actorUserId: 'u-paul',
        actorName: 'Paul Estève',
        actorSide: 'investor',
        onBehalfOfHolderId: null,
        source: 'investor',
        before: null,
        after: { amount: 500_000_000 },
        reason: null,
        occurredAt: '2026-12-01T10:00:00Z',
      },
    ]
    const body = await page()
    const kv = text(body.querySelector('[aria-labelledby="h-eng"] .iv-kv')) ?? ''
    expect(kv.includes('5 000 000,00 €Saisi par Paul Estève le 01/12/2026')).toBe(true)
    expect(kv.includes('€Indiqué par 1vest')).toBe(false)
  })

  it('says 1vest’s amount confirmed by the team (v269, #721 point 25.6)', async () => {
    read.timeline = [
      {
        id: 't1',
        action: 'subscription.amount_confirmed',
        actorUserId: 'u-paul',
        actorName: 'Paul Estève',
        actorSide: 'investor',
        onBehalfOfHolderId: null,
        source: 'investor',
        before: null,
        after: { amount: 500_000_000 },
        reason: null,
        occurredAt: '2026-12-01T10:00:00Z',
      },
    ]
    const body = await page()
    const kv = text(body.querySelector('[aria-labelledby="h-eng"] .iv-kv')) ?? ''
    expect(
      kv.includes('5 000 000,00 €Indiqué par 1vest, confirmé par Paul Estève le 01/12/2026'),
    ).toBe(true)
  })

  it('says the confirmation without a name when the history gives none', async () => {
    read.timeline = [
      {
        id: 't1',
        action: 'subscription.amount_confirmed',
        actorUserId: null,
        actorName: null,
        actorSide: 'investor',
        onBehalfOfHolderId: null,
        source: 'investor',
        before: null,
        after: { amount: 500_000_000 },
        reason: null,
        occurredAt: '2026-12-01T10:00:00Z',
      },
    ]
    const body = await page()
    const kv = text(body.querySelector('[aria-labelledby="h-eng"] .iv-kv')) ?? ''
    expect(kv.includes('5 000 000,00 €Indiqué par 1vest, confirmé le 01/12/2026')).toBe(true)
  })

  it('says the commitment confirmed', async () => {
    read.tunnel = tunnel({
      phases: phases('done', 'done'),
      current: null,
      expected: { party: 'none' },
    })
    read.signatories = {
      ...allSigned,
      acceptance: { since: '2026-12-16T09:14:00Z', confirmedAt: '2026-12-17T10:00:00Z' },
    }
    const body = await page()
    expect(text(body.querySelector('.inv-tunnel > .iv-t-subhead'))).toBe(
      '1vest a confirmé l’engagement de Corbélie Participations SAS dans 1vest Scale-up Fund IV le 17/12/2026. Les appels de fonds vous seront adressés à mesure qu’ils sont annoncés.',
    )
    expect(text(body.querySelector('.iv-whoacts--band'))).toContain(
      'Engagement confirmé par 1vest le 17/12/2026',
    )
    const done = body.querySelector('.iv-banner--success')
    expect(
      text(done)?.startsWith(
        'Engagement confirmé5 000 000,00 € engagés par Corbélie Participations SAS.',
      ),
    ).toBe(true)
    expect(done?.querySelector('a')?.getAttribute('href')).toBe('/engagements')
    expect(text(done?.querySelector('a'))).toBe('Voir le portefeuille')
  })
})

describe('INV-68, what the page never says wrong (#897)', () => {
  it('offers the gesture with no declarations of the signatory’s own (D1 v248)', async () => {
    const body = await page()
    expect(body.querySelector('.iv-sign__go')).not.toBeNull()
    expect((text(body) ?? '').includes('Votre signature n’est pas encore ouverte')).toBe(false)
  })

  it('says a signatory the rule no longer needs, and labels each office by civility', async () => {
    read.signatories = signatories({
      rule: { needed: 1, done: 1 },
      signers: [
        // A form signed on paper: `core` gives no method, none is made up.
        signer({ method: null }),
        signer({
          name: 'Aurélie Montclar',
          role: 'chief_executive',
          civility: 'Mme',
          state: 'not_needed',
          signedAt: null,
          method: null,
        }),
        signer({
          name: 'Inès Garnier',
          role: 'treasurer',
          civility: 'Mme',
          state: 'not_open',
          signedAt: null,
          method: null,
        }),
      ],
    })
    const body = await page()
    const metas = [...body.querySelectorAll('.iv-signer__meta')].map(text)
    expect(metas[0]?.startsWith('Président. Signé le 15/12/2026')).toBe(true)
    expect(metas[0]?.includes('code') || metas[0]?.includes('Face ID')).toBe(false)
    // D1 (suite) v11 `SignaturesEntiteEtats`: the reason in the line, a neutral badge.
    expect(metas[1]).toBe(
      'Directrice générale. Sa signature n’est plus nécessaire : la règle est remplie',
    )
    // An office outside the codes `core` names is left unsaid, never printed raw.
    expect(metas[2]).toBe('')
    expect((text(body) ?? '').includes('Non requise')).toBe(true)
  })

  it('names nobody for the declarations, and says the signatories unread, without their read', async () => {
    read.signatories = null
    const body = await page()
    expect(body.querySelector('.iv-confirm__done')).toBeNull()
    expect(body.textContent?.includes('par vous')).toBe(false)
    read.tunnel = tunnel({
      expected: { party: 'colleague', phase: 'signatures', names: ['A'], since: '2026-12-15' },
    })
    const other = await page()
    expect(text(other.querySelector('.iv-banner--warning'))).toContain(
      'La liste des signataires n’a pas pu être lue.',
    )
  })

  it('summarises the entity’s file for its reader, each part with where it came from', async () => {
    read.signatories = signatories({
      fileSummary: {
        approvedAt: '2026-12-14T10:00:00Z',
        identity: {
          legalForm: 'SAS',
          city: 'Lyon',
          siren: '912345678',
          origin: { kind: 'register', names: ['Hugues Montclar'] },
        },
        control: {
          beneficialOwners: 2,
          dismembered: false,
          origin: { kind: 'document', names: [] },
        },
        people: {
          count: 3,
          signatories: 2,
          joint: true,
          origin: { kind: 'document', names: ['Paul Estève', 'Bastien Montclar'] },
        },
        tax: { country: 'FR', kind: 'passive', origin: { kind: 'person', names: ['Paul Estève'] } },
        account: {
          iban: 'FR7630001007941234567890185',
          origin: { kind: 'person', names: ['Paul Estève'] },
        },
      },
    })
    const body = await page()
    const box = body.querySelector('[aria-labelledby="h-dos"]')
    const all = text(box) ?? ''
    expect(all.includes('SAS à Lyon, SIREN (fictif) 912 345 678')).toBe(true)
    expect(all.includes('Repris du registre public, complété par Hugues Montclar')).toBe(true)
    expect(all.includes('2 bénéficiaires effectifs')).toBe(true)
    expect(all.includes('Lu sur un document')).toBe(true)
    expect(
      all.includes(
        '3 personnes, dont 2 signataires conjointsSaisies par Paul Estève et Bastien Montclar',
      ),
    ).toBe(true)
    expect(all.includes('France, entité passive')).toBe(true)
    expect(all.includes('Préparée par Paul Estève')).toBe(true)
    expect(all.includes('Saisi par Paul Estève')).toBe(true)
    // The whole file is phase 2's screen (INV-61).
    expect(box?.querySelector('a')?.getAttribute('href')).toBe(`/engagement/${ID}/dossier`)
  })

  it('shows no summary to a reader without the file’s read', async () => {
    read.signatories = signatories({ fileSummary: undefined })
    const body = await page()
    expect(body.querySelector('[aria-labelledby="h-dos"] .iv-box__foot')).toBeNull()
    expect(body.querySelector('[aria-labelledby="h-dos"] .iv-kv')).toBeNull()
  })

  it('says a signed form with no page count without a count', async () => {
    read.tunnel = tunnel({
      phases: phases('done', 'current'),
      current: 'acceptance',
      expected: {
        party: 'onevest',
        phase: 'acceptance',
        team: 'middle_office',
        since: '2026-12-16',
      },
    })
    read.signatories = signatories({
      signedForm: { documentId: 'd-form', pages: null, signedAt: '2026-12-16T09:14:00Z' },
      acceptance: { since: '2026-12-16T09:14:00Z', confirmedAt: null },
    })
    const body = await page()
    expect(text(body.querySelector('.iv-docrow__meta'))).toBe('PDF · signé le 16/12/2026')
  })

  it('holds the gesture while the entity’s file is restricted, and says why (#897)', async () => {
    read.vehicle = {
      ...vehicle,
      entities: vehicle.entities.map((e) => ({ ...e, file: { ...e.file, status: 'restricted' } })),
    } as unknown as Vehicle
    const body = await page()
    expect(body.querySelector('.iv-sign__go')).toBeNull()
    expect(text(body.querySelector('[aria-labelledby="h-sign"] .iv-banner'))).toContain(
      'La signature est suspendueLe dossier de Corbélie Participations SAS attend sa mise à jour',
    )
  })

  it('holds the gesture when core’s tunnel says the file restricted, the file unread (#721 25.2)', async () => {
    read.tunnel = tunnel({ expected: { party: 'none', suspended: 'file_restricted' } })
    read.vehicle = {
      ...vehicle,
      entities: vehicle.entities.map((e) => ({ ...e, file: null })),
    } as unknown as Vehicle
    const body = await page()
    expect(body.querySelector('.iv-sign__go')).toBeNull()
    expect(text(body.querySelector('[aria-labelledby="h-sign"] .iv-banner'))).toContain(
      'La signature est suspendue',
    )
  })

  it('names who updates a restricted file to a signatory, and holds each signature (#721 point 26)', async () => {
    read.signatories = signatories({
      suspended: {
        reason: 'file_restricted',
        updateBy: { name: 'Paul Estève', you: false },
      },
    })
    const body = await page()
    expect(body.querySelector('.iv-sign__go')).toBeNull()
    const banner = body.querySelector('[aria-labelledby="h-sign"] .iv-banner')
    expect(text(banner)).toContain(
      'L’engagement est gardé tel quel. La mise à jour se fait par Paul Estève, qui prépare le dossier de l’entité.',
    )
    expect(banner?.className.includes('iv-banner--warning')).toBe(true)
    expect(banner?.querySelector('a')).toBeNull()
    const metas = [...body.querySelectorAll('.iv-signer__meta')].map(text)
    expect(metas[1]).toBe('Directrice générale. Vous')
    const badges = [...body.querySelectorAll('.iv-signer .iv-badge')].map(text)
    expect(badges).toEqual(['Signé', 'En attente'])
  })

  it('says another signatory’s signature suspended, and no name to the one who updates it', async () => {
    read.signatories = signatories({
      signers: [
        signer({}),
        signer({
          name: 'Aurélie Montclar',
          role: 'chief_executive',
          civility: 'Mme',
          state: 'to_sign',
          signedAt: null,
          method: null,
        }),
      ],
      suspended: { reason: 'file_restricted', updateBy: { name: 'Hugo Castagné', you: true } },
    })
    const body = await page()
    const metas = [...body.querySelectorAll('.iv-signer__meta')].map(text)
    expect(metas[1]).toBe('Directrice générale. Suspendue')
    const banner = text(body.querySelector('[aria-labelledby="h-sign"] .iv-banner'))
    expect((banner ?? '').includes('La mise à jour se fait par')).toBe(false)
  })

  it('says nobody acts once 1vest refused the entity file, the signature not offered (#1009)', async () => {
    read.tunnel = tunnel({
      expected: { party: 'none', suspended: 'file_rejected', rejectedAt: '2026-12-17T10:00:00Z' },
      commitment: { complete: true, missing: [], can: { fill: false, sign: false, frozen: false } },
    })
    const body = await page()
    expect(body.querySelector('.iv-sign__go')).toBeNull()
    const band = body.querySelector('.iv-whoacts--band')
    expect(text(band)).toBe('Personne n’a d’action à faire sur cette souscription.')
    expect(band?.querySelector('b')).toBeNull()
    const banner = body.querySelector('[aria-labelledby="h-sign"] .iv-banner')
    expect(banner?.className.includes('iv-banner--error')).toBe(true)
    expect(text(banner)).toBe(
      'Cette souscription ne peut pas être signéeLa conformité de 1vest a refusé le dossier de Corbélie Participations SAS le 17/12/2026. Votre contact chez 1vest, Grégoire Aubertin-Lesueur, vous en dit plus.',
    )
    expect(banner?.querySelector('a')).toBeNull()
    const badges = [...body.querySelectorAll('.iv-signer .iv-badge')].map(text)
    expect(badges).toEqual(['Signé', 'Non proposée'])
    const metas = [...body.querySelectorAll('.iv-signer__meta')].map(text)
    expect(metas[1]).toBe('Directrice générale. Vous')
  })

  it('tells whoever prepares what stays readable on a refused entity file (#1009)', async () => {
    read.tunnel = tunnel({
      expected: { party: 'none', suspended: 'file_rejected', rejectedAt: null },
      commitment: {
        complete: true,
        missing: [],
        preparer: { name: 'Paul Estève', you: true },
      },
    })
    const body = await page()
    expect(text(body.querySelector('[aria-labelledby="h-sign"] .iv-banner'))).toBe(
      'Cette souscription ne peut pas être signéeLa conformité de 1vest a refusé le dossier de Corbélie Participations SAS. Votre contact chez 1vest, Grégoire Aubertin-Lesueur, vous en dit plus. L’engagement et les déclarations restent lisibles ; plus rien ne s’y modifie.',
    )
  })

  it('reads a form signed on paper: its day for each, and its deposit under the list', async () => {
    read.tunnel = tunnel({ expected: { party: 'none' } })
    read.signatories = signatories({
      rule: { needed: 2, done: 2 },
      signers: [
        signer({ signedAt: '2026-12-15T09:00:00Z', method: null, onPaper: true }),
        signer({
          name: 'Aurélie Montclar',
          role: 'chief_executive',
          civility: 'Mme',
          state: 'signed',
          signedAt: '2026-12-15T09:00:00Z',
          method: null,
          onPaper: true,
        }),
      ],
      paper: {
        signedAt: '2026-12-15T09:00:00Z',
        signedOn: '2026-12-15',
        depositedAt: '2026-12-17T14:00:00Z',
      },
    })
    const body = await page()
    const metas = [...body.querySelectorAll('.iv-signer__meta')].map(text)
    expect(metas).toEqual([
      'Président. Signé sur papier le 15/12/2026',
      'Directrice générale. Signé sur papier le 15/12/2026',
    ])
    expect(
      (text(body) ?? '').includes(
        'Bulletin signé sur papier, reçu et déposé par 1vest le 17/12/2026.',
      ),
    ).toBe(true)
  })

  it('names the entity’s origins of funds and who entered them (v269, #721 25.1)', async () => {
    read.tunnel = tunnel({
      commitment: {
        complete: true,
        missing: [],
        sourceOfFunds: {
          origins: ['subsidiary_dividends', 'unheard_of', 'borrowing'],
          enteredBy: { name: 'Paul Estève', at: '2026-12-01T10:00:00Z' },
        },
      },
    })
    const body = await page()
    const kv = text(body.querySelector('[aria-labelledby="h-eng"] .iv-kv')) ?? ''
    expect(
      kv.includes(
        'Origine des fondsDividendes de filiales et empruntSaisi par Paul Estève, le 01/12/2026',
      ),
    ).toBe(true)
  })

  it('shows no « Origine des fonds » while the file declares none it can name', async () => {
    for (const origins of [[], ['unheard_of']]) {
      read.tunnel = tunnel({
        commitment: { complete: true, missing: [], sourceOfFunds: { origins, enteredBy: null } },
      })
      const body = await page()
      const kv = text(body.querySelector('[aria-labelledby="h-eng"] .iv-kv')) ?? ''
      expect([origins, kv.includes('Origine des fonds')]).toEqual([origins, false])
    }
  })

  it('says where the people came from: the register, a person, a document without names', async () => {
    const said = async (origin: { kind: 'register' | 'person' | 'document'; names: string[] }) => {
      read.signatories = signatories({
        fileSummary: {
          approvedAt: null,
          identity: {
            legalForm: 'SAS',
            city: null,
            siren: null,
            origin: { kind: 'person', names: [] },
          },
          control: {
            beneficialOwners: 1,
            dismembered: false,
            origin: { kind: 'person', names: [] },
          },
          people: { count: 2, signatories: 1, joint: false, origin },
          tax: { country: null, kind: null, origin: { kind: 'person', names: [] } },
          account: { iban: null, origin: { kind: 'person', names: [] } },
        },
      } as never)
      const body = await page()
      const row = [...body.querySelectorAll('[aria-labelledby="h-dos"] .iv-kv dd')].find((dd) =>
        text(dd)?.startsWith('2 personnes'),
      )
      return text(row)
    }
    expect(await said({ kind: 'register', names: ['Hugues Montclar'] })).toContain(
      'Repris du registre public',
    )
    expect(await said({ kind: 'person', names: ['Paul Estève'] })).toContain(
      'Saisies par Paul Estève',
    )
    expect(await said({ kind: 'document', names: [] })).toContain('Lu sur un document')
  })

  it('says the commitment confirmed with no date it was not given', async () => {
    read.tunnel = tunnel({
      phases: phases('done', 'done'),
      current: null,
      expected: { party: 'none' },
    })
    read.signatories = signatories({ acceptance: undefined })
    const body = await page()
    expect(text(body.querySelector('.inv-tunnel > .iv-t-subhead'))).toBe(
      '1vest a confirmé l’engagement de Corbélie Participations SAS dans 1vest Scale-up Fund IV. Les appels de fonds vous seront adressés à mesure qu’ils sont annoncés.',
    )
  })
})
