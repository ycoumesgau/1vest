// @vitest-environment happy-dom
// D2 v219 `PAR-societe-signalement-suite` 3 (#1337): « Corriger » on a company whose signer is
// none of the firm's clients opens its step under the company itself, from the household that
// holds it; the breadcrumb names the household, and no client is named.
import type { ReactNode } from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const COMPANY = '00000000-0000-4000-8000-0000000000c1'
const CLIENT = '00000000-0000-4000-8000-0000000000a1'
const HOUSEHOLD = '00000000-0000-4000-8000-0000000000f1'

const reads = vi.hoisted(() => ({
  householdId: '00000000-0000-4000-8000-0000000000f1' as string | null,
  household: {
    name: 'Foyer Santerre' as string | null,
    members: [{ name: 'Anne Santerre', mainContact: true }],
  } as unknown,
  asked: [] as string[],
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => `/clients/${COMPANY}/societe/${COMPANY}/origine`,
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('not found')
  },
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('../../../../../../../lib/session', () => ({
  session: async () => ({ me: { user: { id: 'u-julien' }, firms: [] }, locale: 'fr' }),
}))
vi.mock('../../../actions', () => ({ saveCompanyAccount: vi.fn(), removeCompanyRib: vi.fn() }))
vi.mock('../../../edit-actions', () => ({}))
vi.mock('../../../extract-actions', () => ({}))

const company = () => ({
  id: COMPANY,
  type: 'legal_entity',
  adviserFirmId: 'firm-1',
  referentAdviserId: null,
  person: null,
  organisation: { legalName: 'Santerre Holding SAS', legalForm: 'SAS' },
  file: { id: 'f-c1', status: 'draft' },
  personId: null,
  householdId: reads.householdId,
})

vi.mock('../../../../../../../lib/core', async (real) => ({
  ...(await real<typeof import('../../../../../../../lib/core')>()),
  partner: {
    holder: async (id: string) => {
      reads.asked.push(`holder ${id}`)
      return id === COMPANY
        ? company()
        : {
            id: CLIENT,
            type: 'person',
            adviserFirmId: 'firm-1',
            referentAdviserId: null,
            person: { civility: 'Mme', firstNames: 'Anne', lastName: 'Santerre' },
            organisation: null,
            file: null,
            personId: 'p-other',
            householdId: HOUSEHOLD,
          }
    },
    household: async (id: string) => {
      reads.asked.push(`household ${id}`)
      return id === HOUSEHOLD ? reads.household : null
    },
    companyReview: async (id: string) => {
      reads.asked.push(`review ${id}`)
      return id === COMPANY ? { signer: { name: 'Paul Santerre' } } : null
    },
    file: async (id: string) => {
      reads.asked.push(`file ${id}`)
      return { id, status: 'draft', blocks: [] }
    },
  },
}))

vi.mock('../../../../../../../lib/company-core', async (real) => ({
  ...(await real<typeof import('../../../../../../../lib/company-core')>()),
  companies: {
    file: async () => ({
      holderId: COMPANY,
      fileId: 'f-c1',
      status: 'draft',
      kind: 'company',
      savedAt: null,
      sections: [],
      canFill: true,
    }),
    people: async () => ({ persons: [], rule: null, canFill: true }),
    identity: async () => null,
    funds: async () => ({
      savedAt: null,
      rib: null,
      account: {
        documentId: null,
        mode: 'none',
        proposed: null,
        iban: null,
        accountHolder: null,
        accepted: { iban: false, accountHolder: false },
        outside: null,
        fictitious: false,
        otherHolder: null,
        complete: false,
      },
      legalName: 'Santerre Holding SAS',
      can: { fill: true, edit: true },
    }),
  },
}))

const { default: CompanyStep } = await import('./page')

let root: Root | null = null
let host: HTMLElement | null = null

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = null
  host = null
  reads.householdId = HOUSEHOLD
  reads.household = {
    name: 'Foyer Santerre',
    members: [{ name: 'Anne Santerre', mainContact: true }],
  }
  reads.asked = []
})

const back = `/clients/foyers/${HOUSEHOLD}?signalement=${COMPANY}`

async function render(id: string, retour: string | undefined) {
  const tree = await CompanyStep({
    params: Promise.resolve({ id, company: COMPANY, step: 'origine' }),
    searchParams: Promise.resolve(retour ? { retour } : {}),
  })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root?.render(tree))
}

const text = () => host?.textContent ?? ''

describe('a company step under the company itself, from its household (D2 v219 3)', () => {
  it('opens in update mode with the household in the breadcrumb, no client named', async () => {
    await render(COMPANY, back)
    const crumb = host?.querySelector('nav.iv-appcrumb')
    const links = [...(crumb?.querySelectorAll('a') ?? [])].map((a) => [
      a.textContent,
      a.getAttribute('href'),
    ])
    expect(links).toEqual([
      ['Clients', '/clients'],
      ['Foyer Santerre', `/clients/foyers/${HOUSEHOLD}`],
      ['Santerre Holding SAS', back],
    ])
    expect(crumb?.querySelector('[aria-current="page"]')?.textContent).toBe(
      'Origine des fonds et compte',
    )
    expect(text().includes('Client concerné')).toBe(false)
    // The way back names whom the panel helps, its signer: the household is in the breadcrumb.
    expect(text()).toContain('Revenir à l’aide pour Paul Santerre')
    // The company's file is read once, by the step: never as a client's own file for a banner.
    expect(reads.asked.filter((a) => a.startsWith('file '))).toEqual(['file f-c1'])
  })

  it('names a household of one by its main contact', async () => {
    reads.household = { name: null, members: [{ name: 'Anne Santerre', mainContact: true }] }
    await render(COMPANY, back)
    const crumb = host?.querySelector('nav.iv-appcrumb')
    expect(crumb?.querySelectorAll('a')[1]?.textContent).toBe('Anne Santerre')
  })

  it('is not found outside update mode, without a household, or one it cannot read', async () => {
    await expect(render(COMPANY, undefined)).rejects.toThrow('not found')
    reads.householdId = null
    await expect(render(COMPANY, back)).rejects.toThrow('not found')
    reads.householdId = HOUSEHOLD
    reads.household = null
    await expect(render(COMPANY, back)).rejects.toThrow('not found')
  })

  it("keeps a client's step to the company's people (`mayServe`)", async () => {
    await expect(render(CLIENT, back)).rejects.toThrow('not found')
  })
})
