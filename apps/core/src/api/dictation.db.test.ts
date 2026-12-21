import { inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { wavOf } from '../dictation/testing'
import * as t from '../domain/db/schema'
import {
  DICTATION_LONGEST_PARAMETER,
  DICTATION_OFFERED_PARAMETER,
  dictationSettings,
} from '../domain/dictation/settings'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * The dictation's route (dictation ADR) through `/v1/{audience}/dictation`, on a seeded
 * database: offered by the seed once `core` holds the key, for a session of any audience; a
 * phrase transcribed by the provider, faked here; the two parameters changed by an
 * administrator only.
 */
let kit: RouteKit
const tokens: Record<string, string> = {}
const key = 'm'.repeat(32)

beforeAll(async () => {
  kit = await openRoutes()
  tokens.investor = await kit.signIn('client1', 'investor')
  tokens.partner = await kit.signIn('cgp-conseillere', 'partner')
  tokens.backoffice = await kit.signIn('bo-admin', 'backoffice')
  tokens.compliance = await kit.signIn('bo-compliance', 'backoffice')
})
afterAll(async () => {
  vi.unstubAllGlobals()
  await kit.close()
})

async function post(audience: string, token: string, audio: Uint8Array) {
  const module = await import('../app/v1/[audience]/dictation/route')
  const request = new Request(`http://core.test/v1/${audience}/dictation`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'audio/wav' },
    body: new Blob([new Uint8Array(audio)]),
  })
  const response = await module.POST(request, { params: Promise.resolve({ audience }) })
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

describe('the dictation route', () => {
  it('is offered by the seed, for two minutes, once core holds the key', async () => {
    vi.stubEnv('MISTRAL_API_KEY', '')
    const without = await kit.call(
      'GET',
      '[audience]/dictation',
      { audience: 'investor' },
      { token: tokens.investor },
    )
    expect(without).toEqual({ status: 200, body: { offered: false, longestSeconds: 120 } })
    vi.stubEnv('MISTRAL_API_KEY', key)
    for (const audience of ['investor', 'partner', 'backoffice'] as const) {
      const read = await kit.call(
        'GET',
        '[audience]/dictation',
        { audience },
        { token: tokens[audience] },
      )
      expect(read, audience).toEqual({ status: 200, body: { offered: true, longestSeconds: 120 } })
    }
  })

  it('refuses a session of another audience', async () => {
    const read = await kit.call(
      'GET',
      '[audience]/dictation',
      { audience: 'backoffice' },
      { token: tokens.investor },
    )
    expect(read.status).toBe(401)
    const sent = await post('partner', tokens.investor as string, wavOf(1))
    expect(sent.status).toBe(401)
  })

  it('transcribes a phrase for a session, and sends nothing for a refused one', async () => {
    vi.stubEnv('MISTRAL_API_KEY', key)
    const calls: string[] = []
    vi.stubGlobal('fetch', async (url: string | URL | Request) => {
      calls.push(String(url))
      return Response.json({ model: 'voxtral-mini-2602', text: ' Bonjour Camille', segments: [] })
    })
    const sent = await post('partner', tokens.partner as string, wavOf(1))
    expect(sent).toEqual({ status: 200, body: { text: 'Bonjour Camille' } })
    expect(calls).toEqual(['https://api.eu.mistral.ai/v1/audio/transcriptions'])
    const refused = await post('partner', 'x'.repeat(40), wavOf(1))
    expect(refused.status).toBe(401)
    expect(calls).toHaveLength(1)
  })

  it('stops when an administrator turns it off, and lets only an administrator change it', async () => {
    vi.stubEnv('MISTRAL_API_KEY', key)
    // Ten seconds to ten minutes: under, no phrase ends; over, it is a recording.
    for (const value of [5, 601, 90.5, '90']) {
      const bad = await kit.call(
        'PUT',
        '[audience]/parameters/[key]',
        { audience: 'backoffice', key: DICTATION_LONGEST_PARAMETER },
        { token: tokens.backoffice, body: { value } },
      )
      expect(bad.status, String(value)).toBe(400)
    }
    const byCompliance = await kit.call(
      'PUT',
      '[audience]/parameters/[key]',
      { audience: 'backoffice', key: DICTATION_OFFERED_PARAMETER },
      { token: tokens.compliance, body: { value: false } },
    )
    expect(byCompliance.status).toBe(403)
    for (const [name, value] of [
      [DICTATION_LONGEST_PARAMETER, 90],
      [DICTATION_OFFERED_PARAMETER, false],
    ] as const) {
      const changed = await kit.call(
        'PUT',
        '[audience]/parameters/[key]',
        { audience: 'backoffice', key: name },
        { token: tokens.backoffice, body: { value } },
      )
      expect(changed.status, name).toBe(200)
    }
    const read = await kit.call(
      'GET',
      '[audience]/dictation',
      { audience: 'investor' },
      { token: tokens.investor },
    )
    expect(read.body).toEqual({ offered: false, longestSeconds: 90 })
    const sent = await post('investor', tokens.investor as string, wavOf(1))
    expect(sent).toEqual({ status: 503, body: { error: 'dictation_unavailable' } })
  })

  it('is off without its row, and two minutes long without the other, whatever the key', async () => {
    vi.stubEnv('MISTRAL_API_KEY', key)
    await kit.db
      .delete(t.parameter)
      .where(inArray(t.parameter.key, [DICTATION_OFFERED_PARAMETER, DICTATION_LONGEST_PARAMETER]))
    expect(await dictationSettings(kit.db)).toEqual({ offered: false, longestSeconds: 120 })
  })
})
