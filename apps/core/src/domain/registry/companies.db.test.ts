import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { seed } from '../seed'
import { seedId } from '../seed/ids'
import { holdsFictitiousNumber, lookupCompany, searchCompanies } from './companies'
import type { RegisterSource } from './recherche-entreprises'
import { luhnValid } from './siren'
import type { RegistryCompany } from './types'

let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

/** An invented company the stand-in register holds, at a number that passes the check. */
const REAL: RegistryCompany = {
  registrationNumber: '123456782',
  legalName: 'EXEMPLE HOLDING',
  legalForm: 'Société par actions simplifiée',
  legalFormCode: '5710',
  registeredOn: '2014-05-14',
  activityCode: '64.20Z',
  address: { line1: '9 RUE DE L EXEMPLE', postalCode: '69002', city: 'LYON', country: 'FR' },
  officers: [],
  shareCapital: null,
  active: true,
}

/** A stand-in register that records what it was asked. */
function register(companies: RegistryCompany[] = [REAL]) {
  const asked: string[] = []
  const source: RegisterSource = {
    search: async (q) => {
      asked.push(q)
      return companies
    },
    lookup: async (siren) => {
      asked.push(siren)
      return companies.find((c) => c.registrationNumber === siren) ?? null
    },
  }
  return { asked, source }
}

const failing: RegisterSource = {
  search: async () => {
    throw new Error('recherche-entreprises: 503')
  },
  lookup: async () => {
    throw new Error('recherche-entreprises: 503')
  },
}

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, { DEMO_MAILBOX: 'demo.mailbox@example.test' })
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

describe('the company register of the demo', () => {
  it('answers a fictitious number from the demo, without asking the register', async () => {
    const { asked, source } = register()
    const one = await lookupCompany(conn.db, '900 000 017', 'all', source)
    const found = one.found
    expect(asked).toEqual([])
    expect(found?.origin).toBe('demo')
    if (found?.origin !== 'demo') return
    expect([
      found.organisationId,
      found.holderId,
      found.company.legalName,
      found.company.legalForm,
      found.company.legalFormCode,
      found.company.registeredOn,
      found.company.activityCode,
    ]).toEqual([
      seedId('organisation', 'montclar-sas'),
      seedId('holder', 'montclar-sas'),
      'Corbélie Participations SAS',
      'Société par actions simplifiée',
      null,
      '2014-05-14',
      '64.20Z',
    ])
    // The officers the register's block names, with the demo's people behind them.
    expect(found.company.officers.map((o) => [o.name, o.role, o.personId])).toEqual([
      ['Hugues Montclar', 'president', seedId('person', 'montclar-hugues')],
      ['Aurélie Montclar', 'chief_executive', seedId('person', 'montclar-aurelie')],
    ])
  })

  it('answers what the register said, not what the entity declared since', async () => {
    // The preparer's version of the identity, as BO-94's checkpoint writes it (`demo/montclar.ts`).
    await conn.db.insert(t.fileBlock).values({
      investorFileId: seedId('investor_file', 'montclar-sas'),
      kind: 'identity',
      version: 2,
      data: { legalName: 'Nom déclaré par l’entité', registeredOn: '2020-01-01', officers: [] },
      source: 'holder',
      createdAt: new Date('2099-01-01'),
    })
    const one = await lookupCompany(conn.db, '900000017', 'all', register().source)
    const company = one.found?.company
    expect([company?.legalName, company?.registeredOn, company?.officers.length]).toEqual([
      'Corbélie Participations SAS',
      '2014-05-14',
      2,
    ])
  })

  it('says a fictitious number the demo does not hold is not found, never asking the register', async () => {
    const { asked, source } = register()
    expect(await lookupCompany(conn.db, '900000033', 'all', source)).toEqual({
      found: null,
      reason: 'not_found',
    })
    expect(asked).toEqual([])
  })

  it('reads a real number from the register, read only', async () => {
    const { asked, source } = register()
    expect(await lookupCompany(conn.db, '123 456 782', 'all', source)).toEqual({
      found: { origin: 'register', company: REAL },
    })
    expect(asked).toEqual(['123456782'])
  })

  it('tells a register that failed from a company not found', async () => {
    expect(await lookupCompany(conn.db, '123456782', 'all', failing)).toEqual({
      found: null,
      reason: 'register_unavailable',
    })
    expect(await lookupCompany(conn.db, '123456782', 'all', register([]).source)).toEqual({
      found: null,
      reason: 'not_found',
    })
    expect(await lookupCompany(conn.db, '12345', 'all', failing)).toEqual({
      found: null,
      reason: 'invalid',
    })
  })

  it('lists the demo’s companies first, then the register’s, by name', async () => {
    const { asked, source } = register()
    const found = await searchCompanies(conn.db, '  montclar   patrimoine ', 'all', source)
    expect(asked).toEqual(['montclar patrimoine'])
    expect(found.registerUnavailable).toBe(false)
    expect(found.answers.map((a) => [a.origin, a.company.registrationNumber])).toEqual([
      ['demo', '900000025'],
      ['register', '123456782'],
    ])
  })

  it('still lists the demo’s companies when the register fails, and says so', async () => {
    const found = await searchCompanies(conn.db, 'Corbélie', 'all', failing)
    expect(found.registerUnavailable).toBe(true)
    expect(found.answers.map((a) => [a.origin, a.company.legalName])).toEqual([
      ['demo', 'Corbélie Participations SAS'],
    ])
  })

  it('searches a number as a lookup, and asks nothing under three letters', async () => {
    const { asked, source } = register()
    const byNumber = await searchCompanies(conn.db, '123456782', 'all', source)
    expect(byNumber.answers.map((a) => a.origin)).toEqual(['register'])
    expect(await searchCompanies(conn.db, 'ab', 'all', source)).toEqual({
      answers: [],
      registerUnavailable: false,
    })
    expect(asked).toEqual(['123456782'])
  })

  it('takes the words of a search literally, a « % » matching no name', async () => {
    const found = await searchCompanies(conn.db, '100%', 'all', register([]).source)
    expect(found.answers).toEqual([])
  })

  it('lists only the demo’s companies the reader reaches, never another tenant’s', async () => {
    const sc = seedId('organisation', 'montclar-sc')
    const { source } = register([])
    const mine = await searchCompanies(conn.db, 'Montclar', [sc], source)
    expect(mine.answers.map((a) => a.origin === 'demo' && a.organisationId)).toEqual([sc])
    expect((await searchCompanies(conn.db, 'Corbélie', [sc], source)).answers).toEqual([])
    expect((await searchCompanies(conn.db, 'Corbélie', [], source)).answers).toEqual([])
    expect(await lookupCompany(conn.db, '900000017', [sc], source)).toEqual({
      found: null,
      reason: 'not_found',
    })
  })

  it('holds no company of the demo at a number that passes the check (rule 9)', async () => {
    const rows = await conn.db.execute<{ n: string }>(
      sql`SELECT regexp_replace(registration_number, '[^0-9]', '', 'g') AS n FROM app.organisation WHERE registration_number IS NOT NULL`,
    )
    const sirens = rows.rows.map((r) => r.n).filter((n) => /^\d{9}$/.test(n))
    expect(sirens.length > 0).toBe(true)
    expect(sirens.filter(luhnValid)).toEqual([])
  })

  it('never asks the register a search that holds a fictitious number', async () => {
    const { asked, source } = register()
    for (const q of [
      'SIREN 900000017',
      '900 000 017 Corbélie',
      '90000001700012',
      'RCS Lyon 900 000 017',
      '9000000170',
    ]) {
      await searchCompanies(conn.db, q, 'all', source)
    }
    expect(asked).toEqual([])
    expect([
      holdsFictitiousNumber('Exemple 123 456 782'),
      holdsFictitiousNumber('Exemple'),
    ]).toEqual([false, false])
  })

  it('takes « _ » and « % » literally, never listing every company', async () => {
    for (const q of ['___', '%%%', '_%_']) {
      expect((await searchCompanies(conn.db, q, 'all', register([]).source)).answers).toEqual([])
    }
  })

  it('answers no adviser firm as a company, though its number is fictitious too', async () => {
    expect(await lookupCompany(conn.db, '999 000 001', 'all', register().source)).toEqual({
      found: null,
      reason: 'not_found',
    })
  })

  it('sends no search longer than a name', async () => {
    const { asked, source } = register()
    expect((await searchCompanies(conn.db, 'a'.repeat(101), 'all', source)).answers).toEqual([])
    expect(asked).toEqual([])
  })

  it('finds a number stored with spaces, and reads the latest block from the register', async () => {
    const org = '7e9c0de0-0000-4000-8000-000000000001'
    await conn.db.insert(t.organisation).values({
      id: org,
      kind: 'legal_entity',
      legalName: 'Exemple Participations',
      registrationNumber: '900 000 041',
      jurisdiction: 'FR',
    })
    const one = await lookupCompany(conn.db, '900000041', 'all', register().source)
    expect(one.found?.origin === 'demo' && one.found.organisationId).toBe(org)
    // A later answer of the register supersedes the seed's (a register consulted again).
    await conn.db.insert(t.fileBlock).values({
      investorFileId: seedId('investor_file', 'montclar-sas'),
      kind: 'identity',
      version: 3,
      data: { legalName: 'CORBÉLIE PARTICIPATIONS', registeredOn: '2014-05-14' },
      source: 'registry',
      createdAt: new Date('2099-02-01'),
    })
    const corbelie = await lookupCompany(conn.db, '900000017', 'all', register().source)
    expect(corbelie.found?.company.legalName).toBe('CORBÉLIE PARTICIPATIONS')
  })
})
