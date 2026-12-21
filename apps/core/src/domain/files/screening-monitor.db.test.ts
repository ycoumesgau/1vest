import { desc, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getScreening, getScreeningRuns, searchScreeningSubjects } from '../reads/screening'
import { lockRegister } from '../register/lock'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, value } from '../test-kit'
import { record } from '../write'
import type { ScreeningProvider } from './screening'
import { relaunchScreening, scheduledScreening } from './screening-monitor'

/**
 * BO-44 « Criblage » (D3 v172 `BO-44-criblage`, `-etats`, `-relancer`): « Relancer un criblage »,
 * a provider that does not answer, the scheduled pass and what the page reads of them.
 */
let kit: Kit
const at = new Date('2026-11-12T09:31:00Z')
const refusal = <T>(o: { ok: true; value: T } | { ok: false; status: number }) =>
  o.ok ? 200 : o.status

const down: ScreeningProvider = {
  name: 'opensanctions',
  match: async () => {
    throw new Error('connection refused')
  },
}
const silent: ScreeningProvider = { name: 'opensanctions', match: () => new Promise(() => {}) }

/**
 * A provider that answers nothing and, each time it is asked, tries the register's lock from
 * another connection: `held` counts the questions asked while a transaction held it.
 */
function probe() {
  const seen = { asked: 0, held: 0 }
  const provider: ScreeningProvider = {
    name: 'opensanctions',
    match: async () => {
      seen.asked++
      // In a transaction of its own: a lock taken there ends with it, whatever connection.
      const got = await kit.db.transaction(async (tx) =>
        tx.execute(
          sql`SELECT pg_try_advisory_xact_lock(hashtext('app.timeline_event.register')) AS got`,
        ),
      )
      if (!(got as unknown as { rows: { got: boolean }[] }).rows[0]?.got) seen.held++
      return []
    },
  }
  return { seen, provider }
}

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const runs = () =>
  kit.db.select().from(t.screeningRun).orderBy(desc(t.screeningRun.createdAt), t.screeningRun.id)

describe('« Relancer un criblage »', () => {
  it('screens the holder now, with who asked it; compliance only', async () => {
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    const middle = await kit.as(PEOPLE.middle, 'backoffice', at)
    expect(refusal(await relaunchScreening(kit.db, middle, CLIENT_HOLDER))).not.toBe(200)
    expect(refusal(await relaunchScreening(kit.db, compliance, 'nope'))).toBe(404)
    const done = value(await relaunchScreening(kit.db, compliance, CLIENT_HOLDER))
    expect([done.hits, done.subjects.length, done.subjects[0]?.kind]).toEqual([0, 1, 'person'])
    const [run] = await runs()
    expect([run?.trigger, run?.requestedBy, run?.ranAt.toISOString()]).toEqual([
      'manual',
      PEOPLE.compliance,
      at.toISOString(),
    ])
    // The line reads « Relancé, par … (vous) » for the one who asked it.
    const read = value(
      await getScreeningRuns(kit.db, compliance.rights, { trigger: 'manual', page: 1 }),
    )
    expect(read.items[0]?.by?.isMe).toBe(true)
    expect(read.items.every((i) => i.trigger === 'manual')).toBe(true)
    // Not the middle office's to read.
    expect(refusal(await getScreeningRuns(kit.db, middle.rights, {}))).toBe(404)
    expect(refusal(await getScreening(kit.db, middle.rights))).toBe(404)
  })

  it('asks the provider while no transaction holds the register', async () => {
    const compliance = await kit.as(
      PEOPLE.compliance,
      'backoffice',
      new Date('2026-11-12T09:33:00Z'),
    )
    const { seen, provider } = probe()
    expect(refusal(await relaunchScreening(kit.db, compliance, CLIENT_HOLDER, provider))).toBe(200)
    expect([seen.asked > 0, seen.held]).toEqual([true, 0])
  })

  it('screens nothing when the provider does not answer, and says so', async () => {
    const compliance = await kit.as(
      PEOPLE.compliance,
      'backoffice',
      new Date('2026-11-12T09:35:00Z'),
    )
    const before = (await runs()).length
    const failed = await relaunchScreening(kit.db, compliance, CLIENT_HOLDER, down)
    expect(failed).toEqual({
      ok: false,
      status: 503,
      error: 'provider_unavailable',
      reason: 'unavailable',
    })
    const later = await kit.as(PEOPLE.compliance, 'backoffice', new Date('2026-11-12T09:36:00Z'))
    const late = await relaunchScreening(kit.db, later, CLIENT_HOLDER, silent, 20)
    expect(late.ok ? null : (late as { reason?: string }).reason).toBe('timeout')
    expect((await runs()).length).toBe(before)
    const lines = await kit.db
      .select({ action: t.timelineEvent.action, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'file.screening_failed'))
    expect(lines.map((l) => l.visible)).toEqual(['no', 'no'])
    // « Fournisseur : En échec », its last error and its last good exchange (state 8).
    const page = value(await getScreening(kit.db, compliance.rights, { provider: down }))
    expect([page.provider.state, page.provider.lastFailure?.reason]).toEqual(['failed', 'timeout'])
    expect(page.provider.lastSuccessAt?.toISOString()).toBe('2026-11-12T09:33:00.000Z')
  })
})

describe('the scheduled pass', () => {
  it('screens the files not screened for the set days, and stops when the provider fails', async () => {
    const night = new Date('2027-06-01T00:00:00Z')
    const system = await kit.as(PEOPLE.admin, 'backoffice', night)
    // Her file is the one screened longest ago; the provider answers for her, then stops.
    const [her] = await kit.db
      .select({ personId: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, CLIENT_HOLDER))
    await kit.db
      .update(t.screeningRun)
      .set({ ranAt: new Date('2020-01-01T00:00:00Z') })
      .where(eq(t.screeningRun.investorFileId, file?.id as string))
    // The provider answers for her, then fails, and is asked no more.
    const calls = { after: 0, failed: false }
    const flaky: ScreeningProvider = {
      name: 'opensanctions',
      match: async (subject) => {
        if (calls.failed) calls.after++
        if (subject.id !== her?.personId) {
          calls.failed = true
          throw new Error('down')
        }
        return []
      },
    }
    const report = await scheduledScreening(kit.db, system, 30, flaky)
    expect(report.screened).toBe(1)
    expect(report.left).toBeGreaterThan(0)
    expect(calls.after).toBe(0)
    // One failure kept for the pass, with its staff-only line on the file.
    const failures = await kit.db
      .select({ trigger: t.screeningFailure.trigger })
      .from(t.screeningFailure)
      .where(eq(t.screeningFailure.at, night))
    expect(failures.map((f) => f.trigger)).toEqual(['scheduled'])
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', night)
    const page = value(await getScreening(kit.db, compliance.rights, { provider: flaky }))
    const pass = page.schedule.lastPass
    expect([pass?.screened, pass?.interrupted, pass?.left]).toEqual([1, 'unavailable', report.left])
    expect(page.schedule.sinceDays).toBe(30)
    // No next pass where no cron calls it; where one does, the next night's hour.
    expect(page.schedule.nextPassAt).toBeNull()
    const next = async () =>
      value(
        await getScreening(kit.db, compliance.rights, {
          provider: flaky,
          nightly: true,
          now: new Date('2026-11-12T09:31:00Z'),
        }),
      ).schedule.nextPassAt?.toISOString() ?? null
    // On production before a build provisioned the scheduler's key, every cron call answers 401.
    expect(await next()).toBeNull()
    const [scheduler] = await kit.db
      .insert(t.serviceAccount)
      .values({ kind: 'scheduler', name: 'Planificateur (test)', keyHash: 'test-digest' })
      .returning({ id: t.serviceAccount.id })
    expect(await next()).toBe('2026-11-13T02:15:00.000Z')
    // Revoked, it opens no run again.
    await kit.db
      .update(t.serviceAccount)
      .set({ revokedAt: night })
      .where(eq(t.serviceAccount.id, scheduler?.id as string))
    expect(await next()).toBeNull()
    await kit.db.delete(t.serviceAccount).where(eq(t.serviceAccount.id, scheduler?.id as string))
    // « Fournisseur : En échec »: the failure shares the instant of the run before it.
    expect(page.provider.state).toBe('failed')
    // « Voir ces criblages »: the runs of that pass, with the days they waited for.
    const theirs = value(
      await getScreeningRuns(kit.db, compliance.rights, { pass: pass?.id as string }),
    )
    expect(theirs.items.length).toBeGreaterThan(0)
    expect(theirs.items.every((i) => i.trigger === 'scheduled' && i.sinceDays === 30)).toBe(true)

    // A pass with nothing due is kept as such (state 10).
    const later = await kit.as(PEOPLE.admin, 'backoffice', new Date('2027-06-01T01:00:00Z'))
    // Each file asked with no lock held; while it runs, the pass says what it has done.
    const { seen, provider } = probe()
    const midway: { screened: number; open: boolean }[] = []
    const watched: ScreeningProvider = {
      name: provider.name,
      match: async (subject) => {
        if (seen.asked === 3) {
          const [row] = await kit.db
            .select({ screened: t.screeningPass.screened, finished: t.screeningPass.finishedAt })
            .from(t.screeningPass)
            .orderBy(desc(t.screeningPass.startedAt))
            .limit(1)
          midway.push({ screened: row?.screened ?? -1, open: row?.finished === null })
        }
        return provider.match(subject)
      },
    }
    const none = await scheduledScreening(kit.db, later, 30, watched)
    expect(none.screened).toBeGreaterThan(0)
    expect([seen.asked > 0, seen.held]).toEqual([true, 0])
    expect(midway.length === 1 && midway[0]?.open === true && (midway[0]?.screened ?? 0) > 0).toBe(
      true,
    )
    const closed = value(await getScreening(kit.db, compliance.rights)).schedule.lastPass
    expect([closed?.running, closed?.screened]).toEqual([false, none.screened])
    const again = await kit.as(PEOPLE.admin, 'backoffice', new Date('2027-06-01T02:00:00Z'))
    const empty = await scheduledScreening(kit.db, again, 30, {
      name: 'opensanctions',
      match: async () => [],
    })
    expect(empty).toEqual({ screened: 0, hits: 0, left: 0 })
    const [last] = await kit.db
      .select()
      .from(t.screeningPass)
      .orderBy(desc(t.screeningPass.startedAt))
      .limit(1)
    expect([last?.due, last?.screened, last?.interrupted]).toEqual([0, 0, null])
  })
})

describe('the search of « Relancer un criblage »', () => {
  it('finds a holder who has a file by name, with its file and its last screening', async () => {
    const [p] = await kit.db
      .select({ last: t.person.lastName })
      .from(t.holder)
      .innerJoin(t.person, eq(t.person.id, t.holder.personId))
      .where(eq(t.holder.id, CLIENT_HOLDER))
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    const found = value(
      await searchScreeningSubjects(kit.db, compliance.rights, (p?.last ?? '').slice(0, 5)),
    )
    const her = found.people.find((x) => x.holderId === CLIENT_HOLDER)
    expect([Boolean(her?.file.id), Boolean(her?.lastRun)]).toEqual([true, true])
    expect(
      value(await searchScreeningSubjects(kit.db, compliance.rights, 'zzzzqq')).people,
    ).toEqual([])
    const middle = await kit.as(PEOPLE.middle, 'backoffice', at)
    expect(refusal(await searchScreeningSubjects(kit.db, middle.rights, 'a'))).toBe(404)
  })
})

describe('two scheduled passes at once', () => {
  it('never screen the same file twice', async () => {
    const first = await kit.as(PEOPLE.admin, 'backoffice', new Date('2027-09-01T00:00:00Z'))
    const second = await kit.as(PEOPLE.admin, 'backoffice', new Date('2027-09-01T00:00:01Z'))
    const slow: ScreeningProvider = {
      name: 'opensanctions',
      match: () => new Promise((done) => setTimeout(() => done([]), 5)),
    }
    const [a, b] = await Promise.all([
      scheduledScreening(kit.db, first, 30, slow),
      scheduledScreening(kit.db, second, 30, slow),
    ])
    expect(a.screened + b.screened).toBeGreaterThan(0)
    const twice = await kit.db.execute(
      sql`SELECT investor_file_id FROM app.screening_run WHERE ran_at >= '2027-09-01' AND trigger = 'scheduled' GROUP BY investor_file_id HAVING count(DISTINCT pass_id) > 1`,
    )
    expect((twice as unknown as { rows: unknown[] }).rows).toEqual([])
  })
})

describe('what a line says, from core', () => {
  it('« Confirmé par le client » only when the holder’s own confirmation submitted the file', async () => {
    const w = await kit.as(PEOPLE.compliance, 'backoffice', new Date('2027-10-01T10:00:00Z'))
    const other = await kit.as(PEOPLE.compliance, 'backoffice', new Date('2027-10-01T11:00:00Z'))
    const [file] = await kit.db
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, CLIENT_HOLDER))
    const [her] = await kit.db
      .select({ personId: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    // Two submissions' runs: one with her confirmation at its instant, one without.
    for (const at of [w, other]) {
      await kit.db.insert(t.screeningRun).values({
        personId: her?.personId as string,
        investorFileId: file?.id as string,
        provider: 'opensanctions',
        trigger: 'file_submitted',
        ranAt: at.now,
        hitCount: 0,
      })
    }
    await kit.db.transaction(async (tx) => {
      await lockRegister(tx)
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: file?.id as string,
        holderId: CLIENT_HOLDER,
        action: 'file.confirmed_by_holder',
        after: { method: 'email_code' },
      })
    })
    const read = value(
      await getScreeningRuns(kit.db, w.rights, {
        trigger: 'file_submitted',
        holder: CLIENT_HOLDER,
        since: new Date('2027-10-01T00:00:00Z'),
      }),
    )
    expect(read.items.map((i) => [i.ranAt.toISOString(), i.confirmedByHolder])).toEqual([
      ['2027-10-01T11:00:00.000Z', false],
      ['2027-10-01T10:00:00.000Z', true],
    ])
  })

  it('marks every entry of the demonstration’s provider as an example, a live one’s not', async () => {
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    for (const provider of ['opensanctions', 'simulated']) {
      const [run] = await kit.db
        .insert(t.screeningRun)
        .values({
          personId: seedId('person', 'client-1'),
          provider,
          trigger: 'manual',
          ranAt: new Date('2030-01-01T10:00:00Z'),
          hitCount: 1,
        })
        .returning({ id: t.screeningRun.id })
      await kit.db.insert(t.screeningHit).values({
        runId: run?.id as string,
        providerEntityId: `Q-${provider}`,
        name: 'Entry',
        scoreBp: 8000,
        topics: ['role.pep'],
      })
    }
    const read = value(
      await getScreeningRuns(kit.db, compliance.rights, {
        since: new Date('2030-01-01T00:00:00Z'),
        perPage: 100,
      }),
    )
    expect(read.items.flatMap((i) => i.hits.map((h) => [i.provider, h.example])).sort()).toEqual([
      ['opensanctions', false],
      ['simulated', true],
    ])
  })

  it('pages by 8, or by up to 100 for the drawer’s result', async () => {
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    const total = value(await getScreeningRuns(kit.db, compliance.rights, {})).total
    expect(total).toBeGreaterThan(8)
    const eight = value(await getScreeningRuns(kit.db, compliance.rights, {}))
    const many = value(await getScreeningRuns(kit.db, compliance.rights, { perPage: 500 }))
    expect([eight.items.length, eight.perPage]).toEqual([8, 8])
    expect([many.items.length, many.perPage]).toEqual([Math.min(total, 100), 100])
  })
})
