import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import {
  judge,
  judgeRun,
  PORTALS,
  pagesFor,
  pagesOfRun,
  pool,
  shardOf,
} from '../../scripts/accessibility.mjs'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import { commandOf, configProblems, jobsFor, parseShard } from '../../scripts/verify.mjs'
import { readJson, root } from './helpers'

type Step = { name: string; run: string; group?: string; shardArg?: string }
type Config = { fast: Step[]; full: Step[]; shards?: Record<string, number> }
type Job = { group: string; shard: string }

const config = readJson<Config>('verify.config.json')
const small: Config = {
  fast: [{ name: 'lint', run: 'lint' }],
  full: [
    { name: 'db', run: 'test db', group: 'database', shardArg: '--shard' },
    { name: 'build', run: 'build', group: 'build' },
    { name: 'audit', run: 'audit', group: 'build', shardArg: '--shard' },
  ],
  shards: { database: 2, build: 3 },
}

describe('the shards of verify.mjs', () => {
  it('lists one CI job per group, and one per shard of a group in shards', () => {
    expect(jobsFor(small, 'full')).toEqual([
      { group: 'main', shard: '' },
      { group: 'database', shard: '1/2' },
      { group: 'database', shard: '2/2' },
      { group: 'build', shard: '1/3' },
      { group: 'build', shard: '2/3' },
      { group: 'build', shard: '3/3' },
    ])
    expect(jobsFor(small, 'fast')).toEqual([{ group: 'main', shard: '' }])
  })

  it('reads a shard i/n with 1 <= i <= n, and nothing else', () => {
    expect(parseShard('2/3')).toEqual({ index: 2, count: 3 })
    expect(
      ['', '0/3', '4/3', '3', '1/0', '1/3x', ' 1/3', '-1/3', undefined].map(parseShard),
    ).toEqual(Array(9).fill(null))
  })

  it('gives the shard to a step that splits its work, and runs any other whole', () => {
    const [db, build] = small.full as [Step, Step]
    expect(commandOf(db, '1/2')).toBe('test db --shard=1/2')
    expect(commandOf(build, '1/2')).toBe('build')
    expect(commandOf(db, '')).toBe('test db')
  })

  it('refuses shards that are not a whole number, or a group in shards whose steps do not split', () => {
    expect(configProblems(small)).toEqual([])
    expect(configProblems({ ...small, shards: { database: 0 } })).toHaveLength(1)
    expect(configProblems({ ...small, shards: { database: 1.5 } })).toHaveLength(1)
    expect(configProblems({ ...small, shards: { main: 2 } })).toHaveLength(1)
    expect(configProblems({ ...small, shards: { nowhere: 2 } })).toHaveLength(1)
  })

  it("holds the repository's config valid, its database and accessibility in shards", () => {
    expect(configProblems(config)).toEqual([])
    const sharded = jobsFor(config, 'full').filter((job: Job) => job.shard)
    expect(new Set(sharded.map((job: Job) => job.group))).toEqual(new Set(['database', 'build']))
  })

  it('refuses a shard without its group, or one the group is not split into', () => {
    const verify = (...args: string[]) =>
      spawnSync('node', ['scripts/verify.mjs', '--full', ...args], { cwd: root, encoding: 'utf8' })
    for (const args of [
      ['--shard', '1/2'],
      ['--group', 'database', '--shard', '1/2'],
      ['--group', 'main', '--shard', '1/2'],
      ['--group', 'database', '--shard', '3/2'],
    ]) {
      const run = verify(...args)
      expect([run.status, run.stderr.includes('--shard')], args.join(' ')).toEqual([1, true])
    }
  })

  it('gives each step that splits its work the shard of the job, and runs the others whole', () => {
    // A stand-in for pnpm that only succeeds: verify prints each command before it runs it.
    const bin = mkdtempSync(join(tmpdir(), 'verify-shard-'))
    writeFileSync(join(bin, 'pnpm'), '#!/bin/sh\nexit 0\n')
    chmodSync(join(bin, 'pnpm'), 0o755)
    const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` }
    const run = (group: string, shard: string) =>
      spawnSync('node', ['scripts/verify.mjs', '--full', '--group', group, '--shard', shard], {
        cwd: root,
        env,
        encoding: 'utf8',
      }).stdout
    expect(run('database', '1/3')).toContain(
      'verify: pnpm exec vitest run --project core-db --shard=1/3\n',
    )
    expect(run('database', '')).toContain('verify: pnpm exec vitest run --project core-db\n')
  })

  it("runs CI's jobs from the list of jobs, on pull requests and on merge_group", () => {
    const workflow = parse(readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8'))
    expect(Object.keys(workflow.on).sort()).toEqual(['merge_group', 'pull_request'])
    expect(
      workflow.jobs.groups.steps.some((s: { run?: string }) => s.run?.includes('--list-jobs')),
    ).toBe(true)
    expect(workflow.jobs.run.strategy.matrix.include).toMatch(/needs\.groups\.outputs\.list/)
    expect(workflow.jobs.run.steps.at(-1).run).toBe(
      'node scripts/verify.mjs --full --group "$GROUP" --shard "$SHARD"',
    )
    expect([workflow.jobs.run.env.GROUP, workflow.jobs.run.env.SHARD]).toEqual([
      expect.stringMatching(/^\$\{\{ matrix\.group \}\}$/),
      expect.stringMatching(/^\$\{\{ matrix\.shard \}\}$/),
    ])
    // The one required check: its name is what the ruleset requires.
    expect(workflow.jobs.verify.name).toBe('Verify')
  })
})

describe('the accessibility test in shards', () => {
  const all = (
    pagesFor('http://g', { investor: 'http://i', partner: 'http://p' }) as { id: string }[]
  ).map((p) => p.id)
  const shards = [1, 2, 3].map((index) => shardOf(all, { index, count: 3 }) as string[])

  it('splits the pages into shards that cover every page once', () => {
    expect(shards.flat().sort()).toEqual([...all].sort())
    expect(new Set(shards.flat()).size).toBe(all.length)
    expect(shards.every((s) => s.length >= Math.floor(all.length / 3))).toBe(true)
    expect(shardOf(all, null)).toEqual(all)
  })

  it('judges a known entry on the pages of its shard, and one that names no page in every shard', () => {
    const page = shards[0]?.[0] as string
    const known = { rule: 'color-contrast', target: '.iv-a', page, issue: 1, expires: '2026-12-10' }
    const found = [{ page, rule: 'color-contrast', target: '.iv-a', impact: 'serious' }]
    // In its shard: present passes, absent is stale.
    expect(judge(found, [known], '2026-11-30', shards[0], all).ok).toBe(true)
    expect(judge([], [known], '2026-11-30', shards[0], all).stale).toHaveLength(1)
    // In another shard: not stale for want of a page it does not audit.
    expect(judge([], [known], '2026-11-30', shards[1], all).ok).toBe(true)
    // Naming no page of the run: stale in every shard.
    const nowhere = { ...known, page: 'gallery/' }
    expect(shards.map((s) => judge([], [nowhere], '2026-11-30', s, all).stale.length)).toEqual([
      1, 1, 1,
    ])
  })

  it('audits the pages of its shard only, and refuses a shard with none', () => {
    const list = (shard: string) =>
      JSON.parse(
        spawnSync('node', ['scripts/accessibility.mjs', '--list', `--shard=${shard}`], {
          cwd: root,
          encoding: 'utf8',
        }).stdout,
      ) as string[]
    const urls = Object.fromEntries((PORTALS as string[]).map((app) => [app, `http://${app}`]))
    const every = (pagesFor('http://gallery', urls) as { id: string }[]).map((p) => p.id)
    const parts = [list('1/3'), list('2/3'), list('3/3')]
    expect(parts.map((part) => part.length)).toEqual(
      [1, 2, 3].map((index) => shardOf(every, { index, count: 3 }).length),
    )
    expect(parts.flat().sort()).toEqual([...every].sort())
    expect(() =>
      pagesOfRun('http://gallery', urls, { index: 1, count: every.length + 1 }),
    ).not.toThrow()
    expect(() =>
      pagesOfRun('http://gallery', urls, { index: every.length + 1, count: every.length + 1 }),
    ).toThrow(/holds no page/)
  })

  it("judges a run's shard against every page of the run, as main() does", () => {
    const urls = Object.fromEntries((PORTALS as string[]).map((app) => [app, `http://${app}`]))
    const first = pagesOfRun('http://gallery', urls, { index: 1, count: 3 })
    const second = pagesOfRun('http://gallery', urls, { index: 2, count: 3 })
    const page = first.pages[0].id as string
    const known = { rule: 'color-contrast', target: '.iv-a', page, issue: 1, expires: '2026-12-10' }
    const found = [{ page, rule: 'color-contrast', target: '.iv-a', impact: 'serious' }]
    expect(judgeRun(found, [known], '2026-11-30', first).ok).toBe(true)
    // The shard that does not audit the page does not call the entry stale.
    expect(judgeRun([], [known], '2026-11-30', second).ok).toBe(true)
  })

  it('refuses a shard or a concurrency it cannot read, before it starts anything', () => {
    for (const arg of ['--shard=0/3', '--shard=x', '--concurrency=0', '--concurrency=two']) {
      const run = spawnSync('node', ['scripts/accessibility.mjs', arg], {
        cwd: root,
        encoding: 'utf8',
      })
      expect([run.status, /--(shard|concurrency)/.test(run.stderr)], arg).toEqual([1, true])
    }
  })

  it('audits pages a few at a time, keeps their order, and stops at the first failure', async () => {
    let running = 0
    let most = 0
    const work = async (n: number) => {
      running++
      most = Math.max(most, running)
      await new Promise((r) => setTimeout(r, 5 - (n % 3)))
      running--
      return n * 10
    }
    expect(await pool([1, 2, 3, 4, 5, 6, 7], 3, work)).toEqual([10, 20, 30, 40, 50, 60, 70])
    expect(most).toBe(3)
    const started: number[] = []
    const failing = pool([1, 2, 3, 4, 5, 6], 2, async (n: number) => {
      started.push(n)
      await new Promise((r) => setTimeout(r, 2))
      if (n === 2) throw new Error('page 2')
      return n
    })
    await expect(failing).rejects.toThrow('page 2')
    expect(started.length < 6).toBe(true)
  })
})
