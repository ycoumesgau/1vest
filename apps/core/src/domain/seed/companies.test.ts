import { describe, expect, it } from 'vitest'
import { luhnValid } from '../registry/siren'
import {
  allFictitious,
  DEMO_COMPANIES,
  demoCompanyAt,
  FIRM_DEMO_COMPANIES,
  firmCompanyAt,
} from './companies'
import { FIRM_CLIENTS } from './personas'

describe("the demo register's free companies (INV-60 « Une autre société », rule 9)", () => {
  it('holds only numbers that fail the SIREN check, so that no real company holds one', () => {
    expect(DEMO_COMPANIES.length).toBeGreaterThan(0)
    for (const c of [...DEMO_COMPANIES, ...FIRM_DEMO_COMPANIES]) {
      expect(/^\d{9}$/.test(c.registrationNumber)).toBe(true)
      expect(luhnValid(c.registrationNumber)).toBe(false)
    }
    expect(allFictitious()).toBe(true)
  })

  it('finds an entry by its number alone', () => {
    expect(demoCompanyAt('900000033')?.legalName).toBe('Montclar Aubrelle SAS')
    expect(demoCompanyAt('552032534')).toBeUndefined()
  })

  it("keeps a firm's companies apart from an LP's, each presided over by a client of the firm", () => {
    const numbers = [...DEMO_COMPANIES, ...FIRM_DEMO_COMPANIES].map((c) => c.registrationNumber)
    expect(new Set(numbers).size).toBe(numbers.length)
    for (const c of FIRM_DEMO_COMPANIES) {
      expect(demoCompanyAt(c.registrationNumber)).toBeUndefined()
      expect(firmCompanyAt(c.registrationNumber)?.legalName).toBe(c.legalName)
      expect(FIRM_CLIENTS.some((p) => p.kind === 'person' && p.key === c.president)).toBe(true)
    }
  })
})
