import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Fund, Subscription, TimelineLine } from '@/lib/core'
import type { Tunnel, Vehicle } from '@/lib/tunnel'

// INV-67 « Engagement » as a page (D1 v248 `Engagement`, `EngagementEtats`, answer 6.137): filled
// while the file is reviewed, complete while it is, complete once it is approved; the amount
// 1vest set or the LP team's; the KID only when it is asked.

const read = vi.hoisted(() => ({
  tunnel: null as unknown,
  vehicle: null as unknown,
  sub: null as unknown,
  lines: [] as unknown[],
  fund: null as unknown,
}))
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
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
vi.mock('./actions', () => ({ acceptGroup: vi.fn(), openDocument: vi.fn(), saveAmount: vi.fn() }))
vi.mock('@/lib/download', () => ({ downloadUrl: vi.fn() }))
vi.mock('@/lib/pdf', () => ({ pagesOf: async () => 3 }))
vi.mock('@/lib/tunnel', async (load) => {
  const real = await load<typeof import('@/lib/tunnel')>()
  return { ...real, readTunnel: async () => read.tunnel, readVehicle: async () => read.vehicle }
})
vi.mock('@/lib/core', async (load) => {
  const real = await load<typeof import('@/lib/core')>()
  return {
    ...real,
    api: {
      ...real.api,
      subscription: async () => read.sub,
      timeline: async () => read.lines,
      fund: async () => read.fund,
    },
  }
})
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
const { default: Page } = await import('./page')
const { CommitmentStep } = await import('./commitment-step')
type StepProps = Parameters<typeof CommitmentStep>[0]

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const nb = /[  ]/g
const MISSING = ['opened:kid', 'declaration:documents', 'declaration:investor_category']
const ACCEPTED = ['risks', 'capital_calls', 'tax', 'source_of_funds']
const AT = '2026-12-02T10:05:00.000Z'

const tunnel = (over: Partial<Tunnel> = {}, missing = MISSING): Tunnel => ({
  subscriptionId: ID,
  reference: 'S-1',
  status: 'kyb_in_progress',
  fund: { id: 'f-1', name: '1vest Scale-up Fund IV' },
  shareClass: { id: 'c-i', code: 'I', name: null, professionalOnly: false },
  entity: { holderId: 'h-sas', name: 'Montclar Investissements SAS' },
  phases: [
    { key: 'vehicle', state: 'done', lockedBy: null },
    { key: 'entity_file', state: 'waiting', lockedBy: null },
    { key: 'commitment', state: 'current', lockedBy: null },
    { key: 'signatures', state: 'locked', lockedBy: 'file_approval' },
    { key: 'acceptance', state: 'locked', lockedBy: 'signatures' },
  ],
  current: 'commitment',
  commitment: {
    complete: missing.length === 0,
    missing,
    can: { fill: true, sign: false, frozen: false },
  },
  expected:
    missing.length > 0
      ? { party: 'you', phase: 'commitment', items: { commitment: missing } }
      : { party: 'onevest', phase: 'entity_file', team: 'compliance', since: '2026-11-24' },
  contact: {
    name: 'Grégoire Aubertin-Lesueur',
    email: 'g.aubertin-lesueur@exemple.fr',
    phone: '01 00 00 00 17',
  },
  ...over,
})
const sub = (over: Partial<Subscription> = {}, accepted = ACCEPTED): Subscription =>
  ({
    id: ID,
    reference: 'S-1',
    holderId: 'h-sas',
    fundId: 'f-1',
    shareClassId: 'c-i',
    channel: 'institutional',
    amount: 500_000_000,
    currency: 'EUR',
    status: 'kyb_in_progress',
    declarationsAccepted: accepted.map((key) => ({
      key,
      acceptedAt: AT,
      version: '2026-12',
      userId: 'u-paul',
    })),
    answers: {
      fundDocumentsOpened: {
        regulation: { version: '2026-01-15', at: '2026-12-02T09:51:00.000Z', userId: 'u-paul' },
      },
    },
    kidOpenedAt: null,
    updatedAt: '2026-12-02T10:06:00.000Z',
    actions: [],
    ...over,
  }) as Subscription
const line = (over: Partial<TimelineLine>): TimelineLine => ({
  id: 'l-1',
  action: 'subscription.declarations_accepted',
  actorUserId: 'u-paul',
  actorName: 'Paul Estève',
  actorSide: 'investor',
  onBehalfOfHolderId: null,
  source: 'web',
  before: null,
  after: { groups: ACCEPTED, version: '2026-12' },
  reason: null,
  occurredAt: AT,
  ...over,
})
const doc = (category: string, shareClassId: string | null) => ({
  id: shareClassId ? `d-${category}-${shareClassId}` : `d-${category}`,
  category,
  title: category,
  mimeType: 'application/pdf',
  sizeBytes: 1,
  publishedAt: shareClassId === 'c-other' ? '2026-03-02T00:00:00Z' : '2026-01-15T00:00:00Z',
  shareClassId,
})
const FUND = {
  id: 'f-1',
  name: '1vest Scale-up Fund IV',
  shareClasses: [{ id: 'c-i', code: 'I', minimumAmount: 100_000_000 }],
  // The other class's KID first: the class's own is the one asked, not the first published.
  documents: [doc('regulation', null), doc('kid', 'c-other'), doc('kid', 'c-i')],
} as unknown as Fund
const vehicle = (file: Partial<NonNullable<Vehicle['entities'][number]['file']>>): Vehicle =>
  ({
    subscriptionId: ID,
    chosen: 'h-sas',
    entities: [
      {
        holderId: 'h-sas',
        name: 'Montclar Investissements SAS',
        file: {
          status: 'in_review',
          approvedAt: null,
          nextReviewAt: null,
          sentAt: '2026-11-24T09:00:00Z',
          rejectedAt: null,
          ...file,
        },
      },
    ],
  }) as Vehicle

beforeEach(() => {
  read.tunnel = tunnel()
  read.vehicle = vehicle({})
  read.sub = sub()
  read.lines = [
    line({
      id: 'l-0',
      action: 'subscription.created',
      actorSide: 'staff',
      after: {},
      occurredAt: '2026-11-20T09:00:00Z',
    }),
    line({}),
  ]
  read.fund = FUND
})
const page = async () => {
  document.body.innerHTML = renderToStaticMarkup(
    await Page({ params: Promise.resolve({ id: ID }) }),
  )
  return document.body
}
/** The props the page hands the step (the version an opening records is not in the markup). */
const stepProps = async (): Promise<StepProps> => {
  const find = (node: unknown): StepProps | null => {
    if (!node || typeof node !== 'object') return null
    if (Array.isArray(node)) return node.map(find).find(Boolean) ?? null
    const el = node as { type?: unknown; props?: { children?: unknown } }
    if (el.type === CommitmentStep) return el.props as unknown as StepProps
    return find(el.props?.children)
  }
  const found = find(await Page({ params: Promise.resolve({ id: ID }) }))
  if (!found) throw new Error('no CommitmentStep')
  return found
}
const text = (node: Element | null | undefined) => node?.textContent?.replace(nb, ' ').trim()
const group = (body: HTMLElement, key: string) => body.querySelector(`#decl-${key}`)
const next = (body: HTMLElement) =>
  [...body.querySelectorAll('button, a')].find((b) => text(b) === 'Aller aux signatures')

describe('INV-67, filled while the file is reviewed (D1 v248 `Engagement`)', () => {
  it('says what is asked of the reader, and the way to the first', async () => {
    const body = await page()
    const band = body.querySelector('.iv-whoacts--band')
    expect(text(band)).toBe(
      'À vous : 1 document à ouvrir, 2 groupes de déclarations à accepter Voir le premier',
    )
    expect(band?.querySelector('a')?.getAttribute('href')).toBe('#h-fdocs')
    expect(text(body.querySelector('.iv-journey__title'))).toBe('Engagement')
    // The bar's phase 3 is this screen (`PATHS`), no longer the tunnel's first.
    expect(body.querySelector('a[aria-current="step"]')?.getAttribute('href')).toBe(
      `/engagement/${ID}/engagement`,
    )
  })

  it('shows the fund and class 1vest set, and the amount it pre-filled', async () => {
    const body = await page()
    const fund = text(body.querySelector('[aria-labelledby="h-fund"] .iv-kv'))
    expect(fund).toBe('Fonds1vest Scale-up Fund IVIndiqué par 1vestPartPart IIndiquée par 1vest')
    const input = body.querySelector<HTMLInputElement>('#inv-commitment-amount input')
    expect(input?.value.replace(nb, ' ')).toBe('5 000 000,00 €')
    expect(input?.required).toBe(true)
    const helps = [...body.querySelectorAll('#inv-commitment-amount .iv-field__help')].map(text)
    expect(helps).toEqual([
      'Un changement de montant est signalé à votre contact 1vest, Grégoire Aubertin-Lesueur.',
      'Indiqué par 1vest, à confirmer',
    ])
    // 1vest's amount, not confirmed yet: the box, unticked (D1 (suite) v11 `EngagementMontant`).
    const box = body.querySelector<HTMLInputElement>(
      '#inv-commitment-amount input[type="checkbox"]',
    )
    expect([box?.checked, text(box?.closest('label') ?? null)]).toEqual([
      false,
      'Je confirme ce montant au nom de l’entité.',
    ])
  })

  it('lists the rules opened and the class’s KID to open, each opening recorded', async () => {
    const body = await page()
    const rows = [...body.querySelectorAll('.iv-list--toread .iv-docrow')].map(text)
    expect(rows).toEqual([
      'PDFRèglement du fonds OuvertOuvert le 02/12/2026 à 10:51Relire Règlement du fonds',
      'PDFDocument d’informations clésPDF · 3 pagesOuvrir Document d’informations clés',
    ])
    const kid = (await stepProps()).docs.find((d) => d.category === 'kid')
    expect(kid).toMatchObject({ id: 'd-kid-c-i', version: '2026-01-15T00:00:00Z' })
    expect(text(body.querySelector('#h-fdocs')?.parentElement?.lastElementChild)).toBe(
      'Le document d’informations clés est remis parce que la catégorie proposée est « Non professionnel ». Chaque ouverture est enregistrée avec sa date et son heure.',
    )
  })

  it('shows the six groups, who accepted each, and « Documents » waiting for the documents', async () => {
    const body = await page()
    const titles = [...body.querySelectorAll('.inv-decl h3')].map(text)
    expect(titles).toEqual([
      '1. Risques et durée',
      '2. Documents',
      '3. Appels de fonds',
      '4. Fiscalité',
      '5. Origine des fonds',
      '6. Catégorie d’investisseur',
    ])
    expect(text(group(body, 'risks')?.querySelector('.iv-badge'))).toBe('Accepté')
    expect(text(group(body, 'risks')?.querySelector('small'))).toBe(
      'Accepté par Paul Estève le 02/12/2026 à 11:05',
    )
    expect(group(body, 'risks')?.querySelector('input')?.checked).toBe(true)
    // « Documents » cannot be accepted before the KID is opened: why, and the way to it.
    const documents = group(body, 'documents')
    expect(text(documents?.querySelector('.iv-badge'))).toBe('À accepter')
    expect(documents?.querySelector('input')).toBeNull()
    expect(text(documents?.querySelector('.iv-note'))).toBe(
      'Ouvrez d’abord les documents du fonds. Voir les documents',
    )
    const category = group(body, 'investor_category')?.querySelector('input')
    expect(category?.checked).toBe(false)
    expect(category?.disabled).toBe(false)
  })

  it('says where the file stands, and the contact', async () => {
    const body = await page()
    expect(text(body.querySelector('[aria-labelledby="h-st"] .iv-whoacts'))).toBe(
      'En revue par la conformité de 1vest depuis le 24/11/2026',
    )
    expect(text(body.querySelector('#h-aide'))).toBe('Besoin d’aide ?')
    expect(body.querySelector('.iv-contact__name')?.textContent).toBe('Grégoire Aubertin-Lesueur')
  })

  it('counts what is left at the foot, « Aller aux signatures » locked', async () => {
    const body = await page()
    expect(text(body.querySelector('.iv-actionbar__count'))).toBe(
      'Reste 1 document à ouvrir et 2 groupes de déclarations',
    )
    expect(next(body)?.getAttribute('aria-disabled')).toBe('true')
    expect(body.querySelector('.iv-banner--success')).toBeNull()
  })
})

describe('INV-67, the amount', () => {
  it('is empty and asked when the LP team started the subscription', async () => {
    read.sub = sub({ amount: null })
    read.tunnel = tunnel({}, ['amount', ...MISSING])
    const body = await page()
    expect(body.querySelector<HTMLInputElement>('#inv-commitment-amount input')?.value).toBe('')
    expect(text(body.querySelector('#inv-commitment-amount'))).not.toContain('Indiqué par 1vest')
    expect(text(body.querySelector('.iv-actionbar__count'))).toBe(
      'Reste le montant à indiquer, 1 document à ouvrir et 2 groupes de déclarations',
    )
  })

  it('is no longer « Indiqué par 1vest » once the LP team changed it', async () => {
    read.lines = [
      line({}),
      line({ action: 'subscription.amount_set', after: { amount: 500_000_000 } }),
    ]
    const body = await page()
    expect(text(body.querySelector('#inv-commitment-amount'))).not.toContain('Indiqué par 1vest')
  })

  it('says no minimum applies while the entity is declared an AIF (D1 v278, #790 point 5)', async () => {
    const aif = { id: 'c-i', code: 'I', name: null, professionalOnly: false }
    const helps = async () =>
      [...(await page()).querySelectorAll('#inv-commitment-amount .iv-field__help')].map(text)
    read.tunnel = tunnel({ shareClass: { ...aif, aifWaiver: 'declared' } })
    expect(await helps()).toContain(
      'Pas de minimum pour cette part : l’entité est déclarée fonds d’investissement alternatif (FIA). Si 1vest ne le confirme pas, le minimum de la part s’applique et votre contact vous le dit avant les signatures.',
    )
    // Confirmed by 1vest: the usual help, no other state is drawn.
    read.tunnel = tunnel({ shareClass: { ...aif, aifWaiver: 'confirmed' } })
    expect(await helps()).toContain(
      'Un changement de montant est signalé à votre contact 1vest, Grégoire Aubertin-Lesueur.',
    )
  })
})

describe('INV-67, what cannot be done yet, said before the gesture (#897)', () => {
  it('waits for the class before the amount, and says so', async () => {
    read.sub = sub({ amount: null, shareClassId: null })
    read.tunnel = tunnel({ shareClass: null }, ['share_class', 'amount', ...MISSING])
    const body = await page()
    expect(body.querySelector<HTMLInputElement>('#inv-commitment-amount input')?.readOnly).toBe(
      true,
    )
    expect(text(body.querySelector('#inv-commitment-amount'))).toContain(
      'La part de l’engagement n’est pas encore fixée : le montant s’indique ensuite.',
    )
    expect(text(body.querySelector('.iv-actionbar__count'))).toContain('la part à fixer')
  })

  it('keeps the documents and the declarations open while the class waits (core gates the amount alone)', async () => {
    read.sub = sub({ amount: null, shareClassId: null })
    read.tunnel = tunnel({ shareClass: null }, ['share_class', 'amount', ...MISSING])
    const body = await page()
    expect(group(body, 'investor_category')?.querySelector('input')?.disabled).toBe(false)
  })

  it('says a document asked that the fund does not publish', async () => {
    read.fund = { ...FUND, documents: [doc('regulation', null)] } as unknown as Fund
    const body = await page()
    expect(text(body)).toContain('Pas encore disponible ici : Document d’informations clés.')
  })
})

describe('INV-67, an entity treated as professional', () => {
  it('asks the rules alone, and says nothing of the KID', async () => {
    read.tunnel = tunnel({}, ['declaration:documents'])
    const body = await page()
    const rows = [...body.querySelectorAll('.iv-list--toread .iv-docrow__title')].map(text)
    expect(rows).toEqual(['Règlement du fonds Ouvert'])
    expect(text(body.querySelector('#h-fdocs')?.parentElement?.lastElementChild)).toBe(
      'Chaque ouverture est enregistrée avec sa date et son heure.',
    )
    // The documents asked are open: « Documents » can be ticked.
    expect(group(body, 'documents')?.querySelector('input')?.disabled).toBe(false)
  })
})

describe('INV-67, the KID by core’s category (#721 point 20.4)', () => {
  it('asks the rules alone for a professional entity, whatever is missing', async () => {
    const t = tunnel({}, MISSING)
    read.tunnel = { ...t, commitment: { ...t.commitment, category: 'professional' } } as typeof t
    const body = await page()
    const rows = [...body.querySelectorAll('.iv-list--toread .iv-docrow__title')].map(text)
    expect(rows).toEqual(['Règlement du fonds Ouvert'])
  })

  it('asks the KID of a retail entity, even when nothing of it is missing', async () => {
    const t = tunnel({}, ['declaration:documents'])
    read.tunnel = { ...t, commitment: { ...t.commitment, category: 'retail' } } as typeof t
    const body = await page()
    const rows = [...body.querySelectorAll('.iv-list--toread .iv-docrow__title')].map(text)
    expect(rows.length).toBe(2)
  })
})

describe('INV-67, frozen or read-only (#721 point 20.1)', () => {
  it('offers no field once a signature is given, and says why', async () => {
    const t = tunnel({}, MISSING)
    read.tunnel = {
      ...t,
      commitment: { ...t.commitment, can: { fill: true, sign: true, frozen: true } },
    } as typeof t
    const body = await page()
    const field = body.querySelector<HTMLInputElement>('input[name="amount"]')
    expect(field?.readOnly).toBe(true)
    expect(
      (text(field?.closest('.iv-field')) ?? '').includes('Le montant ne peut plus changer'),
    ).toBe(true)
  })

  it('offers no field to a reader who may not fill', async () => {
    const t = tunnel({}, MISSING)
    read.tunnel = {
      ...t,
      commitment: { ...t.commitment, can: { fill: false, sign: false, frozen: false } },
    } as typeof t
    const body = await page()
    // The amount read, no field and no box; who is to confirm it named (`EngagementMontant`).
    expect(body.querySelector('#inv-commitment-amount input')).toBeNull()
    expect(text(body.querySelector('#inv-commitment-amount dd'))).toContain(
      'Indiqué par 1vest, à confirmer',
    )
    expect(group(body, 'risks')?.querySelector('input')?.disabled).toBe(true)
  })

  it('names who confirms 1vest’s amount to another member (#721 point 26)', async () => {
    const t = tunnel({}, MISSING)
    read.tunnel = {
      ...t,
      commitment: {
        ...t.commitment,
        can: { fill: false, sign: true, frozen: false },
        amountByOnevest: 500_000_000,
        preparer: { name: 'Paul Estève', you: false },
      },
    } as typeof t
    const body = await page()
    expect(text(body.querySelector('#inv-commitment-amount dd'))).toContain(
      'Indiqué par 1vest, à confirmer par Paul Estève',
    )
  })

  it('marks the team’s own amount with 1vest’s in its place, and offers no box', async () => {
    read.sub = sub({ amount: 400_000_000 })
    read.lines = [
      ...read.lines,
      line({
        id: 'l-9',
        action: 'subscription.amount_set',
        actorSide: 'investor',
        before: { amount: 500_000_000 },
        after: { amount: 400_000_000 },
        occurredAt: '2026-12-02T10:00:00Z',
      }),
    ] as TimelineLine[]
    const t = tunnel({}, MISSING)
    read.tunnel = {
      ...t,
      commitment: { ...t.commitment, amountByOnevest: 500_000_000 },
    } as typeof t
    const body = await page()
    const helps = [...body.querySelectorAll('#inv-commitment-amount .iv-field__help')]
      .map(text)
      .map((h) => (h ?? '').replace(/\s/g, ' '))
    expect(
      helps.includes(
        'Modifié par Paul Estève le 02/12/2026, au lieu de 5 000 000,00 € indiqués par 1vest',
      ),
    ).toBe(true)
    expect(body.querySelector('#inv-commitment-amount input[type="checkbox"]')).toBeNull()
  })

  it('counts 1vest’s amount to confirm first in the foot, and leads to it', async () => {
    read.tunnel = tunnel({}, ['amount_confirmation', 'opened:kid'])
    const body = await page()
    expect(body.textContent).toContain('1 montant à confirmer et 1 document à ouvrir')
  })

  it('offers no field once the order has left phase 3, whatever the rights read', async () => {
    read.sub = sub({ status: 'submitted' })
    const body = await page()
    expect(body.querySelector<HTMLInputElement>('input[name="amount"]')?.readOnly).toBe(true)
  })

  it('names the origins the entity file declares in group 5 (v248, #721 25.1)', async () => {
    const t = tunnel({}, MISSING)
    read.tunnel = {
      ...t,
      commitment: {
        ...t.commitment,
        sourceOfFunds: { origins: ['subsidiary_dividends'], enteredBy: null },
      },
    } as typeof t
    const body = await page()
    expect(text(group(body, 'source_of_funds')?.querySelector('p'))).toBe(
      'Les fonds viennent de l’origine déclarée dans le dossier : dividendes de filiales.',
    )
  })

  it('names several origins as a list, in the plural', async () => {
    const t = tunnel({}, MISSING)
    read.tunnel = {
      ...t,
      commitment: {
        ...t.commitment,
        sourceOfFunds: { origins: ['subsidiary_dividends', 'borrowing'], enteredBy: null },
      },
    } as typeof t
    const body = await page()
    expect(text(group(body, 'source_of_funds')?.querySelector('p'))).toBe(
      'Les fonds viennent des origines déclarées dans le dossier : dividendes de filiales et emprunt.',
    )
  })

  it('says 1vest’s amount confirmed by the team under the field', async () => {
    read.lines = [
      ...read.lines,
      line({
        id: 'l-9',
        action: 'subscription.amount_confirmed',
        after: { amount: 500_000_000 },
        occurredAt: '2026-12-01T10:00:00Z',
      }),
    ] as TimelineLine[]
    const body = await page()
    const helps = [...body.querySelectorAll('#inv-commitment-amount .iv-field__help')].map(text)
    expect(helps.includes('Indiqué par 1vest, confirmé par Paul Estève le 01/12/2026')).toBe(true)
  })

  it('says nothing of 1vest beside a fund the LP team chose from the catalogue', async () => {
    read.lines = [line({})]
    const body = await page()
    const fund = text(body.querySelector('[aria-labelledby="h-fund"] .iv-kv')) ?? ''
    expect(fund.startsWith('Fonds1vest Scale-up Fund IVPart')).toBe(true)
  })
})

describe('INV-67, complete (D1 v248 `EngagementEtats`)', () => {
  const all = ['risks', 'documents', 'capital_calls', 'tax', 'source_of_funds', 'investor_category']

  it('while the file is reviewed: « Engagement complet », phase 4’s reason at the foot', async () => {
    read.tunnel = tunnel({}, [])
    read.sub = sub({}, all)
    const body = await page()
    expect(text(body.querySelector('.iv-banner--success'))).toBe(
      'Engagement completLes six groupes sont acceptés et les documents ouverts. Les signatures s’ouvrent une fois le dossier de l’entité approuvé par la conformité de 1vest.',
    )
    expect(text(body.querySelector('.iv-actionbar__count'))).toBe(
      'Les signatures s’ouvrent une fois le dossier de l’entité approuvé par la conformité de 1vest.',
    )
    expect(next(body)?.getAttribute('aria-disabled')).toBe('true')
    expect(text(body.querySelector('.iv-whoacts--band'))).toBe(
      'En revue par la conformité de 1vest depuis le 24/11/2026',
    )
  })

  it('once the file is approved: the date, and the way to phase 4', async () => {
    read.tunnel = tunnel(
      {
        status: 'compliance_approved',
        phases: [
          { key: 'vehicle', state: 'done', lockedBy: null },
          { key: 'entity_file', state: 'done', lockedBy: null },
          { key: 'commitment', state: 'done', lockedBy: null },
          { key: 'signatures', state: 'open', lockedBy: null },
          { key: 'acceptance', state: 'locked', lockedBy: 'signatures' },
        ],
      },
      [],
    )
    read.vehicle = vehicle({ status: 'approved', approvedAt: '2026-12-14T10:00:00Z' })
    read.sub = sub({ status: 'compliance_approved' }, all)
    const body = await page()
    expect(text(body.querySelector('.iv-banner--success'))).toBe(
      'Engagement complet1vest a approuvé le dossier de l’entité le 14/12/2026. Les signatures sont ouvertes : chaque signataire reçoit une invitation et signe sur son appareil.',
    )
    // The foot says its own done state (#721 point 25.4), not the kit's « Tout est traité ».
    expect(text(body.querySelector('.iv-actionbar__count'))).toBe('Engagement complet')
    expect(body.querySelector('[aria-labelledby="h-st"]')).toBeNull()
    // Phase 4's screen (INV-68), open: « Aller aux signatures » leads to it, unlocked.
    const go = next(body)
    expect(go?.getAttribute('aria-disabled')).toBeNull()
    expect(go?.classList.contains('is-locked')).toBe(false)
  })
})

describe('INV-67, a phase not open yet', () => {
  it('goes back to the tunnel’s current screen', async () => {
    read.tunnel = tunnel({
      current: 'vehicle',
      phases: [
        { key: 'vehicle', state: 'current', lockedBy: null },
        { key: 'commitment', state: 'locked', lockedBy: 'vehicle' },
      ],
    })
    await expect(page()).rejects.toThrow(`redirect /engagement/${ID}/entite`)
  })
})
