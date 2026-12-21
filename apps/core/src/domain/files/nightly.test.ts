import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NIGHTLY_UTC, nextPassAt, runsNightly } from './screening-monitor'

/**
 * BO-44's « Chaque nuit à … » and « Prochain passage » (D3 v184): the hour the platform's cron
 * calls the files' run, which holds the screening pass, said where it calls it.
 */
describe('the night’s pass', () => {
  it('is at the hour of the files’ cron, as `core`’s Vercel configuration declares it', () => {
    const config = JSON.parse(readFileSync(join(__dirname, '../../../vercel.json'), 'utf8')) as {
      crons: { path: string; schedule: string }[]
    }
    const files = config.crons.find((c) => c.path === '/v1/machine/scheduler/files')
    expect(files?.schedule).toBe(`${NIGHTLY_UTC.minute} ${NIGHTLY_UTC.hour} * * *`)
  })

  it('comes next tonight before its hour, tomorrow from its hour on', () => {
    expect(nextPassAt(new Date('2026-12-07T15:00:00Z')).toISOString()).toBe(
      '2026-12-08T02:15:00.000Z',
    )
    expect(nextPassAt(new Date('2026-12-08T02:14:59Z')).toISOString()).toBe(
      '2026-12-08T02:15:00.000Z',
    )
    expect(nextPassAt(new Date('2026-12-08T02:15:00Z')).toISOString()).toBe(
      '2026-12-09T02:15:00.000Z',
    )
    // The last night of the year rolls into the next month and year.
    expect(nextPassAt(new Date('2026-12-31T23:00:00Z')).toISOString()).toBe(
      '2027-01-01T02:15:00.000Z',
    )
  })

  it('runs each night on the production deployment only, which Vercel’s cron calls', () => {
    expect(runsNightly({ VERCEL_ENV: 'production' })).toBe(true)
    expect(runsNightly({ VERCEL_ENV: 'preview' })).toBe(false)
    expect(runsNightly({})).toBe(false)
  })
})
