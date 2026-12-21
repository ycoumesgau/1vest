import { describe, expect, it } from 'vitest'
import { markOf, withoutMarks } from './visitor'

/**
 * A visitor's mark never leaves `core` (guided journeys ADR): whoever holds it reads that
 * visitor's mailbox, so a route's answer drops it wherever a read spread a row that carries it.
 */
describe('a route’s answer', () => {
  it('drops every mark, however deep, and keeps the rest', async () => {
    const answer = await withoutMarks(
      Response.json(
        {
          id: 'a',
          visitorId: 'm',
          items: [{ id: 'b', visitorId: 'm', inner: { visitor_id: 'm' } }],
        },
        { status: 201, headers: { 'x-kept': '1' } },
      ),
    )
    expect([answer.status, answer.headers.get('x-kept')]).toEqual([201, '1'])
    expect(await answer.json()).toEqual({ id: 'a', items: [{ id: 'b', inner: {} }] })
  })

  it('leaves an answer that is not JSON as it is', async () => {
    const pdf = new Response('%PDF visitorId', { headers: { 'content-type': 'application/pdf' } })
    expect(await (await withoutMarks(pdf)).text()).toBe('%PDF visitorId')
  })
})

describe('the mark a portal forwards', () => {
  const env = { PORTAL_KEY: 'k'.repeat(40) }
  const mark = '0b6f8a4e-3c1d-4f2a-9e7b-5d4c3b2a1f00'
  const request = (headers: Record<string, string>) =>
    new Request('http://core.test/v1', { headers })
  it('is believed with the portals’ key only, and only as a UUID', () => {
    expect(markOf(request({ 'x-visitor': mark, 'x-portal-key': env.PORTAL_KEY }), env)).toBe(mark)
    expect(markOf(request({ 'x-visitor': mark }), env)).toBeNull()
    expect(markOf(request({ 'x-visitor': 'nope', 'x-portal-key': env.PORTAL_KEY }), env)).toBeNull()
  })
})
