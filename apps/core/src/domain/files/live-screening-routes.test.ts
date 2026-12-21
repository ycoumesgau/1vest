import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Every route that screens passes the platform's provider (`screeningProvider`): the domain's
 * default stays the demonstration's, for the seed, the reset, the checkpoints and the tests, so a
 * route that forgot it would screen with fixed answers while the key is set. Read in the code
 * without its comments: each call that screens holds `screeningProvider(` in its own arguments,
 * or in the object it is given (`via`).
 */
const CORE = join(__dirname, '../..')
type Call = { call: string; via?: string }
const ROUTES: Record<string, Call[]> = {
  'app/v1/[audience]/files/[id]/actions/[action]/route.ts': [
    { call: 'submitFile(' },
    { call: 'confirmFile(' },
  ],
  'app/v1/[audience]/screening-runs/route.ts': [{ call: 'relaunchScreening(' }],
  'app/v1/[audience]/screening/route.ts': [{ call: 'getScreening(' }],
  'app/v1/[audience]/schedule/run/route.ts': [{ call: 'runFileSchedule(' }],
  'app/v1/[audience]/subscriptions/[id]/actions/[action]/route.ts': [
    { call: 'act(', via: 'screening: screeningProvider(' },
  ],
  'api/scheduler.ts': [{ call: 'runScheduled(', via: 'provider: screeningProvider(' }],
}

/**
 * The routes a user calls count the query on the caller's account (its share of the day, and
 * BO-44's « Lancer » held once it is spent); the scheduler's pass alone has none.
 */
const NO_ACCOUNT = ['api/scheduler.ts']

const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')

/** The text between a call's parentheses, its nested ones included. */
function argumentsOf(text: string, call: string): string[] {
  const found: string[] = []
  let from = text.indexOf(call)
  while (from >= 0) {
    let depth = 1
    let i = from + call.length
    for (; i < text.length && depth > 0; i++) {
      if (text[i] === '(') depth++
      else if (text[i] === ')') depth--
    }
    found.push(text.slice(from + call.length, i - 1))
    from = text.indexOf(call, i)
  }
  return found
}

describe('the routes that screen', () => {
  for (const [file, calls] of Object.entries(ROUTES)) {
    it(`${file} screens with the platform's provider`, () => {
      const text = code(readFileSync(join(CORE, file), 'utf8'))
      for (const { call, via } of calls) {
        const args = argumentsOf(text, call)
        expect(args.length > 0, call).toBe(true)
        if (via) expect(text.includes(via), via).toBe(true)
        else for (const a of args) expect(a.includes('screeningProvider('), call).toBe(true)
      }
      if (NO_ACCOUNT.includes(file)) return
      const providers = argumentsOf(text, 'screeningProvider(')
      expect(providers.length > 0).toBe(true)
      for (const a of providers) expect(/^[^,]+,\s*[\w.]+\.userId$/.test(a.trim()), a).toBe(true)
    })
  }
})

describe('BO-44’s read', () => {
  it('gives the next pass where the platform’s cron calls it (`runsNightly`)', () => {
    const text = code(readFileSync(join(CORE, 'app/v1/[audience]/screening/route.ts'), 'utf8'))
    const [args] = argumentsOf(text, 'getScreening(')
    expect(/nightly:\s*runsNightly\(\)/.test(args ?? '')).toBe(true)
  })
})
