import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { SIGN_IN_HELP_CEILING, SIGN_IN_HELP_PER_ADDRESS } from '../auth/help-limits'
import { LIVE_DAILY, LIVE_NIGHTLY, LIVE_PER_ACCOUNT, LIVE_TOTAL } from '../files/live-screening'
import {
  EMAILS_DEFAULT,
  EMAILS_PARAMETER,
  OUTSIDE_EMAILS_DEFAULT,
  OUTSIDE_EMAILS_PARAMETER,
} from '../outbox/outside'
import { PUSHES_PER_DAY_DEFAULT, PUSHES_PER_DAY_PARAMETER } from '../outbox/push-parameters'
import { parameterCheck } from '../parameters/service'
import { CAPS, CEILINGS } from './caps'
import { LIMIT_MAX } from './limit-value'
import { DEMO_LIMIT_KEYS, DEMO_LIMITS } from './limits'
import { PREPARED_STARTS } from './start-cap'

/**
 * The caps of the demo the CMS sets (guards ADR, « Every cap is set in the CMS only »): every one the code
 * enforces is listed once, with its code's value, and none is a house parameter of BO-94.
 */
describe('the caps of the demo', () => {
  const enforced = [
    { parameter: EMAILS_PARAMETER, fallback: EMAILS_DEFAULT },
    { parameter: OUTSIDE_EMAILS_PARAMETER, fallback: OUTSIDE_EMAILS_DEFAULT },
    { parameter: PUSHES_PER_DAY_PARAMETER, fallback: PUSHES_PER_DAY_DEFAULT },
    ...Object.values(CAPS),
    ...Object.values(CEILINGS),
    PREPARED_STARTS.visitor,
    PREPARED_STARTS.platform,
    SIGN_IN_HELP_PER_ADDRESS,
    SIGN_IN_HELP_CEILING,
    LIVE_PER_ACCOUNT,
    LIVE_DAILY,
    LIVE_NIGHTLY,
    LIVE_TOTAL,
  ].map(({ parameter, fallback }) => ({ parameter, fallback }))

  it('lists every cap the code enforces, once, with the code’s value', () => {
    expect(DEMO_LIMITS.map(({ parameter, fallback }) => ({ parameter, fallback }))).toEqual(
      enforced,
    )
    expect(DEMO_LIMIT_KEYS.size).toBe(DEMO_LIMITS.length)
  })

  it('finds no cap key in the domain’s code that the list misses', () => {
    const domain = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
    const keys = new Set<string>()
    for (const entry of readdirSync(domain, { recursive: true, encoding: 'utf8' })) {
      if (!entry.endsWith('.ts') || entry.endsWith('.test.ts')) continue
      const source = readFileSync(path.join(domain, entry), 'utf8')
      for (const m of source.matchAll(
        /'((?:demo|screening)\.[a-z_]+_(?:per_day|per_night|total))'/g,
      ))
        keys.add(m[1] as string)
    }
    expect(keys.size).toBeGreaterThan(20)
    expect([...keys].filter((k) => !DEMO_LIMIT_KEYS.has(k))).toEqual([])
  })

  it('describes each, with a value the CMS can hold', () => {
    for (const l of DEMO_LIMITS) {
      expect(l.description.length > 20, l.parameter).toBe(true)
      expect(Number.isInteger(l.fallback) && l.fallback > 0 && l.fallback <= LIMIT_MAX).toBe(true)
    }
  })

  it('makes none a house parameter: BO-94 has no check for any', () => {
    expect(DEMO_LIMITS.filter((l) => parameterCheck(l.parameter) !== undefined)).toEqual([])
  })
})
