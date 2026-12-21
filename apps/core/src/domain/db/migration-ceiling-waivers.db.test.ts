import { readFileSync } from 'node:fs'
import path from 'node:path'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CLASS_RULES } from '../seed/eligibility'
import { seedId } from '../seed/ids'
import { migrationsFolder } from './migrate'
import { createEmptyDatabase } from './testing'

/**
 * The migration that carries VFO 3 A's ceiling and VFC 3 E's two conditions (#654) to a database
 * seeded before it: both rows end as the seed writes them on a new database (`seed/eligibility.ts`,
 * pinned by `seed.db.test.ts`), the notes a back-office edit added kept, no other row touched.
 */
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let client: Client

type Entry = { idx: number; tag: string }
const entries = (
  JSON.parse(readFileSync(path.join(migrationsFolder, 'meta/_journal.json'), 'utf8')) as {
    entries: Entry[]
  }
).entries
const raw = (tag: string) => readFileSync(path.join(migrationsFolder, `${tag}.sql`), 'utf8')
const sqlOf = (tag: string) => raw(tag).replaceAll('--> statement-breakpoint', '')
const migration = entries.find((e) => e.tag.endsWith('_share_class_ceiling_and_waivers'))
  ?.tag as string

const VFC3 = seedId('fund', 'onevest-founders-club-3')
const VFO3 = seedId('fund', 'onevest-flexible-opportunities-3')
const vfo3A = CLASS_RULES['onevest-flexible-opportunities-3']?.classes.A
const vfc3E = CLASS_RULES['onevest-founders-club-3']?.classes.E
/** VFC 3 E's source and retrocession note as migration 0044 wrote them. */
const OLD_SOURCE = '6.2 et 6.3, règlement agréé ELTIF le 10/04/2025'
const OLD_RETRO =
  '« Sans distributeur ou via un réseau de distributeurs ne facturant pas de frais de commercialisation », article 6.3.'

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

const row = async (fundId: string, code: string) =>
  (
    await client.query(
      `SELECT maximum_amount, conditions_waived_for, no_distribution_fee, eligibility_source,
         eligibility_notes FROM app.share_class WHERE fund_id = $1 AND code = $2`,
      [fundId, code],
    )
  ).rows[0]

describe('VFO 3 A’s ceiling and VFC 3 E’s conditions, by migration (#654)', () => {
  it('writes the two rows as the seed does, and leaves every other row as it was', async () => {
    if (!vfo3A?.notes || !vfc3E?.notes || !vfc3E.source) throw new Error('no rule')
    expect(migration).toBeTruthy()
    for (const [id, code] of [
      [VFC3, 'onevest-founders-club-3'],
      [VFO3, 'onevest-flexible-opportunities-3'],
      ['00000000-0000-4000-8000-0000000000b1', 'bystander'],
    ])
      await client.query(
        `INSERT INTO app.fund (id, code, name, short_name, legal_form, status, fund_type, is_eltif)
         VALUES ($1, $2, 'F', 'F', 'FCPR', 'open', 'closed_ended', false)`,
        [id, code],
      )
    const { maximum: _, ...esoANotes } = vfo3A.notes
    const {
      conditionsWaivedFor: _w,
      noDistributionFee: _n,
      retrocessionKind: _r,
      ...eecENotes
    } = vfc3E.notes
    const insert = (
      fundId: string,
      code: string,
      source: string | null,
      notes: object | null,
      retro: string | null = null,
    ) =>
      client.query(
        `INSERT INTO app.share_class (fund_id, code, minimum_amount, eligibility_source,
           eligibility_notes, retrocession_kind) VALUES ($1, $2, 1000000, $3, $4, $5)`,
        [fundId, code, source, notes && JSON.stringify(notes), retro],
      )
    await insert(VFO3, 'A', 'VFO 3 A', esoANotes)
    await insert(VFO3, 'E', 'VFO 3 E', { minimum: 'VFO 3 E' })
    await insert(VFC3, 'A', 'VFC 3 A', { minimum: 'VFC 3 A' })
    await insert(VFC3, 'E', OLD_SOURCE, { ...eecENotes, retrocessionKind: OLD_RETRO }, 'none')
    // A bystander fund with the same class codes: no statement may leave its fund.
    for (const code of ['A', 'E'])
      await insert('00000000-0000-4000-8000-0000000000b1', code, 'bystander', null)
    const all = async () =>
      (
        await client.query(
          `SELECT * FROM app.share_class WHERE NOT (fund_id = $1 AND code = 'A')
             AND NOT (fund_id = $2 AND code = 'E') ORDER BY fund_id, code`,
          [VFO3, VFC3],
        )
      ).rows
    // The new columns are born with the migration: every other row keeps their defaults.
    await client.query(sqlOf(migration))
    expect(
      (await all()).map((r) => [
        r.maximum_amount,
        r.conditions_waived_for,
        r.no_distribution_fee,
        r.eligibility_source,
      ]),
    ).toEqual([
      [null, [], false, 'bystander'],
      [null, [], false, 'bystander'],
      [null, [], false, 'VFC 3 A'],
      [null, [], false, 'VFO 3 E'],
    ])
    expect(await row(VFO3, 'A')).toEqual({
      maximum_amount: String(vfo3A.maximumAmount),
      conditions_waived_for: [],
      no_distribution_fee: false,
      eligibility_source: 'VFO 3 A',
      eligibility_notes: vfo3A.notes,
    })
    expect(await row(VFC3, 'E')).toEqual({
      maximum_amount: null,
      conditions_waived_for: vfc3E.conditionsWaivedFor,
      no_distribution_fee: true,
      eligibility_source: vfc3E.source,
      eligibility_notes: vfc3E.notes,
    })
  })

  it('keeps a source the back office changed, a note it added, and a retrocession it set', async () => {
    await client.query(
      `UPDATE app.share_class SET eligibility_source = 'BO-61', conditions_waived_for = '{}',
         retrocession_kind = 'standard',
         eligibility_notes = eligibility_notes || '{"professionalOnly": "BO-61", "retrocessionKind": "BO-61"}'
       WHERE fund_id = $1 AND code = 'E'`,
      [VFC3],
    )
    const updates = raw(migration)
      .split('--> statement-breakpoint')
      .filter((s) => s.trim().startsWith('UPDATE'))
    expect(updates.length).toBe(2)
    for (const s of updates) await client.query(s)
    const e = await row(VFC3, 'E')
    expect([
      e.eligibility_source,
      e.conditions_waived_for,
      e.eligibility_notes.professionalOnly,
      e.eligibility_notes.retrocessionKind,
    ]).toEqual(['BO-61', ['aif'], 'BO-61', 'BO-61'])
  })
})
