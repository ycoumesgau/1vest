import { describe, expect, it } from 'vitest'
import { amountOfEuros, gesturesOf, type LpInvitationRow, typedOfMinor } from './lp-invitations'

describe('BO-23 « Montant envisagé », typed in euros', () => {
  it('reads spaces, a comma or a point, and gives minor units', () => {
    expect(amountOfEuros('2 000 000')).toBe(200_000_000)
    expect(amountOfEuros('2 000 000 €')).toBe(200_000_000)
    expect(amountOfEuros('1500,5')).toBe(150_050)
    expect(amountOfEuros('1500.25')).toBe(150_025)
  })

  it('is null when empty, false when it is no amount', () => {
    expect(amountOfEuros('  ')).toBeNull()
    expect(amountOfEuros('deux millions')).toBe(false)
    expect(amountOfEuros('0')).toBe(false)
    expect(amountOfEuros('1,234')).toBe(false)
  })
})

describe('BO-23 « Inviter » on a row: the amount typed back', () => {
  it('reads back what it prefills, in both languages', () => {
    for (const locale of ['fr', 'en'] as const)
      for (const minor of [200_000_000, 250_000_050, 99, 123_456_789])
        expect(amountOfEuros(typedOfMinor(minor, locale)), `${locale} ${minor}`).toBe(minor)
  })
})

describe('BO-23 « Invitations envoyées », the gestures of a row (D3 v226 frame 6)', () => {
  const row = (state: LpInvitationRow['state']) => ({ state }) as LpInvitationRow
  it('invites a row to invite, sends again or revokes a sent one, sends again an expired one', () => {
    expect(gesturesOf(row('to_invite'))).toEqual(['invite'])
    expect(gesturesOf(row('sent'))).toEqual(['resend', 'revoke'])
    expect(gesturesOf(row('expired'))).toEqual(['resend'])
  })

  it('opens an accepted one, and leaves a revoked one with no gesture', () => {
    expect(gesturesOf(row('accepted'))).toEqual(['open'])
    expect(gesturesOf(row('revoked'))).toEqual([])
  })
})
