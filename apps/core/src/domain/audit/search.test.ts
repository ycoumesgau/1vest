import { describe, expect, it } from 'vitest'
import { changesOf, whyOf } from './search'

/** BO-91 « Ce qui a changé »: the coded fields of a line, never what else it wrote. */
describe('changesOf', () => {
  it('says a status that moved, from what it held', () => {
    expect(
      changesOf(
        'subscription.send_to_client',
        { status: 'draft', ownerRole: 'adviser' },
        { status: 'awaiting_investor', ownerRole: 'investor' },
      ),
    ).toEqual([{ field: 'status', from: 'draft', to: 'awaiting_investor' }])
  })

  it('says a field set for the first time, and nothing that stayed', () => {
    expect(changesOf('team.changed_by_house', null, { role: 'team_admin' })).toEqual([
      { field: 'role', from: null, to: 'team_admin' },
    ])
    expect(changesOf('file.reminded', { status: 'update_due' }, { status: 'update_due' })).toEqual(
      [],
    )
  })

  it('names a block’s kind on a block’s own lines only', () => {
    expect(changesOf('file.block_confirmed', null, { kind: 'contact', version: 2 })).toEqual([
      { field: 'kind', from: null, to: 'contact' },
    ])
    expect(changesOf('task.done', null, { kind: 'screening_hit' })).toEqual([])
    // BO-90 « Modifier »: the roles as one value, the second approval as yes or no; only what
    // changed, and nothing from a list that holds anything but codes.
    expect(
      changesOf(
        'access.staff_roles_changed',
        { roles: ['middle_office'], secondApproval: false },
        { roles: ['middle_office', 'sales'], secondApproval: false },
      ),
    ).toEqual([{ field: 'roles', from: 'middle_office', to: 'middle_office sales' }])
    expect(
      changesOf(
        'access.staff_roles_changed',
        { roles: ['middle_office'], secondApproval: false },
        { roles: ['middle_office'], secondApproval: true },
      ),
    ).toEqual([{ field: 'secondApproval', from: 'no', to: 'yes' }])
    expect(
      changesOf('access.staff_roles_changed', null, { roles: ['sales', 'Jean Dupont'] }),
    ).toEqual([])
    // A second approval that is not a yes or a no says nothing.
    expect(
      changesOf('access.staff_roles_changed', { secondApproval: 0 }, { secondApproval: 'oui' }),
    ).toEqual([])
  })

  it('serves no value that is not a code: no address, name, amount or sentence', () => {
    expect(
      changesOf(
        'user.email_changed',
        { status: 'jeanne@exemple.fr' },
        { status: 'Jeanne Dupont', paymentMethod: 2500000, role: 'a'.repeat(65) },
      ),
    ).toEqual([])
  })
})

/** BO-91 « Pourquoi »: a payment's mismatch says its coded reason, and nothing else is read. */
describe('whyOf', () => {
  it('says why a payment is to check, and nothing typed', () => {
    expect(whyOf('payment.mismatch', { status: 'mismatch', reason: 'payer' })).toBe('payer')
    expect(whyOf('payment.mismatch', { reason: 'Mme Dupont, 12 rue' })).toBe(null)
    expect(whyOf('payment.matched', { reason: 'payer' })).toBe(null)
    expect(whyOf('payment.mismatch', null)).toBe(null)
    expect(whyOf('requirement.rejected', { status: 'rejected', code: 'illegible' })).toBe(
      'illegible',
    )
    expect(whyOf('requirement.rejected', { code: 'other' })).toBe(null)
    expect(whyOf('requirement.rejected', { code: 'Pièce floue, 12 rue' })).toBe(null)
    expect(whyOf('requirement.accepted', { code: 'illegible' })).toBe(null)
  })
})
