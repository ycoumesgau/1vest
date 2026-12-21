import { readFileSync } from 'node:fs'
import path from 'node:path'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seedId } from '../seed/ids'
import { ADVISER_FIRM } from '../seed/personas'
import { migrationsFolder } from './migrate'
import { createEmptyDatabase } from './testing'

/**
 * Migration 0048 on a database seeded before it (#572 step 3g): the demo's firms get what the seed
 * now writes, « E-mail du cabinet » for Hélianthe and Grégoire A. as the « Contact 1vest » of the
 * five seeded firms (D3 v176 `BO-51-profil`); any other firm, or a firm with an owner, is left as
 * it is. The seed writes the same on a new database (`firms.db.test.ts`); this is production's path.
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

const SALES = seedId('user', 'staff-sales')
const SEEDED = ['firm-helianthe', 'firm-lormel', 'firm-brevandel', 'firm-tessier', 'firm-vauclair']
const [HELIANTHE = '', LORMEL = ''] = SEEDED.map((k) => seedId('organisation', k))
const OTHER_OWNER = '00000000-0000-4000-8000-0000000000aa'
const OWNED = seedId('organisation', 'firm-brevandel')
const STRANGER = '00000000-0000-4000-8000-0000000000bb'
const GROUP = seedId('organisation', 'lp2-vie')
/** A seeded firm's id held by an organisation of another kind: never given an owner. */
const NOT_A_FIRM = seedId('organisation', 'firm-vauclair')

beforeAll(async () => {
  database = await createEmptyDatabase()
  client = new Client({ connectionString: database.migratorUrl })
  await client.connect()
  for (const e of entries.filter((x) => x.tag < '0048')) await client.query(sqlOf(e.tag))
}, 120_000)
afterAll(async () => {
  await client?.end()
  await database?.drop()
})

type Row = { id: string; contact_email: string | null; owner: string | null }
const FIRMS = SEEDED.map((k) => seedId('organisation', k))

/**
 * Inserts the organisations, runs 0048, reads them back, and rolls it all back, so that each case
 * starts from a database before 0048. `kinds` and `owners` change a row from a plain firm.
 */
async function afterMigration(
  ids: string[],
  kinds: Record<string, string> = {},
  owners: Record<string, string> = {},
  withSales = true,
) {
  await client.query('BEGIN')
  try {
    if (withSales)
      await client.query(
        `INSERT INTO app."user" (id, email, audience, display_name)
       VALUES ($1, 'bo-sales@example.test', 'backoffice', 'Grégoire Aubertin-Lesueur'),
              ($2, 'bo-other@example.test', 'backoffice', 'Autre')`,
        [SALES, OTHER_OWNER],
      )
    else
      await client.query(
        `INSERT INTO app."user" (id, email, audience, display_name)
         VALUES ($1, 'bo-other@example.test', 'backoffice', 'Autre')`,
        [OTHER_OWNER],
      )
    for (const id of ids)
      await client.query(
        `INSERT INTO app.organisation (id, kind, legal_name, owner_user_id)
         VALUES ($1::uuid, $2::app.organisation_kind, 'Cabinet', $3::uuid)`,
        [id, kinds[id] ?? 'adviser_firm', owners[id] ?? null],
      )
    await client.query(sqlOf('0048_organisation_contact'))
    const { rows } = await client.query<Row>(
      'SELECT id, contact_email, owner_user_id AS owner FROM app.organisation',
    )
    return (id: string) => rows.find((r) => r.id === id)
  } finally {
    await client.query('ROLLBACK')
  }
}

describe('migration 0048 on firms seeded before it (#572 step 3g)', () => {
  it('gives each of the five seeded firms its contact, and Hélianthe its e-mail', async () => {
    const of = await afterMigration([...FIRMS, STRANGER])
    expect(of(HELIANTHE)).toMatchObject({ contact_email: ADVISER_FIRM.email, owner: SALES })
    for (const id of FIRMS) expect(of(id)?.owner).toBe(SALES)
    expect(FIRMS.filter((id) => of(id)?.contact_email !== null)).toEqual([HELIANTHE])
    expect(of(LORMEL)).toMatchObject({ contact_email: null, owner: SALES })
    expect(of(STRANGER)).toMatchObject({ contact_email: null, owner: null })
  })

  it('leaves alone a firm with an owner, another kind of organisation, and a client group', async () => {
    const of = await afterMigration(
      [...FIRMS, GROUP],
      { [NOT_A_FIRM]: 'legal_entity', [GROUP]: 'client_group', [HELIANTHE]: 'legal_entity' },
      { [OWNED]: OTHER_OWNER },
    )
    expect(of(OWNED)?.owner).toBe(OTHER_OWNER)
    expect(of(HELIANTHE)).toMatchObject({ contact_email: null, owner: null })
    expect(of(NOT_A_FIRM)).toMatchObject({ contact_email: null, owner: null })
    expect(of(GROUP)).toMatchObject({ contact_email: null, owner: null })
  })

  it('runs on firms with no sales account, and names no contact', async () => {
    const of = await afterMigration(FIRMS, {}, {}, false)
    for (const id of FIRMS) expect(of(id)?.owner).toBeNull()
    expect(of(HELIANTHE)?.contact_email).toBe(ADVISER_FIRM.email)
  })
})
