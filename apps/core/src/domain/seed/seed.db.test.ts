import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EMAIL_TEMPLATE_KEYS } from '../../cms/email/templates'
import { seedEntries } from '../../cms/glossary/ensure'
import { connect } from '../db/client'
import { MIGRATION_LOCK } from '../db/migrate'
import * as t from '../db/schema'
import { coreRoot, createEmptyDatabase, runMigrations } from '../db/testing'
import { parisDay } from '../documents/received'
import { parameterCheck } from '../parameters/service'
import { head, verifyArchive } from '../register/chain'
import { reset, seed, seedPlan, seedRows } from '.'
import { dayPlus } from './events'
import { seedId } from './ids'
import { seedNoticeKey } from './notice-keys'
import { loadSeedNotices, seedNoticeId } from './notices'
import { FICTITIOUS_IBAN } from './people'

const CLIENT_1 = seedId('holder', 'client-1')

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let client: Client
let conn: ReturnType<typeof connect>

const count = async (table: string) =>
  Number((await client.query(`SELECT count(*) AS n FROM app.${table}`)).rows[0].n)

/** The number of rows of each seeded table. */
const counts = async () => {
  const tables = [
    'organisation',
    'person',
    'user',
    'staff_role',
    'firm_membership',
    'fund',
    'share_class',
    'nav',
    'document',
    'fund_holding',
    'holder',
    'access_grant',
    'investor_file',
    'file_block',
    'operation',
    'position',
    'commitment',
  ]
  // One client runs one query at a time: count in turn.
  const result: Record<string, number> = {}
  for (const table of tables) result[table] = await count(table)
  return result
}

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  client = new Client({ connectionString: database.url })
  await client.connect()
  conn = connect(database.url)
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await client?.end()
  await database?.drop()
})

describe('seed', () => {
  it('loads every row on an empty domain', async () => {
    const expected = seedRows(env).reduce((n, [, rows]) => n + rows.length, 0)
    expect(await seed(conn.db, env)).toBe(expected)
  })

  it('holds the published fund data and the people of foundations 14', async () => {
    expect(await counts()).toMatchObject({
      fund: 48,
      share_class: 74,
      // The published curves, and VDL VIII's seven simulated quarters (`institutional.ts`).
      nav: 1852,
      // The funds' 44, the two review reports Hélianthe kept (D2 v148 `PAR-62-liste`), the
      // 9 stand-ins for an unpublished DIC (owner, 7 December 2026); the three pieces of each of
      // the 14 approved person files (#920: identity, proof of address, bank details); the signed
      // forms of the 26 orders a person signed (`signed-forms.ts`; the two companies' are not),
      // the 25 portfolio statements of the people who held units at 30 June or 30 September
      // 2026 (`statements.ts`), the 28 « avis d'opéré » of the orders that issued units (#919),
      // the simulated institutional funds' 11 notices of a call or a distribution and 3 reports
      // (`simulated-documents.ts`) with their rules and their one class's key information document
      // each (`simulated-fund-terms.ts`), and the assembly papers: VDL VIII's two convocations, a
      // minutes, a consultation letter and the texts of its three resolutions (`seed/votes.ts`,
      // D1 `AssembleesVotes` and `Consultation`); Scale-up IV's convocation, Climate Transition'
      // convocation and minutes (D3 BO-82).
      document: 206,
      fund_holding: 297,
      staff_role: 6,
      // Hélianthe's two, Lormel's and Brevandel's advisers, the heads of BO-84's two firms and
      // Telvorin's, which has no agreement yet (D3 v187 `BO-51-premiere-convention`).
      firm_membership: 8,
      // Client 1's six subscriptions and two distributions; the firm's other subscribers' 22
      // subscriptions, two transfers in and two distributions (`helianthe-positions.md`); VDL
      // VIII's three paid calls and its distribution received, for each of its two commitments
      // (D1 `Engagements`); the seven transfers in of BO-84's cases (`retro-cases.ts`), and the
      // purchase and the transfer out of the two loose ones' givers (BO-85).
      operation: 53,
      // And the units VDL VIII's calls issued, one position per commitment's holder.
      position: 38,
      // LP 2's two, LP 3's and Groupe Montclar's SC's.
      commitment: 4,
    })
    const vce = await client.query(
      `SELECT f.short_name, s.isin, n.value, n.date::text FROM app.nav n
       JOIN app.share_class s ON s.id = n.share_class_id JOIN app.fund f ON f.id = s.fund_id
       WHERE s.isin = 'FR1V63091634' ORDER BY n.date DESC LIMIT 1`,
    )
    // The last NAV of its published curve (#241), the one Camille's figures are drawn at.
    expect(vce.rows).toEqual([
      { short_name: 'VCE 3', isin: 'FR1V63091634', value: '158.510000', date: '2026-11-13' },
    ])
    const managed = await client.query(
      `SELECT f.code FROM app.fund f LEFT JOIN app.relationship r
         ON r.to_fund_id = f.id AND r.type = 'manages'
       LEFT JOIN app.organisation o ON o.id = r.from_organisation_id AND o.kind = 'management_company'
       GROUP BY f.code HAVING count(o.id) <> 1`,
    )
    // Each fund has one management company, through `manages`.
    expect(managed.rows).toEqual([])
    const roles = await client.query(
      `SELECT role::text, count(*)::int AS n FROM app.staff_role GROUP BY 1 ORDER BY 1`,
    )
    expect(roles.rows).toEqual([
      { role: 'admin', n: 1 },
      { role: 'compliance', n: 2 },
      { role: 'middle_office', n: 2 },
      { role: 'sales', n: 1 },
    ])
  })

  it('gives client 1 the six funds of the canvases, each closed-ended one at its nominal', async () => {
    const holdings = await client.query(
      `SELECT f.short_name, f.fund_type::text AS type, p.units_scaled, p.cost, s.nominal
       FROM app.position p
       JOIN app.share_class s ON s.id = p.share_class_id JOIN app.fund f ON f.id = s.fund_id
       JOIN app.holder h ON h.id = p.holder_id JOIN app.person pe ON pe.id = h.person_id
       WHERE pe.first_names = 'Camille' AND pe.last_name = 'Vasseur' ORDER BY 1`,
    )
    // Pass D2, PAR-25: the units of each fund, and VCE 3's 331 units at 151,12 € (D2 v126).
    expect(holdings.rows.map((r) => [r.short_name, Number(r.units_scaled) / 1000])).toEqual([
      ['CI 2018', 37],
      ['CIP 10', 31],
      ['QFC', 353],
      ['QP 2020', 279],
      ['VCE 3', 331],
      ['VFO 3', 319],
    ])
    for (const r of holdings.rows) {
      const cost =
        r.type === 'evergreen' ? 5_002_072 : (Number(r.units_scaled) / 1000) * Number(r.nominal)
      expect(Number(r.cost), r.short_name).toBe(cost)
    }
    // Each subscription falls within its fund's published period, at its published price.
    const lines = await client.query(
      `SELECT f.short_name, o.type::text, o.amount, o.nav_value, o.value_date::text AS day,
              f.dealing_calendar ->> 'subscriptionStart' AS start,
              f.dealing_calendar ->> 'subscriptionEnd' AS end
       FROM app.operation o
       JOIN app.share_class s ON s.id = o.share_class_id JOIN app.fund f ON f.id = s.fund_id
       JOIN app.holder h ON h.id = o.holder_id JOIN app.person pe ON pe.id = h.person_id
       WHERE pe.last_name = 'Vasseur' ORDER BY 1, 2`,
    )
    for (const r of lines.rows.filter((l) => l.type === 'subscription')) {
      expect(r.day >= r.start && (r.end === null || r.day <= r.end), r.short_name).toBe(true)
      expect(r.nav_value, r.short_name).toEqual(
        r.short_name === 'VCE 3' ? '151.120000' : expect.any(String),
      )
    }
    // The distributions the reports of 30/06/2026 publish: 150 € and 75 € per unit.
    expect(
      lines.rows
        .filter((l) => l.type === 'distribution')
        .map((l) => [l.short_name, Number(l.amount), l.day]),
    ).toEqual([
      ['CI 2018', 555_000, '2026-06-30'],
      ['CIP 10', 232_500, '2026-06-30'],
    ])
    const file = await client.query(
      `SELECT i.status::text, i.vigilance_level::text, i.is_current, i.next_review_at::text AS next
       FROM app.investor_file i
       JOIN app.holder h ON h.id = i.holder_id JOIN app.person pe ON pe.id = h.person_id
       WHERE pe.last_name = 'Vasseur'`,
    )
    expect(file.rows).toEqual([
      { status: 'approved', vigilance_level: 'standard', is_current: 'yes', next: '2027-03-12' },
    ])
  })

  it('names the firms and their advisers as the canvases do', async () => {
    const advisers = await client.query(
      `SELECT o.legal_name, u.display_name, m.role::text FROM app.firm_membership m
       JOIN app.organisation o ON o.id = m.adviser_firm_id JOIN app.user u ON u.id = m.user_id
       ORDER BY 1, 2`,
    )
    expect(advisers.rows).toEqual([
      // D3 v102's third firm (#253), the other one whose agreement opens VYO.
      { legal_name: 'Brevandel Patrimoine', display_name: 'Solène Castaing', role: 'adviser' },
      { legal_name: 'Cabinet Lormel Conseil', display_name: 'Benoît Lormel', role: 'adviser' },
      // S-G's former firm: its head, told of its statement of 2026 Q3 (`retro-cases.ts`).
      { legal_name: 'Cabinet Lormel Conseil', display_name: 'Sabine Lormel', role: 'firm_admin' },
      // The firm without an agreement yet (D3 v187 `BO-51-premiere-convention`), its head.
      {
        legal_name: 'Cabinet Telvorin Conseil',
        display_name: 'Armel Quéré',
        role: 'firm_admin',
      },
      // D3 v145 `BO-84-apercu`'s two firms (`retro-cases.ts`), their heads only.
      {
        legal_name: 'Cabinet Tessier Conseil',
        display_name: 'Gaspard Tessier',
        role: 'firm_admin',
      },
      { legal_name: 'Cabinet Vauclair Finance', display_name: 'Inès Vauclair', role: 'firm_admin' },
      { legal_name: 'Hélianthe Patrimoine', display_name: 'Julien Abadie', role: 'adviser' },
      { legal_name: 'Hélianthe Patrimoine', display_name: 'Nadia Ferrand', role: 'firm_admin' },
    ])
    // Hélianthe's book (D2 v130, `helianthe-positions.md`): Julien Abadie refers client 1 and
    // seven more, Nadia Ferrand five clients and two companies, and one client has none since an
    // adviser left (D2 v145, state 4); the other firms hold no client.
    const holders = await client.query(
      `SELECT o.legal_name, u.display_name, h.type::text, count(*)::int AS n FROM app.holder h
       JOIN app.organisation o ON o.id = h.adviser_firm_id
       LEFT JOIN app.user u ON u.id = h.referent_adviser_id
       GROUP BY 1, 2, 3 ORDER BY 2, 3, 1`,
    )
    expect(holders.rows).toEqual([
      { legal_name: 'Hélianthe Patrimoine', display_name: 'Julien Abadie', type: 'person', n: 8 },
      {
        legal_name: 'Hélianthe Patrimoine',
        display_name: 'Nadia Ferrand',
        type: 'legal_entity',
        n: 2,
      },
      { legal_name: 'Hélianthe Patrimoine', display_name: 'Nadia Ferrand', type: 'person', n: 5 },
      // Its two clients, and Maurice Castel, who gave his units (BO-85).
      { legal_name: 'Cabinet Tessier Conseil', display_name: null, type: 'person', n: 3 },
      // Three clients with an attribution, two without (D3 v145: « 2 détentions n'ont pas de
      // cabinet »).
      { legal_name: 'Cabinet Vauclair Finance', display_name: null, type: 'person', n: 5 },
      { legal_name: 'Hélianthe Patrimoine', display_name: null, type: 'person', n: 1 },
    ])
  })

  it('has every investor already client past the notice « Bienvenue » (INV-04)', async () => {
    const unread = await client.query(
      `SELECT email FROM app.user WHERE audience = 'investor' AND notice_accepted_at IS NULL`,
    )
    expect(unread.rows).toEqual([])
    const read = await client.query(
      `SELECT count(*)::int AS n FROM app.user WHERE audience = 'investor'`,
    )
    expect(read.rows[0].n > 0).toBe(true)
  })

  it('opens the share classes to the firms D3 draws (#253)', async () => {
    const agreements = await client.query(
      `SELECT o.legal_name, f.short_name, string_agg(s.code, ',' ORDER BY s.code) AS codes
       FROM app.distribution_agreement a
       JOIN app.organisation o ON o.id = a.adviser_firm_id
       JOIN app.share_class s ON s.id = a.share_class_id JOIN app.fund f ON f.id = s.fund_id
       WHERE a.ends_on IS NULL OR a.ends_on >= '2026-12-01' GROUP BY 1, 2 ORDER BY 1, 2`,
    )
    // VYO, sold with an adviser only, is opened by two firms, so that sales chooses; Hélianthe
    // opens every retail class of three other funds, and the open funds D2 v137 draws (PAR-40).
    expect(agreements.rows).toEqual([
      { legal_name: 'Brevandel Patrimoine', short_name: 'VYO', codes: 'A1' },
      { legal_name: 'Cabinet Lormel Conseil', short_name: 'VYO', codes: 'A1' },
      // BO-84's two firms, on a closed fund: offered in no introduction.
      { legal_name: 'Cabinet Tessier Conseil', short_name: 'QFC', codes: 'A' },
      { legal_name: 'Cabinet Vauclair Finance', short_name: 'QFC', codes: 'A' },
      { legal_name: 'Hélianthe Patrimoine', short_name: 'Momentum Europe 2026', codes: 'A' },
      { legal_name: 'Hélianthe Patrimoine', short_name: 'QFC', codes: 'A' },
      { legal_name: 'Hélianthe Patrimoine', short_name: 'VCE 3', codes: 'A' },
      { legal_name: 'Hélianthe Patrimoine', short_name: 'VFC 3', codes: 'A' },
      { legal_name: 'Hélianthe Patrimoine', short_name: 'VFO 3', codes: 'A,C,D,D2,E' },
      { legal_name: 'Hélianthe Patrimoine', short_name: 'VYC', codes: 'A1' },
    ])
    const adviserOnly = await client.query(
      `SELECT short_name FROM app.fund WHERE adviser_only ORDER BY 1`,
    )
    expect(adviserOnly.rows).toEqual([{ short_name: 'VYO' }])
    // PAR-60 (D2 v144): Hélianthe's agreement, signed on 15/01/2026, runs to 14/01/2029.
    const helianthe = await client.query(
      `SELECT DISTINCT a.starts_on::text, a.ends_on::text FROM app.distribution_agreement a
       JOIN app.organisation o ON o.id = a.adviser_firm_id WHERE o.legal_name = 'Hélianthe Patrimoine'`,
    )
    expect(helianthe.rows).toEqual([{ starts_on: '2026-01-15', ends_on: '2029-01-14' }])
  })

  it('holds the companies the latest reports name, each with its activity, page and report', async () => {
    const raith = await client.query(
      `SELECT h.weight_bp, h.weight_basis::text, h.sector, h.country, h.activity, h.as_of::text, h.source_page,
              h.is_code_name, d.title, d.category
       FROM app.fund_holding h JOIN app.fund f ON f.id = h.fund_id
       JOIN app.document d ON d.id = h.source_document_id AND d.fund_id = f.id
       WHERE f.short_name = 'VCE 3' AND h.name = 'Vorudrim'`,
    )
    expect(raith.rows).toEqual([
      {
        weight_bp: 240,
        weight_basis: 'nav',
        sector: "Technologies de l'information",
        country: 'Allemagne',
        activity: {
          fr: 'Leader mondial dans le développement et la fabrication de systèmes de nanofabrication',
          en: 'World leader in the development and manufacture of nanofabrication systems',
        },
        as_of: '2026-06-30',
        source_page: 11,
        is_code_name: false,
        title: expect.any(String),
        category: 'periodic_report',
      },
    ])
    // Every line cites a report of its own fund, and holds its activity in both languages.
    const orphans = await client.query(
      `SELECT h.name FROM app.fund_holding h LEFT JOIN app.document d
         ON d.id = h.source_document_id AND d.fund_id = h.fund_id
       WHERE d.id IS NULL OR h.source_page IS NULL OR h.activity IS NULL`,
    )
    expect(orphans.rows).toEqual([])
  })

  it('gives each fund one basis for its weights, as its report prints it', async () => {
    const { rows } = await client.query(
      `SELECT f.short_name, min(h.weight_basis::text) AS basis, count(DISTINCT h.weight_basis)::int AS n
       FROM app.fund_holding h JOIN app.fund f ON f.id = h.fund_id
       WHERE f.short_name IN ('VCE 3', 'QFC', 'CI 2018') GROUP BY 1 ORDER BY 1`,
    )
    expect(rows).toEqual([
      { short_name: 'CI 2018', basis: 'portfolio_value', n: 1 },
      { short_name: 'QFC', basis: 'portfolio_cost', n: 1 },
      { short_name: 'VCE 3', basis: 'nav', n: 1 },
    ])
    // A weight without its basis is refused, and a basis without a weight.
    await expect(
      client.query(
        `INSERT INTO app.fund_holding (fund_id, name, weight_bp, as_of)
         SELECT id, 'Probe', 100, '2026-06-30' FROM app.fund LIMIT 1`,
      ),
    ).rejects.toThrow(/fund_holding_weight_basis/)
    await expect(
      client.query(
        `INSERT INTO app.fund_holding (fund_id, name, amount, weight_basis, as_of)
         SELECT id, 'Probe', 100000, 'nav', '2026-06-30' FROM app.fund LIMIT 1`,
      ),
    ).rejects.toThrow(/fund_holding_weight_basis/)
  })

  it('refuses an activity on a code-named line, without its French, or a person’s English left out', async () => {
    const line = (activity: string | null, isCodeName: boolean, byHand = false) =>
      client.query(
        `INSERT INTO app.fund_holding (fund_id, name, weight_bp, weight_basis, as_of, is_code_name, activity, activity_en_by_hand)
         SELECT id, 'Project Probe', 100, 'nav', '2026-06-30', $2, $1::jsonb, $3 FROM app.fund LIMIT 1`,
        [activity, isCodeName, byHand],
      )
    await expect(line('{"fr":"Logiciel","en":"Software"}', true)).rejects.toThrow(
      /fund_holding_activity/,
    )
    // The English left out is the machine's to translate, never a person's (#533).
    await expect(line('{"fr":"Logiciel"}', false, true)).rejects.toThrow(/fund_holding_activity/)
    await expect(line(null, false, true)).rejects.toThrow(/fund_holding_activity/)
    await expect(line('{"fr":"Logiciel","en":""}', false)).rejects.toThrow(/fund_holding_activity/)
    await expect(line('{"fr":"","en":"Software"}', false)).rejects.toThrow(/fund_holding_activity/)
    await expect(line('{"fr":1,"en":"Software"}', false)).rejects.toThrow(/fund_holding_activity/)
    await expect(line('{"en":"Software"}', false)).rejects.toThrow(/fund_holding_activity/)
    await expect(line('{"fr":"Logiciel","en":1}', false)).rejects.toThrow(/fund_holding_activity/)
    await expect(line('{"fr":" ","en":"Software"}', false)).rejects.toThrow(/fund_holding_activity/)
    await expect(line('{"fr":"Logiciel","en":" "}', false)).rejects.toThrow(/fund_holding_activity/)
    // The probes: a line with both languages goes in, and one whose English the machine has not
    // given yet, so the refusals above are the check's own.
    await client.query('BEGIN')
    await line('{"fr":"Logiciel","en":"Software"}', false, true)
    await line('{"fr":"Logiciel"}', false)
    await client.query('ROLLBACK')
  })

  it('opens reports to the fund holders only, and the rest to the catalogue', async () => {
    const { rows } = await client.query(
      `SELECT category, visibility::text, count(*)::int AS n FROM app.document
        WHERE class = 'generic' GROUP BY 1, 2 ORDER BY 1, 2`,
    )
    // An assembly's papers go to the fund's holders, as its reports do (INV-29).
    const reports = new Set([
      'annual_report',
      'periodic_report',
      'assembly_notice',
      'assembly_minutes',
      'consultation_letter',
      'resolution_text',
    ])
    for (const row of rows) {
      expect(row.visibility, row.category).toBe(
        reports.has(row.category) ? 'fund_holders' : 'catalogue',
      )
    }
    // The probe sees both sides (foundations 10: reports go to holders).
    expect(rows.filter((row) => row.visibility === 'fund_holders').length).toBeGreaterThan(0)
    expect(rows.filter((row) => row.visibility === 'catalogue').length).toBeGreaterThan(0)
  })

  it('gives each open class of the convention its key information document where it is published (#586)', async () => {
    const { rows } = await client.query(
      `SELECT f.short_name AS fund, s.code AS class, d.title, d.source,
              d.published_at::date::text AS edition, d.visibility::text
         FROM app.share_class s
         JOIN app.fund f ON f.id = s.fund_id
         LEFT JOIN app.document d ON d.fund_id = f.id AND d.category = 'kid'
              AND (d.share_class_id = s.id OR d.share_class_id IS NULL)
        WHERE s.isin = ANY($1) OR f.code = ANY($2)
        ORDER BY 1, 2`,
      [
        ['FR1V63091634', 'FR1V52213678', 'FR1V93232109', 'LU1V53302050'],
        ['onevest-capital-europe-3', 'onevest-founders-club-3'],
      ],
    )
    const kid = (fund: string, cls: string) =>
      rows.filter((r) => r.fund === fund && r.class === cls && r.title)
    // VCE 3 A and VFC 3 A: the DIC the fund page publishes, of the class alone, in the catalogue.
    expect(kid('VCE 3', 'A')).toEqual([
      {
        fund: 'VCE 3',
        class: 'A',
        title: 'Document d’informations clés, part A, version 02/2026',
        source: 'Fund page',
        edition: '2026-02-01',
        visibility: 'catalogue',
      },
    ])
    expect(kid('VFC 3', 'A').map((r) => [r.title, r.edition, r.visibility])).toEqual([
      ['Document d’informations clés, part A, version 05/2025', '2025-05-22', 'catalogue'],
    ])
    // The fund's other classes do not get A's: each class has its own DIC, or the stand-in.
    const others = rows.filter((r) => r.title && r.class !== 'A' && r.class !== 'A1')
    expect(others.map((r) => [`${r.fund} ${r.class}`, r.source])).toEqual([
      ['VCE 3 D', 'demo_substitute'],
      ['VCE 3 E', 'demo_substitute'],
      ['VCE 3 L', 'demo_substitute'],
      ['VFC 3 E', 'demo_substitute'],
    ])
    // VCE 3 C: insurers only, owed no DIC: none.
    expect(rows.filter((r) => r.fund === 'VCE 3' && r.class === 'C').map((r) => r.title)).toEqual([
      null,
    ])
    // Momentum Europe 2026 A: no DIC published (The public register, the fund page, 07/12): the stand-in
    // the owner asked for on 7 December 2026, marked as such. VYC A1: the manager's own KID, in
    // English, as a distributor's page publishes it, and no stand-in beside it.
    const unpublished = rows.filter((r) => r.fund !== 'VCE 3' && r.fund !== 'VFC 3')
    expect(unpublished.map((r) => [r.class, r.title, r.source, r.edition])).toEqual([
      ['A', 'Document de démonstration, DIC non publié · part A', 'demo_substitute', '2026-12-07'],
      [
        'A1',
        'Document d’informations clés, part A1, version 09/2025 (en anglais)',
        'Distributor page',
        '2025-09-16',
      ],
    ])
  })

  it("holds the firm's units as D2 draws them, by referent and fund (helianthe-positions.md)", async () => {
    const { rows } = await client.query(
      `SELECT u.display_name AS referent, f.short_name AS fund,
              sum(p.units_scaled / power(10, s.unit_decimals))::numeric(12, 3)::text AS units
         FROM app.position p
         JOIN app.holder h ON h.id = p.holder_id
         JOIN app.user u ON u.id = h.referent_adviser_id
         JOIN app.share_class s ON s.id = p.share_class_id
         JOIN app.fund f ON f.id = s.fund_id
        GROUP BY 1, 2 ORDER BY 1, 2`,
    )
    // « Units per subscriber »: Julien Abadie's column totals are PAR-10's by fund (VCE 3 3 100
    // units, PAR-70), Nadia Ferrand's are her clients' and companies'.
    // Florent Vételay's 126,023 units of 27/11/2026 add to Julien Abadie's VCE 3 (D2 v141).
    expect(rows).toEqual([
      { referent: 'Julien Abadie', fund: 'CI 2018', units: '61.000' },
      { referent: 'Julien Abadie', fund: 'CIP 10', units: '31.000' },
      { referent: 'Julien Abadie', fund: 'QFC', units: '2153.000' },
      { referent: 'Julien Abadie', fund: 'QP 2020', units: '579.000' },
      { referent: 'Julien Abadie', fund: 'VCE 3', units: '3226.023' },
      { referent: 'Julien Abadie', fund: 'VFO 3', units: '2519.000' },
      { referent: 'Nadia Ferrand', fund: 'CIP 10', units: '60.000' },
      { referent: 'Nadia Ferrand', fund: 'QFC', units: '1170.000' },
      { referent: 'Nadia Ferrand', fund: 'VCE 3', units: '1665.000' },
      { referent: 'Nadia Ferrand', fund: 'VFO 3', units: '967.000' },
    ])
    // Each subscriber's value, of the units come in by 13/11/2026, at the NAVs of that day, is the
    // canvas's « Value » (in cents): D2 values its table there.
    const { rows: values } = await client.query(
      `WITH last AS (
         SELECT DISTINCT ON (share_class_id) share_class_id, value FROM app.nav
          WHERE date <= '2026-11-13' ORDER BY share_class_id, date DESC)
       SELECT coalesce(pe.first_names || ' ' || pe.last_name, o.legal_name) AS name,
              round(sum(p.units_scaled / power(10, s.unit_decimals) * l.value) * 100)::bigint AS cents
         FROM app.operation p
         JOIN app.holder h ON h.id = p.holder_id
         LEFT JOIN app.person pe ON pe.id = h.person_id
         LEFT JOIN app.organisation o ON o.id = h.organisation_id
         JOIN app.organisation fo ON fo.id = h.adviser_firm_id
         JOIN app.share_class s ON s.id = p.share_class_id
         JOIN last l ON l.share_class_id = p.share_class_id
        WHERE p.type IN ('subscription', 'transfer') AND p.value_date <= '2026-11-13'
          AND fo.legal_name = 'Hélianthe Patrimoine'
        GROUP BY 1 ORDER BY 1`,
    )
    expect(Object.fromEntries(values.map((v) => [v.name, Number(v.cents)]))).toEqual({
      'Albane Ravier': 14_335_500,
      'Alcyon Invest': 12_396_940,
      'Antoine Mercadier': 3_170_200,
      'Bertille Jaouen': 2_853_180,
      'Camille Vasseur': 18_430_026,
      'Capucine Lestrade': 2_060_630,
      'Corentin Mercadier': 2_564_000,
      'Florent Vételay': 36_663_700,
      'Léonie Barthès': 23_525_716,
      'Margaux Delorme': 7_434_119,
      'Maëlle Quintrel': 3_962_750,
      'Olivier Santerre': 14_813_520,
      'Rémi Castagnet': 2_219_140,
      'Santerre Participations': 15_296_215,
      'Thibault Lescure': 6_678_300,
    })
  })

  it('buys VCE 3 at the NAVs the register publishes, the four positions of 16/10/2026 that day', async () => {
    const { rows } = await client.query(
      `SELECT o.value_date::text AS day, o.nav_value AS nav, count(*)::int AS n
         FROM app.operation o
         JOIN app.share_class s ON s.id = o.share_class_id
        WHERE s.isin = 'FR1V63091634' AND o.type = 'subscription'
        GROUP BY 1, 2 ORDER BY 1`,
    )
    // Client 1 and the six held the whole of 2026 on 14/11/2025 (Antoine Mercadier's came in on
    // 16/08/2026, below); Maëlle Quintrel, Capucine Lestrade, Bertille Jaouen and Rémi Castagnet
    // on 16/10/2026; Florent Vételay's 20 000 € at the cut-off of 20/11/2026, the latest NAV.
    expect(rows).toEqual([
      { day: '2025-11-14', nav: '151.120000', n: 7 },
      { day: '2026-10-16', nav: '158.140000', n: 4 },
      { day: '2026-11-20', nav: '158.700000', n: 1 },
    ])
    const { rows: vetelay } = await client.query(
      `SELECT o.units_scaled::int AS units, o.amount::int AS amount, s.entry_fee_bp AS fee,
              s.status, (s.status_changed_at AT TIME ZONE 'Europe/Paris')::date::text AS issued
         FROM app.operation o JOIN app.subscription s ON s.id = o.subscription_id
        WHERE o.value_date = '2026-11-20'`,
    )
    // PAR-52's entry fees of 2026: each order's amount at 3 %, 3 920,95 € in all (D2 v141).
    const { rows: fees } = await client.query(
      `SELECT coalesce(pe.first_names || ' ' || pe.last_name, '') AS name, s.amount::int AS amount,
              s.entry_fee_bp AS bp, round(s.amount * s.entry_fee_bp / 10000.0)::int AS fee
         FROM app.subscription s JOIN app.holder h ON h.id = s.holder_id
         JOIN app.person pe ON pe.id = h.person_id
        WHERE s.status = 'units_issued' AND s.status_changed_at >= '2026-01-01'
        ORDER BY s.status_changed_at, 1`,
    )
    expect(fees).toEqual([
      { name: 'Bertille Jaouen', amount: 2_846_520, bp: 300, fee: 85_396 },
      { name: 'Capucine Lestrade', amount: 2_055_820, bp: 300, fee: 61_675 },
      { name: 'Maëlle Quintrel', amount: 3_953_500, bp: 300, fee: 118_605 },
      { name: 'Rémi Castagnet', amount: 2_213_960, bp: 300, fee: 66_419 },
      { name: 'Florent Vételay', amount: 2_000_000, bp: 300, fee: 60_000 },
    ])
    expect(fees.reduce((n, f) => n + f.fee, 0)).toBe(392_095)
    // 2 000 000 cents at 158,70 €: 126,023 units, rounded down as centralisation's `unitsFor`.
    expect(vetelay).toEqual([
      { units: 126_023, amount: 2_000_000, fee: 300, status: 'units_issued', issued: '2026-11-27' },
    ])
    // The Mercadier household's units came in from their former firm on 16/08/2026: a transfer,
    // no order of Hélianthe (coordinator, 30/11).
    const { rows: moved } = await client.query(
      `SELECT pe.last_name || ' ' || pe.first_names AS name, o.value_date::text AS day,
              o.subscription_id IS NULL AS no_order,
              (SELECT count(*)::int FROM app.subscription s WHERE s.holder_id = o.holder_id) AS orders
         FROM app.operation o JOIN app.holder h ON h.id = o.holder_id
         JOIN app.person pe ON pe.id = h.person_id
         JOIN app.organisation fo ON fo.id = h.adviser_firm_id
        WHERE o.type = 'transfer' AND fo.legal_name = 'Hélianthe Patrimoine' ORDER BY 1`,
    )
    expect(moved).toEqual([
      { name: 'Mercadier Antoine', day: '2026-08-16', no_order: true, orders: 0 },
      { name: 'Mercadier Corentin', day: '2026-08-16', no_order: true, orders: 0 },
    ])
    // BO-84's cases (`retro-cases.ts`): seven clients of two other firms, their QFC units come in
    // on 06/07/2026, five with an attribution to their firm and two with none.
    const { rows: cases } = await client.query(
      `SELECT fo.legal_name AS firm, o.value_date::text AS day, count(*)::int AS n,
              count(a.id)::int AS attributed
         FROM app.operation o JOIN app.holder h ON h.id = o.holder_id
         JOIN app.organisation fo ON fo.id = h.adviser_firm_id
         LEFT JOIN app.distribution_attribution a
           ON a.holder_id = o.holder_id AND a.share_class_id = o.share_class_id
        WHERE o.type = 'transfer' AND o.units_scaled > 0 AND fo.legal_name <> 'Hélianthe Patrimoine'
        GROUP BY 1, 2 ORDER BY 1`,
    )
    expect(cases).toEqual([
      { firm: 'Cabinet Tessier Conseil', day: '2026-07-06', n: 2, attributed: 2 },
      { firm: 'Cabinet Vauclair Finance', day: '2026-07-06', n: 5, attributed: 3 },
    ])
    // The two with none name who gave them, and each giver's line names them back (BO-85). A
    // giver's line carries no attribution: no firm is paid on units that left.
    const { rows: giverRows } = await client.query(
      `SELECT count(*)::int AS n FROM app.distribution_attribution a
         JOIN app.operation o ON o.holder_id = a.holder_id AND o.type = 'transfer'
        WHERE o.units_scaled < 0`,
    )
    expect(giverRows).toEqual([{ n: 0 }])
    const { rows: given } = await client.query(
      `SELECT concat(p.first_names, ' ', p.last_name) AS name, o.transfer_kind::text AS kind,
              o.units_scaled::bigint + g.units_scaled::bigint AS balance,
              g.counterparty_holder_id = o.holder_id AS back
         FROM app.operation o JOIN app.holder h ON h.id = o.counterparty_holder_id
         JOIN app.person p ON p.id = h.person_id
         JOIN app.operation g ON g.holder_id = o.counterparty_holder_id AND g.type = 'transfer'
        WHERE o.type = 'transfer' AND o.units_scaled > 0 ORDER BY 1`,
    )
    expect(given).toEqual([
      { name: 'Lucienne Delcourt', kind: 'sale', balance: '0', back: true },
      { name: 'Maurice Castel', kind: 'donation', balance: '0', back: true },
    ])
  })

  it("derives the positions from the ledger: units and cost are their lines' sums", async () => {
    const { rows } = await client.query(
      `SELECT p.id, p.share_class_id, p.units_scaled::bigint AS units, p.cost::bigint AS cost,
              sum(o.units_scaled)::bigint AS ledger_units, sum(o.amount)::bigint AS ledger_amount
         FROM app.position p
         JOIN app.operation o ON o.holder_id = p.holder_id AND o.share_class_id = p.share_class_id
          AND o.type IN ('subscription', 'transfer', 'capital_call')
        GROUP BY 1, 2, 3, 4`,
    )
    // The orders' and transfers' 36, and the two VDL VIII's paid calls issued (foundations 4.4).
    expect(rows.length).toBe(38)
    for (const row of rows) {
      expect(row.ledger_units, row.share_class_id).toBe(row.units)
      expect(row.ledger_amount, row.share_class_id).toBe(row.cost)
    }
    // A paid call issues units at the NAV in force on its day, rounded down as an order's (6.1).
    const calls = await client.query(
      `SELECT o.units_scaled::bigint AS units, o.amount::bigint AS amount, o.nav_value::text AS nav,
              c.unit_decimals AS d,
              (SELECT n.value::text FROM app.nav n WHERE n.share_class_id = o.share_class_id
                  AND n.date <= o.value_date ORDER BY n.date DESC LIMIT 1) AS in_force
         FROM app.operation o JOIN app.share_class c ON c.id = o.share_class_id
        WHERE o.type = 'capital_call'`,
    )
    expect(calls.rows.length).toBe(6)
    for (const r of calls.rows) {
      expect(r.nav).toBe(r.in_force)
      const micro = BigInt(r.nav.replace('.', ''))
      expect(BigInt(r.units)).toBe(
        (BigInt(r.amount) * 10n ** BigInt(r.d) * 1_000_000n) / (micro * 100n),
      )
    }
  })

  it('writes only aliases of the demo mailbox and only the fictitious IBAN', async () => {
    // The files' contact blocks too: a company has no person row, its address is there alone.
    const emails = await client.query(
      `SELECT email FROM app.user UNION ALL SELECT email FROM app.person WHERE email IS NOT NULL
       UNION ALL SELECT data->>'email' FROM app.file_block WHERE kind = 'contact'`,
    )
    expect(emails.rows.length).toBeGreaterThan(0)
    for (const { email } of emails.rows) {
      expect(/^demo\.mailbox\+[a-z0-9-]+@example\.test$/.test(email), email).toBe(true)
    }
    // A firm's « E-mail du cabinet » (BO-51) is never sent to: a reserved domain (RFC 2606).
    const firmEmails = await client.query(
      'SELECT contact_email FROM app.organisation WHERE contact_email IS NOT NULL',
    )
    expect(firmEmails.rows.length).toBeGreaterThan(0)
    for (const { contact_email } of firmEmails.rows)
      expect(/^[a-z0-9.-]+@[a-z0-9-]+\.example$/.test(contact_email), contact_email).toBe(true)
    const ibans = await client.query(
      `SELECT DISTINCT data->>'iban' AS iban FROM app.file_block WHERE kind = 'bank_details'`,
    )
    expect(ibans.rows).toEqual([{ iban: FICTITIOUS_IBAN }])
    // Visibly fictitious, whatever the constant says: check digits 00, which no IBAN can have,
    // and the ISO 13616 checksum fails.
    // The accounts the firms are paid on (lot 8, #148) are as fictitious.
    const firms = await client.query(
      `SELECT billing_iban AS iban FROM app.organisation WHERE billing_iban IS NOT NULL`,
    )
    expect(firms.rows.length).toBeGreaterThan(0)
    // And every account a seeded payment names: the order's dedicated one, the payer's (#919).
    const paid = await client.query(
      `SELECT dedicated_iban AS iban FROM app.payment WHERE dedicated_iban IS NOT NULL
       UNION SELECT payer_iban FROM app.payment WHERE payer_iban IS NOT NULL`,
    )
    expect(paid.rows.length > 28).toBe(true)
    for (const row of [...ibans.rows, ...firms.rows, ...paid.rows]) {
      const iban = String(row.iban).replaceAll(' ', '')
      expect(/^[A-Z]{2}00/.test(iban), iban).toBe(true)
      const digits = `${iban.slice(4)}${iban.slice(0, 4)}`.replace(/[A-Z]/g, (c) =>
        String(c.charCodeAt(0) - 55),
      )
      expect(BigInt(digits) % 97n === 1n, iban).toBe(false)
    }
  })

  it('opens exactly the catalogue of foundations 14 to subscription, and the institutional funds', async () => {
    const open = await client.query(
      `SELECT code FROM app.fund WHERE open_for_subscription ORDER BY code`,
    )
    expect(open.rows.map((r) => r.code)).toEqual([
      'onevest-capital-europe-3',
      'onevest-climate-transition-fund',
      'onevest-direct-lending-viii',
      'onevest-founders-club-3',
      'onevest-momentum-europe-2026',
      'onevest-scale-up-fund-iv',
      'vyc-onevest-yield-credit',
      'vyo-onevest-yield-opportunities',
    ])
    const lpOnly = await client.query(
      `SELECT DISTINCT f.simulated FROM app.share_class s JOIN app.fund f ON f.id = s.fund_id
        WHERE s.subscriber_kinds = '{legal_person}'`,
    )
    // A class only a legal person subscribes exists only on the simulated LP funds.
    expect(lpOnly.rows).toEqual([{ simulated: true }])
    // #615: VCE 3's classes as its rules (art. 6.3) define them, not as the listing reads; E and
    // L as their KIDs of 1 February 2026, later and wider, say (#617).
    const vce3 = await client.query(
      `SELECT s.code, s.subscriber_kinds AS kinds, s.professional_only AS pro,
              s.holding_routes AS routes, s.retrocession_kind AS retro,
              s.minimum_amount::int AS min, s.minimum_basis AS basis,
              s.eligibility_source AS source
         FROM app.share_class s JOIN app.fund f ON f.id = s.fund_id
        WHERE f.code = 'onevest-capital-europe-3' ORDER BY s.code`,
    )
    const source = '6.2 à 6.4, règlement du 01/01/2026'
    const any = ['natural_person', 'legal_person', 'insurer', 'financial_institution']
    expect(vce3.rows).toEqual([
      {
        code: 'A',
        kinds: any,
        pro: false,
        routes: ['pure_registered', 'securities_account', 'pea_pme'],
        retro: 'standard',
        min: 2_000_000,
        basis: 'initial',
        source,
      },
      {
        code: 'C',
        kinds: ['insurer'],
        pro: true,
        routes: ['unit_linked'],
        retro: 'standard',
        min: 10_000_000,
        basis: 'initial',
        source: '6.3, règlement du 01/01/2026',
      },
      {
        code: 'D',
        kinds: ['financial_institution', 'natural_person', 'legal_person'],
        pro: false,
        routes: ['pure_registered', 'securities_account', 'pea_pme'],
        retro: 'none',
        min: 25_000_000,
        basis: 'initial',
        source,
      },
      {
        code: 'E',
        kinds: ['financial_institution', 'natural_person', 'legal_person'],
        pro: false,
        routes: [],
        retro: 'none',
        min: 2_000_000,
        basis: 'initial',
        source: 'DIC de la part E de VCE 3 du 01/02/2026, section 5',
      },
      {
        code: 'L',
        kinds: any,
        pro: false,
        routes: [],
        retro: null,
        min: 2_000_000,
        basis: 'initial',
        source: 'DIC de la part L de VCE 3 du 01/02/2026, section 5',
      },
    ])
    // #619: VFC 3's (art. 6.3) and VFO 3's (art. 6.2, 6.3) classes from their rules. VFO 3 counts
    // a holder's subscriptions together; its D is an insurer's, unit-linked; D2 is the
    // policyholder's, issued on a « remise en parts », never subscribed.
    const read = await client.query(
      `SELECT f.short_name AS fund, s.code, s.subscriber_kinds AS kinds, s.professional_only AS pro,
              s.holding_routes AS routes, s.in_kind_only AS "inKind", s.retrocession_kind AS retro,
              s.minimum_amount::int AS min, s.minimum_basis AS basis, s.eligibility_source AS source
         FROM app.share_class s JOIN app.fund f ON f.id = s.fund_id
        WHERE f.code IN ('onevest-founders-club-3', 'onevest-flexible-opportunities-3')
        ORDER BY f.short_name, s.code`,
    )
    const persons = ['natural_person', 'legal_person']
    const everyone = [...persons, 'insurer', 'financial_institution']
    const forms = ['pure_registered', 'securities_account']
    const vfo3 = '6.1 à 6.3, règlement agréé le 19/07/2022'
    const row = (
      fund: string,
      code: string,
      kinds: string[],
      pro: boolean,
      routes: string[],
      retro: string | null,
      min: number | null,
      basis: string | null,
      source: string,
      inKind = false,
    ) => ({ fund, code, kinds, pro, routes, inKind, retro, min, basis, source })
    expect(read.rows).toEqual([
      row(
        'VFC 3',
        'A',
        everyone,
        false,
        forms,
        'standard',
        1_000_000,
        'initial',
        '6.2, 6.3 et 23.4, règlement agréé ELTIF le 10/04/2025',
      ),
      row(
        'VFC 3',
        'E',
        everyone,
        false,
        forms,
        'none',
        50_000_000,
        'initial',
        '6.2, 6.3 et 23.4, règlement agréé ELTIF le 10/04/2025',
      ),
      row('VFO 3', 'A', persons, false, [...forms, 'pea_pme'], null, 1_000_000, 'cumulated', vfo3),
      row('VFO 3', 'C', persons, false, [...forms, 'pea_pme'], null, 25_000_000, 'cumulated', vfo3),
      row('VFO 3', 'D', ['insurer'], true, ['unit_linked'], null, 25_000_000, 'initial', vfo3),
      row(
        'VFO 3',
        'D2',
        persons,
        false,
        forms,
        null,
        null,
        null,
        '6.2, règlement agréé le 19/07/2022',
        true,
      ),
      row(
        'VFO 3',
        'E',
        persons,
        false,
        [...forms, 'pea_pme'],
        'none',
        25_000_000,
        'cumulated',
        vfo3,
      ),
    ])
    // #654: VFO 3 A's 249 999 € on the total subscribed (art. 6.2, 6.3); VFC 3 E open to an AIF
    // with neither its minimum nor its distributors' condition (art. 6.3). No other class.
    const terms = await client.query(
      `SELECT f.short_name AS fund, s.code, s.maximum_amount::int AS max,
              s.conditions_waived_for AS waived, s.no_distribution_fee AS "noFee"
         FROM app.share_class s JOIN app.fund f ON f.id = s.fund_id
        WHERE s.maximum_amount IS NOT NULL OR cardinality(s.conditions_waived_for) > 0
           OR s.no_distribution_fee ORDER BY f.short_name, s.code`,
    )
    expect(terms.rows).toEqual([
      { fund: 'VFC 3', code: 'E', max: null, waived: ['aif'], noFee: true },
      { fund: 'VFO 3', code: 'A', max: 24_999_900, waived: [], noFee: false },
    ])
    // #616: the rules' words under BO-61's fields (D3 v163), on the classes the rules were read for.
    const notes = await client.query(
      `SELECT s.code, s.eligibility_notes AS notes
         FROM app.share_class s JOIN app.fund f ON f.id = s.fund_id
        WHERE s.eligibility_notes IS NOT NULL ORDER BY f.code, s.code`,
    )
    const all = ['holdingRoutes', 'minimum', 'minimumBasis', 'subscriberKinds']
    expect(notes.rows.map((r) => [r.code, Object.keys(r.notes).sort()])).toEqual([
      // VCE 3
      ['A', ['holdingRoutes', 'minimum', 'subscriberKinds']],
      ['C', ['holdingRoutes', 'minimum', 'professionalOnly', 'subscriberKinds']],
      ['D', ['holdingRoutes', 'minimum', 'retrocessionKind', 'subscriberKinds']],
      // VFO 3 (#619), A's ceiling (#654)
      ['A', [...all, 'maximum'].sort()],
      ['C', all],
      ['D', ['holdingRoutes', 'minimum', 'professionalOnly', 'subscriberKinds']],
      ['D2', ['holdingRoutes', 'subscriberKinds']],
      ['E', ['holdingRoutes', 'minimum', 'minimumBasis', 'retrocessionKind', 'subscriberKinds']],
      // VFC 3 (#619)
      ['A', ['holdingRoutes', 'minimum', 'retrocessionKind', 'subscriberKinds']],
      [
        'E',
        [
          'conditionsWaivedFor',
          'holdingRoutes',
          'minimum',
          'noDistributionFee',
          'retrocessionKind',
          'subscriberKinds',
        ],
      ],
    ])
    for (const r of notes.rows)
      for (const said of Object.values(r.notes as Record<string, string>))
        expect(/, article \d/.test(said), said).toBe(true)
    // A fund's access, from its legal form; null where the documents read do not settle it.
    const access = await client.query(
      `SELECT code, investor_access AS access FROM app.fund
        WHERE code IN ('onevest-capital-europe-3', 'onevest-scale-up-fund-iv',
          'onevest-direct-lending-viii', 'vyo-onevest-yield-opportunities',
          'onevest-european-property-ii-eltif-private-fund') ORDER BY code`,
    )
    expect(access.rows).toEqual([
      { code: 'onevest-capital-europe-3', access: 'retail' },
      { code: 'onevest-direct-lending-viii', access: 'well_informed_raif' },
      { code: 'onevest-european-property-ii-eltif-private-fund', access: 'eltif_retail' },
      { code: 'onevest-scale-up-fund-iv', access: 'professional_fps' },
      { code: 'vyo-onevest-yield-opportunities', access: null },
    ])
  })

  it('holds events in each state D3 draws, each with the mark and fitting its fund (BO-82, 14)', async () => {
    const events = (
      await client.query(
        `SELECT e.kind::text, e.status::text, e.example, e.due_date::text AS due, f.code,
                f.status::text AS fund_status,
                EXISTS (SELECT 1 FROM app.commitment c WHERE c.fund_id = f.id) AS institutional
           FROM app.fund_event e JOIN app.fund f ON f.id = e.fund_id ORDER BY e.due_date, f.code`,
      )
    ).rows
    // D3's nine, and VDL VIII's history D1 draws (`Engagements`, `AssembleesVotes`): two tranches
    // paid before D3's, a distribution received, one announced, an assembly held and one to come.
    expect(events.length).toBe(15)
    expect(new Set(events.map((e) => e.status))).toEqual(
      new Set(['announced', 'confirmed', 'paid', 'held', 'cancelled']),
    )
    // Invented on published funds: every one is an example (rule 9).
    expect(events.every((e) => e.example === true)).toBe(true)
    // No call and no assembly on a retail fund; a distribution on a fund in pre-liquidation, or
    // on Direct Lending VIII, a debt fund, which distributes its income (D1 `Engagements`).
    for (const e of events) {
      if (e.kind === 'distribution')
        expect(
          ['pre_liquidation', 'liquidation'].includes(e.fund_status) ||
            e.code === 'onevest-direct-lending-viii',
          e.code,
        ).toBe(true)
      else expect(e.institutional, e.code).toBe(true)
    }
    expect(new Set(events.map((e) => e.kind))).toEqual(
      new Set(['capital_call', 'distribution', 'assembly']),
    )
    // A confirmed event has its entitlements, each with its payment, as `confirmEvent` makes them.
    const entitled = (
      await client.query(
        `SELECT e.kind::text, count(n.id)::int AS n, count(p.id)::int AS paid,
                bool_and(p.expected_amount = n.amount) AS same,
                bool_and(p.direction::text = CASE e.kind WHEN 'capital_call' THEN 'incoming' ELSE 'outgoing' END) AS way
           FROM app.fund_event e JOIN app.event_entitlement n ON n.fund_event_id = e.id
           LEFT JOIN app.payment p ON p.entitlement_id = n.id
          WHERE e.status = 'confirmed' GROUP BY e.id, e.kind ORDER BY 1`,
      )
    ).rows
    expect(entitled.map((r) => r.kind)).toEqual(['capital_call', 'capital_call', 'distribution'])
    expect(entitled.every((r) => r.n > 0 && r.n === r.paid && r.same && r.way)).toBe(true)
    // A call paid: each transfer received and matched, its operation written, within what its
    // commitment has called.
    const settled = (
      await client.query(
        `SELECT p.status::text AS status, p.received_amount = n.amount AS received,
                o.type::text AS op, o.amount = n.amount AS same,
                n.amount <= c.called_amount AS within
           FROM app.fund_event e JOIN app.event_entitlement n ON n.fund_event_id = e.id
           JOIN app.payment p ON p.entitlement_id = n.id
           JOIN app.commitment c ON c.id = n.commitment_id
           LEFT JOIN app.operation o ON o.id = n.operation_id
          WHERE e.status = 'paid'`,
      )
    ).rows
    expect(settled.length > 0).toBe(true)
    for (const r of settled)
      expect(r).toEqual({
        status: 'matched',
        received: true,
        op: 'capital_call',
        same: true,
        within: true,
      })
    // CIP 10's 50 € per unit: client 1 receives her units × 50 €.
    const [cip] = (
      await client.query(
        `SELECT n.amount::bigint AS amount, n.units_scaled::bigint AS units
           FROM app.event_entitlement n JOIN app.holder h ON h.id = n.holder_id
           JOIN app.fund_event e ON e.id = n.fund_event_id JOIN app.fund f ON f.id = e.fund_id
          WHERE f.code = 'cap-innovation-patrimoine-n-10' AND h.id = $1`,
        [CLIENT_1],
      )
    ).rows
    expect(Number(cip.amount)).toBe((Number(cip.units) / 1000) * 5_000)
    // Split by origin, every unit held counted once; a call's, one per commitment, with the
    // IBAN of its transfer, visibly fictitious.
    const lines = (
      await client.query(
        `SELECT e.kind::text, n.origin, n.commitment_id IS NOT NULL AS committed,
                p.dedicated_iban AS iban, n.units_scaled::bigint AS units,
                (SELECT q.units_scaled FROM app.position q WHERE q.holder_id = n.holder_id
                    AND q.share_class_id = n.share_class_id)::bigint AS held
           FROM app.event_entitlement n JOIN app.fund_event e ON e.id = n.fund_event_id
           JOIN app.payment p ON p.entitlement_id = n.id`,
      )
    ).rows
    for (const l of lines) {
      if (l.kind === 'capital_call')
        expect([l.origin, l.committed, String(l.iban).startsWith('FR00 0000 0000')]).toEqual([
          null,
          true,
          true,
        ])
      else
        expect([l.origin, l.committed, l.iban, Number(l.units)]).toEqual([
          'advised',
          false,
          null,
          Number(l.held),
        ])
    }
    // Dated from the day the seed ran (foundations 14 [D]), as D3 dates them from its canvas's
    // day: CIP 10's in 22 days, the call on Scale-up IV late by seven.
    const today = parisDay(new Date())
    const due = Object.fromEntries(
      (
        await client.query(
          `SELECT f.code || ':' || e.kind::text AS key, e.due_date::text AS due
             FROM app.fund_event e JOIN app.fund f ON f.id = e.fund_id WHERE e.status <> 'paid'`,
        )
      ).rows.map((r) => [r.key, r.due]),
    )
    expect([
      due['cap-innovation-patrimoine-n-10:distribution'],
      due['onevest-scale-up-fund-iv:capital_call'],
    ]).toEqual([dayPlus(today, 22), dayPlus(today, -7)])
  })

  it('holds the house parameters BO-94 shows, each a value its check accepts (#574)', async () => {
    const rows = (await client.query('SELECT key, value FROM app.parameter')).rows as {
      key: string
      value: unknown
    }[]
    const keys = rows.map((r) => r.key)
    for (const key of [
      'compliance.risk_grid',
      'compliance.review_period_years',
      'compliance.rescreen_days',
      'compliance.countries_at_risk',
      'compliance.sectors',
      'compliance.refusal_texts',
      'compliance.shareable_reasons',
      'file.proof_max_months',
      'file.piece_validity',
      'remuneration.spot_check',
    ])
      expect(keys.includes(key), key).toBe(true)
    const refused = rows.filter((r) => {
      const check = parameterCheck(r.key)
      return check !== undefined && check(r.value) !== null
    })
    expect(refused.map((r) => r.key)).toEqual([])
  })

  it('changes nothing on a second run, and keeps what the demo changed', async () => {
    const before = await counts()
    await client.query(
      `UPDATE app.investor_file SET status = 'update_due' WHERE vigilance_level = 'standard'`,
    )
    // A seeded order's notice pinned again (#919): its row follows the pin, by its seed id.
    const pin = Object.entries(loadSeedNotices().notices)[0]
    const noticeId = seedNoticeId(pin?.[0] as string)
    await client.query(
      `UPDATE app.document SET sha256 = repeat('0', 64), storage_key = 'seed/notices/stale.pdf' WHERE id = $1`,
      [noticeId],
    )
    expect(await seed(conn.db, env)).toBe(0)
    expect(await counts()).toEqual(before)
    const refreshed = await client.query(
      'SELECT sha256, storage_key AS key, size_bytes::int AS size FROM app.document WHERE id = $1',
      [noticeId],
    )
    expect(refreshed.rows).toEqual([
      {
        sha256: pin?.[1].sha256,
        key: seedNoticeKey(pin?.[0] as string, pin?.[1].sha256 as string),
        size: pin?.[1].sizeBytes,
      },
    ])
    const statuses = await client.query(
      `SELECT DISTINCT status::text FROM app.investor_file WHERE vigilance_level = 'standard'`,
    )
    expect(statuses.rows).toEqual([{ status: 'update_due' }])
  })
})

describe('reset', () => {
  it('leaves no setting on its connection: under a transaction pooler the next client gets it', async () => {
    const one = connect(database.url, { max: 1 })
    try {
      await reset(one.db, env)
      const after = await one.pool.query(`SELECT current_setting('app.reset', true) AS flag`)
      expect(after.rows[0]?.flag === 'on').toBe(false)
    } finally {
      await one.pool.end()
    }
  })

  it('restores the seed: changed rows back, added rows and history gone', async () => {
    const seeded = await counts()
    await client.query(
      `INSERT INTO app.timeline_event (subject_type, subject_id, source, action)
       VALUES ('subscription', gen_random_uuid(), 'system', 'probe')`,
    )
    await client.query(
      `INSERT INTO app.organisation (kind, legal_name) VALUES ('client_group', 'x')`,
    )
    const closed = await head(conn.db)
    expect(closed.entries).toBeGreaterThan(0)
    const archived = (await verifyArchive(conn.db)).chains.length
    await reset(conn.db, env)
    expect(await counts()).toEqual(seeded)
    // History gone from the timeline, not lost: the closed chain is archived whole (owner,
    // 29 November 2026), and one line opens the new chain and names the one closed; then the
    // seed's own line (D2 v145, state 4).
    const opened = await client.query(
      `SELECT seq, prev_hash, action, before FROM app.timeline_event ORDER BY seq`,
    )
    expect(opened.rows).toEqual([
      {
        seq: '1',
        prev_hash: '0'.repeat(64),
        action: 'register.opened',
        before: {
          chain: archived + 1,
          entries: closed.entries,
          last_seq: closed.lastSeq,
          last_hash: closed.lastHash,
        },
      },
      {
        seq: '2',
        prev_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
        action: 'holder.referent_changed',
        before: null,
      },
      // Santerre Participations' review, overdue, reminded three times, then restricted (D2 v148).
      ...[
        'file.update_due',
        'file.reminded',
        'file.reminded',
        'file.reminded',
        'file.restricted',
      ].map((action, i) => ({
        seq: String(3 + i),
        prev_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
        action,
        before: expect.objectContaining({ status: i === 0 ? 'approved' : 'update_due' }),
      })),
      // Keeping files up to date (BO-45, PAR-26): Margaux Delorme's and Florent Vételay's
      // approvals three years before their reviews; Thibault Lescure's passport ended, his update
      // opened by the night and reminded once; Margaux Delorme's update sent, in review.
      ...(
        [
          ['file.approved', { status: 'in_review' }],
          ['file.approved', { status: 'in_review' }],
          ['file.block_aged', null],
          ['file.block_aged', null],
          ['file.update_due', { status: 'approved', escalation: 'none' }],
          ['file.reminded', { status: 'update_due', escalation: 'none' }],
          ['file.update_due', { status: 'approved', escalation: 'none' }],
          ['file.block_saved', null],
          ['file.update_submitted', { status: 'update_due' }],
          ['file.confirmed_by_holder', null],
        ] as const
      ).map(([action, before], i) => ({
        seq: String(8 + i),
        prev_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
        action,
        before,
      })),
      // VDL VIII's distribution received, sent to each of its two holders (BO-80).
      ...[18, 19].map((seq) => ({
        seq: String(seq),
        prev_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
        action: 'payment.sent',
        before: { status: 'expected' },
      })),
    ])
    const archive = await verifyArchive(conn.db)
    expect(archive.broken).toBeNull()
    expect(archive.chains.at(-1)).toEqual({
      chain: archived + 1,
      entries: closed.entries,
      lastHash: closed.lastHash,
    })
    const statuses = await client.query(
      `SELECT DISTINCT status::text FROM app.investor_file WHERE vigilance_level = 'standard'`,
    )
    // The seed's own: Corbélie Participations SAS's file is a draft, still to constitute; the
    // updates of keeping files up to date, one open and one in review.
    expect(statuses.rows.map((r) => r.status).sort()).toEqual([
      'approved',
      'draft',
      'in_review',
      'restricted',
      'update_due',
    ])
    // The migration journal is not the demo's: a reset keeps it.
    expect(await count('migrations')).toBeGreaterThan(0)
  })
})

/** Runs the real seed script, as the production build does after the migrations. */
const runSeedScript = (extra: Record<string, string>) => {
  const result = spawnSync('pnpm', ['exec', 'tsx', 'scripts/seed.ts', '--local'], {
    cwd: coreRoot,
    env: {
      ...process.env,
      ...env,
      ...extra,
      DATABASE_URL: database.url,
      PAYLOAD_SECRET: 'test-only',
    },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 150_000,
  })
  return { status: result.status, output: `${result.stdout}${result.stderr}` }
}

describe('reset in a production build', () => {
  it('follows the same plan: no people while the demo mailbox is unset', async () => {
    await reset(conn.db, { VERCEL_ENV: 'production' })
    expect(await count('fund')).toBe(48)
    // The fund data is whole without the people, the companies of the reports included.
    expect(await count('fund_holding')).toBe(297)
    expect(await count('person')).toBe(0)
    // Back to the full seed for the tests that follow.
    await reset(conn.db, env)
    expect(await count('person')).toBeGreaterThan(0)
  })
})

describe('seed script', () => {
  const builder = { FIRST_BUILDER_EMAIL: 'demo.mailbox+builder@example.test' }

  it('creates no builder without both settings, and changes nothing already seeded', async () => {
    const run = runSeedScript(builder)
    expect(run.status, run.output).toBe(0)
    expect(run.output.includes('seed: 0 rows inserted'), run.output).toBe(true)
    expect(run.output.includes('no first builder'), run.output).toBe(true)
    expect(Number((await client.query('SELECT count(*) AS n FROM cms.builders')).rows[0].n)).toBe(0)
  }, 180_000)

  it('creates the first builder once, and leaves it on the next run', async () => {
    const settings = { ...builder, FIRST_BUILDER_PASSWORD: 'test-only-password' }
    const first = runSeedScript(settings)
    expect(first.status, first.output).toBe(0)
    expect(first.output.includes('first builder created'), first.output).toBe(true)
    const second = runSeedScript(settings)
    expect(second.status, second.output).toBe(0)
    expect(second.output.includes('first builder present'), second.output).toBe(true)
    const rows = await client.query('SELECT email FROM cms.builders')
    expect(rows.rows).toEqual([{ email: builder.FIRST_BUILDER_EMAIL }])
    // The password is never printed.
    expect(first.output.includes('test-only-password')).toBe(false)
  }, 240_000)

  it('creates the e-mail templates once, in French and English, and keeps what builders edit', async () => {
    // The first run of this describe created them; a builder's edit survives the next run.
    const templates = await client.query(
      `SELECT t.key, l._locale AS locale, l.body FROM cms.email_templates t
       JOIN cms.email_templates_locales l ON l._parent_id = t.id ORDER BY t.key, l._locale`,
    )
    const pairs = templates.rows.map((r) => `${r.key} ${r.locale}`)
    for (const key of EMAIL_TEMPLATE_KEYS) {
      for (const locale of ['en', 'fr'])
        expect(pairs.includes(`${key} ${locale}`), `${key} ${locale}`).toBe(true)
    }
    expect(templates.rows.length).toBe(EMAIL_TEMPLATE_KEYS.length * 2)
    // A sign-in's body holds the code; an invitation's, when it was sent (E2 to E4, #371).
    for (const row of templates.rows) {
      if (row.key.startsWith('sign-in.')) expect(row.body.includes('{{code}}'), row.key).toBe(true)
      if (row.key.startsWith('invitation.') && row.key !== 'invitation.E4.partner') {
        expect(row.body.includes('{{date}}'), row.key).toBe(true)
      }
    }
    await client.query(
      `UPDATE cms.email_templates_locales SET body = 'Edited {{code}}' WHERE _locale = 'fr'`,
    )
    const run = runSeedScript(builder)
    expect(run.status, run.output).toBe(0)
    expect(run.output.includes('e-mail templates created: none'), run.output).toBe(true)
    const edited = await client.query(
      `SELECT count(*)::int AS n FROM cms.email_templates_locales WHERE body = 'Edited {{code}}'`,
    )
    expect(edited.rows[0].n).toBe(EMAIL_TEMPLATE_KEYS.length)
  }, 180_000)

  it('creates the lexicon once, in French and English with its links, and keeps what builders edit', async () => {
    // The first run of this describe created it (#92), from the seed's file.
    const entries = seedEntries()
    const n = async (sql: string) => (await client.query(sql)).rows[0].n as number
    expect(await n('SELECT count(*)::int AS n FROM cms.glossary')).toBe(entries.length)
    expect(await n('SELECT count(*)::int AS n FROM cms.glossary_locales')).toBe(entries.length * 2)
    const links = entries.reduce((sum, e) => sum + e.related.length, 0)
    expect(await n(`SELECT count(*)::int AS n FROM cms.glossary_rels WHERE path = 'related'`)).toBe(
      links,
    )
    await client.query(
      `UPDATE cms.glossary_locales SET short = 'Edited.' WHERE _locale = 'fr'
        AND _parent_id = (SELECT id FROM cms.glossary WHERE slug = 'dpi')`,
    )
    await client.query(`DELETE FROM cms.glossary_rels WHERE parent_id =
      (SELECT id FROM cms.glossary WHERE slug = 'dpi')`)
    const run = runSeedScript(builder)
    expect(run.status, run.output).toBe(0)
    expect(run.output.includes('lexicon entries created: 0'), run.output).toBe(true)
    expect(
      await n(`SELECT count(*)::int AS n FROM cms.glossary_locales WHERE short = 'Edited.'`),
    ).toBe(1)
    expect(await n(`SELECT count(*)::int AS n FROM cms.glossary_rels WHERE path = 'related'`)).toBe(
      links - (entries.find((e) => e.slug === 'dpi')?.related.length ?? 0),
    )
  }, 180_000)
})

/** The seed script, started without waiting for it. */
const startSeedScript = (url: string, extra: Record<string, string>) =>
  new Promise<{ status: number | null; output: string }>((resolve) => {
    const child = spawn('pnpm', ['exec', 'tsx', 'scripts/seed.ts', '--local'], {
      cwd: coreRoot,
      env: { ...process.env, ...env, ...extra, DATABASE_URL: url, PAYLOAD_SECRET: 'test-only' },
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 150_000,
    })
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
    })
    child.stderr.on('data', (chunk) => {
      output += chunk
    })
    child.on('close', (status) => resolve({ status, output }))
  })

describe('seed script on a database of its own', () => {
  let fresh: Awaited<ReturnType<typeof createEmptyDatabase>>
  let other: Client
  beforeAll(async () => {
    fresh = await createEmptyDatabase()
    const migrated = runMigrations(fresh.url)
    if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
    // The probes empty every table: the owner's, the migration role.
    other = new Client({ connectionString: fresh.migratorUrl })
    await other.connect()
  }, 180_000)
  afterAll(async () => {
    await other?.end()
    await fresh?.drop()
  })
  const rows = async (table: string) =>
    Number((await other.query(`SELECT count(*) AS n FROM app.${table}`)).rows[0].n)

  it('writes nothing when it fails halfway: the seed is one transaction', async () => {
    // A fund under a seeded code but another id: its insert is skipped as a conflict, and the
    // share classes that follow point at a fund that is not there.
    const funds = seedRows(env, { people: false }).find(([table]) => table === t.fund)?.[1]
    const first = funds?.[0] as typeof t.fund.$inferInsert
    const side = connect(fresh.url)
    try {
      await side.db.insert(t.fund).values({ ...first, id: randomUUID() })
      await expect(seed(side.db, env)).rejects.toThrow()
    } finally {
      await side.pool.end()
    }
    expect(await rows('organisation')).toBe(0)
    expect(await rows('nav')).toBe(0)
    await other.query('DELETE FROM app.fund')
  })

  it('waits for the migration lock: it never runs beside a migration', async () => {
    const holder = new Client({ connectionString: fresh.url })
    await holder.connect()
    await holder.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK])
    let done = false
    const run = startSeedScript(fresh.url, {}).then((result) => {
      done = true
      return result
    })
    try {
      await new Promise((resolve) => setTimeout(resolve, 8_000))
      expect(done).toBe(false)
      expect(await rows('fund')).toBe(0)
    } finally {
      await holder.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK])
      await holder.end()
    }
    const result = await run
    expect(result.status, result.output).toBe(0)
    expect(await rows('fund')).toBe(48)
  }, 180_000)

  it('seeds no people in a production build while the demo mailbox is unset', async () => {
    expect(seedPlan({ VERCEL_ENV: 'production' })).toEqual({ people: false })
    expect(seedPlan({ VERCEL_ENV: 'production', DEMO_MAILBOX: 'a@b.test' })).toEqual({
      people: true,
    })
    expect(seedPlan({})).toEqual({ people: true })
    await other.query(`SET app.reset = 'on'`)
    const tables = (
      await other.query(
        `SELECT format('%I.%I', schemaname, tablename) AS name FROM pg_tables
          WHERE schemaname = 'app' AND tablename NOT IN ('migrations', 'register_archive')`,
      )
    ).rows.map((r) => r.name)
    await other.query(`TRUNCATE ${tables.join(', ')}`)
    await other.query(`RESET app.reset`)
    const run = await startSeedScript(fresh.url, { VERCEL_ENV: 'production', DEMO_MAILBOX: '' })
    expect(run.status, run.output).toBe(0)
    expect(run.output.includes('fund data only'), run.output).toBe(true)
    expect(await rows('fund')).toBe(48)
    expect(await rows('person')).toBe(0)
    expect(await rows('user')).toBe(0)
  }, 180_000)
})
