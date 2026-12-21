// PAR-31 step 1 with a company of the client (D2 v211 `PAR-31-etats`, #1245): the company asked
// by `souscripteur` is chosen only when it may subscribe now, and its classes are the ones core
// answers for it, not the client's.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SubscriberChoice } from '../lib/subscribers'

const CLIENT = {
  id: 'h-client',
  type: 'person' as const,
  adviserFirmId: 'f1',
  referentAdviserId: null,
  person: { civility: 'Mme', firstNames: 'Élise', lastName: 'Tramontane' },
  organisation: null,
  file: null,
  personId: 'p-client',
}
const FUND = {
  id: 'vce',
  name: '1vest Midcap Value Enhancement 3',
  shortName: 'VCE 3',
  openForSubscription: true,
  shareClasses: [
    {
      id: 'c-a',
      code: 'A',
      isin: null,
      retailJourneys: true,
      openToFirm: true,
      subscriberKinds: [],
    },
  ],
}
// Core refuses the class to the client in her own name, takes it from her company.
const OPTIONS: Record<string, unknown> = {
  'h-client': { classes: [{ shareClassId: 'c-a', refused: 'holder_kind' }] },
  'h-company': { classes: [{ shareClassId: 'c-a', refused: null }] },
}
const choice = (held: SubscriberChoice['held']): SubscriberChoice => ({
  holderId: 'h-company',
  company: {
    holderId: 'h-company',
    company: 'Lescure Participations SAS',
    kind: 'family_holding',
    registration: null,
    signer: { personId: 'p-client', name: 'Élise Tramontane', female: true, office: 'president' },
    owners: [],
  },
  file: null,
  sentToHolderAt: null,
  held,
})
let theirs: SubscriberChoice[] = []
let form: Record<string, unknown> = {}

// A company's draft (D2 v215 16): Rouvière Participations SAS, whose signatory Étienne Rouvière
// is followed in the firm by Julien Abadie, not by the adviser who opened it.
const ROUV = {
  ...CLIENT,
  id: 'h-rouv',
  type: 'legal_entity' as const,
  person: null,
  personId: null,
  organisation: { legalName: 'Rouvière Participations SAS' },
}
const ETIENNE = { ...CLIENT, id: 'h-etienne', referent: { id: 'u-julien', name: 'Julien Abadie' } }
const ROUV_PARTY = {
  holderId: 'h-rouv',
  company: 'Rouvière Participations SAS',
  kind: 'family_holding',
  registration: '000000074',
  signer: { personId: 'p-etienne', name: 'Étienne Rouvière', female: false, office: 'president' },
  owners: [],
  firmFile: true,
}
let banner: Record<string, unknown> = {}
vi.mock('../lib/core', () => ({
  partner: {
    holders: async ({ scope }: { scope: string }) =>
      scope === 'firm' ? { items: [{ id: ETIENNE.id }] } : { items: [] },
    funds: async () => [FUND],
    holder: async (id: string) => (id === CLIENT.id ? CLIENT : id === ROUV.id ? ROUV : null),
    startOptions: async (id: string) => OPTIONS[id] ?? null,
    file: async () => null,
    fund: async () => null,
  },
}))
vi.mock('../lib/subscribers', () => ({
  clientCompanies: async () => theirs,
  companyParty: async (h: { id: string }) => (h.id === ROUV.id ? ROUV_PARTY : null),
  // The signatory is found among the firm's clients only, never among the adviser's own.
  clientOfCompany: async (_p: unknown, _c: unknown, items: { id: string }[]) =>
    items.some((i) => i.id === ETIENNE.id) ? ETIENNE : null,
}))
vi.mock('../lib/session', () => ({ session: async () => ({ locale: 'fr' }) }))
vi.mock('../app/(parcours)/souscriptions/actions', () => ({ startOrder: async () => null }))
vi.mock('./journey-forms', () => ({
  StartForm: (props: Record<string, unknown>) => {
    form = props
    return null
  },
}))
vi.mock('./journey-banner', () => ({
  JourneyBanner: (props: Record<string, unknown>) => {
    banner = props
    return null
  },
}))
vi.mock('./fund-sheet', () => ({ FundSheet: () => null }))
vi.mock('./fund-sheet-panel', () => ({ FundSheetPanel: () => null }))

const { StartStep } = await import('./start-step')
const { StartForm } = await import('./journey-forms')

/** The step's element tree, so that the form's props are read as the step passes them. */
async function step(by: string | null, wanted = CLIENT.id, order: string | null = null) {
  const tree = await StartStep({ wanted, by, part: null, order })
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const child of node) walk(child)
      return
    }
    const el = node as { type?: unknown; props?: { children?: unknown } }
    if (el.type === StartForm) StartForm(el.props as never)
    if (typeof el.type === 'function' && el.type.name === 'JourneyBanner')
      (el.type as (p: unknown) => unknown)(el.props)
    walk(el.props?.children)
  }
  walk(tree)
}

describe('PAR-31 step 1 with a company of the client (#1245)', () => {
  beforeEach(() => {
    form = {}
  })

  it('chooses the company asked, with the classes core answers for it', async () => {
    theirs = [choice(null)]
    await step('h-company')
    expect(form.subscriberId).toBe('h-company')
    const classes = form.classes as { value: string; disabled?: boolean }[]
    expect(classes.map((c) => [c.value, c.disabled === true])).toEqual([['c-a', false]])
  })

  it('never chooses a restricted company: the client in her own name stays', async () => {
    theirs = [choice({ restrictedAt: '2026-12-01' })]
    await step('h-company')
    expect(form.subscriberId).toBeNull()
    const classes = form.classes as { value: string; disabled?: boolean }[]
    expect(classes.map((c) => [c.value, c.disabled === true])).toEqual([['c-a', true]])
  })

  it('says on the card of a company the firm prepared that its sending waits for 1vest', async () => {
    const prepared = choice(null)
    const other = choice(null)
    theirs = [
      { ...prepared, company: { ...prepared.company, firmFile: true } },
      { ...other, holderId: 'h-other', company: { ...other.company, holderId: 'h-other' } },
    ]
    await step(null)
    const cards = form.companies as { meta: string }[]
    expect(cards.map((c) => c.meta.includes('après validation du dossier par 1vest'))).toEqual([
      true,
      false,
    ])
  })

  it('never chooses a company greyed for an American person or for want of a signatory (14)', async () => {
    // A disabled card sends no subscriber: chosen, the order would go in the client's own name.
    const us = choice(null)
    theirs = [{ ...us, company: { ...us.company, us: true } }]
    await step('h-company')
    expect(form.subscriberId).toBeNull()
    expect((form.companies as { disabled: boolean }[])[0]?.disabled).toBe(true)
    const none = choice(null)
    theirs = [{ ...none, company: { ...none.company, signer: null } }]
    await step('h-company')
    expect(form.subscriberId).toBeNull()
    expect((form.companies as { complete: { href: string } | null }[])[0]?.complete?.href).toBe(
      `/clients/${CLIENT.id}/societe/h-company/personnes`,
    )
  })

  it('without `souscripteur`, the client in her own name', async () => {
    theirs = [choice(null)]
    await step(null)
    expect(form.subscriberId).toBeNull()
  })
})

describe('PAR-31 step 1 of a company’s draft whose signatory the adviser does not follow (16)', () => {
  it('fixes the client and the subscriber, and names the signatory’s own adviser', async () => {
    theirs = []
    banner = {}
    await step(null, ROUV.id, 'o1')
    expect(form.fixed).toEqual({
      client: 'Rouvière Participations SAS',
      subscriber: 'Rouvière Participations SAS, holding patrimoniale',
    })
    expect(String(banner.signedBy).replace(/\s/g, ' ')).toBe(
      'Étienne Rouvière, président · suivi par Julien Abadie',
    )
  })
})
