import { describe, expect, it } from 'vitest'
import { startedByOf } from '.'

const at = new Date('2026-12-07T18:57:00.000Z')

describe('the origin of an institutional order (#910)', () => {
  it('names the client’s team member who started it, and when', () => {
    expect(
      startedByOf(
        { channel: 'institutional', initiatorUserId: 'u1', createdAt: at },
        { id: 'u1', name: 'Hugues Montclar', audience: 'investor' },
      ),
    ).toEqual({ by: 'client', userId: 'u1', name: 'Hugues Montclar', at: at.toISOString() })
  })

  it('says 1vest, never a staff name, when sales started it', () => {
    expect(
      startedByOf(
        { channel: 'institutional', initiatorUserId: 's1', createdAt: at },
        { id: 's1', name: 'Grégoire Aubertin-Lesueur', audience: 'backoffice' },
      ),
    ).toEqual({ by: 'onevest' })
    expect(
      startedByOf({ channel: 'institutional', initiatorUserId: 'gone', createdAt: at }, undefined),
    ).toEqual({ by: 'onevest' })
  })

  it('is none for another channel', () => {
    expect(
      startedByOf(
        { channel: 'direct', initiatorUserId: 'u1', createdAt: at },
        { id: 'u1', name: 'Camille Vasseur', audience: 'investor' },
      ),
    ).toBe(null)
  })
})
