import { eq, inArray, ne, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { insertLaunchedQuarter } from '../seed'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { record, type Tx } from '../write'
import {
  exportFirmHistory,
  FIRM_HISTORY_EXPORTED,
  firmHistory,
  IN_FORCE,
  periodStart,
} from './firm-history'

/**
 * BO-51 « Historique » (D3 v201 `BO-51-historique`, #572 step 3e): a firm's lines of the
 * register, and the days its agreement's versions came into force, as BO-51's readers read them.
 */
let kit: Kit
const HELIANTHE = seedId('organisation', 'firm-helianthe')
const VAUCLAIR = seedId('organisation', 'firm-vauclair')
const BREVANDEL = seedId('organisation', 'firm-brevandel')
const NADIA = seedId('user', 'adviser-admin')
const Q3 = seedId('retro_statement', 'firm-helianthe:2026-T3')
const NOW = new Date('2026-12-07T10:00:00Z')

class Rollback extends Error {}
/** Runs `body` in a transaction rolled back after, so each case starts from the seed. */
async function inside<T>(body: (db: typeof kit.db, tx: Tx) => Promise<T>): Promise<T> {
  let out: T | undefined
  await kit.db
    .transaction(async (tx) => {
      out = await body(tx as unknown as typeof kit.db, tx as unknown as Tx)
      throw new Rollback()
    })
    .catch((e: unknown) => {
      if (!(e instanceof Rollback)) throw e
    })
  return out as T
}

const history = async (
  db: typeof kit.db,
  input: Parameters<typeof firmHistory>[3] = {},
  who = PEOPLE.middle,
  firm = HELIANTHE,
) => firmHistory(db, (await kit.as(who, 'backoffice', NOW)).rights, firm, input, NOW)

/** A statement issued, held, its invoice refused, and the firm's profile changed by Nadia. */
async function lines(tx: Tx) {
  const mo = await kit.as(PEOPLE.middle, 'backoffice', new Date('2026-10-15T06:00:00Z'))
  await record(tx, mo, {
    subjectType: 'retro_statement',
    subjectId: Q3,
    action: 'retro_statement.issued',
    after: { number: 'HEL-2026-T3', holdReasons: ['attestation_missing'] },
  })
  await record(tx, await kit.as(PEOPLE.middle, 'backoffice', new Date('2026-10-20T09:00:00Z')), {
    subjectType: 'retro_statement',
    subjectId: Q3,
    action: 'retro_statement.invoice_refused',
    after: { status: 'issued' },
    reason: 'Le numéro de facture manque.',
  })
  // A draft of the attestation: the firm's, never 1vest's to read (D3 v180, state 1).
  await record(tx, await kit.as(NADIA, 'partner', new Date('2026-11-20T09:00:00Z')), {
    subjectType: 'organisation',
    subjectId: HELIANTHE,
    action: 'quality_attestation.saved',
    after: { year: 2026 },
  })
  await record(tx, await kit.as(NADIA, 'partner', new Date('2026-11-21T09:00:00Z')), {
    subjectType: 'adviser_firm',
    subjectId: HELIANTHE,
    action: 'firm.updated',
    after: { phone: '+33 4 00 00 00 00' },
  })
  // An old line, before the 12 months.
  await record(tx, await kit.as(PEOPLE.middle, 'backoffice', new Date('2025-06-02T09:00:00Z')), {
    subjectType: 'organisation',
    subjectId: HELIANTHE,
    action: 'firm.billing_account_verified',
    after: { ibanEnd: '0042' },
  })
}

beforeAll(async () => {
  kit = await openKit()
  await insertLaunchedQuarter(kit.db)
}, 180_000)
afterAll(async () => kit?.close())

describe('firmHistory', () => {
  it('is read by sales, the middle office and the administrator; any other reads 404', async () => {
    expect(refusal(await history(kit.db, {}, PEOPLE.compliance))).toMatchObject({ status: 404 })
    for (const who of [PEOPLE.middle, PEOPLE.sales, PEOPLE.admin]) {
      expect(refusal(await history(kit.db, {}, who))).toBe('ok')
    }
    const adviser = await kit.as(NADIA, 'partner', NOW)
    expect(refusal(await firmHistory(kit.db, adviser.rights, HELIANTHE, {}, NOW))).toMatchObject({
      status: 404,
    })
    // A holder's id is no firm.
    expect(
      refusal(await history(kit.db, {}, PEOPLE.middle, seedId('holder', 'client-1'))),
    ).toMatchObject({ status: 404 })
    // An organisation that is not an adviser firm (the house, an entity): no history, no export.
    const [other] = await kit.db
      .select({ id: t.organisation.id })
      .from(t.organisation)
      .where(ne(t.organisation.kind, 'adviser_firm'))
      .limit(1)
    if (!other) throw new Error('the seed holds no organisation other than a firm')
    expect(refusal(await history(kit.db, {}, PEOPLE.middle, other.id))).toMatchObject({
      status: 404,
    })
    await inside(async (db) => {
      const w = await kit.as(PEOPLE.middle, 'backoffice', NOW)
      expect(refusal(await exportFirmHistory(db, w, other.id))).toMatchObject({ status: 404 })
    })
  })

  it('gives the day a version came into force, « Automatique », with no hour', async () => {
    const page = value(await history(kit.db, { period: 'all' }))
    const inForce = page.items.filter((l) => l.action === IN_FORCE)
    expect(inForce).toEqual([
      expect.objectContaining({
        occurredAt: '2026-01-15T00:00:00.000Z',
        timed: false,
        kind: 'agreement',
        by: 'auto',
        actor: { type: 'system' },
        detail: { version: 1, startsOn: '2026-01-15', first: true },
      }),
    ])
    expect(page.openedOn).toBe('2026-01-15')
    // A firm with rates and no terms opened with its earliest rate.
    expect(value(await history(kit.db, {}, PEOPLE.middle, BREVANDEL)).openedOn).toBe('2024-09-12')
  })

  it('serves the register’s lines of the firm, newest first, with who acted', async () => {
    const page = await inside(async (db, tx) => {
      await lines(tx)
      return value(await history(db, { period: 'all' }))
    })
    expect(page.items.map((l) => l.action)).toEqual([
      'firm.updated',
      'retro_statement.invoice_refused',
      'retro_statement.issued',
      IN_FORCE,
      'firm.billing_account_verified',
    ])
    const [updated, refused, issued] = page.items
    expect(updated).toMatchObject({
      kind: 'profile',
      by: 'firm',
      actor: { type: 'user', id: NADIA, audience: 'partner', firmRole: 'firm_admin' },
      detail: { fields: ['phone'] },
    })
    expect(refused).toMatchObject({ kind: 'statements', reason: 'Le numéro de facture manque.' })
    expect(issued).toMatchObject({
      kind: 'statements',
      by: 'onevest',
      actor: { type: 'user', id: PEOPLE.middle, staffRoles: ['middle_office'], firmRole: null },
      detail: {
        number: 'HEL-2026-T3',
        holdReasons: ['attestation_missing'],
        periodStart: '2026-07-01',
        periodEnd: '2026-09-30',
      },
    })
    expect(issued?.detail.amount).toBeGreaterThan(0)
    expect([page.total, page.inPeriod, page.all]).toEqual([5, 5, 5])
  })

  it('says the amounts before tax, a repricing « Automatique », a replacement and a client acted for (D3 v202)', async () => {
    const page = await inside(async (db, tx) => {
      // Issued with no agreement in force, before and after a suspension (D3 v202, 10).
      const issue = async (at: string) =>
        record(tx, await kit.as(PEOPLE.middle, 'backoffice', new Date(at)), {
          subjectType: 'retro_statement',
          subjectId: Q3,
          action: 'retro_statement.issued',
          after: { holdReasons: ['agreement_not_in_force'] },
        })
      await issue('2026-10-01T09:00:00Z')
      await record(
        tx,
        await kit.as(PEOPLE.middle, 'backoffice', new Date('2026-10-02T09:00:00Z')),
        {
          subjectType: 'organisation',
          subjectId: HELIANTHE,
          action: 'distribution_terms.suspended',
          after: { reason: 'Contrôle ORIAS' },
        },
      )
      await issue('2026-10-03T09:00:00Z')
      // A repricing follows Nadia's change of the VAT regime: « Automatique » all the same.
      await record(tx, await kit.as(NADIA, 'partner', new Date('2026-10-30T09:00:00Z')), {
        subjectType: 'retro_statement',
        subjectId: Q3,
        action: 'retro_statement.repriced',
        before: { vat: 0 },
        after: { vat: 54386 },
      })
      await record(
        tx,
        await kit.as(PEOPLE.middle, 'backoffice', new Date('2026-11-02T09:00:00Z')),
        {
          subjectType: 'retro_statement',
          subjectId: Q3,
          action: 'retro_statement.paid',
          after: { amountWithTax: 999999, ibanEnd: '0042' },
        },
      )
      // Nadia acting for a client of a household of the firm: a member replaced.
      const [h] = await db
        .select({ id: t.household.id })
        .from(t.household)
        .where(eq(t.household.adviserFirmId, HELIANTHE))
        .limit(1)
      const people = await db
        .select({ id: t.person.id, civility: t.person.civility, holder: t.holder.id })
        .from(t.person)
        .innerJoin(t.holder, eq(t.holder.personId, t.person.id))
        .where(inArray(t.person.civility, ['Mme', 'M.']))
      const she = people.find((p) => p.civility === 'Mme')
      const he = people.find((p) => p.civility === 'M.')
      if (!h || !she || !he) throw new Error('the seed holds no household or no person')
      const w = await kit.as(NADIA, 'partner', new Date('2026-11-03T09:00:00Z'))
      await record(
        tx,
        { ...w, onBehalfOfHolderId: she.holder },
        {
          subjectType: 'household',
          subjectId: h.id,
          action: 'household.member_replaced',
          before: { personId: she.id },
          after: { personId: he.id, householdId: h.id },
        },
      )
      return value(await history(db, { period: 'all' }))
    })
    const of = (action: string) => page.items.find((l) => l.action === action)
    const issued = page.items.filter((l) => l.action === 'retro_statement.issued')
    expect(issued.map((l) => l.detail.holdReasons)).toEqual([
      ['agreement_suspended'],
      ['agreement_not_in_force'],
    ])
    const repriced = of('retro_statement.repriced')
    const paid = of('retro_statement.paid')
    const replaced = of('household.member_replaced')
    expect(repriced).toMatchObject({ by: 'auto', actor: { type: 'system' } })
    const before = repriced?.detail.amount ?? 0
    expect(before).toBeGreaterThan(0)
    expect(repriced?.detail).toMatchObject({
      amountWithTax: before + 54386,
      previousAmount: before,
    })
    expect(paid?.detail).toMatchObject({ amount: before, amountWithTax: 999999 })
    expect(replaced).toMatchObject({
      by: 'firm',
      detail: { previousGender: 'f', gender: 'm' },
    })
    expect(replaced?.detail.previousName).toBeTruthy()
    expect(replaced?.forClient).toBe(replaced?.detail.previousName)
    // A line no one acted for names no client.
    expect(paid?.forClient).toBeUndefined()
  })

  it('keeps the period, then the filters and the search, and counts each', async () => {
    const read = (input: Parameters<typeof firmHistory>[3]) =>
      inside(async (db, tx) => {
        await lines(tx)
        return value(await history(db, input))
      })
    // The 12 last months from 07/12/2026: from 07/12/2025; the account's line of 2025 is out.
    expect(periodStart('12m', NOW)).toBe('2025-12-07')
    expect(periodStart('30d', NOW)).toBe('2026-11-07')
    const year = await read({})
    expect([year.total, year.inPeriod, year.all]).toEqual([4, 4, 5])
    const month = await read({ period: '30d' })
    expect(month.items.map((l) => l.action)).toEqual(['firm.updated'])
    expect((await read({ kind: 'agreement' })).items.map((l) => l.action)).toEqual([IN_FORCE])
    expect((await read({ by: 'auto' })).items.map((l) => l.action)).toEqual([IN_FORCE])
    expect((await read({ by: 'firm' })).items.map((l) => l.action)).toEqual(['firm.updated'])
    // A number, any case; a name without its accents.
    expect((await read({ q: 'hel-2026-t3' })).items.map((l) => l.action)).toEqual([
      'retro_statement.invoice_refused',
      'retro_statement.issued',
    ])
    const named = await read({ q: 'NADIA' })
    expect(named.items.map((l) => l.action)).toEqual(['firm.updated'])
    expect([named.total, named.inPeriod]).toEqual([1, 4])
    expect((await read({ q: 'zzz' })).total).toBe(0)
  })

  it('serves the remuneration’s lines to who reads « Rémunération » only', async () => {
    const admin = await inside(async (db, tx) => {
      await lines(tx)
      return value(await history(db, { period: 'all' }, PEOPLE.admin))
    })
    expect(admin.items.map((l) => l.action)).toEqual(['firm.updated', IN_FORCE])
    expect(admin.kinds).toEqual(['agreement', 'advisers', 'clients', 'suspension', 'profile'])
    const sales = await inside(async (db, tx) => {
      await lines(tx)
      return value(await history(db, { period: 'all' }, PEOPLE.sales))
    })
    expect(sales.all).toBe(5)
    expect(sales.kinds).toHaveLength(7)
  })

  it('reads another firm’s lines as none of this one', async () => {
    const page = await inside(async (db, tx) => {
      await lines(tx)
      return value(await history(db, { period: 'all' }, PEOPLE.middle, VAUCLAIR))
    })
    expect(page.items.some((l) => l.subject.id === Q3)).toBe(false)
    expect(page.items.some((l) => l.action === 'firm.updated')).toBe(false)
  })

  it('reads none of another firm’s agreement, team or households', async () => {
    const out = await inside(async (db, tx) => {
      const mo = await kit.as(PEOPLE.middle, 'backoffice', new Date('2026-11-02T09:00:00Z'))
      await record(tx, mo, {
        subjectType: 'organisation',
        subjectId: VAUCLAIR,
        action: 'firm.billing_account_changed',
        after: { ibanEnd: '0077' },
      })
      const [invited] = await db
        .insert(t.invitation)
        .values({
          kind: 'adviser_by_firm_head',
          email: 'nouveau.conseiller@demo.invalid',
          tokenHash: 'firm-history-other-firm',
          invitedBy: NADIA,
          adviserFirmId: VAUCLAIR,
          firmRole: 'adviser',
          expiresAt: new Date('2026-12-30T00:00:00Z'),
        })
        .returning({ id: t.invitation.id })
      await record(tx, mo, {
        subjectType: 'invitation',
        subjectId: invited?.id ?? '',
        action: 'invitation.sent',
        after: { firmRole: 'adviser' },
      })
      const [house] = await db
        .select({ id: t.household.id })
        .from(t.household)
        .where(ne(t.household.adviserFirmId, HELIANTHE))
        .limit(1)
      await record(tx, mo, {
        subjectType: 'household',
        subjectId: house?.id ?? '',
        action: 'household.created',
        after: {},
      })
      const page = value(await history(db, { period: 'all' }))
      const file = value(
        await exportFirmHistory(db, await kit.as(PEOPLE.middle, 'backoffice', NOW), HELIANTHE),
      )
      return { page, file, ids: [VAUCLAIR, invited?.id, house?.id] }
    })
    const stamped = (l: { occurredAt: string }) => l.occurredAt.startsWith('2026-11-02')
    expect(out.page.items.filter(stamped)).toEqual([])
    expect(out.page.items.some((l) => out.ids.includes(l.subject.id))).toBe(false)
    expect(Buffer.from(out.file.bytes).includes(Buffer.from('02/11/2026'))).toBe(false)
  })

  it('opens the firm on its creation day when it came before its agreement; a draft is none', async () => {
    const out = await inside(async (db) => {
      await db.execute(sql`
        insert into app.distribution_terms (adviser_firm_id, version, signed_on, starts_on, ends_on,
          status, model, frequency, minimum_amount, invoicing_mode)
        select adviser_firm_id, 9, '2025-05-20', '2025-06-01', '2025-06-30', 'draft', model,
          frequency, minimum_amount, invoicing_mode
        from app.distribution_terms where adviser_firm_id = ${HELIANTHE} and version = 1`)
      const drafted = value(await history(db, { period: 'all' }))
      await db
        .update(t.organisation)
        .set({ createdAt: new Date('2025-01-09T23:30:00Z') })
        .where(eq(t.organisation.id, HELIANTHE))
      const created = value(await history(db, { period: 'all' }))
      return { drafted, created }
    })
    // The draft's day is no opening, and no version 9 comes into force.
    expect(out.drafted.openedOn).toBe('2026-01-15')
    expect(
      out.drafted.items.filter((l) => l.action === IN_FORCE).map((l) => l.detail.version),
    ).toEqual([1])
    // Created on 10 January 2025, Paris time, before its first version.
    expect(out.created.openedOn).toBe('2025-01-10')
  })

  it('refuses a kind, a « Par », a period or a page it does not know', async () => {
    for (const input of [{ kind: 'x' }, { by: 'x' }, { period: '7d' }, { page: '0' }]) {
      expect(refusal(await history(kit.db, input))).toMatchObject({ status: 400 })
    }
  })

  it('searches the words a reader reads: the event, its detail and who acted', async () => {
    const read = (input: Parameters<typeof firmHistory>[3]) =>
      inside(async (db, tx) => {
        await lines(tx)
        return value(await history(db, { period: 'all', ...input }))
      })
    // « Téléphone » in the French detail, “Phone” in the English one.
    const fr = await read({ q: 'téléphone' })
    expect(fr.items.map((l) => l.action)).toEqual(['firm.updated'])
    expect((await read({ q: 'phone', locale: 'en' })).items.map((l) => l.action)).toEqual([
      'firm.updated',
    ])
    // One character is no search.
    expect((await read({ q: 'h' })).total).toBe(5)
  })
})

describe('a client moved between firms (BO-85)', () => {
  it('is a line of the firm it joined and of the one it left, of no other', async () => {
    const OTHER = BREVANDEL
    const pages = await inside(async (db, tx) => {
      const mo = await kit.as(PEOPLE.middle, 'backoffice', new Date('2026-11-30T09:00:00Z'))
      const move = (holder: string, from: string | null, to: string | null) =>
        record(tx, mo, {
          subjectType: 'holder',
          subjectId: holder,
          holderId: holder,
          action: 'holder.firm_changed',
          before: { firmId: from },
          after: { firmId: to },
        })
      const ids = await db.select({ id: t.holder.id }).from(t.holder).limit(3)
      const [h1, h2, h3] = ids.map((h) => h.id) as [string, string, string]
      await move(h1, VAUCLAIR, HELIANTHE)
      await move(h2, HELIANTHE, VAUCLAIR)
      await move(h3, VAUCLAIR, OTHER)
      const moved = async (firm: string) =>
        value(await history(db, { kind: 'clients' }, PEOPLE.middle, firm)).items.filter(
          (l) => l.action === 'holder.firm_changed',
        )
      return {
        ids: [h1, h2, h3],
        hel: await moved(HELIANTHE),
        vau: await moved(VAUCLAIR),
        other: await moved(OTHER),
      }
    })
    const [h1, h2, h3] = pages.ids
    expect(pages.hel.map((l) => [l.subject.id, l.detail.joined])).toEqual([
      [h2, false],
      [h1, true],
    ])
    expect(pages.vau.map((l) => l.subject.id).sort()).toEqual([h1, h2, h3].sort())
    expect(pages.other.map((l) => l.subject.id)).toEqual([h3])
  })
})

describe('exportFirmHistory', () => {
  it('is read by who reads the tab; any other reads 404 and nothing is recorded', async () => {
    await inside(async (db) => {
      const before = await db.select({ id: t.timelineEvent.id }).from(t.timelineEvent)
      const w = await kit.as(PEOPLE.compliance, 'backoffice', NOW)
      expect(refusal(await exportFirmHistory(db, w, HELIANTHE))).toMatchObject({ status: 404 })
      const after = await db.select({ id: t.timelineEvent.id }).from(t.timelineEvent)
      expect(after.length).toBe(before.length)
    })
  })

  it('holds every line of the firm whatever the tab shows, with its hashes, and is recorded', async () => {
    const out = await inside(async (db, tx) => {
      await lines(tx)
      const w = await kit.as(PEOPLE.middle, 'backoffice', NOW)
      const file = value(await exportFirmHistory(db, w, HELIANTHE))
      const shown = await db
        .select({
          id: t.timelineEvent.id,
          hash: t.timelineEvent.hash,
          action: t.timelineEvent.action,
        })
        .from(t.timelineEvent)
        .where(
          inArray(t.timelineEvent.action, [
            'retro_statement.issued',
            'firm.billing_account_verified',
            'quality_attestation.saved',
          ]),
        )
      const [entry] = await db
        .select()
        .from(t.timelineEvent)
        .where(eq(t.timelineEvent.seq, file.verification.lastSeq ?? 0))
      return { file, shown, entry }
    })
    const bytes = Buffer.from(out.file.bytes)
    const has = (s: string) => bytes.includes(Buffer.from(s, 'utf8'))
    expect(out.file.filename).toMatch(/^historique-.+-2026-12-07\.xlsx$/)
    // The line of 2025, out of the tab's 12 months, is there. The firm's draft is not: only its
    // hash, as the previous hash of the line after it in the register.
    for (const line of out.shown.filter((l) => l.action !== 'quality_attestation.saved')) {
      expect(has(line.hash ?? '-'), line.action).toBe(true)
    }
    expect(has('quality_attestation.saved')).toBe(false)
    expect(has('HEL-2026-T3')).toBe(true)
    expect(has('Intégrité')).toBe(true)
    // State 9's order: number, hash, previous hash, content; the register's figures, labelled so.
    const cell = (ref: string, text: string) =>
      has(`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${text}</t>`)
    expect(cell('G1', 'N°') && cell('H1', 'Empreinte') && cell('I1', 'Empreinte précédente')).toBe(
      true,
    )
    const issued = out.shown.find((l) => l.action === 'retro_statement.issued')
    // Its own hash in column H; the next column, I, holds the one before.
    const xml = bytes.toString('utf8')
    const at = xml.indexOf(`>${issued?.hash ?? '-'}</t>`)
    expect(at > 0).toBe(true)
    expect(xml.slice(xml.lastIndexOf('<c r="', at), at)).toMatch(/^<c r="H\d+"/)
    expect(has('Lignes du registre') && has('Dernière empreinte du registre')).toBe(true)
    expect(out.entry).toMatchObject({
      action: FIRM_HISTORY_EXPORTED,
      subjectType: 'register',
      after: { firmId: HELIANTHE, lines: 5, broken: null },
      // Staff only: never a line a client or a firm reads.
      visibleToClient: 'no',
    })
    expect(out.file.verification.broken).toBeNull()
  })

  it('names its file by the day in Paris', async () => {
    const late = new Date('2026-12-07T23:30:00Z')
    const file = await inside(async (db) =>
      value(
        await exportFirmHistory(db, await kit.as(PEOPLE.middle, 'backoffice', late), HELIANTHE),
      ),
    )
    expect(file.filename).toMatch(/-2026-12-08\.xlsx$/)
  })

  it('holds, for the administrator, the lines it reads: no statement, and says so', async () => {
    const file = await inside(async (db, tx) => {
      await lines(tx)
      return value(
        await exportFirmHistory(db, await kit.as(PEOPLE.admin, 'backoffice', NOW), HELIANTHE),
      )
    })
    const bytes = Buffer.from(file.bytes)
    expect(bytes.includes(Buffer.from('HEL-2026-T3'))).toBe(false)
    expect(bytes.includes(Buffer.from('que vous lisez'))).toBe(true)
  })

  it('writes the words in the reader’s language', async () => {
    const file = await inside(async (db) =>
      value(
        await exportFirmHistory(db, await kit.as(PEOPLE.sales, 'backoffice', NOW), HELIANTHE, 'en'),
      ),
    )
    expect(file.filename).toMatch(/^history-/)
    expect(Buffer.from(file.bytes).includes(Buffer.from('Integrity'))).toBe(true)
  })
})
