import { readFileSync } from 'node:fs'
import path from 'node:path'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CLASS_RULES } from '../seed/eligibility'
import { seedId } from '../seed/ids'
import { migrationsFolder } from './migrate'
import { createEmptyDatabase } from './testing'

/**
 * The migration that gives VFC 3's and VFO 3's classes what their rules say (#619), on a database
 * seeded before it: each class's row ends as the seed writes it on a new database
 * (`seed/eligibility.ts`, pinned by `seed.db.test.ts`). Every column starts from a value the seed
 * never writes for that class, so an assignment the migration forgets cannot pass unseen.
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
const migration = entries.find((e) => e.tag.endsWith('_vfc3_vfo3_class_rules'))?.tag as string

const FUNDS = ['onevest-founders-club-3', 'onevest-flexible-opportunities-3']
const listing = (
  JSON.parse(readFileSync(path.join(import.meta.dirname, '../seed/data/funds.json'), 'utf8')) as {
    funds: { code: string; shareClasses: { code: string; minimumAmount: number | null }[] }[]
  }
).funds.filter((f) => FUNDS.includes(f.code))

/** A class as the seed writes it: its rules over the listing (`seed/funds.ts`). */
const seeded = listing.flatMap((f) =>
  f.shareClasses.map((c) => {
    const rules = CLASS_RULES[f.code]
    const rule = rules?.classes[c.code]
    if (!rules || !rule) throw new Error(`${f.code} ${c.code}: no rule`)
    return {
      fund: f.code,
      code: c.code,
      kinds: rule.subscriberKinds,
      pro: rule.professionalOnly ?? false,
      min: rule.minimumAmount ?? c.minimumAmount,
      routes: rule.holdingRoutes ?? [],
      inKind: rule.inKindOnly ?? false,
      retro: rule.retrocessionKind ?? null,
      basis: rule.minimumBasis ?? null,
      source: rule.source ?? rules.source,
      notes: rule.notes ?? null,
    }
  }),
)

/**
 * A class as 0044 left it: the seed's row before #654, whose ceiling and VFC 3 E's conditions
 * migration 0050 writes (`migration-ceiling-waivers.db.test.ts`).
 */
function before654(c: (typeof seeded)[number]) {
  if (!c.notes) return c
  const { maximum: _m, conditionsWaivedFor: _w, noDistributionFee: _n, ...notes } = c.notes
  if (c.fund === 'onevest-founders-club-3' && c.code === 'E')
    return {
      ...c,
      source: '6.2 et 6.3, règlement agréé ELTIF le 10/04/2025',
      notes: {
        ...notes,
        retrocessionKind:
          '« Sans distributeur ou via un réseau de distributeurs ne facturant pas de frais de commercialisation », article 6.3.',
      },
    }
  return { ...c, notes }
}

beforeAll(async () => {
  database = await createEmptyDatabase()
  client = new Client({ connectionString: database.migratorUrl })
  await client.connect()
  for (const e of entries.filter((x) => x.tag < migration)) await client.query(sqlOf(e.tag))
}, 120_000)
afterAll(async () => {
  await client?.end()
  await database?.drop()
})

describe('VFC 3’s and VFO 3’s classes from their rules, by migration (#619)', () => {
  it('writes every column of the seven classes as the seed does, whatever they held', async () => {
    expect(seeded.length).toBe(7)
    for (const code of FUNDS)
      await client.query(
        `INSERT INTO app.fund (id, code, name, short_name, legal_form, status, fund_type, is_eltif)
         VALUES ($1, $2, 'F', 'F', 'FCPR', 'open', 'closed_ended', false)`,
        [seedId('fund', code), code],
      )
    for (const c of seeded)
      await client.query(
        `INSERT INTO app.share_class (fund_id, code, subscriber_kinds, professional_only,
           minimum_amount, holding_routes, retrocession_kind, minimum_basis, eligibility_source,
           eligibility_notes)
         VALUES ($1, $2, $3, $4, $5, '{lux_unit_linked}', $6, $7, 'not the rules',
           '{"minimum": "not the rules"}')`,
        [
          seedId('fund', c.fund),
          c.code,
          c.kinds.includes('natural_person') ? ['insurer'] : ['natural_person'],
          !c.pro,
          (c.min ?? 0) + 1,
          c.retro === 'reduced' ? 'none' : 'reduced',
          c.basis === 'cumulated' ? 'initial' : 'cumulated',
        ],
      )
    // A bystander fund with the same class codes: no statement may leave its fund.
    const BYSTANDER = '00000000-0000-4000-8000-0000000000b1'
    await client.query(
      `INSERT INTO app.fund (id, code, name, short_name, legal_form, status, fund_type, is_eltif)
       VALUES ($1, 'bystander', 'B', 'B', 'FCPR', 'open', 'evergreen', false)`,
      [BYSTANDER],
    )
    await client.query(
      `INSERT INTO app.share_class (fund_id, code, minimum_amount)
       SELECT $1, code, 7 FROM unnest(ARRAY['A', 'C', 'D', 'D2', 'E']) AS code`,
      [BYSTANDER],
    )
    const bystander = async () =>
      (
        await client.query(`SELECT * FROM app.share_class WHERE fund_id = $1 ORDER BY code`, [
          BYSTANDER,
        ])
      ).rows.map(({ in_kind_only: _, ...row }) => row)
    const before = await bystander()
    expect(before.length).toBe(5)
    // `in_kind_only` is born with the migration, false by default: D2's is the one it writes.
    await client.query(sqlOf(migration))
    expect(await bystander()).toEqual(before)
    expect(
      (
        await client.query(
          `SELECT count(*)::int AS n FROM app.share_class WHERE fund_id = $1
         AND in_kind_only`,
          [BYSTANDER],
        )
      ).rows[0].n,
    ).toBe(0)
    const rows = await client.query(
      `SELECT f.code AS fund, s.code, s.subscriber_kinds AS kinds, s.professional_only AS pro,
              s.minimum_amount::int AS min, s.holding_routes AS routes,
              s.in_kind_only AS "inKind", s.retrocession_kind AS retro,
              s.minimum_basis AS basis, s.eligibility_source AS source,
              s.eligibility_notes AS notes
         FROM app.share_class s JOIN app.fund f ON f.id = s.fund_id
        WHERE f.code <> 'bystander' ORDER BY f.code, s.code`,
    )
    expect(rows.rows).toEqual(
      [...seeded]
        .map(before654)
        .sort((a, b) => `${a.fund} ${a.code}`.localeCompare(`${b.fund} ${b.code}`)),
    )
  })
})
