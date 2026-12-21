import { readFileSync } from 'node:fs'
import path from 'node:path'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { investorAccessOf } from '../seed/eligibility'
import { migrationsFolder } from './migrate'
import { createEmptyDatabase } from './testing'

/**
 * Migration 0040 on a database that held classes before it (#615): what `eligibility` said is
 * carried into `subscriber_kinds`, each fund gets its access from its legal form, VCE 3's five
 * classes take what its rules say, and `eligibility` is gone. The seed builds the same from
 * `seed/eligibility.ts` (`seed.db.test.ts`); this is the production database's path.
 */
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let client: Client

type Entry = { idx: number; tag: string }
const entries = (
  JSON.parse(readFileSync(path.join(migrationsFolder, 'meta/_journal.json'), 'utf8')) as {
    entries: Entry[]
  }
).entries
const sqlOf = (tag: string) =>
  readFileSync(path.join(migrationsFolder, `${tag}.sql`), 'utf8').replaceAll(
    '--> statement-breakpoint',
    '',
  )

const VCE3 = 'f3cb40d9-d86d-5861-b40c-9d7501353109'
const listing = (
  JSON.parse(readFileSync(path.join(import.meta.dirname, '../seed/data/funds.json'), 'utf8')) as {
    funds: { legalForm: string; isEltif: boolean }[]
  }
).funds

beforeAll(async () => {
  database = await createEmptyDatabase()
  client = new Client({ connectionString: database.migratorUrl })
  await client.connect()
  for (const e of entries.filter((x) => x.tag < '0040')) await client.query(sqlOf(e.tag))
}, 120_000)
afterAll(async () => {
  await client?.end()
  await database?.drop()
})

describe('migration 0040 on classes that held an eligibility (#615)', () => {
  it('carries the listing into the kinds, the legal form into the access, VCE 3 from its rules', async () => {
    await client.query(
      `INSERT INTO app.fund (id, code, name, short_name, legal_form, status, fund_type, is_eltif)
       VALUES ($1, 'onevest-capital-europe-3', 'VCE 3', 'VCE 3', 'FCPR fiscal', 'open',
               'evergreen', false),
              ('00000000-0000-4000-8000-000000000002', 'slp', 'S', 'S', 'SLP', 'open',
               'closed_ended', false),
              ('00000000-0000-4000-8000-000000000003', 'eltif', 'E', 'E', 'ELTIF lux', 'open',
               'closed_ended', true),
              ('00000000-0000-4000-8000-000000000004', 'raif', 'R', 'R', 'SCSp SICAV-RAIF', 'open',
               'closed_ended', false),
              ('00000000-0000-4000-8000-000000000005', 'lux', 'L', 'L', 'FIA étranger (Lux)',
               'open', 'evergreen', false)`,
      [VCE3],
    )
    await client.query(
      `INSERT INTO app.share_class (fund_id, code, eligibility, minimum_amount)
       VALUES ($1, 'A', '{retail}', 2000000), ($1, 'C', '{insurers}', 1), ($1, 'D', '{retail}', 1),
              ($1, 'E', '{insurers}', 1), ($1, 'L', '{insurers}', 1),
              ('00000000-0000-4000-8000-000000000002', 'I', '{institutional}', null),
              ('00000000-0000-4000-8000-000000000002', 'X', '{institutional,retail,insurers}', null)`,
      [VCE3],
    )
    // One fund per legal form the listing holds, ELTIF or not: the migration's access must be the
    // seed's (`investorAccessOf`), the two paths a live and a fresh database take.
    const forms = [
      ...new Map(listing.map((f) => [`${f.legalForm}|${f.isEltif}`, f] as const)).values(),
    ]
    for (const [i, f] of forms.entries()) {
      await client.query(
        `INSERT INTO app.fund (id, code, name, short_name, legal_form, status, fund_type, is_eltif)
         VALUES ($1, $2, 'F', 'F', $3, 'open', 'evergreen', $4)`,
        [
          `00000000-0000-4000-9000-${String(i).padStart(12, '0')}`,
          `form-${i}`,
          f.legalForm,
          f.isEltif,
        ],
      )
    }
    await client.query(sqlOf(entries.find((e) => e.tag.startsWith('0040'))?.tag as string))
    const byForm = await client.query(
      `SELECT legal_form AS "legalForm", is_eltif AS "isEltif", investor_access AS access
         FROM app.fund WHERE code LIKE 'form-%' ORDER BY code`,
    )
    expect(byForm.rows.length > 5).toBe(true)
    for (const r of byForm.rows)
      expect([r.legalForm, r.isEltif, r.access]).toEqual([
        r.legalForm,
        r.isEltif,
        investorAccessOf(r),
      ])

    const classes = await client.query(
      `SELECT f.code AS fund, s.code, s.subscriber_kinds AS kinds, s.professional_only AS pro,
              s.holding_routes AS routes, s.retrocession_kind AS retro,
              s.minimum_amount::int AS min, s.minimum_basis AS basis,
              s.eligibility_source IS NOT NULL AS sourced
         FROM app.share_class s JOIN app.fund f ON f.id = s.fund_id ORDER BY f.code, s.code`,
    )
    const rules = { sourced: true, pro: false, routes: [], retro: null, basis: 'initial' }
    expect(classes.rows).toEqual([
      {
        ...rules,
        fund: 'onevest-capital-europe-3',
        code: 'A',
        kinds: ['natural_person', 'legal_person'],
        retro: 'standard',
        min: 2_000_000,
      },
      {
        ...rules,
        fund: 'onevest-capital-europe-3',
        code: 'C',
        kinds: ['insurer'],
        pro: true,
        routes: ['unit_linked'],
        min: 10_000_000,
      },
      {
        ...rules,
        fund: 'onevest-capital-europe-3',
        code: 'D',
        kinds: ['financial_institution', 'natural_person', 'legal_person'],
        retro: 'none',
        min: 25_000_000,
      },
      {
        ...rules,
        fund: 'onevest-capital-europe-3',
        code: 'E',
        kinds: ['financial_institution', 'natural_person', 'legal_person'],
        retro: 'none',
        min: 2_000_000,
      },
      {
        ...rules,
        fund: 'onevest-capital-europe-3',
        code: 'L',
        kinds: ['natural_person', 'legal_person'],
        min: 2_000_000,
      },
      {
        ...rules,
        sourced: false,
        basis: null,
        fund: 'slp',
        code: 'I',
        kinds: ['legal_person'],
        min: null,
      },
      {
        ...rules,
        sourced: false,
        basis: null,
        fund: 'slp',
        code: 'X',
        kinds: ['natural_person', 'legal_person', 'insurer'],
        min: null,
      },
    ])
    const funds = await client.query(
      `SELECT code, investor_access AS access FROM app.fund WHERE code NOT LIKE 'form-%'
        ORDER BY code`,
    )
    expect(funds.rows).toEqual([
      { code: 'eltif', access: 'eltif_retail' },
      { code: 'lux', access: null },
      { code: 'onevest-capital-europe-3', access: 'retail' },
      { code: 'raif', access: 'well_informed_raif' },
      { code: 'slp', access: 'professional_fps' },
    ])
    const dropped = await client.query(
      `SELECT count(*)::int AS n FROM information_schema.columns
        WHERE table_schema = 'app' AND table_name = 'share_class' AND column_name = 'eligibility'`,
    )
    expect(dropped.rows[0].n).toBe(0)
    // Each new column holds its set only: the database refuses what the service would.
    const refused = async (sql: string) =>
      client.query(sql).then(
        () => 'accepted',
        (e: { constraint?: string }) => e.constraint ?? 'error',
      )
    const onA = `fund_id = '${VCE3}' AND code = 'A'`
    expect([
      await refused(`UPDATE app.fund SET investor_access = 'anyone' WHERE id = '${VCE3}'`),
      await refused(`UPDATE app.share_class SET subscriber_kinds = '{}' WHERE ${onA}`),
      await refused(`UPDATE app.share_class SET subscriber_kinds = '{bank}' WHERE ${onA}`),
      await refused(`UPDATE app.share_class SET holding_routes = '{bearer}' WHERE ${onA}`),
      await refused(`UPDATE app.share_class SET retrocession_kind = 'some' WHERE ${onA}`),
      await refused(`UPDATE app.share_class SET minimum_basis = 'per_order' WHERE ${onA}`),
      await refused(`UPDATE app.share_class SET minimum_units = 0 WHERE ${onA}`),
      await refused(`UPDATE app.share_class SET minimum_units = 658 WHERE ${onA}`),
    ]).toEqual([
      'fund_investor_access',
      'share_class_subscriber_kinds',
      'share_class_subscriber_kinds',
      'share_class_holding_routes',
      'share_class_retrocession_kind',
      'share_class_minimum_basis',
      'share_class_minimum_units',
      'accepted',
    ])
  })
})
