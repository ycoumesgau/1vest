// The copilot's name, from the person's staff roles (D0 v103, #446).
import { describe, expect, it } from 'vitest'
import { copilotOf } from './copilot'

describe('copilotOf', () => {
  it('takes the middle office first, then compliance, then sales', () => {
    expect(copilotOf('backoffice', { staffRoles: ['sales', 'middle_office'] })).toBe(
      'middle_office',
    )
    expect(copilotOf('backoffice', { staffRoles: ['sales', 'compliance'] })).toBe('compliance')
    expect(copilotOf('backoffice', { staffRoles: ['sales'] })).toBe('sales')
  })

  it('names none for an administrator alone, nor outside the back office', () => {
    expect(copilotOf('backoffice', { staffRoles: ['admin'] })).toBe(undefined)
    expect(copilotOf('partner', { staffRoles: ['middle_office'] })).toBe(undefined)
  })
})
