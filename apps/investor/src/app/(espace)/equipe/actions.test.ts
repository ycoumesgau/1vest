import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for (INV-72's team routes): each write is recorded, and answers what the test set.
const writes: { path: string; body: unknown }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 201, body: {} }
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  write: async (path: string, body: unknown) => {
    writes.push({ path, body })
    return answer
  },
}))

const { askTeamCode, confirmTeamAct, confirmReview, resendInvitation } = await import('./actions')
type Act = Parameters<typeof confirmTeamAct>[0]

const MEMBER = {
  name: 'Mathilde Roche',
  email: 'demo+m.roche@x.test',
  outside: true,
  role: 'viewer' as const,
  subscriptionId: 'sub-1',
  endsOn: '2027-06-30',
  locale: 'fr' as const,
}

beforeEach(() => {
  writes.length = 0
  answer = { status: 201, body: {} }
})

describe('INV-72 the team, as sent to core', () => {
  it('asks the code for the act, rebuilt field by field: what the browser adds is not sent', async () => {
    answer = { status: 201, body: { to: 'h•••@x.test' } }
    const act = {
      act: 'invite',
      member: { ...MEMBER, message: 'injected', reason: 'x', evidenceDocumentId: 'doc-1' },
    } as unknown as Act
    expect(await askTeamCode('group-1', act)).toMatchObject({ ok: true, to: 'h•••@x.test' })
    expect(writes).toEqual([
      {
        path: 'client-groups/group-1/team/code',
        body: {
          act: 'invite',
          member: {
            role: 'viewer',
            clientGroupId: null,
            holderId: null,
            subscriptionId: 'sub-1',
            endsOn: '2027-06-30',
            name: 'Mathilde Roche',
            email: 'demo+m.roche@x.test',
            outside: true,
            personId: null,
            locale: 'fr',
          },
        },
      },
    ])
  })

  it('sends each act to its route with the code', async () => {
    answer = { status: 200, body: {} }
    const to = { role: 'preparer' as const, holderId: 'h-1' }
    expect(await confirmTeamAct({ act: 'end', grantId: 'g-1' }, '123456')).toEqual({ ok: true })
    expect(await confirmTeamAct({ act: 'change', grantId: 'g-1', to }, '123456')).toEqual({
      ok: true,
    })
    expect(
      await confirmTeamAct({ act: 'cancel_invitation', invitationId: 'i-1' }, '123456'),
    ).toEqual({ ok: true })
    answer = { status: 201, body: {} }
    expect(await confirmTeamAct({ act: 'invite', member: MEMBER }, '123456')).toEqual({ ok: true })
    expect(writes.map((w) => w.path)).toEqual([
      'grants/g-1/actions/end',
      'grants/g-1/actions/change',
      'invitations/i-1/actions/revoke',
      'invitations',
    ])
    expect(writes[1]?.body).toEqual({
      to: {
        role: 'preparer',
        clientGroupId: null,
        holderId: 'h-1',
        subscriptionId: null,
        endsOn: null,
      },
      code: '123456',
    })
  })

  it('makes no call for an id that is not one, an act the screen does not make, or a code that is not six digits', async () => {
    const bad: [string, Act, string][] = [
      ['group-1', { act: 'end', grantId: '../x' }, '123456'],
      ['group-1', { act: 'end' } as unknown as Act, '123456'],
      ['group-1', { act: 'cancel_invitation', invitationId: 'a/b' }, '123456'],
      [
        'group-1',
        { act: 'change', grantId: 'g-1', to: { role: 'viewer', holderId: 'a,b' } },
        '123456',
      ],
      ['group-1', { act: 'drop_everything', grantId: 'g-1' } as unknown as Act, '123456'],
      ['group-1', { act: 'end', grantId: 'g-1' }, '12345'],
    ]
    for (const [group, act, code] of bad) {
      expect((await confirmTeamAct(act, code)).ok).toBe(false)
      if (code !== '12345') expect((await askTeamCode(group, act)).ok).toBe(false)
      expect(writes).toEqual([])
      writes.length = 0
    }
    expect(await askTeamCode('a/b', { act: 'end', grantId: 'g-1' })).toMatchObject({ ok: false })
    expect(await resendInvitation('a/b')).toMatchObject({ ok: false })
    expect(await confirmReview('a/b')).toEqual({ ok: false })
    expect(writes).toEqual([])
  })

  it('names each refusal of core: the code, too many, the list changed, a field, the rest', async () => {
    const act: Act = { act: 'end', grantId: 'g-1' }
    const cases: [number, Record<string, unknown>, unknown][] = [
      [400, { fields: { code: 'invalid' } }, { kind: 'code', reason: 'invalid' }],
      [400, { fields: { code: 'attempts' } }, { kind: 'code', reason: 'attempts' }],
      [400, { fields: { code: 'expired' } }, { kind: 'code', reason: 'expired' }],
      [429, { error: 'too_many_requests' }, { kind: 'too_many' }],
      [404, {}, { kind: 'changed' }],
      [409, { error: 'wrong_status' }, { kind: 'changed' }],
      [403, { error: 'forbidden' }, { kind: 'changed' }],
      // core's own fields (`team.ts`): the last manager is its own words, a right or scope gone
      // is the list that changed, a field of the form is its field.
      [
        400,
        { fields: { grant: 'last_team_admin' } },
        { kind: 'field', field: 'grant', reason: 'last_team_admin' },
      ],
      [400, { fields: { grant: 'own_right' } }, { kind: 'changed' }],
      [400, { fields: { scope: 'not_this_group' } }, { kind: 'changed' }],
      [
        400,
        { fields: { scope: 'outside_stays_on_one_subscription' } },
        { kind: 'field', field: 'scope', reason: 'outside_stays_on_one_subscription' },
      ],
      [
        400,
        { fields: { endsOn: 'in_the_past' } },
        { kind: 'field', field: 'endsOn', reason: 'in_the_past' },
      ],
      [400, {}, { kind: 'failed' }],
      [500, {}, { kind: 'failed' }],
    ]
    for (const [status, body, refusal] of cases) {
      answer = { status, body }
      expect(await confirmTeamAct(act, '123456')).toEqual({ ok: false, refusal })
    }
  })

  it('coerces what the browser sends: ids, « outside », the language, a right that is not one', async () => {
    answer = { status: 201, body: { to: 'h•••@x.test' } }
    const sent = async (member: Record<string, unknown>) => {
      writes.length = 0
      await askTeamCode('group-1', { act: 'invite', member } as unknown as Act)
      return (writes[0]?.body as { member?: Record<string, unknown> } | undefined)?.member
    }
    const coerced = await sent({ ...MEMBER, outside: 'yes', locale: 'de' })
    expect(coerced?.outside).toBe(false)
    expect(coerced?.locale).toBe('fr')
    expect(await sent({ ...MEMBER, personId: 'a/b' })).toBeUndefined()
    expect(await sent({ ...MEMBER, subscriptionId: 'x y' })).toBeUndefined()
    expect(await sent({ ...MEMBER, clientGroupId: '../g' })).toBeUndefined()
    expect(await sent({ ...MEMBER, personId: 'p-1', endsOn: 12 })).toMatchObject({
      personId: 'p-1',
      endsOn: null,
    })
    writes.length = 0
    const noRight = { act: 'change', grantId: 'g-1', to: 'viewer' } as unknown as Act
    expect((await confirmTeamAct(noRight, '123456')).ok).toBe(false)
    expect((await askTeamCode('group-1', null as unknown as Act)).ok).toBe(false)
    expect(writes).toEqual([])
  })
})
