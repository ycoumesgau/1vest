import { randomUUID } from 'node:crypto'
import { desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { unseal } from '../auth/secrets'
import { requestCode, verifyCode } from '../auth/signIn'
import { withVisitor } from '../db/context'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { createClient } from '../invitations/service'
import { shareClassId } from '../seed/funds'
import { createDraft } from '../subscriptions/service'
import { acknowledgeResult, takeTest } from '../suitability/service'
import { type Kit, openKit, value } from '../test-kit'
import { runPerson } from './example'
import { guidedRun } from './guided'
import { catalogueFor } from './journeys'
import { setLimit } from './limit-testing'
import { runFileOf } from './run-file'
import { startJourney } from './start'
import { PREPARED_STARTS, startsSpent } from './start-cap'

/**
 * J3 « Ouvrir un compte seul » (PRD 50, G3b): the run starts with no client; the visitor signs up
 * (INV-05), at the run's address or at their own (5.7), and the guide finds the account born at
 * its code, never one another visitor or another run made.
 */
const MAILBOX = 'demo.mailbox@example.test'
const CONFIG = {
  secret: 's'.repeat(40),
  portalUrls: {
    investor: 'https://investor.example.test',
    partner: 'https://partner.example.test',
    backoffice: 'https://backoffice.example.test',
  },
  mailbox: MAILBOX,
}
let kit: Kit
const storage = memoryStorage()

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const start = async (visitor: string, journey = 'J3', entry = 'client') =>
  value(await startJourney(kit.db, visitor, { journey, entry }, { mailbox: MAILBOX, storage }))
const read = async (run: string, visitor: string) =>
  (await guidedRun(kit.db, visitor, run)) as NonNullable<Awaited<ReturnType<typeof guidedRun>>>

/** INV-05 then INV-02, in the visitor's browser: the account is born as its code is used. */
async function signUp(visitor: string, email: string) {
  return withVisitor({ visitor, run: null, others: false }, async () => {
    await requestCode(kit.db, CONFIG, {
      audience: 'investor',
      email,
      ip: '203.0.113.31',
      signUp: { firstNames: 'Léa', lastName: 'Exemple', phone: '+33639981234', consent: true },
    })
    const [sent] = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientAddress, email.toLowerCase()))
      .orderBy(desc(t.outboxMessage.createdAt))
      .limit(1)
    const { code } = unseal(CONFIG.secret, sent?.params.sealed as string)
    const opened = await verifyCode(kit.db, CONFIG, {
      audience: 'investor',
      email,
      code: code ?? '',
    })
    if (opened.status !== 'opened') throw new Error(`no account for ${email}`)
    return opened.userId
  })
}

describe('a start of J3', () => {
  it('starts on the sign-up with no client, and finds the account born at the run’s address', async () => {
    const visitor = randomUUID()
    const run = await start(visitor)
    expect([run.step, run.holderId]).toEqual([1, null])
    const first = await read(run.id, visitor)
    expect([first.validated, first.steps[0]?.at]).toEqual([false, '/inscription'])
    const fields = first.steps[0]?.examples?.[0]?.fields ?? {}
    expect([fields.email, fields.lastName]).toEqual([
      run.clientEmail,
      runPerson(run.id).person.lastName,
    ])
    const userId = await signUp(visitor, run.clientEmail as string)
    const found = await read(run.id, visitor)
    expect([found.validated, found.run.holderId !== null, found.file?.userId !== null]).toEqual([
      true,
      true,
      true,
    ])
    // Step 2's pages: the file's blocks for the client the run found.
    const kinds = (found.steps[1]?.examples ?? []).flatMap((p) => p.blocks ?? []).map((b) => b.kind)
    expect(kinds.includes('identity') && kinds.includes('bank_details')).toBe(true)
    // Step 3 waits for their own test of the order (INV-46), never an order alone.
    const holderId = found.run.holderId as string
    const order = value(
      await createDraft(kit.db, await kit.as(userId, 'investor'), {
        holderId,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 3_000_000,
      }),
    )
    expect((await runFileOf(kit.db, { holderId }))?.order?.tested).toBe(false)
    // Two knowledge answers wrong: a warning, which lets the order go on once acknowledged.
    const answers = { K1: 'a', K2: 'c', K3: 'a', K4: 'b', K5: 'c', E1: ['shares', 'funds'] }
    const taken = value(
      await takeTest(
        kit.db,
        await kit.as(userId, 'investor'),
        order.id,
        {
          ...answers,
          E2: '1_2',
          E3: '5k_20k',
          E4: 'no',
          O1: 'yes',
          O2: 'limited',
          O3: 'long_term_growth',
        },
        storage,
      ),
    )
    expect([taken.result, (await runFileOf(kit.db, { holderId }))?.order?.tested]).toEqual([
      'warning',
      false,
    ])
    value(await acknowledgeResult(kit.db, await kit.as(userId, 'investor'), order.id, storage))
    expect((await runFileOf(kit.db, { holderId }))?.order?.tested).toBe(true)
  })

  it('finds the account the visitor opened at their own address, never another’s', async () => {
    const visitor = randomUUID()
    const run = await start(visitor)
    // Another visitor's account: not this run's.
    await signUp(randomUUID(), `lea.autre-${randomUUID().slice(0, 8)}@example.org`)
    expect((await read(run.id, visitor)).validated).toBe(false)
    // An account at another run's address, by the same visitor: that run's, never this one's.
    const other = await start(visitor, 'J2', 'adviser')
    await signUp(visitor, other.clientEmail as string)
    expect((await read(run.id, visitor)).run.holderId).toBe(null)
    const second = await start(visitor)
    await signUp(visitor, `lea.exemple-${randomUUID().slice(0, 8)}@example.org`)
    const found = await read(run.id, visitor)
    expect([found.validated, found.run.holderId !== null]).toEqual([true, true])
    // Kept by the first run that found it: a second run started before is left with none.
    expect((await read(second.id, visitor)).run.holderId).toBe(null)
  })

  it('takes no client an adviser typed, nor an account opened before the start', async () => {
    const visitor = randomUUID()
    const tag = () => randomUUID().slice(0, 8)
    await signUp(visitor, `lea.avant-${tag()}@example.org`)
    const run = await start(visitor)
    // PAR-22 in the same browser, at an address that is no run's: an adviser's client.
    await withVisitor({ visitor, run: null, others: false }, async () =>
      value(
        await createClient(
          kit.db,
          await kit.as((await kit.adviser()).rights.userId, 'partner'),
          {
            secret: 'a'.repeat(64),
            investorUrl: 'https://investor.invalid',
            partnerUrl: 'https://partner.invalid',
            mailbox: MAILBOX,
          },
          {
            entryMode: 'type',
            civility: 'mr',
            firstNames: 'Paul',
            lastName: 'Exemple',
            email: `demo.mailbox+autre-${tag()}@example.test`,
            mobilePhone: '+33639981235',
          },
        ),
      ),
    )
    expect((await read(run.id, visitor)).run.holderId).toBe(null)
    await signUp(visitor, run.clientEmail as string)
    expect((await read(run.id, visitor)).validated).toBe(true)
  })

  it('stops the starts at the cap the CMS sets, and the catalogue says that number', async () => {
    const visitor = randomUUID()
    await setLimit(kit.db, PREPARED_STARTS.visitor.parameter, 1)
    await setLimit(kit.db, PREPARED_STARTS.platform.parameter, 7)
    try {
      expect(await startsSpent(kit.db, visitor, new Date())).toBe(null)
      await start(visitor)
      expect(await startsSpent(kit.db, visitor, new Date())).toBe('mine')
      const full = (await catalogueFor(kit.db, visitor)).journeys.find((j) => j.id === 'J3')?.full
      expect(full).toEqual({ whose: 'mine', perVisitor: 1, perDay: 7 })
    } finally {
      await setLimit(kit.db, PREPARED_STARTS.visitor.parameter, null)
      await setLimit(kit.db, PREPARED_STARTS.platform.parameter, null)
    }
  })

  it('counts a start in the day’s files before its client exists', async () => {
    const visitor = randomUUID()
    for (let i = 0; i < PREPARED_STARTS.visitor.fallback; i++) await start(visitor)
    expect(await startsSpent(kit.db, visitor, new Date())).toBe('mine')
  })
})
