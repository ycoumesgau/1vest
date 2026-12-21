import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { attestationContent } from '../households/attestation'
import { insertLaunchedQuarter } from '../seed'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { record, type Tx } from '../write'
import { approveStatement, payStatement, SECOND_APPROVAL_PARAMETER } from './backoffice'
import { getFirmRemuneration, markAttestationRead } from './firm-remuneration'
import { AGREEMENT_SUSPENDED } from './holds'
import { ACCOUNT_REFUSED } from './refusals'
import { validateInvoice } from './service'

/**
 * Every reason an unpaid statement waits, derived live (#770; D3 v182
 * `BO-51-remuneration-retenues`, v183): BO-51's banner and lines, and the gates of « Approuver »
 * and « Payer », read the same reasons.
 */
let kit: Kit
const HELIANTHE = seedId('organisation', 'firm-helianthe')
const NADIA = seedId('user', 'adviser-admin')
const THEO = seedId('user', 'staff-middle-office-second')
const Q3 = seedId('retro_statement', 'firm-helianthe:2026-T3')
const NOW = new Date('2026-12-06T10:00:00Z')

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
const read = async (db: typeof kit.db, at = NOW) => {
  const w = await kit.as(PEOPLE.middle, 'backoffice', at)
  return value(await getFirmRemuneration(db, w.rights, HELIANTHE, at))
}
const q3 = (r: Awaited<ReturnType<typeof read>>) => r.statements.find((s) => s.id === Q3)

/** Nadia's 2026 attestation signed and sent (PAR-62). */
async function sends(db: typeof kit.db) {
  const nadia = await kit.as(NADIA, 'partner', NOW)
  const facts = value(await attestationContent(db, nadia, 2026))
  await db
    .update(t.qualityAttestation)
    .set({
      status: 'sent',
      step: 3,
      signedBy: NADIA,
      signedAt: new Date('2026-11-28T15:00:00Z'),
      content: facts.content,
    })
    .where(
      and(eq(t.qualityAttestation.adviserFirmId, HELIANTHE), eq(t.qualityAttestation.year, 2026)),
    )
}

beforeAll(async () => {
  kit = await openKit()
  await insertLaunchedQuarter(kit.db)
}, 180_000)
afterAll(async () => kit?.close())

describe('statementHolds, as BO-51 reads them', () => {
  it('holds the quarter for the attestation, a draft counting as none, until one is sent', async () => {
    const r = await inside((db) => read(db))
    const s = q3(r)
    expect(s?.holds).toEqual([{ code: 'attestation_missing', since: s?.issuedOn, year: 2026 }])
    expect(r.held).toEqual({ count: 1, since: s?.issuedOn })
    // A paid statement waits for nothing.
    expect(r.statements.filter((x) => x.status === 'paid' && x.holds.length > 0)).toEqual([])
    const after = await inside(async (db) => {
      await sends(db)
      return read(db)
    })
    expect(q3(after)?.holds).toEqual([])
    expect(after.held).toBeNull()
    // « Retenu du 15/10 au 28/11/2026, jusqu'à l'attestation » (D3 v180): the day it was received.
    expect(q3(after)?.released).toBe('2026-11-28')
    expect(q3(r)?.released).toBeNull()
  })

  it('says what the account lacks: none given, to check since its change, refused', async () => {
    const missing = await inside(async (db) => {
      await sends(db)
      await db
        .update(t.organisation)
        .set({ billingIban: null, billingIbanVerifiedOn: null, billingIbanChangedOn: null })
        .where(eq(t.organisation.id, HELIANTHE))
      return read(db)
    })
    const toCheck = await inside(async (db) => {
      await sends(db)
      await db
        .update(t.organisation)
        .set({ billingIbanVerifiedOn: null, billingIbanChangedOn: '2026-10-02' })
        .where(eq(t.organisation.id, HELIANTHE))
      return read(db)
    })
    const refused = await inside(async (db, tx) => {
      await sends(db)
      await db
        .update(t.organisation)
        .set({ billingIbanVerifiedOn: null, billingIbanChangedOn: '2026-10-02' })
        .where(eq(t.organisation.id, HELIANTHE))
      await record(
        tx,
        await kit.as(PEOPLE.middle, 'backoffice', new Date('2026-11-12T10:00:00Z')),
        {
          subjectType: 'organisation',
          subjectId: HELIANTHE,
          action: ACCOUNT_REFUSED,
          after: { reason: 'Le RIB ne porte pas le nom du cabinet.' },
          staffOnly: true,
        },
      )
      return read(db)
    })
    const issued = q3(missing)?.issuedOn
    expect(q3(missing)?.holds).toEqual([{ code: 'account_missing', since: issued }])
    expect(q3(toCheck)?.holds).toEqual([
      { code: 'account_to_check', since: '2026-10-02', changedOn: '2026-10-02' },
    ])
    // With the attestation too: the account first, whatever began first (D3 v195's fixed order).
    const both = await inside(async (db) => {
      await db
        .update(t.organisation)
        .set({ billingIbanVerifiedOn: null, billingIbanChangedOn: '2026-12-01' })
        .where(eq(t.organisation.id, HELIANTHE))
      return read(db)
    })
    expect(q3(both)?.holds.map((h) => h.code)).toEqual(['account_to_check', 'attestation_missing'])
    expect(q3(refused)?.holds).toEqual([
      {
        code: 'account_refused',
        since: '2026-11-12',
        changedOn: '2026-10-02',
        reason: 'Le RIB ne porte pas le nom du cabinet.',
      },
    ])
    // Held from its issue, the change before it.
    expect(toCheck.held).toEqual({ count: 1, since: issued })
  })

  it('covers a period whose last day is the agreement’s last, not one ending the day before', async () => {
    const endsOn = async (day: string) =>
      inside(async (db) => {
        await sends(db)
        await db
          .update(t.distributionTerms)
          .set({ status: 'ended', endsOn: day })
          .where(eq(t.distributionTerms.adviserFirmId, HELIANTHE))
        return q3(await read(db))?.holds
      })
    // Q3 ends on 30/09/2026.
    expect(await endsOn('2026-09-30')).toEqual([])
    expect(await endsOn('2026-09-29')).toEqual([
      { code: 'agreement_ended', since: '2026-09-30', endsOn: '2026-09-29' },
    ])
  })

  it('holds a period no agreement covers, and every statement while the agreement is suspended', async () => {
    const ended = await inside(async (db) => {
      await sends(db)
      await db
        .update(t.distributionTerms)
        .set({ status: 'ended', endsOn: '2026-06-30' })
        .where(eq(t.distributionTerms.adviserFirmId, HELIANTHE))
      return read(db)
    })
    expect(q3(ended)?.holds).toEqual([
      { code: 'agreement_ended', since: '2026-07-01', endsOn: '2026-06-30' },
    ])
    const suspended = await inside(async (db, tx) => {
      await sends(db)
      await db
        .update(t.distributionTerms)
        .set({ status: 'suspended' })
        .where(eq(t.distributionTerms.adviserFirmId, HELIANTHE))
      await record(
        tx,
        await kit.as(PEOPLE.middle, 'backoffice', new Date('2026-12-02T09:00:00Z')),
        {
          subjectType: 'organisation',
          subjectId: HELIANTHE,
          action: AGREEMENT_SUSPENDED,
          after: { reason: 'contrôle de son inscription à l’ORIAS' },
          staffOnly: true,
        },
      )
      // The account changed after it: the firm's reason comes first, in D3 v195's fixed order.
      await db
        .update(t.organisation)
        .set({ billingIbanVerifiedOn: null, billingIbanChangedOn: '2026-12-04' })
        .where(eq(t.organisation.id, HELIANTHE))
      return read(db, new Date('2026-12-05T10:00:00Z'))
    })
    expect(q3(suspended)?.holds.map((h) => [h.code, h.since])).toEqual([
      ['agreement_suspended', '2026-12-02'],
      ['account_to_check', '2026-12-04'],
    ])
    expect(q3(suspended)?.holds[0]?.reason).toBe('contrôle de son inscription à l’ORIAS')
    expect(suspended.held).toEqual({ count: 1, since: '2026-12-02' })
  })
})

describe('a read attestation keeps its statements released (the owner, 6 December)', () => {
  it('holds nothing once « Marquer comme lue », and lets the statement be approved', async () => {
    const outcome = await inside(async (db) => {
      const nadia = await kit.as(NADIA, 'partner', NOW)
      const mo = await kit.as(PEOPLE.middle, 'backoffice', NOW)
      value(await validateInvoice(db, nadia, Q3))
      await sends(db)
      value(await markAttestationRead(db, mo, HELIANTHE, 2026, { version: 1 }))
      const [row] = await db
        .select({ status: t.qualityAttestation.status })
        .from(t.qualityAttestation)
        .where(
          and(
            eq(t.qualityAttestation.adviserFirmId, HELIANTHE),
            eq(t.qualityAttestation.year, 2026),
          ),
        )
      const r = await read(db)
      return {
        status: row?.status,
        holds: q3(r)?.holds,
        approved: await approveStatement(db, mo, Q3),
      }
    })
    expect(outcome.status).toBe('read')
    expect(outcome.holds).toEqual([])
    expect(outcome.approved.ok).toBe(true)
  })
})

describe('the gates read the same reasons', () => {
  it('approves on the live reasons, clearing a reason the run stored that no longer holds', async () => {
    const outcome = await inside(async (db) => {
      const nadia = await kit.as(NADIA, 'partner', NOW)
      const mo = await kit.as(PEOPLE.middle, 'backoffice', NOW)
      value(await validateInvoice(db, nadia, Q3))
      await sends(db)
      // Stored by a run made during a suspension since lifted: nothing derives it any more.
      await db
        .update(t.retroStatement)
        .set({ holdReasons: ['agreement_not_in_force'] })
        .where(eq(t.retroStatement.id, Q3))
      const approved = await approveStatement(db, mo, Q3)
      const [row] = await db
        .select({ reasons: t.retroStatement.holdReasons })
        .from(t.retroStatement)
        .where(eq(t.retroStatement.id, Q3))
      return { approved, reasons: row?.reasons }
    })
    expect(outcome.approved.ok).toBe(true)
    expect(outcome.reasons).toEqual([])
  })

  it('clears them at the second approval too, above the threshold', async () => {
    const outcome = await inside(async (db) => {
      const nadia = await kit.as(NADIA, 'partner', NOW)
      const mo = await kit.as(PEOPLE.middle, 'backoffice', NOW)
      const theo = await kit.as(THEO, 'backoffice', NOW)
      await db
        .insert(t.parameter)
        .values({ key: SECOND_APPROVAL_PARAMETER, value: 0 })
        .onConflictDoUpdate({ target: t.parameter.key, set: { value: 0 } })
      value(await validateInvoice(db, nadia, Q3))
      await sends(db)
      await db
        .update(t.retroStatement)
        .set({ holdReasons: ['agreement_not_in_force'] })
        .where(eq(t.retroStatement.id, Q3))
      const first = value(await approveStatement(db, mo, Q3))
      const second = await approveStatement(db, theo, Q3)
      const [row] = await db
        .select({ status: t.retroStatement.status, reasons: t.retroStatement.holdReasons })
        .from(t.retroStatement)
        .where(eq(t.retroStatement.id, Q3))
      return { first: first.status, second: second.ok, row }
    })
    expect(outcome.first).toBe('invoice_received')
    expect(outcome.second).toBe(true)
    expect(outcome.row).toEqual({ status: 'approved', reasons: [] })
  })

  it('refuses to approve a statement held, and to pay one approved once a hold began since', async () => {
    const outcome = await inside(async (db, tx) => {
      const nadia = await kit.as(NADIA, 'partner', NOW)
      const mo = await kit.as(PEOPLE.middle, 'backoffice', NOW)
      value(await validateInvoice(db, nadia, Q3))
      // The run's record lifted, the attestation still not sent: derived, it still holds.
      await db.update(t.retroStatement).set({ holdReasons: [] }).where(eq(t.retroStatement.id, Q3))
      const held = refusal(await approveStatement(db, mo, Q3))
      await sends(db)
      value(await approveStatement(db, mo, Q3))
      // Approved, then the agreement is suspended: the payment waits (D3 v182, 2).
      await db
        .update(t.distributionTerms)
        .set({ status: 'suspended' })
        .where(eq(t.distributionTerms.adviserFirmId, HELIANTHE))
      await record(tx, mo, {
        subjectType: 'organisation',
        subjectId: HELIANTHE,
        action: AGREEMENT_SUSPENDED,
        after: { reason: 'contrôle' },
        staffOnly: true,
      })
      return { held, paid: refusal(await payStatement(db, mo, Q3)) }
    })
    expect(outcome.held).toMatchObject({ status: 409, gate: 'on_hold' })
    expect(outcome.paid).toMatchObject({ status: 409, gate: 'payment_on_hold' })
  })
})
