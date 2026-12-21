// PAR-31 by a company of the client (D2 v211 `PAR-31-etats`, #1245): which companies step 1
// offers, greyed with why, and the client found behind a company's draft.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Holder } from './core'

const core = vi.hoisted(() => ({
  household: vi.fn(),
  holder: vi.fn(),
  startOptions: vi.fn(),
  file: vi.fn(),
}))
const firm = vi.hoisted(() => ({
  search: vi.fn(),
  file: vi.fn(),
  identity: vi.fn(),
  people: vi.fn(),
  tax: vi.fn(),
}))
vi.mock('./core', () => ({ partner: core }))
vi.mock('./company-core', () => ({ companies: firm }))

const { clientCompanies, clientOfCompany, companyParty } = await import('./subscribers')

const person = (id: string, personId: string, over: Partial<Holder> = {}): Holder => ({
  id,
  type: 'person',
  adviserFirmId: 'firm1',
  referentAdviserId: null,
  person: { civility: 'Mme', firstNames: 'Anne', lastName: 'Santerre' },
  organisation: null,
  file: { id: `f-${id}`, status: 'approved' },
  personId,
  ...over,
})
const company = (id: string, over: Partial<Holder> = {}): Holder => ({
  id,
  type: 'legal_entity',
  adviserFirmId: 'firm1',
  referentAdviserId: null,
  person: null,
  organisation: { legalName: `Société ${id}`, legalForm: 'SAS' },
  file: { id: `f-${id}`, status: 'approved' },
  ...over,
})
const listed = (holderId: string, personId: string) => ({
  holderId,
  type: 'legal_entity' as const,
  name: `Société ${holderId}`,
  legalForm: 'SAS',
  companyKind: 'family_holding' as const,
  registrationNumber: '000000074',
  signatory: {
    personId,
    name: 'Anne Santerre',
    civility: 'Mme',
    type: 'legal_representative' as const,
  },
  owners: [{ name: 'Anne Santerre', percentBp: 10_000 }],
  line: null,
})
const found = (holderId: string | null, reason: string, personId: string | null) => ({
  name: `Société ${holderId}`,
  reason,
  holderId,
  president: personId ? { name: 'Anne Santerre', personId } : null,
})

beforeEach(() => {
  vi.resetAllMocks()
  core.holder.mockImplementation(async (id: string) => company(id))
  core.startOptions.mockResolvedValue({ fileRestricted: false, restrictedAt: null })
  firm.search.mockResolvedValue({ status: 200, body: { companies: [] } })
})

describe('the companies step 1 offers for a client', () => {
  it('offers the household’s companies they sign for and the firm’s whose president they are', async () => {
    core.household.mockResolvedValue({
      subscribers: [listed('alcyon', 'anne'), listed('santerre', 'olivier')],
      members: [],
    })
    firm.search.mockResolvedValue({
      status: 200,
      body: {
        companies: [
          found('rouv', 'in_firm', 'anne'),
          found('other', 'in_firm', 'olivier'),
          found(null, 'real_company', 'anne'),
          found('alcyon', 'in_firm', 'anne'),
        ],
      },
    })
    const firmPeople = {
      persons: [
        {
          id: 'anne',
          firstNames: 'Anne',
          lastName: 'Santerre',
          office: 'president',
          representative: true,
          signatory: null,
          owner: { shareBp: 10_000, basis: 'capital', proposed: false },
        },
      ],
    }
    firm.people.mockResolvedValue(firmPeople)
    firm.file.mockResolvedValue({ kind: 'holding' })
    firm.identity.mockResolvedValue({
      registry: { legalName: 'Rouvière Participations SAS', registrationNumber: '1', officers: [] },
    })
    const choices = await clientCompanies(person('h-anne', 'anne', { householdId: 'hh' }))
    expect(choices.map((c) => c.holderId).sort()).toEqual(['alcyon', 'rouv'])
    const rouv = choices.find((c) => c.holderId === 'rouv')
    // Her own gender, as the client she is, when she signs for the firm's company.
    expect(rouv?.company.signer).toEqual({
      personId: 'anne',
      name: 'Anne Santerre',
      female: true,
      office: 'president',
    })
    expect(rouv?.company.kind).toBe('family_holding')
    // The firm prepared it (PAR-22-societe): sent to its signatory once 1vest validated it.
    expect(rouv?.company.firmFile).toBe(true)
  })

  it('says a draft sent to its representative, and an American company as core reads it (D2 v215 13, 14)', async () => {
    firm.search.mockResolvedValue({
      status: 200,
      body: { companies: [found('rouv', 'in_firm', 'anne'), found('hh-co', 'in_firm', 'anne')] },
    })
    core.holder.mockImplementation(async (id: string) =>
      company(id, { file: { id: `f-${id}`, status: 'draft' } }),
    )
    core.file.mockResolvedValue({ id: 'f-rouv', status: 'draft', sentToHolderAt: '2026-11-28' })
    firm.people.mockResolvedValue({
      persons: [
        {
          id: 'anne',
          firstNames: 'Anne',
          lastName: 'Santerre',
          representative: true,
          signatory: { kind: 'representative' },
          owner: null,
        },
      ],
    })
    // `core` holds the order of an American company, whoever its signer or wherever it comes from.
    core.startOptions.mockImplementation(async (id: string) => ({
      fileRestricted: false,
      restrictedAt: null,
      holderCases: id === 'rouv' ? ['us_person'] : [],
      classes: [],
    }))
    const choices = await clientCompanies(person('h-anne', 'anne'))
    const rouv = choices.find((c) => c.holderId === 'rouv')
    expect(rouv?.sentToHolderAt).toBe('2026-11-28')
    expect(rouv?.company.us).toBe(true)
    expect(choices.find((c) => c.holderId === 'hh-co')?.company.us).toBe(false)
  })

  it('greys a company whose file is restricted or refused, with when', async () => {
    firm.search.mockResolvedValue({
      status: 200,
      body: { companies: [found('a', 'in_firm', 'anne'), found('b', 'in_firm', 'anne')] },
    })
    firm.people.mockResolvedValue({ persons: [] })
    core.startOptions.mockImplementation(async (id: string) =>
      id === 'a'
        ? { fileRestricted: true, restrictedAt: '2026-11-02' }
        : { fileRestricted: false, restrictedAt: null, fileRejected: true, fileRejectedOn: null },
    )
    const choices = await clientCompanies(person('h-anne', 'anne'))
    expect(choices.find((c) => c.holderId === 'a')?.held).toEqual({ restrictedAt: '2026-11-02' })
    expect(choices.find((c) => c.holderId === 'b')?.held).toEqual({ rejectedOn: null })
  })

  it('opens the step without them when the firm’s companies cannot be read', async () => {
    firm.search.mockImplementation(() => {
      throw new Error('core down')
    })
    expect(await clientCompanies(person('h-anne', 'anne'))).toEqual([])
    expect(await clientCompanies(company('x'))).toEqual([])
  })
})

describe('the client behind a company’s draft', () => {
  const party = {
    holderId: 'rouv',
    company: 'Rouvière Participations SAS',
    kind: null,
    registration: null,
    signer: { personId: 'anne', name: 'Anne Santerre', female: true, office: 'president' },
    owners: [],
  }
  const line = (id: string, name: string) => ({ id, type: 'person' as const, name }) as never

  it('is the household’s member who signs, checked by the person core gives', async () => {
    core.household.mockResolvedValue({
      members: [{ personId: 'anne', holderId: 'h-anne', signs: [] }],
      subscribers: [],
    })
    core.holder.mockImplementation(async (id: string) => person(id, 'anne'))
    const found = await clientOfCompany(party, company('rouv', { householdId: 'hh' }), [])
    expect(found?.id).toBe('h-anne')
  })

  it('is found by name among the clients followed, never a namesake', async () => {
    core.holder.mockImplementation(async (id: string) =>
      person(id, id === 'h-namesake' ? 'other' : 'anne'),
    )
    const mine = [line('h-namesake', 'Anne Santerre'), line('h-anne', 'Anne Santerre')]
    expect((await clientOfCompany(party, company('rouv'), mine))?.id).toBe('h-anne')
    expect(await clientOfCompany(party, company('rouv'), mine.slice(0, 1))).toBeNull()
    expect(await clientOfCompany({ ...party, signer: null }, company('rouv'), mine)).toBeNull()
  })
})

describe('a company’s party', () => {
  it('is null for a person', async () => {
    expect(await companyParty(person('h', 'p'))).toBeNull()
  })
})
