import { describe, expect, it } from 'vitest'
import { outcome, takenFirst, withParam } from './answers'

describe('what a write’s answer becomes on the page', () => {
  it('says nothing went wrong on a success', () => {
    for (const status of [200, 201, 204]) expect(outcome(status, {})).toBe(null)
  })

  it('tells a route core does not serve from a refusal or a missing object', () => {
    expect(outcome(404, {})).toBe('unavailable')
    expect(outcome(404, { error: 'not_found' })).toBe('notfound')
  })

  it('keeps core’s reason for a conflict or an invalid form', () => {
    expect(outcome(409, { error: 'gate' })).toBe('conflict.gate')
    expect(outcome(409, {})).toBe('conflict')
    expect(outcome(400, { error: 'reason_required' })).toBe('invalid.reason_required')
    expect(outcome(422, {})).toBe('invalid')
  })

  // The bodies are `core`'s own (`apps/core/src/api/domain.ts`, `backoffice-rights.db.test.ts`).
  it('names the status a conflict found and the field an invalid form failed on', () => {
    expect(outcome(409, { error: 'wrong_status', status: 'assigned' })).toBe(
      'conflict.wrong_status.assigned',
    )
    expect(outcome(409, { error: 'wrong_status' })).toBe('conflict.wrong_status')
    expect(outcome(409, { error: 'gate', gate: 'checks' })).toBe('conflict.gate.checks')
    expect(outcome(400, { error: 'invalid', fields: { userId: 'not_in_team' } })).toBe(
      'invalid.userId.not_in_team',
    )
    expect(outcome(400, { error: 'invalid' })).toBe('invalid.invalid')
  })

  it('names a session that ended, a role refused, and anything else', () => {
    expect([outcome(401, {}), outcome(403, {}), outcome(429, {}), outcome(500, {})]).toEqual([
      'session',
      'forbidden',
      'limit',
      'failed',
    ])
  })

  it('comes back to the page with one answer, its overlays closed', () => {
    expect(withParam('/operations?ordre=a&simuler=virement&erreur=x', 'fait', 'ok')).toBe(
      '/operations?ordre=a&fait=ok',
    )
    expect(withParam('/souscriptions/a', 'erreur', 'conflict')).toBe(
      '/souscriptions/a?erreur=conflict',
    )
  })

  it('opens a task a colleague took first, and nothing else that was refused', () => {
    const taken = { status: 409, body: { error: 'wrong_status', status: 'assigned' } }
    expect(takenFirst(taken)).toBe(true)
    expect(takenFirst({ status: 409, body: { error: 'wrong_status', status: 'done' } })).toBe(false)
    expect(takenFirst({ status: 404, body: { error: 'not_found' } })).toBe(false)
    expect(takenFirst({ status: 500, body: {} })).toBe(false)
  })
})
