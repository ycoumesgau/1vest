import { readFileSync } from 'node:fs'
import path from 'node:path'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CLASS_RULES } from '../seed/eligibility'
import { migrationsFolder } from './migrate'
import { createEmptyDatabase } from './testing'

/**
 * The migration of BO-61 « Qui peut souscrire » (#616, D3 v163) on a database that held VCE 3's
 * classes before it: A, C and D take the rules' words and holding routes the seed sets
 * (`seed/eligibility.ts`, `CLASS_RULES`), once, where no words are set yet; another fund's class
 * is left as it was. The migration is found by what it adds, so its number may move.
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
const tag = entries.find((e) => sqlOf(e.tag).includes('ADD COLUMN "eligibility_notes"'))
  ?.tag as string

const VCE3 = 'f3cb40d9-d86d-5861-b40c-9d7501353109'
const OTHER = '00000000-0000-4000-8000-000000000002'
const fund = CLASS_RULES['onevest-capital-europe-3']

beforeAll(async () => {
  database = await createEmptyDatabase()
  client = new Client({ connectionString: database.migratorUrl })
  await client.connect()
  for (const e of entries.filter((x) => x.tag < tag)) await client.query(sqlOf(e.tag))
}, 120_000)
afterAll(async () => {
  await client?.end()
  await database?.drop()
})

describe('the rules’ words on VCE 3’s classes (#616)', () => {
  it('sets A, C, D and L as the seed does, once, and no other class', async () => {
    expect(tag).toBeTruthy()
    await client.query(
      `INSERT INTO app.fund (id, code, name, short_name, legal_form, status, fund_type, is_eltif)
       VALUES ($1, 'onevest-capital-europe-3', 'VCE 3', 'VCE 3', 'FCPR', 'open',
               'evergreen', false),
              ($2, 'other', 'O', 'O', 'FCPR', 'open', 'evergreen', false)`,
      [VCE3, OTHER],
    )
    await client.query(
      `INSERT INTO app.share_class (fund_id, code, subscriber_kinds)
       VALUES ($1, 'A', '{natural_person,legal_person}'), ($1, 'C', '{insurer}'),
              ($1, 'D', '{legal_person}'), ($1, 'E', '{natural_person}'),
              ($1, 'L', '{natural_person,legal_person}'), ($2, 'A', '{natural_person,legal_person}'),
              ($2, 'C', '{insurer}'), ($2, 'D', '{legal_person}'),
              ($2, 'L', '{natural_person,legal_person}')`,
      [VCE3, OTHER],
    )
    await client.query(sqlOf(tag))
    const rows = await client.query(
      `SELECT f.code AS fund, s.code, s.subscriber_kinds AS kinds, s.holding_routes AS routes,
              s.retrocession_kind AS retro, s.eligibility_source AS source,
              s.eligibility_notes AS notes, s.eligibility_document_id AS document
         FROM app.share_class s JOIN app.fund f ON f.id = s.fund_id ORDER BY f.code, s.code`,
    )
    // Written out, not read from the seed: a seed changed later must not change what this
    // migration was checked to write (art. 6.2 to 6.4 of the rules of 1 January 2026).
    const any = ['natural_person', 'legal_person', 'insurer', 'financial_institution']
    const units = ['pure_registered', 'securities_account', 'pea_pme']
    const rules = '6.2 à 6.4, règlement du 01/01/2026'
    const vce3 = 'onevest-capital-europe-3'
    const left = { routes: [], retro: null, source: null, notes: null, document: null }
    expect(rows.rows).toMatchObject([
      { fund: vce3, code: 'A', kinds: any, routes: units, retro: 'standard', source: rules },
      {
        fund: vce3,
        code: 'C',
        kinds: ['insurer'],
        routes: ['unit_linked'],
        retro: 'standard',
        source: '6.3, règlement du 01/01/2026',
      },
      {
        fund: vce3,
        code: 'D',
        kinds: ['financial_institution', 'natural_person', 'legal_person'],
        routes: units,
        retro: 'none',
        source: rules,
      },
      { ...left, fund: vce3, code: 'E', kinds: ['natural_person'] },
      { ...left, fund: vce3, code: 'L', kinds: any },
      // Another fund's classes of the same codes, each as its guard would match, are left.
      { ...left, fund: 'other', code: 'A', kinds: ['natural_person', 'legal_person'] },
      { ...left, fund: 'other', code: 'C', kinds: ['insurer'] },
      { ...left, fund: 'other', code: 'D', kinds: ['legal_person'] },
      { ...left, fund: 'other', code: 'L', kinds: ['natural_person', 'legal_person'] },
    ])
    expect(rows.rows.slice(0, 3).map((r) => [r.document, Object.keys(r.notes).sort()])).toEqual([
      [null, ['holdingRoutes', 'minimum', 'subscriberKinds']],
      [null, ['holdingRoutes', 'minimum', 'professionalOnly', 'subscriberKinds']],
      [null, ['holdingRoutes', 'minimum', 'retrocessionKind', 'subscriberKinds']],
    ])
    expect(rows.rows[0]?.notes.subscriberKinds).toBe('« Tout investisseur », article 6.3.')
    // The seed sets the same on a new database.
    for (const [i, code] of ['A', 'C', 'D'].entries()) {
      expect(rows.rows[i]?.notes).toEqual(fund?.classes[code]?.notes)
      expect(rows.rows[i]?.kinds).toEqual(fund?.classes[code]?.subscriberKinds)
    }
    expect(fund?.classes.L?.subscriberKinds).toEqual(any)

    // Once: a class whose words were changed since keeps them when the statements run again.
    await client.query(
      `UPDATE app.share_class SET eligibility_notes = '{"minimum":"Gardé."}', holding_routes = '{}'
        WHERE fund_id = $1 AND code = 'C'`,
      [VCE3],
    )
    await client.query(
      `UPDATE app.share_class SET subscriber_kinds = '{natural_person}'
        WHERE fund_id = $1 AND code = 'L'`,
      [VCE3],
    )
    const updates = readFileSync(path.join(migrationsFolder, `${tag}.sql`), 'utf8')
      .split('--> statement-breakpoint')
      .filter((s) => s.includes('UPDATE "app"."share_class"'))
    expect(updates.length).toBe(4)
    for (const u of updates) await client.query(u)
    const kept = await client.query(
      `SELECT code, subscriber_kinds AS kinds, holding_routes AS routes, eligibility_notes AS notes
         FROM app.share_class WHERE fund_id = $1 AND code IN ('C', 'L') ORDER BY code`,
      [VCE3],
    )
    expect(kept.rows).toEqual([
      { code: 'C', kinds: ['insurer'], routes: [], notes: { minimum: 'Gardé.' } },
      { code: 'L', kinds: ['natural_person'], routes: [], notes: null },
    ])
  })
})
