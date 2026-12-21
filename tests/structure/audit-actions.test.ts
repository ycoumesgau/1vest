import { describe, expect, it } from 'vitest'
import { keys } from '../../packages/i18n/src/index'
import { scanActions } from './audit-actions'

/**
 * BO-91 « Journal d'audit » names the action of every line in both languages: each code `core`
 * writes on the timeline has its label (`bo.audit.action.<code>`), and none is labelled that
 * `core` no longer writes.
 */
describe('the audit log’s actions', () => {
  const { codes: written, unresolved } = scanActions()
  const labelled = (keys as readonly string[])
    .filter((k) => k.startsWith('bo.audit.action.'))
    .map((k) => k.slice('bo.audit.action.'.length))

  it('finds what core writes', () => {
    expect(written.length).toBeGreaterThan(200)
    for (const code of [
      'subscription.created',
      'file.approved',
      'payment.received',
      'staff.read',
      // On the line after `action:`, from a template, from a `const action`.
      'subscription.mandate_signed',
      'fund_event.paid',
      'request.answered_on_behalf',
    ])
      expect(written.includes(code), code).toBe(true)
  })

  it('reads every code core writes: a template or a value it cannot read turns it red', () => {
    expect(unresolved).toEqual([])
  })

  it('labels each code core writes', () => {
    expect(written.filter((code) => !labelled.includes(code))).toEqual([])
  })

  it('labels no code core does not write', () => {
    const own = ['other', 'on_behalf_block']
    expect(labelled.filter((code) => !own.includes(code) && !written.includes(code))).toEqual([])
  })
})
