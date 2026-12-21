import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { setLimit } from '../demo/limit-testing'
import { evidenceOf, manage } from '../invitations/service'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, user, value } from '../test-kit'
import { record } from '../write'
import { groupHistory } from './group-history'
import { getGroupRecord, listGroups } from './group-record'
import { changeRight, endRight, getTeam, inviteToTeam } from './team'
import {
  fileRequest,
  prepareRequestUpload,
  REQUEST_CATEGORY,
  readRequest,
  type TeamRequestRead,
} from './team-request'

/**
 * BO-32 « Fiche groupe » and BO-34 « Modifier un accès » (D3 v174, v226) on the seed's Groupe
 * Montclar: what 1vest's staff read of the group and its team beyond what its administrator
 * reads (the revoked accesses, the signatories' powers, the history), and the LP's written
 * request read and filed as the evidence a widening needs.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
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
const NADEGE_GRANT = seedId('access_grant', 'montclar-nadege:montclar-sc')
const MAILBOX = 'demo.mailbox@example.test'
const config = {
  secret: TEST_SECRET,
  investorUrl: 'https://investor.example.test',
  mailbox: MAILBOX,
}
const PDF = Buffer.from('%PDF-1.7\n% a written request\n')

const NOTHING: TeamRequestRead = {
  signer: null,
  signerTitle: null,
  action: null,
  person: null,
  email: null,
  jobTitle: null,
  external: null,
  role: null,
  scope: null,
  endsOn: null,
  signedOn: null,
  reason: null,
  page: null,
}
let read: TeamRequestRead = NOTHING
const engine = { teamRequest: async () => read }

async function dropped(who: string = PEOPLE.middle) {
  const w = await kit.as(who, 'backoffice')
  const { key } = value(
    await prepareRequestUpload(kit.db, w, kit.storage, GROUP, {
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  kit.storage.objects.set(key, PDF)
  return { key, mimeType: 'application/pdf', title: 'demande-groupe-montclar.pdf' }
}

describe("the group's record", () => {
  it('reads the head of BO-32 for every staff role, and nothing for a client or an adviser', async () => {
    for (const who of [PEOPLE.middle, PEOPLE.compliance, PEOPLE.sales, PEOPLE.admin]) {
      const record = value(await getGroupRecord(kit.db, await kit.rights(who, 'backoffice'), GROUP))
      expect(record.group.name).toBe('Groupe Montclar')
      expect(record.counts.entities).toBe(2)
      expect(record.admins.includes('Hugues Montclar')).toBe(true)
      expect(record.counts.withAccess <= record.counts.people).toBe(true)
      expect(record.entities.map((e) => e.holderId).includes(SC)).toBe(true)
      expect(record.entities.every((e) => e.subscriptions.open >= 0 && e.funds >= 0)).toBe(true)
    }
    expect(
      refusal(
        await getGroupRecord(kit.db, await kit.rights(user('montclar-hugues'), 'investor'), GROUP),
      ),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(await getGroupRecord(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), GROUP)),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(await getGroupRecord(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), SC)),
    ).toMatchObject({ status: 404 })
  })

  it('lists the client groups for BO-30, to staff only', async () => {
    const groups = value(
      await listGroups(kit.db, await kit.rights(PEOPLE.sales, 'backoffice')),
    ).items
    const montclar = groups.find((g) => g.id === GROUP)
    expect(montclar).toMatchObject({ name: 'Groupe Montclar', entities: 2 })
    expect(
      refusal(await listGroups(kit.db, await kit.rights(user('montclar-hugues'), 'investor'))),
    ).toMatchObject({ status: 404 })
  })
})

describe("the team as 1vest's staff read it", () => {
  it("shows each person's powers as compliance decided them", async () => {
    const view = value(await getTeam(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), GROUP))
    const hugues = view.members.find((m) => m.user.name === 'Hugues Montclar')
    expect(hugues?.signing?.some((s) => s.state === 'accepted' && s.holderId === SC)).toBe(true)
    // The investor's own reading has no such field.
    const own = value(
      await getTeam(kit.db, await kit.rights(user('montclar-hugues'), 'investor'), GROUP),
    )
    expect(own.members.every((m) => m.signing === undefined)).toBe(true)
    expect(own.past).toBeUndefined()
  })

  it('masks an address outside the demo mailbox, and keeps the personas in clear', async () => {
    const w = await kit.as(PEOPLE.middle, 'backoffice')
    const evidence = value(await fileRequest(kit.db, w, kit.storage, GROUP, await dropped()))
    // A created account's address, outside the demo mailbox, as one may hold it (#160).
    const sent = value(
      await inviteToTeam(
        kit.db,
        w,
        config,
        {
          email: 'demo.mailbox+p.exterieure@example.test',
          name: 'Personne Extérieure',
          role: 'viewer',
          holderId: SC,
          reason: 'Demande écrite du président.',
          evidenceDocumentId: evidence.documentId,
        },
        {},
        TEST_SECRET,
      ),
    )
    await kit.db
      .update(t.invitation)
      .set({ email: 'outside.person@example.test' })
      .where(eq(t.invitation.id, sent.id))
    const view = value(
      await getTeam(
        kit.db,
        await kit.rights(PEOPLE.middle, 'backoffice'),
        GROUP,
        new Date(),
        MAILBOX,
      ),
    )
    const outside = view.invitations.find((i) => i.name === 'Personne Extérieure')
    expect(outside?.email).toBe('•••@example.test')
    expect(
      view.members.every((m) => m.user.email === null || m.user.email.startsWith('demo.mailbox+')),
    ).toBe(true)
  })

  it('lists an access 1vest revoked, with its reason, under the active ones', async () => {
    const w = await kit.as(PEOPLE.middle, 'backoffice')
    value(
      await endRight(kit.db, w, NADEGE_GRANT, { reason: "Départ de l'entreprise." }, TEST_SECRET),
    )
    const view = value(
      await getTeam(
        kit.db,
        await kit.rights(PEOPLE.compliance, 'backoffice'),
        GROUP,
        new Date(),
        MAILBOX,
      ),
    )
    expect(view.members.some((m) => m.grantId === NADEGE_GRANT)).toBe(false)
    const past = view.past?.find((p) => p.id === NADEGE_GRANT)
    expect(past).toMatchObject({
      kind: 'grant_revoked',
      by: { kind: 'onevest' },
      reason: "Départ de l'entreprise.",
    })
  })
})

describe("the group's history", () => {
  it('tells what happened to the team, newest first, with who acted and why', async () => {
    const lines = value(
      await groupHistory(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), GROUP),
    ).items
    const ended = lines.find(
      (l) => l.action === 'team.changed_by_house' && l.reason === "Départ de l'entreprise.",
    )
    expect(ended).toMatchObject({ family: 'access', actorSide: 'staff' })
    expect(lines.some((l) => l.action === 'invitation.sent')).toBe(true)
    const at = lines.map((l) => l.at.getTime())
    expect(at).toEqual([...at].sort((a, b) => b - a))
    expect(
      refusal(
        await groupHistory(kit.db, await kit.rights(user('montclar-hugues'), 'investor'), GROUP),
      ),
    ).toMatchObject({ status: 404 })
  })
})

describe('the written request (BO-34)', () => {
  it('is dropped, read and matched with the team by middle office and administrators only', async () => {
    const drop = await dropped()
    for (const [who, audience] of [
      [PEOPLE.compliance, 'backoffice'],
      [PEOPLE.sales, 'backoffice'],
      [user('montclar-hugues'), 'investor'],
    ] as const) {
      const w = await kit.as(who, audience)
      expect(
        refusal(
          await prepareRequestUpload(kit.db, w, kit.storage, GROUP, {
            mimeType: 'application/pdf',
            sizeBytes: PDF.length,
          }),
        ),
      ).toMatchObject({ status: 404 })
      expect(refusal(await readRequest(kit.db, w, kit.storage, engine, GROUP, drop))).toMatchObject(
        { status: 404 },
      )
      expect(refusal(await fileRequest(kit.db, w, kit.storage, GROUP, drop))).toMatchObject({
        status: 404,
      })
    }
    read = {
      ...NOTHING,
      signer: 'Hugues Montclar',
      action: 'change',
      person: 'Montclar Hugues',
      role: 'preparer',
      scope: 'SC Montclar Patrimoine',
      reason: 'Il prépare désormais les souscriptions.',
    }
    const w = await kit.as(PEOPLE.middle, 'backoffice')
    const proposal = value(
      await readRequest(kit.db, w, kit.storage, engine, GROUP, await dropped()),
    )
    expect(proposal).toMatchObject({
      action: 'change',
      name: 'Hugues Montclar',
      role: 'preparer',
      scope: { kind: 'holder', id: SC },
      filled: 4,
      missing: [],
    })
    const team = value(await getTeam(kit.db, w.rights, GROUP))
    const his = team.members.filter((m) => m.user.name === 'Hugues Montclar').map((m) => m.grantId)
    expect(his.length > 0).toBe(true)
    // His right on the entity named, when he holds one there; none chosen among several else.
    const onSc = team.members.find((m) => m.user.name === 'Hugues Montclar' && m.scope.id === SC)
    expect(proposal.grantId).toBe(his.length === 1 ? his[0] : (onSc?.grantId ?? null))
    read = { ...NOTHING, person: 'Inès Varlin', email: 'demo.mailbox+i.varlin@example.test' }
    const partial = value(await readRequest(kit.db, w, kit.storage, engine, GROUP, await dropped()))
    expect(partial).toMatchObject({ action: 'invite', grantId: null, filled: 1 })
    expect(partial.missing).toEqual(['role', 'scope', 'reason'])
  })

  it("is filed in the group's file, staff only, and is the evidence a widening needs", async () => {
    const w = await kit.as(PEOPLE.admin, 'backoffice')
    // A drop is filed by whoever prepared it, for the group it was prepared for.
    expect(
      refusal(await fileRequest(kit.db, w, kit.storage, GROUP, await dropped())),
    ).toMatchObject({ status: 400, fields: { key: 'not_a_request' } })
    const drop = await dropped(PEOPLE.admin)
    // Nor under another client's group: one client's letter never becomes another's evidence.
    const OTHER = seedId('organisation', 'lp2-group')
    expect(refusal(await fileRequest(kit.db, w, kit.storage, OTHER, drop))).toMatchObject({
      status: 400,
      fields: { key: 'not_a_request' },
    })
    expect(refusal(await readRequest(kit.db, w, kit.storage, engine, OTHER, drop))).toMatchObject({
      status: 400,
      fields: { key: 'not_a_request' },
    })
    const filed = value(await fileRequest(kit.db, w, kit.storage, GROUP, drop))
    // The same drop saved again (a change refused on another field) answers the same document.
    expect(value(await fileRequest(kit.db, w, kit.storage, GROUP, drop))).toEqual(filed)
    const [doc] = await kit.db.select().from(t.document).where(eq(t.document.id, filed.documentId))
    expect(doc).toMatchObject({ category: REQUEST_CATEGORY, visibility: 'staff_only' })
    expect(await evidenceOf(kit.db, filed.documentId, GROUP)).toBe(true)
    // Another group's entity is refused.
    expect(
      refusal(
        await fileRequest(kit.db, w, kit.storage, GROUP, {
          ...(await dropped(PEOPLE.admin)),
          holderId: seedId('holder', 'client-1'),
        }),
      ),
    ).toMatchObject({ status: 400, fields: { holderId: 'not_of_this_client' } })
  })
})

describe("an LP team's invitation revoked by 1vest", () => {
  it('needs its reason, and keeps it in the history', async () => {
    const w = await kit.as(PEOPLE.middle, 'backoffice')
    const evidence = value(await fileRequest(kit.db, w, kit.storage, GROUP, await dropped()))
    const sent = value(
      await inviteToTeam(
        kit.db,
        w,
        config,
        {
          email: 'demo.mailbox+p.revoquee@example.test',
          name: 'Paule Révoquée',
          role: 'viewer',
          holderId: SC,
          reason: 'Demande écrite du président.',
          evidenceDocumentId: evidence.documentId,
        },
        {},
        TEST_SECRET,
      ),
    )
    expect(refusal(await manage(kit.db, w, config, sent.id, 'revoke'))).toMatchObject({
      status: 400,
      fields: { reason: 'required' },
    })
    // Invited by 1vest: one history line, with the reason and the LP's request on it.
    const lines = value(await groupHistory(kit.db, w.rights, GROUP)).items.filter(
      (l) => l.person === 'Paule Révoquée',
    )
    expect(lines.map((l) => l.action)).toEqual(['invitation.sent'])
    expect(lines[0]).toMatchObject({ reason: 'Demande écrite du président.', onRequest: true })
    value(await manage(kit.db, w, config, sent.id, 'revoke', 'Elle a quitté le groupe.'))
    // The LP's team administrators are told (N15), as for every change 1vest makes.
    const told = await kit.db
      .select({ to: t.notification.recipientUserId })
      .from(t.notification)
      .where(and(eq(t.notification.code, 'N15'), eq(t.notification.subjectId, sent.id)))
    expect(told.map((n) => n.to)).toContain(user('montclar-hugues'))
    expect(told.filter((n) => n.to === user('montclar-hugues')).length).toBe(2)
    const view = value(await getTeam(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), GROUP))
    expect(view.past?.find((p) => p.id === sent.id)).toMatchObject({
      kind: 'invitation_revoked',
      reason: 'Elle a quitté le groupe.',
    })
  })

  it('keeps the last administrator', async () => {
    const w = await kit.as(PEOPLE.middle, 'backoffice')
    const view = value(await getTeam(kit.db, w.rights, GROUP))
    const hugues = view.members.find(
      (m) => m.user.name === 'Hugues Montclar' && m.role === 'team_admin',
    )
    expect(hugues).toBeDefined()
    // Lowering the only administrator is refused, to 1vest too (D3 v226 `BO-34-acces-etats` 3).
    const evidence = value(await fileRequest(kit.db, w, kit.storage, GROUP, await dropped()))
    const refused = await changeRight(
      kit.db,
      w,
      hugues?.grantId as string,
      { role: 'viewer', clientGroupId: GROUP },
      { reason: 'Essai.', evidenceDocumentId: evidence.documentId },
      TEST_SECRET,
    )
    expect(refusal(refused)).toMatchObject({ status: 400, fields: { grant: 'last_team_admin' } })
    // Nor narrowed to one entity, nor given an end.
    for (const to of [
      { role: 'team_admin' as const, holderId: SC },
      { role: 'team_admin' as const, clientGroupId: GROUP, endsOn: '2027-06-30' },
    ])
      expect(
        refusal(
          await changeRight(
            kit.db,
            w,
            hugues?.grantId as string,
            to,
            { reason: 'Essai.', evidenceDocumentId: evidence.documentId },
            TEST_SECRET,
          ),
        ),
      ).toMatchObject({ status: 400, fields: { grant: 'last_team_admin' } })
    expect(
      refusal(
        await endRight(kit.db, w, hugues?.grantId as string, { reason: 'Essai.' }, TEST_SECRET),
      ),
    ).toMatchObject({ status: 400, fields: { grant: 'last_team_admin' } })
  })
})

describe("what only compliance reads in the group's history", () => {
  it('keeps the decisions on powers to compliance, the steps of entities and orders to all staff', async () => {
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, SC))
    const w = await kit.as(PEOPLE.compliance, 'backoffice')
    await kit.db.transaction((tx) =>
      record(tx, w, {
        subjectType: 'investor_file',
        subjectId: file?.id as string,
        holderId: SC,
        action: 'file.power_accepted',
        staffOnly: true,
      }),
    )
    const of = async (who: string) =>
      value(await groupHistory(kit.db, await kit.rights(who, 'backoffice'), GROUP)).items
    expect((await of(PEOPLE.compliance)).some((l) => l.action === 'file.power_accepted')).toBe(true)
    for (const who of [PEOPLE.middle, PEOPLE.sales, PEOPLE.admin])
      expect((await of(who)).some((l) => l.family === 'powers')).toBe(false)
    await kit.db.transaction((tx) =>
      record(tx, w, {
        subjectType: 'investor_file',
        subjectId: file?.id as string,
        holderId: SC,
        action: 'file.approved',
        staffOnly: true,
      }),
    )
    const approved = (await of(PEOPLE.sales)).find((l) => l.action === 'file.approved')
    expect(approved).toMatchObject({ family: 'entities', scope: { kind: 'holder' } })
  })
})

describe('every address of the team as the back office shows it (#160)', () => {
  it('masks a member, an ended right, an entity person and a past access outside the mailbox', async () => {
    const rights = await kit.rights(PEOPLE.middle, 'backoffice')
    const raw = value(await getTeam(kit.db, rights, GROUP, new Date(), MAILBOX, true))
    const pastGrants = (raw.past ?? []).filter((p) => p.kind === 'grant_revoked').map((p) => p.id)
    const pastUsers = pastGrants.length
      ? await kit.db
          .select({ id: t.accessGrant.userId })
          .from(t.accessGrant)
          .where(inArray(t.accessGrant.id, pastGrants))
      : []
    const users = [
      ...new Set(
        [...raw.members, ...raw.ended].map((m) => m.user.id).concat(pastUsers.map((u) => u.id)),
      ),
    ]
    const people = raw.entities.flatMap((e) => e.people.map((p) => p.personId))
    expect(users.length > 0 && people.length > 0 && (raw.past?.length ?? 0) > 0).toBe(true)
    for (const id of users)
      await kit.db
        .update(t.appUser)
        .set({ email: `outside.${id.slice(0, 8)}@elsewhere.test` })
        .where(eq(t.appUser.id, id))
    await kit.db
      .update(t.person)
      .set({ email: 'outside.person@elsewhere.test' })
      .where(inArray(t.person.id, people))
    const invited = [
      ...raw.invitations.map((i) => i.id),
      ...(raw.past ?? []).filter((p) => p.kind.startsWith('invitation')).map((p) => p.id),
    ]
    if (invited.length)
      await kit.db
        .update(t.invitation)
        .set({ email: 'outside.invitee@elsewhere.test' })
        .where(inArray(t.invitation.id, invited))
    const view = value(await getTeam(kit.db, rights, GROUP, new Date(), MAILBOX))
    const shown = [
      ...view.invitations.map((i) => i.email),
      ...view.members.map((m) => m.user.email),
      ...view.ended.map((m) => m.user.email),
      ...view.entities.flatMap((e) => e.people.map((p) => p.email)),
      ...(view.past ?? []).map((p) => p.email),
    ].filter((e): e is string => e !== null)
    expect(shown.length > 0).toBe(true)
    expect(shown.every((e) => e.startsWith('•••@'))).toBe(true)
    // The written request is still matched on the address as stored, never answered in clear.
    const target = raw.members[0]
    read = { ...NOTHING, email: `outside.${target?.user.id.slice(0, 8)}@elsewhere.test` }
    const w = await kit.as(PEOPLE.middle, 'backoffice')
    const proposal = value(
      await readRequest(kit.db, w, kit.storage, engine, GROUP, await dropped(), MAILBOX),
    )
    expect(proposal.name).toBe(target?.user.name)
    expect(proposal.email).toBeNull()
    // An invitation named, or an address read and matched with no one: answered masked.
    const open = raw.invitations.find((i) => i.name)
    read = { ...NOTHING, person: open?.name ?? null }
    const named = value(
      await readRequest(kit.db, w, kit.storage, engine, GROUP, await dropped(), MAILBOX),
    )
    expect(named.invitationId).toBe(open?.id)
    expect(named.email).toBe('•••@elsewhere.test')
    read = { ...NOTHING, person: 'Nouvelle Personne', email: 'nouvelle@elsewhere.test' }
    const unknown = value(
      await readRequest(kit.db, w, kit.storage, engine, GROUP, await dropped(), MAILBOX),
    )
    expect(unknown.email).toBe('•••@elsewhere.test')
  })
})

describe("the written request's daily caps", () => {
  it("stops uploads and readings past the day's share", async () => {
    const w = await kit.as(PEOPLE.middle, 'backoffice')
    const drop = await dropped()
    await setLimit(kit.db, 'demo.readings_per_day', 0)
    await setLimit(kit.db, 'demo.uploads_per_day', 0)
    try {
      expect(refusal(await readRequest(kit.db, w, kit.storage, engine, GROUP, drop))).toMatchObject(
        { status: 429, error: 'daily_cap' },
      )
      expect(
        refusal(
          await prepareRequestUpload(kit.db, w, kit.storage, GROUP, {
            mimeType: 'application/pdf',
            sizeBytes: PDF.length,
          }),
        ),
      ).toMatchObject({ status: 429, error: 'daily_cap' })
    } finally {
      await setLimit(kit.db, 'demo.readings_per_day', null)
      await setLimit(kit.db, 'demo.uploads_per_day', null)
    }
  })
})
