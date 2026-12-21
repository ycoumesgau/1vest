import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readJson, root } from './helpers'

type VercelConfig = {
  regions?: string[]
  ignoreCommand?: string
  crons?: { path: string; schedule: string }[]
}

const SCHEDULER = 'apps/core/src/app/v1/machine/scheduler'

describe('deployment', () => {
  for (const app of ['core', 'investor', 'partner', 'backoffice']) {
    it(`deploys ${app} from main only, with its functions in Paris`, () => {
      const config = readJson<VercelConfig>(`apps/${app}/vercel.json`)
      expect(config.regions).toEqual(['cdg1'])
      // Vercel skips the build when the command exits 0: every branch but main.
      expect(config.ignoreCommand).toBe('test "$VERCEL_GIT_COMMIT_REF" != "main"')
    })
  }
})

describe('the scheduler (#332, `2026-12-06-scheduler.md`)', () => {
  it('is core’s alone: a portal’s only cron keeps it warm (`2026-12-14-keep-warm.md`)', () => {
    for (const app of ['investor', 'partner', 'backoffice']) {
      // The public sign-in page, every minute: no key, no write, and core warmed by its texts.
      expect([app, readJson<VercelConfig>(`apps/${app}/vercel.json`).crons]).toEqual([
        app,
        [{ path: '/connexion', schedule: '* * * * *' }],
      ])
      // The page the cron calls is the sign-in page itself, rendered: not a redirect, not empty.
      const page = join(root, `apps/${app}/src/app/(public)/connexion/page.tsx`)
      expect(existsSync(page), app).toBe(true)
      const source = readFileSync(page, 'utf8')
      expect([app, source.includes('<SignInPage'), /\bredirect\(/.test(source)]).toEqual([
        app,
        true,
        false,
      ])
    }
  })

  it('calls each scheduler route, and only those, by GET as the scheduler machine', () => {
    const crons = readJson<VercelConfig>('apps/core/vercel.json').crons ?? []
    const routes = readdirSync(join(root, SCHEDULER)).sort()
    expect(crons.map((c) => c.path).sort()).toEqual(routes.map((r) => `/v1/machine/scheduler/${r}`))
    for (const route of routes) {
      const file = join(root, SCHEDULER, route, 'route.ts')
      expect(existsSync(file)).toBe(true)
      const source = readFileSync(file, 'utf8')
      // Vercel's cron sends a GET with `CRON_SECRET` as the bearer: the scheduler's key, for
      // the run its folder names (`api/scheduler.ts` opens it by that run's name in the table).
      expect(source.includes(`export const GET = scheduledRun('${route}')`), route).toBe(true)
      expect(/export const (POST|PUT|PATCH|DELETE)\b/.test(source)).toBe(false)
    }
  })

  it('runs each at its pace: the outbox every five minutes, the summaries and the votes each hour, the files nightly', () => {
    const at = Object.fromEntries(
      (readJson<VercelConfig>('apps/core/vercel.json').crons ?? []).map((c) => [
        c.path.split('/').at(-1),
        c.schedule,
      ]),
    )
    // A retry comes back after 2 then 4 minutes, a sign-in code lives 10 (`backoffMinutes`).
    expect(at.outbox).toBe('*/5 * * * *')
    // An adviser's hour skipped is not sent later that day (`runDailySummaries`).
    expect(at.summaries).toBe('0 * * * *')
    // Once a night, 03:15 or 04:15 in Paris: never during a demonstration.
    expect(at.files).toBe('15 2 * * *')
    // A vote opened for a later day starts in the first hour of that day in Paris (BO-82).
    expect(at.votes).toBe('1 * * * *')
  })
})

describe('no indexing, by a search engine or an AI crawler', () => {
  const apps = ['core', 'investor', 'partner', 'backoffice']
  const robots = (app: string) => readFileSync(join(root, `apps/${app}/public/robots.txt`), 'utf8')

  it('answers every path with X-Robots-Tag noindex, nofollow, on each deployed app', () => {
    for (const app of apps) {
      const config = readJson<{
        headers?: { source: string; headers: { key: string; value: string }[] }[]
      }>(`apps/${app}/vercel.json`)
      const rule = config.headers?.find((h) => h.source === '/(.*)')
      const tag = rule?.headers.find((h) => h.key === 'X-Robots-Tag')?.value ?? ''
      expect([app, tag.includes('noindex'), tag.includes('nofollow')]).toEqual([app, true, true])
    }
  })

  it('serves the same robots.txt on each app: everyone out, the AI crawlers by name', () => {
    for (const app of apps) {
      const text = robots(app)
      expect(text.includes('User-agent: *\nDisallow: /\n'), app).toBe(true)
      expect(text.includes('Allow:'), app).toBe(false)
      for (const bot of ['GPTBot', 'ClaudeBot', 'Google-Extended', 'CCBot', 'PerplexityBot'])
        expect(text.includes(`User-agent: ${bot}\nDisallow: /\n`), `${app} ${bot}`).toBe(true)
      expect(text, app).toBe(robots('core'))
    }
  })

  it('marks the portals’ pages noindex, nofollow in their own head', () => {
    for (const app of ['investor', 'partner', 'backoffice'])
      expect(
        readFileSync(join(root, `apps/${app}/src/app/layout.tsx`), 'utf8').includes(
          'robots: { index: false, follow: false }',
        ),
        app,
      ).toBe(true)
  })
})
