import { desc, eq, max, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getScreening } from '../reads/screening'
import { shareClassId } from '../seed/funds'
import {
  acceptDeclarations,
  act,
  createDraft,
  DECLARATION_GROUPS,
  fill,
  openKid,
} from '../subscriptions/service'
import {
  CLIENT_HOLDER,
  fillPersonFile,
  type Kit,
  openKit,
  PEOPLE,
  refusal,
  submitByHolder,
  value,
} from '../test-kit'
import type { ScreeningProvider } from './screening'
import { relaunchScreening } from './screening-monitor'
import { submitFile } from './service'

/**
 * #807: the acts that screen within their transaction (a file sent, an order signed) ask the
 * provider outside it, so that a slow live provider never holds the register's lock; a refused
 * act asks nothing; a provider that fails is kept as a failure and the act goes on.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

/**
 * A provider that answers nothing and, each time it is asked, tries the register's lock from
 * another connection: `held` counts the questions asked while a transaction held it.
 */
const LISTS = new Date('2026-11-11T00:54:40Z')

function probe(fail = false) {
  const seen = { asked: 0, held: 0, lists: 0 }
  const provider: ScreeningProvider = {
    name: 'opensanctions',
    listsAsOf: async () => {
      seen.lists++
      return LISTS
    },
    match: async () => {
      seen.asked++
      const got = await kit.db.transaction(async (tx) =>
        tx.execute(
          sql`SELECT pg_try_advisory_xact_lock(hashtext('app.timeline_event.register')) AS got`,
        ),
      )
      if (!(got as unknown as { rows: { got: boolean }[] }).rows[0]?.got) seen.held++
      if (fail) throw new Error('connection refused')
      return []
    },
  }
  return { seen, provider }
}

async function newFile(holderId = CLIENT_HOLDER) {
  const [{ version } = { version: 0 }] = await kit.db
    .select({ version: max(t.investorFile.version) })
    .from(t.investorFile)
    .where(eq(t.investorFile.holderId, holderId))
  await kit.db
    .update(t.investorFile)
    .set({ isCurrent: null })
    .where(eq(t.investorFile.holderId, holderId))
  const [file] = await kit.db
    .insert(t.investorFile)
    .values({ holderId, version: (version ?? 0) + 1, isCurrent: 'yes' })
    .returning()
  const made = file as typeof t.investorFile.$inferSelect
  await fillPersonFile(kit.db, made)
  return made
}

const runsOf = (fileId: string) =>
  kit.db
    .select()
    .from(t.screeningRun)
    .where(eq(t.screeningRun.investorFileId, fileId))
    .orderBy(desc(t.screeningRun.createdAt))

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

describe('a file sent (8.2)', () => {
  it('asks the provider outside the transaction, then screens the file within it', async () => {
    const file = await newFile()
    const { seen, provider } = probe()
    const middle = { ...(await kit.middle()), source: 'post' as const }
    expect(value(await submitFile(kit.db, middle, file.id, provider)).status).toBe('submitted')
    expect([seen.asked, seen.held]).toEqual([1, 0])
    const runs = await runsOf(file.id)
    expect(runs.map((r) => [r.provider, r.trigger])).toEqual([['opensanctions', 'file_submitted']])
    // #808: the date of the lists, read once beside the answers, kept on the run.
    expect([seen.lists, runs[0]?.listsAsOf?.toISOString()]).toEqual([1, LISTS.toISOString()])
  })

  it('keeps no date of the lists from the simulated provider, which has none', async () => {
    const file = await newFile()
    const middle = { ...(await kit.middle()), source: 'post' as const }
    value(await submitFile(kit.db, middle, file.id))
    const runs = await runsOf(file.id)
    expect(runs.map((r) => [r.provider, r.listsAsOf])).toEqual([['simulated', null]])
  })

  it('asks outside the transaction when the holder confirms with their code (INV-48)', async () => {
    const file = await newFile()
    const { seen, provider } = probe()
    expect(value(await submitByHolder(kit.db, await kit.client(), file.id, provider)).status).toBe(
      'submitted',
    )
    expect([seen.asked, seen.held]).toEqual([1, 0])
    expect((await runsOf(file.id)).map((r) => r.listsAsOf?.toISOString())).toEqual([
      LISTS.toISOString(),
    ])
  })

  it('asks nothing when the act is refused', async () => {
    const file = await newFile()
    const { seen, provider } = probe()
    // A phone call is not the holder's act (INV-48): refused before any screening.
    const phone = { ...(await kit.middle()), source: 'phone' as const }
    expect(refusal(await submitFile(kit.db, phone, file.id, provider))).toMatchObject({
      status: 409,
    })
    expect([seen.asked, seen.lists]).toEqual([0, 0])
    expect(await runsOf(file.id)).toEqual([])
  })

  it('keeps a provider that fails as a failure, asked once and outside, and the file goes', async () => {
    const file = await newFile()
    const { seen, provider } = probe(true)
    const before = await kit.db.select({ id: t.screeningFailure.id }).from(t.screeningFailure)
    const middle = { ...(await kit.middle()), source: 'email' as const }
    expect(value(await submitFile(kit.db, middle, file.id, provider)).status).toBe('submitted')
    // Nothing answered, so no run to date: the catalogue is not read either.
    expect([seen.asked, seen.held, seen.lists]).toEqual([1, 0, 0])
    expect(await runsOf(file.id)).toEqual([])
    const after = await kit.db
      .select({ trigger: t.screeningFailure.trigger, holder: t.screeningFailure.holderId })
      .from(t.screeningFailure)
    expect(after.length).toBe(before.length + 1)
    expect(after.some((f) => f.trigger === 'file_submitted' && f.holder === CLIENT_HOLDER)).toBe(
      true,
    )
  })
})

describe('an order signed (INV-50)', () => {
  it('asks the provider outside the transaction, and the run names the order', async () => {
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 3_000_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    value(
      await fill(kit.db, await kit.client(), draft.id, { answers: { paymentMethod: 'transfer' } }),
    )
    value(await act(kit.db, await kit.client(), draft.id, 'complete'))
    value(
      await act(kit.db, await kit.adviser(), draft.id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    value(await openKid(kit.db, await kit.client(), draft.id, '2026-02'))
    value(await acceptDeclarations(kit.db, await kit.client(), draft.id, DECLARATION_GROUPS))
    const { seen, provider } = probe()
    value(await kit.sign(await kit.client(), draft.id, { screening: provider }))
    expect(seen.asked > 0 && seen.held === 0).toBe(true)
    const runs = await kit.db
      .select({ subscription: t.screeningRun.subscriptionId, provider: t.screeningRun.provider })
      .from(t.screeningRun)
      .where(eq(t.screeningRun.subscriptionId, draft.id))
    expect(runs.length > 0 && runs.every((r) => r.provider === 'opensanctions')).toBe(true)
  })
})

describe('« Relancer un criblage » (#808)', () => {
  it('keeps the date of the lists the provider answered against', async () => {
    const { seen, provider } = probe()
    const w = await kit.as(PEOPLE.compliance, 'backoffice')
    const done = value(await relaunchScreening(kit.db, w, CLIENT_HOLDER, provider))
    expect(done.subjects.length > 0 && seen.held === 0).toBe(true)
    const [run] = await kit.db
      .select({ lists: t.screeningRun.listsAsOf, trigger: t.screeningRun.trigger })
      .from(t.screeningRun)
      .orderBy(desc(t.screeningRun.createdAt))
      .limit(1)
    expect([run?.trigger, run?.lists?.toISOString()]).toEqual(['manual', LISTS.toISOString()])
    // The provider's box says them too: « Listes du 11/11/2026 » under the last exchange.
    const page = value(await getScreening(kit.db, w.rights, { provider }))
    expect(page.provider.listsAsOf?.toISOString()).toBe(LISTS.toISOString())
  })
})
