import { describe, expect, it } from 'vitest'
import { contactChanges, contactRefusalOf, csvCell } from './group-rules'
import { byIs, type HistoryLine, reachOf, refusalOf, scopeRows, widens } from './groups'
import { CORB, G, montclar, SC, SUB_CORB, SUB_SC } from './groups.fixture'

// BO-32 and BO-34's pure helpers (D3 v174, v226): the scope rows of « Personnes et accès »,
// what widens a right (the written request required), and `core`'s refusals under their field.
const team = montclar()
const group = { kind: 'client_group' as const, id: G }
const sc = { kind: 'holder' as const, id: SC }

describe('scopeRows', () => {
  it('lists the group, then each entity and its subscriptions under it', () => {
    expect(scopeRows(team).map((r) => `${r.depth}:${r.kind}:${r.id}`)).toEqual([
      `0:client_group:${G}`,
      `1:holder:${CORB}`,
      `2:subscription:${SUB_CORB}`,
      `1:holder:${SC}`,
      `2:subscription:${SUB_SC}`,
    ])
  })
})

describe('reachOf', () => {
  it('reaches every entity from the group, one from an entity, nothing but itself from a subscription', () => {
    expect(reachOf(group, team.entities).holders.size).toBe(2)
    expect([...reachOf(sc, team.entities).subs]).toEqual([SUB_SC])
    expect(reachOf({ kind: 'subscription', id: SUB_SC }, team.entities).holders.size).toBe(0)
  })
})

describe('widens (BO-34 rule 3)', () => {
  const from = { role: 'preparer' as const, scope: group, endsAt: null }
  it('widens on a higher role, a wider scope, an end later or none, and on an invitation', () => {
    expect(widens(from, { role: 'team_admin', scope: group, endsOn: null }, team.entities)).toBe(
      true,
    )
    expect(
      widens(
        { role: 'viewer', scope: sc, endsAt: null },
        { role: 'viewer', scope: group, endsOn: null },
        team.entities,
      ),
    ).toBe(true)
    expect(
      widens(
        { role: 'viewer', scope: sc, endsAt: '2027-01-31T23:00:00.000Z' },
        { role: 'viewer', scope: sc, endsOn: null },
        team.entities,
      ),
    ).toBe(true)
    expect(widens(null, { role: 'viewer', scope: sc, endsOn: null }, team.entities)).toBe(true)
  })
  it('widens as core does: the roles are not nested, a team administrator does not prepare', () => {
    const admin = { role: 'team_admin' as const, scope: group, endsAt: null }
    expect(widens(admin, { role: 'preparer', scope: group, endsOn: null }, team.entities)).toBe(
      true,
    )
    expect(widens(admin, { role: 'viewer', scope: group, endsOn: null }, team.entities)).toBe(false)
    const signs = { role: 'signatory' as const, scope: sc, endsAt: null }
    expect(widens(signs, { role: 'preparer', scope: sc, endsOn: null }, team.entities)).toBe(false)
    expect(widens(signs, { role: 'team_admin', scope: sc, endsOn: null }, team.entities)).toBe(true)
  })
  it('does not widen on a lower role, a smaller scope or a nearer end (v226 state 2)', () => {
    expect(widens(from, { role: 'viewer', scope: group, endsOn: null }, team.entities)).toBe(false)
    expect(widens(from, { role: 'preparer', scope: sc, endsOn: null }, team.entities)).toBe(false)
    expect(
      widens(from, { role: 'preparer', scope: group, endsOn: '2027-03-31' }, team.entities),
    ).toBe(false)
  })
})

describe('refusalOf', () => {
  it('puts each refusal of core under the field the form names', () => {
    expect(refusalOf({ grant: 'last_team_admin' })).toEqual({ field: 'person', code: 'lastAdmin' })
    expect(refusalOf({ personId: 'not_a_signatory' })).toEqual({
      field: 'role',
      code: 'role.signatory',
    })
    expect(refusalOf({ role: 'powers_not_accepted' })).toEqual({
      field: 'role',
      code: 'role.signatory',
    })
    expect(refusalOf({ role: 'not_on_subscription' })).toEqual({ field: 'role', code: 'role' })
    expect(refusalOf({ email: 'yourself' })).toEqual({ field: 'email', code: 'email.yourself' })
    expect(refusalOf({ email: 'unavailable' })).toEqual({
      field: 'email',
      code: 'email.unavailable',
    })
    expect(refusalOf({ scope: 'one_subscription_for_outside' })).toEqual({
      field: 'scope',
      code: 'scope.outside',
    })
    expect(refusalOf({ role: 'unchanged' })).toEqual({ field: 'role', code: 'same' })
    expect(refusalOf({ email: 'outside_demo_mailbox' })).toEqual({
      field: 'email',
      code: 'email.outside',
    })
    expect(refusalOf({ email: 'already_invited' })).toEqual({ field: 'email', code: 'email.taken' })
    expect(refusalOf({ scope: 'outside_one_subscription' })).toEqual({
      field: 'scope',
      code: 'scope.outside',
    })
    expect(refusalOf({ endsOn: 'in_the_past' })).toEqual({ field: 'end', code: 'end.past' })
    expect(refusalOf({ endsOn: 'required' })).toEqual({ field: 'end', code: 'end.required' })
    expect(refusalOf({ reason: 'required' })).toEqual({ field: 'reason', code: 'reason' })
    expect(refusalOf({ evidenceDocumentId: 'not_of_this_client' })).toEqual({
      field: 'request',
      code: 'request.other',
    })
    expect(refusalOf({ evidenceDocumentId: 'required' })).toEqual({
      field: 'request',
      code: 'request',
    })
    expect(refusalOf(undefined)).toEqual({ field: null, code: 'failed' })
  })
})

describe('byIs (« Par »)', () => {
  const line = (actorSide: HistoryLine['actorSide']) => ({ actorSide }) as HistoryLine
  it('keeps 1vest’s staff, the client’s side, or what nobody did', () => {
    expect(byIs(line('staff'), 'onevest')).toBe(true)
    expect(byIs(line('investor'), 'onevest')).toBe(false)
    expect(byIs(line('partner'), 'client')).toBe(true)
    expect(byIs(line(null), 'auto')).toBe(true)
    expect(byIs(line('staff'), 'auto')).toBe(false)
    expect(byIs(line('staff'), '')).toBe(true)
  })
})

describe('csvCell', () => {
  it('quotes a cell and defuses a formula an LP could type in a name', () => {
    expect(csvCell('Bérénice "B" Orsenne')).toBe('"Bérénice ""B"" Orsenne"')
    for (const sign of ['=', '+', '-', '@', '\t', '\r'])
      expect(csvCell(`${sign}HYPERLINK("http://x";"y") invité`).startsWith(`"'${sign}`)).toBe(true)
  })
})

describe('contactRefusalOf (« Contact 1vest », v226 3)', () => {
  it('puts each refusal of core under its field', () => {
    expect(contactRefusalOf({ email: 'invalid', phone: 'invalid' })).toEqual({
      fields: { email: 'email.invalid', phone: 'phone.invalid' },
      failed: false,
    })
    expect(contactRefusalOf({ name: 'required', email: 'required' }).fields).toEqual({
      name: 'name.required',
      email: 'email.required',
    })
  })
  it('says a refusal it cannot place is a failure, above the form', () => {
    expect(contactRefusalOf({ contact: 'not_corrected' })).toEqual({ fields: {}, failed: true })
    expect(contactRefusalOf(undefined).failed).toBe(true)
  })
})

describe('contactChanges (« Reprendre les valeurs de Salesforce ? »)', () => {
  const corrected = {
    name: 'Grégoire Aubertin-Lesueur',
    position: 'Relations investisseurs',
    email: 'g.aubertin-lesueur@exemple.fr',
    phone: '01 00 00 00 17',
  }
  it('lists only the fields the account changes, as the dialog draws them', () => {
    expect(contactChanges(corrected, { ...corrected, position: 'Sales', phone: null })).toEqual([
      { field: 'position', before: 'Relations investisseurs', after: 'Sales' },
      { field: 'phone', before: '01 00 00 00 17', after: null },
    ])
  })
  it('reads blanks as empty, and nothing as no change', () => {
    expect(contactChanges(corrected, { ...corrected, name: ` ${corrected.name} ` })).toEqual([])
    expect(
      contactChanges({ ...corrected, position: '' }, { ...corrected, position: null }),
    ).toEqual([])
  })
})
