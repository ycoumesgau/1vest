import { and, desc, eq, isNotNull, isNull, ne, notInArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import type { InvitationConfig } from '../invitations/service'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, user, value } from '../test-kit'
import {
  cancelInvitation,
  changeRight,
  confirmReview,
  endRight,
  getTeam,
  inviteToTeam,
  requestTeamCode,
  type TeamAct,
} from './team'

/**
 * INV-72 « Équipe et droits » and BO-34 (D1 v269 `Equipe`): Groupe Montclar's team as the seed
 * holds it (Hugues Montclar administrator of the group since 12/06/2025, granted by 1vest;
 * Nadège Fournel reader of SC Montclar Patrimoine, granted by him), its changes confirmed by a
 * code, 1vest's with a reason, the last administrator kept, and the review of access.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
  // The seed draws SC Montclar Patrimoine's graph with S-C: one link compliance accepted here.
  await kit.db.insert(t.relationship).values({
    fromPersonId: seedId('person', 'montclar-hugues'),
    toOrganisationId: seedId('organisation', 'montclar-sc'),
    type: 'legal_representative',
    status: 'validated',
    validatedBy: PEOPLE.compliance,
    validatedAt: new Date(),
  })
}, 180_000)
afterAll(async () => kit?.close())

const GROUP = seedId('organisation', 'montclar-group')
const SC = seedId('holder', 'montclar-sc')
const SAS = seedId('holder', 'montclar-sas')
const HUGUES = user('montclar-hugues')
const NADEGE = user('montclar-nadege')
const NADEGE_GRANT = seedId('access_grant', 'montclar-nadege:montclar-sc')
const HUGUES_ADMIN = seedId('access_grant', 'montclar-hugues:group')
const config: InvitationConfig = {
  secret: TEST_SECRET,
  investorUrl: 'https://investor.example.test',
  mailbox: 'demo.mailbox@example.test',
}
const alias = (name: string) => `demo.mailbox+${name}@example.test`

const hugues = () => kit.as(HUGUES, 'investor')
/** The codes asked so far: five an hour, which these tests would otherwise exhaust. */
const forgetCodes = () =>
  kit.db.delete(t.signatureCode).where(eq(t.signatureCode.clientGroupId, GROUP))
async function codeFor(act: TeamAct) {
  return value(await requestTeamCode(kit.db, await hugues(), config, GROUP, act, TEST_SECRET)).code
}

describe("an LP's team", () => {
  it('reads the rights of Groupe Montclar, who gave them and what each reaches', async () => {
    const view = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(view.group.name).toBe('Groupe Montclar')
    expect(view.reader.managesGroup).toBe(true)
    const admin = view.members.find((m) => m.grantId === HUGUES_ADMIN)
    expect(admin).toMatchObject({
      role: 'team_admin',
      scope: { kind: 'client_group', id: GROUP, name: 'Groupe Montclar', holder: null },
      grantedBy: { kind: 'onevest' },
      endsAt: null,
      outside: false,
      // One's own right is another manager's, or 1vest's, to change (D1 suite v52 1 b).
      manageable: false,
    })
    expect(view.members.find((m) => m.grantId === NADEGE_GRANT)?.manageable).toBe(true)
    expect(admin?.reaches.holderIds.includes(SC)).toBe(true)
    const reader = view.members.find((m) => m.grantId === NADEGE_GRANT)
    expect(reader).toMatchObject({
      role: 'viewer',
      scope: { kind: 'holder', id: SC, name: 'SC Montclar Patrimoine' },
      grantedBy: { kind: 'member', name: 'Hugues Montclar' },
    })
    expect(reader?.reaches.holderIds).toEqual([SC])
    // A reader has no powers; whatever powers are listed are validated links to the group.
    expect(reader?.powers).toEqual([])
    expect(
      view.members.every((m) =>
        m.powers.every((p) => view.entities.some((e) => e.holderId === p.holderId)),
      ),
    ).toBe(true)
    // The seed's file was approved the day the team had its administrator: no review due.
    expect(view.review).toBeNull()
  })

  it('shows a reader the rights that reach what she reaches, and nothing to manage', async () => {
    // Powers accepted on the other entity, which a reader on SC alone never sees.
    await kit.db.insert(t.relationship).values({
      fromPersonId: seedId('person', 'montclar-hugues'),
      toOrganisationId: seedId('organisation', 'montclar-sas'),
      type: 'legal_representative',
      status: 'validated',
      validatedBy: PEOPLE.compliance,
      validatedAt: new Date(),
    })
    const view = value(await getTeam(kit.db, await kit.rights(NADEGE, 'investor'), GROUP))
    const admin = view.members.find((m) => m.grantId === HUGUES_ADMIN)
    // « Qui voit quoi », addresses and powers are the manager's; a reader has her own reach.
    expect(admin?.reaches).toEqual({ holderIds: [], subscriptionIds: [] })
    expect(admin?.powers).toEqual([])
    expect(admin?.user.email).toBeNull()
    expect(admin?.user.personId).toBeNull()
    expect(view.members.find((m) => m.grantId === NADEGE_GRANT)?.reaches.holderIds).toEqual([SC])
    const full = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(
      full.members.find((m) => m.grantId === HUGUES_ADMIN)?.powers.some((p) => p.holderId === SAS),
    ).toBe(true)
    expect(view.reader).toEqual({ managesGroup: false, managesHolders: [] })
    expect(view.members.every((m) => !m.manageable)).toBe(true)
    expect(view.members.some((m) => m.grantId === NADEGE_GRANT)).toBe(true)
    expect(view.invitations).toEqual([])
    expect(view.entities.map((e) => e.holderId)).toEqual([SC])
    // Whom to invite is the administrator's to know: a reader is shown nobody.
    expect(view.entities.every((e) => e.people.length === 0)).toBe(true)
  })

  it("is another LP's 404, and the back office's to read", async () => {
    expect(
      refusal(await getTeam(kit.db, await kit.rights(user('lp2-admin'), 'investor'), GROUP)),
    ).toMatchObject({ status: 404 })
    const staff = value(await getTeam(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), GROUP))
    // 1vest reads every address, even a team member's it may not change (BO-32).
    const compliance = value(
      await getTeam(kit.db, await kit.rights(PEOPLE.compliance, 'backoffice'), GROUP),
    )
    expect(compliance.members.every((m) => m.user.email !== null)).toBe(true)
    expect(staff.reader.managesGroup).toBe(true)
    expect(staff.review).toBeNull()
  })

  it('keeps the team from another LP, 1vest in its group, and its last administrator', async () => {
    const lp2 = await kit.as(user('lp2-admin'), 'investor')
    const viewer = { role: 'viewer' as const, holderId: SC }
    expect(
      refusal(await changeRight(kit.db, lp2, NADEGE_GRANT, viewer, {}, TEST_SECRET)),
    ).toMatchObject({ status: 404 })
    expect(refusal(await endRight(kit.db, lp2, NADEGE_GRANT, {}, TEST_SECRET))).toMatchObject({
      status: 404,
    })
    expect(
      refusal(
        await requestTeamCode(
          kit.db,
          lp2,
          config,
          GROUP,
          { kind: 'end', grantId: NADEGE_GRANT },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 404 })
    // 1vest manages every group, but never moves a right into another one.
    const away = { role: 'viewer' as const, holderId: seedId('holder', 'lp2-vie') }
    expect(
      refusal(
        await changeRight(
          kit.db,
          await kit.middle(),
          NADEGE_GRANT,
          away,
          { reason: 'Test' },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ fields: { scope: 'not_this_group' } })
    // The last administrator never demotes himself.
    const demoted = { role: 'viewer' as const, clientGroupId: GROUP }
    expect(
      refusal(await changeRight(kit.db, await hugues(), HUGUES_ADMIN, demoted, {}, TEST_SECRET)),
    ).toMatchObject({ fields: { grant: 'last_team_admin' } })
  })

  it('shows a position only from an invitation of this group', async () => {
    await kit.db.insert(t.invitation).values({
      kind: 'colleague_by_team_admin',
      email: alias('nadege-lp2'),
      tokenHash: `probe-${Date.now()}`,
      invitedBy: user('lp2-admin'),
      clientGroupId: seedId('organisation', 'lp2-group'),
      grantRole: 'viewer',
      payload: { position: 'Conseil d’un autre LP' },
      expiresAt: new Date(Date.now() + 86_400_000),
      acceptedAt: new Date(),
      acceptedBy: NADEGE,
    } as typeof t.invitation.$inferInsert)
    const view = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(view.members.find((m) => m.grantId === NADEGE_GRANT)?.position ?? null).toBeNull()
  })

  it('never lets the LP change its own right, and seals a change for what it becomes', async () => {
    await forgetCodes()
    // A second administrator: Hugues' own right is still not his to change.
    const [colleague] = await kit.db
      .select({ id: t.appUser.id })
      .from(t.appUser)
      .where(
        and(
          eq(t.appUser.audience, 'investor'),
          isNull(t.appUser.disabledAt),
          notInArray(t.appUser.id, [HUGUES, NADEGE]),
        ),
      )
      .orderBy(desc(t.appUser.createdAt))
      .limit(1)
    const [second] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: colleague?.id as string,
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'team_admin',
        startsAt: new Date('2026-01-01T00:00:00Z'),
        grantedBy: HUGUES,
      })
      .returning({ id: t.accessGrant.id })
    const viewer = { role: 'viewer' as const, clientGroupId: GROUP }
    expect(
      refusal(await changeRight(kit.db, await hugues(), HUGUES_ADMIN, viewer, {}, TEST_SECRET)),
    ).toMatchObject({ fields: { grant: 'own_right' } })
    expect(
      refusal(await endRight(kit.db, await hugues(), HUGUES_ADMIN, {}, TEST_SECRET)),
    ).toMatchObject({ fields: { grant: 'own_right' } })
    // A code asked for one change never confirms another of the same right.
    const id = second?.id as string
    const asked = await codeFor({ kind: 'change', grantId: id, to: viewer })
    const other = { role: 'preparer' as const, clientGroupId: GROUP }
    expect(
      refusal(await changeRight(kit.db, await hugues(), id, other, { code: asked }, TEST_SECRET)),
    ).toMatchObject({ fields: { code: 'invalid' } })
    // Five codes an hour: the sixth is refused.
    for (let i = 0; i < 4; i++) await codeFor({ kind: 'end', grantId: id })
    expect(
      refusal(
        await requestTeamCode(
          kit.db,
          await hugues(),
          config,
          GROUP,
          { kind: 'end', grantId: id },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 429 })
    await forgetCodes()
    // 1vest: an administrator made preparer gains files to read, so it widens; the group made
    // one entity narrows, with a reason alone.
    const middle = await kit.middle()
    expect(
      refusal(await changeRight(kit.db, middle, id, other, { reason: 'Test' }, TEST_SECRET)),
    ).toMatchObject({ fields: { evidenceDocumentId: 'required' } })
    const narrowed = value(
      await changeRight(
        kit.db,
        middle,
        id,
        { role: 'team_admin', holderId: SC },
        { reason: 'Demande du client' },
        TEST_SECRET,
      ),
    )
    value(await endRight(kit.db, middle, narrowed.grantId, { reason: 'Test' }, TEST_SECRET))
  })

  it('invites a colleague once the code sent for that invitation confirms it', async () => {
    const member = {
      email: alias('mathilde-roche'),
      name: 'Mathilde Roche',
      role: 'viewer' as const,
      holderId: SC,
    }
    // No code: refused. A code asked for another invitation never confirms this one.
    expect(
      refusal(await inviteToTeam(kit.db, await hugues(), config, member, {}, TEST_SECRET)),
    ).toMatchObject({ status: 400 })
    const other = await codeFor({ kind: 'invite', member: { ...member, role: 'preparer' } })
    expect(
      refusal(
        await inviteToTeam(kit.db, await hugues(), config, member, { code: other }, TEST_SECRET),
      ),
    ).toMatchObject({ status: 400, fields: { code: 'invalid' } })
    // Nor one asked for the same right with another message.
    const worded = await codeFor({ kind: 'invite', member: { ...member, message: 'Bonjour' } })
    expect(
      refusal(
        await inviteToTeam(kit.db, await hugues(), config, member, { code: worded }, TEST_SECRET),
      ),
    ).toMatchObject({ status: 400, fields: { code: 'invalid' } })
    const code = await codeFor({ kind: 'invite', member })
    const sent = value(
      await inviteToTeam(kit.db, await hugues(), config, member, { code }, TEST_SECRET),
    )
    expect(sent.state).toBe('open')
    // Used once only.
    expect(
      refusal(await inviteToTeam(kit.db, await hugues(), config, member, { code }, TEST_SECRET)),
    ).toMatchObject({ status: 400 })
    const view = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(view.invitations.find((i) => i.id === sent.id)).toMatchObject({
      name: 'Mathilde Roche',
      role: 'viewer',
      scope: { kind: 'holder', id: SC },
      state: 'open',
      invitedBy: { kind: 'member', name: 'Hugues Montclar' },
    })
    // Sent by 1vest's staff (BO-34 rule 3), it names the house, never the staff member.
    await kit.db
      .update(t.invitation)
      .set({ invitedBy: PEOPLE.middle })
      .where(eq(t.invitation.id, sent.id))
    const byHouse = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(byHouse.invitations.find((i) => i.id === sent.id)?.invitedBy).toEqual({
      kind: 'onevest',
    })
    await kit.db.update(t.invitation).set({ invitedBy: HUGUES }).where(eq(t.invitation.id, sent.id))
    // The code's e-mail names no person, entity or fund (foundations 12).
    const [mail] = await kit.db
      .select({ params: t.outboxMessage.params })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.template, 'signature-code'))
      .orderBy(desc(t.outboxMessage.createdAt))
      .limit(1)
    expect(mail?.params.mode).toBe('team')
    expect(JSON.stringify(mail?.params).includes('Mathilde')).toBe(false)
  })

  it('refuses a code for a change that cannot be made', async () => {
    expect(
      refusal(
        await requestTeamCode(
          kit.db,
          await hugues(),
          config,
          GROUP,
          { kind: 'end', grantId: HUGUES_ADMIN },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 400, fields: { grant: 'last_team_admin' } })
    // A reader asks no code for a change of the team.
    expect(
      refusal(
        await requestTeamCode(
          kit.db,
          await kit.as(NADEGE, 'investor'),
          config,
          GROUP,
          { kind: 'end', grantId: NADEGE_GRANT },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 403 })
  })

  it('changes a right: the old one ends, a new one starts, granted by the administrator', async () => {
    const to = { role: 'preparer' as const, holderId: SC }
    const code = await codeFor({ kind: 'change', grantId: NADEGE_GRANT, to })
    const changed = value(
      await changeRight(kit.db, await hugues(), NADEGE_GRANT, to, { code }, TEST_SECRET),
    )
    expect([changed.role, changed.scope, changed.targetId]).toEqual(['preparer', 'holder', SC])
    const [old] = await kit.db
      .select({ revokedAt: t.accessGrant.revokedAt })
      .from(t.accessGrant)
      .where(eq(t.accessGrant.id, NADEGE_GRANT))
    expect(old?.revokedAt instanceof Date).toBe(true)
    const [event] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, changed.grantId),
          eq(t.timelineEvent.action, 'team.right_changed'),
        ),
      )
    expect(event?.actorUserId).toBe(HUGUES)
    expect(event?.before).toMatchObject({ grantId: NADEGE_GRANT, role: 'viewer' })
    const view = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    const row = view.members.find((m) => m.grantId === changed.grantId)
    expect(row?.grantedBy).toEqual({ kind: 'member', name: 'Hugues Montclar' })
    // « Modifié le … par … » under the scope (4a).
    expect(row?.changed?.by).toEqual({ kind: 'member', name: 'Hugues Montclar' })
    expect(row?.changed?.at instanceof Date).toBe(true)
    // A right never changed says nothing.
    expect(view.members.find((m) => m.grantId === HUGUES_ADMIN)?.changed).toBeNull()
    // Who changed a right, and when, is for whoever manages the team only.
    const read = value(await getTeam(kit.db, await kit.rights(NADEGE, 'investor'), GROUP))
    expect(read.members.length > 0).toBe(true)
    expect([...read.members, ...read.ended].every((m) => m.changed === null)).toBe(true)
    expect(read.invitations).toEqual([])
    // A signatory only with powers compliance accepted (BO-34 rule 2).
    const sign = { role: 'signatory' as const, holderId: SC }
    expect(
      refusal(
        await requestTeamCode(
          kit.db,
          await hugues(),
          config,
          GROUP,
          { kind: 'change', grantId: changed.grantId, to: sign },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 400, fields: { role: 'powers_not_accepted' } })
  })

  it("lets 1vest change a team with a reason, and the LP's request when it widens it", async () => {
    const middle = await kit.middle()
    const [grant] = await kit.db
      .select({ id: t.accessGrant.id })
      .from(t.accessGrant)
      .where(and(eq(t.accessGrant.userId, NADEGE), eq(t.accessGrant.holderId, SC)))
      .orderBy(desc(t.accessGrant.createdAt))
      .limit(1)
    const id = grant?.id as string
    expect(refusal(await endRight(kit.db, middle, id, {}, TEST_SECRET))).toMatchObject({
      fields: { reason: 'required' },
    })
    const wider = { role: 'preparer' as const, clientGroupId: GROUP }
    expect(
      refusal(
        await changeRight(kit.db, middle, id, wider, { reason: 'Demande écrite' }, TEST_SECRET),
      ),
    ).toMatchObject({ fields: { evidenceDocumentId: 'required' } })
    // Another entity of the same breadth adds access too.
    const elsewhere = { role: 'viewer' as const, holderId: seedId('holder', 'montclar-sas') }
    expect(
      refusal(
        await changeRight(kit.db, middle, id, elsewhere, { reason: 'Demande écrite' }, TEST_SECRET),
      ),
    ).toMatchObject({ fields: { evidenceDocumentId: 'required' } })
    const narrower = { role: 'viewer' as const, holderId: SC }
    const done = value(
      await changeRight(kit.db, middle, id, narrower, { reason: 'Demande du client' }, TEST_SECRET),
    )
    expect(done.role).toBe('viewer')
    const house = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(house.members.find((m) => m.grantId === done.grantId)?.changed?.by).toEqual({
      kind: 'onevest',
    })
    // A higher role on the same entity widens it too.
    const higher = { role: 'preparer' as const, holderId: SC }
    expect(
      refusal(
        await changeRight(kit.db, middle, done.grantId, higher, { reason: 'Demande' }, TEST_SECRET),
      ),
    ).toMatchObject({ fields: { evidenceDocumentId: 'required' } })
    const told = await kit.db
      .select({ userId: t.notification.recipientUserId })
      .from(t.notification)
      .where(and(eq(t.notification.code, 'N15'), eq(t.notification.subjectId, done.grantId)))
    expect(told.map((n) => n.userId)).toEqual([HUGUES])
    const ended = value(
      await endRight(kit.db, middle, done.grantId, { reason: 'Départ' }, TEST_SECRET),
    )
    expect(ended.grantId).toBe(done.grantId)
  })

  it('asks the administrator to confirm the list once an entity file was reviewed', async () => {
    await kit.db
      .update(t.investorFile)
      .set({ approvedAt: new Date() })
      .where(eq(t.investorFile.holderId, SC))
    const view = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(view.review).toMatchObject({
      holderId: SC,
      holderName: 'SC Montclar Patrimoine',
      changes: 0,
    })
    expect(view.lastReview).toBeNull()
    // The changes made since that file are counted for « … après N changements » (7a): the
    // earlier tests changed this group's rights five times (each counted once, from its file).
    await kit.db
      .update(t.investorFile)
      .set({ approvedAt: new Date(Date.now() - 60 * 60_000) })
      .where(eq(t.investorFile.holderId, SC))
    // A change in another group, after that file, is not this group's (tenancy).
    const [elsewhere] = await kit.db
      .select({ id: t.accessGrant.id })
      .from(t.accessGrant)
      .where(and(isNotNull(t.accessGrant.clientGroupId), ne(t.accessGrant.clientGroupId, GROUP)))
      .limit(1)
    expect(elsewhere !== undefined).toBe(true)
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'access_grant',
      subjectId: elsewhere?.id as string,
      source: 'in_app',
      action: 'team.right_changed',
      actorUserId: HUGUES,
    })
    const since = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(since.review?.changes).toBe(5)
    // A reader is never asked.
    expect(
      refusal(await confirmReview(kit.db, await kit.as(NADEGE, 'investor'), GROUP)),
    ).toMatchObject({ status: 404 })
    value(await confirmReview(kit.db, await hugues(), GROUP))
    const after = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(after.review).toBeNull()
    expect(after.lastReview).toMatchObject({
      by: 'Hugues Montclar',
      holderName: 'SC Montclar Patrimoine',
    })
    expect(refusal(await confirmReview(kit.db, await hugues(), GROUP))).toMatchObject({
      status: 409,
    })
  })

  it('cancels an open invitation with its code, and lists the people an administrator may invite', async () => {
    await forgetCodes()
    const member = {
      email: alias('annulee'),
      name: 'Annulée',
      role: 'viewer' as const,
      holderId: SC,
    }
    const sent = value(
      await inviteToTeam(
        kit.db,
        await hugues(),
        config,
        member,
        { code: await codeFor({ kind: 'invite', member }) },
        TEST_SECRET,
      ),
    )
    expect(
      refusal(await cancelInvitation(kit.db, await hugues(), config, sent.id, {}, TEST_SECRET)),
    ).toMatchObject({ status: 400 })
    const code = await codeFor({ kind: 'cancel_invitation', invitationId: sent.id })
    expect(
      value(await cancelInvitation(kit.db, await hugues(), config, sent.id, { code }, TEST_SECRET))
        .state,
    ).toBe('revoked')
    const view = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(view.invitations.some((i) => i.id === sent.id)).toBe(false)
    const withLink = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(withLink.entities.find((e) => e.holderId === SC)?.people).toEqual([
      expect.objectContaining({ name: 'Hugues Montclar', powersAccepted: true }),
    ])
  })

  it('lists a right ended by its date under « Accès terminés », and grants it again', async () => {
    await forgetCodes()
    const [made] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: NADEGE,
        scope: 'holder',
        holderId: SC,
        role: 'viewer',
        startsAt: new Date('2026-01-01T00:00:00Z'),
        endsAt: new Date(Date.now() - 86_400_000),
        grantedBy: HUGUES,
      })
      .returning({ id: t.accessGrant.id })
    const id = made?.id as string
    const view = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(view.ended.some((m) => m.grantId === id)).toBe(true)
    expect(view.members.some((m) => m.grantId === id)).toBe(false)
    // « Accorder de nouveau » asks a new end date; by 1vest it widens, so the request is attached.
    expect(
      refusal(
        await changeRight(
          kit.db,
          await hugues(),
          id,
          { role: 'viewer', holderId: SC },
          {},
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ fields: { endsOn: 'required' } })
    const endsOn = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10)
    const to = { role: 'viewer' as const, holderId: SC, endsOn }
    expect(
      refusal(
        await changeRight(kit.db, await kit.middle(), id, to, { reason: 'Retour' }, TEST_SECRET),
      ),
    ).toMatchObject({ fields: { evidenceDocumentId: 'required' } })
    // An end removed makes the right unlimited: it widens it too.
    const open = { role: 'viewer' as const, holderId: SC }
    const [ending] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: NADEGE,
        scope: 'holder',
        holderId: SC,
        role: 'viewer',
        startsAt: new Date('2026-01-01T00:00:00Z'),
        endsAt: new Date(Date.now() + 30 * 86_400_000),
        grantedBy: HUGUES,
      })
      .returning({ id: t.accessGrant.id })
    expect(
      refusal(
        await changeRight(
          kit.db,
          await kit.middle(),
          ending?.id as string,
          open,
          { reason: 'Retour' },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ fields: { evidenceDocumentId: 'required' } })
    const again = value(
      await changeRight(
        kit.db,
        await hugues(),
        id,
        to,
        { code: await codeFor({ kind: 'change', grantId: id, to }) },
        TEST_SECRET,
      ),
    )
    expect(again.endsAt && again.endsAt > new Date()).toBe(true)
    const after = value(await getTeam(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(after.ended.some((m) => m.grantId === id)).toBe(false)
    expect(after.members.some((m) => m.grantId === again.grantId)).toBe(true)
  })
})
