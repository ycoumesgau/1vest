import { randomBytes } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { loadRights } from '../domain/access/authorize'
import * as t from '../domain/db/schema'
import { setLimit } from '../domain/demo/limit-testing'
import { ENTITY_KINDS } from '../domain/files/requirements'
import { authenticateService, provisionServiceAccount } from '../domain/machine/accounts'
import { atomically, ok } from '../domain/outcome'
import { reset } from '../domain/seed'
import { shareClassId } from '../domain/seed/funds'
import { seedId } from '../domain/seed/ids'
import { aliasAddress, mailbox } from '../domain/seed/personas'
import { act, createInstitutional, openInstitutional } from '../domain/subscriptions/service'
import { record, writer } from '../domain/write'
import { machineRoute } from './machine'
import { type Json, openRoutes, type RouteKit } from './route-kit'

/**
 * #390: the Salesforce connector's routes under `/v1/machine/salesforce/`, with the service
 * account's key as its bearer; BO-93's « Resynchroniser » for an administrator.
 */
const SECRET = 's'.repeat(40)
const newKey = () => randomBytes(32).toString('base64url')
const GROUP = seedId('organisation', 'lp2-group')
const OTHER_GROUP = seedId('organisation', 'lp3-group')
const VIE = seedId('holder', 'lp2-vie')
const SCALE_UP_IV_I = shareClassId('onevest-scale-up-fund-iv', 'I')
const SALES = seedId('user', 'staff-sales')
const box = mailbox({ DEMO_MAILBOX: 'demo.mailbox@example.test' })
const sfId = (prefix: string, n: number) => `${prefix}${String(n).padStart(12, '0')}AAA`

let kit: RouteKit
let key: string

/** The machine's call: its key as the bearer, unless another `authorization` is given. */
function machine(
  method: string,
  route: string,
  options: { key?: string | null; body?: unknown; query?: Record<string, string> } = {},
  params: Record<string, string> = {},
) {
  const k = options.key === undefined ? key : options.key
  return kit.call(method, `machine/salesforce/${route}`, params, {
    body: options.body,
    query: options.query,
    headers: k === null ? {} : { authorization: `Bearer ${k}` },
  })
}

const opportunity = (n: number, group: Json = {}) => ({
  opportunityId: sfId('006', n),
  clientGroup: { coreId: null, salesforceId: sfId('001', n), legalName: `Groupe ${n}`, ...group },
  accountOwner: {
    salesforceId: sfId('005', 1),
    email: aliasAddress('bo-sales', box),
    firstName: 'Camille',
    lastName: 'Vendeur',
  },
  shareClassId: SCALE_UP_IV_I,
  amount: 500_000_000,
  currency: 'EUR',
  contact: {
    salesforceId: sfId('003', n),
    email: `demo.mailbox+sf-contact-${n}@example.test`,
    firstName: 'Claude',
    lastName: 'Contact',
    title: 'Directeur financier',
  },
  inviteName: 'Claude Contact',
})

const subOf = async (opportunityId: string) =>
  kit.db.select().from(t.subscription).where(eq(t.subscription.salesforceId, opportunityId))
const rowsOf = (action: string) =>
  kit.db
    .select({
      subjectId: t.timelineEvent.subjectId,
      kind: t.timelineEvent.actorServiceKind,
      visible: t.timelineEvent.visibleToClient,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .where(eq(t.timelineEvent.action, action))

beforeAll(async () => {
  kit = await openRoutes()
  // The contact's address is checked against the demo mailbox, as in production.
  vi.stubEnv('DEMO_MAILBOX', 'demo.mailbox@example.test')
  key = newKey()
  expect(await provisionServiceAccount(kit.db, SECRET, 'salesforce', key)).toBe('created')
}, 120_000)

afterAll(async () => {
  await kit?.close()
})

describe('the machine’s key', () => {
  it('opens the salesforce routes, and nothing without it', async () => {
    expect((await machine('GET', 'changes')).status).toBe(200)
    expect((await machine('GET', 'changes', { key: null })).status).toBe(401)
    expect((await machine('GET', 'changes', { key: 'short' })).status).toBe(401)
    expect((await machine('GET', 'changes', { key: newKey() })).status).toBe(401)
    // A session's token is no machine's key.
    const session = await kit.signIn('bo-admin', 'backoffice')
    expect((await machine('GET', 'changes', { key: session })).status).toBe(401)
  })

  it('belongs to one kind: another kind’s key opens no salesforce route', async () => {
    const scheduler = newKey()
    expect(await provisionServiceAccount(kit.db, SECRET, 'scheduler', scheduler)).toBe('created')
    expect((await machine('GET', 'changes', { key: scheduler })).status).toBe(401)
  })

  it('is provisioned from the environment: unchanged, rotated, revoked until it changes', async () => {
    expect(await provisionServiceAccount(kit.db, SECRET, 'salesforce', undefined)).toBe('unset')
    expect(await provisionServiceAccount(kit.db, SECRET, 'salesforce', 'not-a-key')).toBe('invalid')
    expect(await provisionServiceAccount(kit.db, SECRET, 'salesforce', ` ${key} `)).toBe(
      'unchanged',
    )
    // Only the keyed digest is kept.
    const [row] = await kit.db
      .select()
      .from(t.serviceAccount)
      .where(eq(t.serviceAccount.name, 'salesforce'))
    expect(row?.keyHash.includes(key)).toBe(false)
    await kit.db
      .update(t.serviceAccount)
      .set({ revokedAt: new Date() })
      .where(eq(t.serviceAccount.name, 'salesforce'))
    expect((await machine('GET', 'changes')).status).toBe(401)
    // No build lifts a revocation: neither the same key, nor another `AUTH_SECRET`, nor a new key.
    expect(await provisionServiceAccount(kit.db, SECRET, 'salesforce', key)).toBe('revoked')
    expect((await machine('GET', 'changes')).status).toBe(401)
    const other = 'o'.repeat(40)
    expect(await provisionServiceAccount(kit.db, other, 'salesforce', key)).toBe('revoked')
    expect(await authenticateService(kit.db, other, 'salesforce', key)).toBe(null)
    const former = key
    key = newKey()
    expect(await provisionServiceAccount(kit.db, SECRET, 'salesforce', key)).toBe('revoked')
    expect((await machine('GET', 'changes')).status).toBe(401)
    // The owner lifts it by hand, once the new key is set.
    await kit.db
      .update(t.serviceAccount)
      .set({ revokedAt: null })
      .where(eq(t.serviceAccount.name, 'salesforce'))
    expect((await machine('GET', 'changes')).status).toBe(200)
    expect((await machine('GET', 'changes', { key: former })).status).toBe(401)
    // A live account takes a new key as a rotation; an unset variable revokes nothing.
    key = newKey()
    expect(await provisionServiceAccount(kit.db, SECRET, 'salesforce', key)).toBe('rotated')
    expect(await provisionServiceAccount(kit.db, SECRET, 'salesforce', undefined)).toBe('unset')
    expect((await machine('GET', 'changes')).status).toBe(200)
  })

  it('reaches only the routes its kind’s table names', async () => {
    const reached: string[] = []
    const handler = machineRoute('salesforce', 'subscriptions.delete', async () => {
      reached.push('handler')
      return Response.json({})
    })
    const response = await handler(
      new Request('http://core.test/v1/machine/salesforce/x', {
        headers: { authorization: `Bearer ${key}` },
      }),
      { params: Promise.resolve({}) },
    )
    expect(response.status).toBe(401)
    expect(reached).toEqual([])
  })
})

describe('an opportunity started in core', () => {
  it('refuses a malformed call, an unknown owner, another currency', async () => {
    const empty = await machine('POST', 'subscriptions', { body: {} })
    expect(empty.status).toBe(400)
    expect(Object.keys(empty.body.fields as Json).sort()).toEqual(
      [
        'amount',
        'clientGroup.legalName',
        'clientGroup.salesforceId',
        'contact.email',
        'contact.title',
        'inviteName',
        'opportunityId',
        'shareClassId',
      ].sort(),
    )
    expect((await machine('POST', 'subscriptions', { body: [] })).status).toBe(400)
    // The administrator is never the owner: only a sales user is matched.
    const admin = opportunity(1)
    admin.accountOwner.email = aliasAddress('bo-admin', box)
    expect((await machine('POST', 'subscriptions', { body: admin })).body).toEqual({
      error: 'invalid',
      fields: { accountOwner: 'unknown' },
    })
    expect(
      (await machine('POST', 'subscriptions', { body: { ...opportunity(1), currency: 'USD' } }))
        .body,
    ).toEqual({ error: 'invalid', fields: { currency: 'not_the_class' } })
    // A sales user disabled, or whose role was taken away, is no owner.
    const unknown = { error: 'invalid', fields: { accountOwner: 'unknown' } }
    await kit.db.update(t.appUser).set({ disabledAt: new Date() }).where(eq(t.appUser.id, SALES))
    try {
      expect((await machine('POST', 'subscriptions', { body: opportunity(1) })).body).toEqual(
        unknown,
      )
    } finally {
      await kit.db.update(t.appUser).set({ disabledAt: null }).where(eq(t.appUser.id, SALES))
    }
    await kit.db
      .update(t.staffRole)
      .set({ revokedAt: new Date() })
      .where(eq(t.staffRole.userId, SALES))
    try {
      expect((await machine('POST', 'subscriptions', { body: opportunity(1) })).body).toEqual(
        unknown,
      )
    } finally {
      await kit.db.update(t.staffRole).set({ revokedAt: null }).where(eq(t.staffRole.userId, SALES))
    }
    // An address outside the demo mailbox is refused before anything is written.
    const outside = opportunity(1)
    outside.contact.email = 'someone@outside.test'
    expect((await machine('POST', 'subscriptions', { body: outside })).body).toEqual({
      error: 'invalid',
      fields: { 'contact.email': 'outside_demo_mailbox' },
    })
    expect(await subOf(sfId('006', 1))).toEqual([])
    const groups = await kit.db
      .select()
      .from(t.organisation)
      .where(eq(t.organisation.salesforceId, sfId('001', 1)))
    expect(groups).toEqual([])
  })

  it('opens the subscription once, its group and owner set, the link sent', async () => {
    const made = await machine('POST', 'subscriptions', { body: opportunity(1) })
    expect(made.status).toBe(201)
    expect(made.body.status).toBe('invited')
    const [sub] = await subOf(sfId('006', 1))
    expect([sub?.id, sub?.channel, sub?.shareClassId, sub?.amount]).toEqual([
      made.body.subscriptionId,
      'institutional',
      SCALE_UP_IV_I,
      500_000_000,
    ])
    const [group] = await kit.db
      .select()
      .from(t.organisation)
      .where(eq(t.organisation.id, made.body.clientGroupId as string))
    expect([group?.kind, group?.legalName, group?.salesforceId, group?.ownerUserId]).toEqual([
      'client_group',
      'Groupe 1',
      sfId('001', 1),
      SALES,
    ])
    const sent = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientAddress, 'demo.mailbox+sf-contact-1@example.test'))
    expect(sent.length).toBe(1)
    const started = (await rowsOf('subscription.salesforce.started')).filter(
      (r) => r.subjectId === sub?.id,
    )
    expect(started.map((r) => [r.kind, r.visible])).toEqual([['salesforce', 'no']])

    // Again: the same subscription, never a second one, nor a second link.
    const again = await machine('POST', 'subscriptions', { body: opportunity(1) })
    expect(again.status).toBe(200)
    expect(again.body.subscriptionId).toBe(sub?.id)
    expect((await subOf(sfId('006', 1))).length).toBe(1)
    const sentAgain = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientAddress, 'demo.mailbox+sf-contact-1@example.test'))
    expect(sentAgain.length).toBe(1)
    // Every call writes its row, the machine's.
    const calls = (await rowsOf('subscription.salesforce.started')).filter(
      (r) => r.subjectId === sub?.id,
    )
    expect(calls.map((r) => [r.kind, r.visible])).toEqual([
      ['salesforce', 'no'],
      ['salesforce', 'no'],
    ])
  })

  it('opens one subscription for two calls at once', async () => {
    const answers = await Promise.all([
      machine('POST', 'subscriptions', { body: opportunity(2) }),
      machine('POST', 'subscriptions', { body: opportunity(2) }),
    ])
    expect(answers.map((a) => a.status).sort()).toEqual([200, 201])
    expect((await subOf(sfId('006', 2))).length).toBe(1)
    const sent = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientAddress, 'demo.mailbox+sf-contact-2@example.test'))
    expect(sent.length).toBe(1)
  })

  it('finds the group by core’s id, then by Salesforce’s, and refuses an account another holds', async () => {
    const byCore = await machine('POST', 'subscriptions', {
      body: opportunity(3, { coreId: GROUP, salesforceId: sfId('001', 3) }),
    })
    expect(byCore.status).toBe(201)
    expect(byCore.body.clientGroupId).toBe(GROUP)
    const [group] = await kit.db.select().from(t.organisation).where(eq(t.organisation.id, GROUP))
    expect(group?.salesforceId).toBe(sfId('001', 3))
    // The account's id alone finds that group.
    const bySalesforce = await machine('POST', 'subscriptions', {
      body: opportunity(4, { salesforceId: sfId('001', 3) }),
    })
    expect(bySalesforce.body.clientGroupId).toBe(GROUP)
    // A group that holds another account, or an account another group holds: 409.
    const held = await machine('POST', 'subscriptions', {
      body: opportunity(5, { coreId: GROUP, salesforceId: sfId('001', 5) }),
    })
    expect(held.status).toBe(409)
    expect(held.body).toEqual({ error: 'taken', fields: { 'clientGroup.salesforceId': 'held' } })
    const other = await machine('POST', 'subscriptions', {
      body: opportunity(6, { coreId: OTHER_GROUP, salesforceId: sfId('001', 3) }),
    })
    expect(other.status).toBe(409)
    expect(await subOf(sfId('006', 5))).toEqual([])
    expect(await subOf(sfId('006', 6))).toEqual([])
  })
})

describe('the account’s owner', () => {
  it('follows Salesforce: a sales user only, on a client group only', async () => {
    const owner = { email: aliasAddress('bo-sales', box) }
    await kit.db
      .update(t.organisation)
      .set({ ownerUserId: null })
      .where(eq(t.organisation.id, OTHER_GROUP))
    const set = await machine(
      'PUT',
      'client-groups/[id]/account-owner',
      { body: owner },
      { id: OTHER_GROUP },
    )
    expect(set.status).toBe(200)
    expect(set.body).toEqual({ clientGroupId: OTHER_GROUP, ownerUserId: SALES })
    const rows = (await rowsOf('salesforce.account_owner_set')).filter(
      (r) => r.subjectId === OTHER_GROUP,
    )
    expect(rows.map((r) => [r.kind, r.visible])).toEqual([['salesforce', 'no']])
    // The same owner again: nothing changes, the call still writes its row.
    expect(
      (
        await machine(
          'PUT',
          'client-groups/[id]/account-owner',
          { body: owner },
          { id: OTHER_GROUP },
        )
      ).status,
    ).toBe(200)
    const after = (await rowsOf('salesforce.account_owner_set')).filter(
      (r) => r.subjectId === OTHER_GROUP,
    )
    expect(after.length).toBe(2)
    expect(
      (
        await machine(
          'PUT',
          'client-groups/[id]/account-owner',
          { body: { email: aliasAddress('bo-admin', box) } },
          { id: OTHER_GROUP },
        )
      ).body,
    ).toEqual({ error: 'invalid', fields: { accountOwner: 'unknown' } })
    const [vehicle] = await kit.db
      .select({ org: t.holder.organisationId })
      .from(t.holder)
      .where(eq(t.holder.id, VIE))
    for (const id of [vehicle?.org as string, '00000000-0000-4000-8000-000000000000', 'nope']) {
      expect(
        (await machine('PUT', 'client-groups/[id]/account-owner', { body: owner }, { id })).status,
      ).toBe(404)
    }
  })
})

describe('what changed, read by Salesforce', () => {
  let cursor: string

  it('answers each tracked subscription as its whole state, nothing internal', async () => {
    const read = await machine('GET', 'changes')
    expect(read.status).toBe(200)
    const items = read.body.items as Json[]
    const opportunities = items.map((i) => i.opportunityId).sort()
    expect(opportunities).toEqual([1, 2, 3, 4].map((n) => sfId('006', n)))
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(
        [
          'amount',
          'beneficialOwners',
          'clientGroup',
          'currency',
          'initiator',
          'opportunityId',
          'shareClassId',
          'startedBy',
          'reference',
          'shareableReason',
          'signatories',
          'status',
          'statusChangedAt',
          'subscriptionId',
          'vehicle',
        ].sort(),
      )
      // Salesforce's own: the opportunity it holds, no LP to name, no amount (it has it).
      expect([item.startedBy, item.initiator, item.amount]).toEqual(['salesforce', null, null])
    }
    expect(read.body.resyncRequested).toBe(false)
    cursor = read.body.nextCursor as string
    const rows = await rowsOf('salesforce.changes_read')
    expect(rows.every((r) => r.kind === 'salesforce' && r.visible === 'no')).toBe(true)
    // Nothing since.
    const none = await machine('GET', 'changes', { query: { cursor } })
    expect(none.body.items).toEqual([])
    expect(none.body.nextCursor).toBe(cursor)
  })

  it('moves on a change of the vehicle, with its signatories and beneficial owners', async () => {
    const [sub] = await subOf(sfId('006', 3))
    await kit.db.insert(t.accessGrant).values({
      userId: seedId('user', 'lp2-admin'),
      scope: 'client_group',
      clientGroupId: GROUP,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
    })
    const lp = writer(
      await loadRights(kit.db, {
        sessionId: 'test',
        userId: seedId('user', 'lp2-admin'),
        audience: 'investor',
      }),
    )
    const chosen = await act(kit.db, lp, sub?.id as string, 'select_vehicle', {
      holderId: VIE,
      shareClassId: SCALE_UP_IV_I,
    })
    expect(chosen.ok).toBe(true)
    const read = await machine('GET', 'changes', { query: { cursor } })
    const items = read.body.items as Json[]
    expect(items.map((i) => i.opportunityId)).toEqual([sfId('006', 3)])
    const [holder] = await kit.db.select().from(t.holder).where(eq(t.holder.id, VIE))
    const item = items[0] as Json
    expect((item.vehicle as Json).coreId).toBe(holder?.organisationId)
    expect((item.signatories as Json[]).length > 0).toBe(true)
    for (const s of item.signatories as Json[]) expect(s.signedAt).toBe(null)
    cursor = read.body.nextCursor as string
  })

  it('takes a row whole, even past the limit, so that the cursor moves', async () => {
    // The same vehicle for a second opportunity: one row now names both.
    const [sub] = await subOf(sfId('006', 4))
    const lp = writer(
      await loadRights(kit.db, {
        sessionId: 'test',
        userId: seedId('user', 'lp2-admin'),
        audience: 'investor',
      }),
    )
    expect(
      (
        await act(kit.db, lp, sub?.id as string, 'select_vehicle', {
          holderId: VIE,
          shareClassId: SCALE_UP_IV_I,
        })
      ).ok,
    ).toBe(true)
    const read = await machine('GET', 'changes', { query: { cursor, limit: '1' } })
    expect((read.body.items as Json[]).map((i) => i.opportunityId).sort()).toEqual([
      sfId('006', 3),
      sfId('006', 4),
    ])
    expect(read.body.nextCursor === cursor).toBe(false)
    cursor = read.body.nextCursor as string
  })

  it('moves when a signatory joins the vehicle, or on a row about the vehicle only', async () => {
    const admin = writer(
      await loadRights(kit.db, {
        sessionId: 'test',
        userId: seedId('user', 'staff-admin'),
        audience: 'backoffice',
      }),
    )
    const [invited] = await kit.db
      .insert(t.invitation)
      .values({
        kind: 'lp_by_sales',
        email: 'demo.mailbox+sf-signatory@example.test',
        tokenHash: `test-${randomBytes(8).toString('hex')}`,
        invitedBy: SALES,
        holderId: VIE,
        grantRole: 'signatory',
        expiresAt: new Date(Date.now() + 86_400_000),
      })
      .returning({ id: t.invitation.id })
    await atomically(kit.db, async (tx) => {
      await record(tx, admin, {
        subjectType: 'invitation',
        subjectId: invited?.id as string,
        action: 'invitation.accepted',
      })
      return ok(null)
    })
    const joined = await machine('GET', 'changes', { query: { cursor } })
    expect((joined.body.items as Json[]).map((i) => i.opportunityId).sort()).toEqual([
      sfId('006', 3),
      sfId('006', 4),
    ])
    cursor = joined.body.nextCursor as string
    // A row whose only tie is the vehicle, as its file's.
    await atomically(kit.db, async (tx) => {
      await record(tx, admin, {
        subjectType: 'investor_file',
        subjectId: '00000000-0000-4000-8000-000000000001',
        action: 'file.test_touched',
        holderId: VIE,
      })
      return ok(null)
    })
    const touched = await machine('GET', 'changes', { query: { cursor } })
    expect((touched.body.items as Json[]).length).toBe(2)
    cursor = touched.body.nextCursor as string
  })

  it('sends the vehicle’s kind, live signatories, masked outside addresses, the shared reason only', async () => {
    const all = async () => (await machine('GET', 'changes')).body.items as Json[]
    const item = (items: Json[], n: number) =>
      items.find((i) => i.opportunityId === sfId('006', n)) as Json
    const before = item(await all(), 3)
    const kind = (before.vehicle as Json).entityKind
    expect((ENTITY_KINDS as readonly unknown[]).includes(kind)).toBe(true)
    const signatories = before.signatories as Json[]
    expect(signatories.length >= 2).toBe(true)
    const first = signatories[0] as Json
    // An ended grant is no signatory; an address outside the demo mailbox leaves masked.
    const [person] = await kit.db
      .select({ userId: t.appUser.id, email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.personId, first.coreId as string))
    const [grant] = await kit.db
      .select({ id: t.accessGrant.id })
      .from(t.accessGrant)
      .where(eq(t.accessGrant.userId, person?.userId as string))
    const second = (signatories[1] as Json).coreId as string
    const [other] = await kit.db
      .select({ userId: t.appUser.id, email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.personId, second))
    await kit.db
      .update(t.accessGrant)
      .set({ endsAt: new Date(Date.now() - 1000) })
      .where(eq(t.accessGrant.id, grant?.id as string))
    await kit.db
      .update(t.appUser)
      .set({ email: 'someone@outside.test' })
      .where(eq(t.appUser.id, other?.userId as string))
    try {
      const after = item(await all(), 3)
      const ids = (after.signatories as Json[]).map((s) => s.coreId)
      expect(ids.includes(first.coreId)).toBe(false)
      const masked = (after.signatories as Json[]).find((s) => s.coreId === second) as Json
      expect(masked.email).toBe('•••@outside.test')
    } finally {
      await kit.db
        .update(t.accessGrant)
        .set({ endsAt: null })
        .where(eq(t.accessGrant.id, grant?.id as string))
      await kit.db
        .update(t.appUser)
        .set({ email: other?.email as string })
        .where(eq(t.appUser.id, other?.userId as string))
    }
    // A grant not yet started, or a disabled user, is no signatory either.
    const ids = async () => (item(await all(), 3).signatories as Json[]).map((s) => s.coreId)
    await kit.db
      .update(t.accessGrant)
      .set({ startsAt: new Date(Date.now() + 86_400_000) })
      .where(eq(t.accessGrant.id, grant?.id as string))
    try {
      expect((await ids()).includes(first.coreId)).toBe(false)
    } finally {
      await kit.db
        .update(t.accessGrant)
        .set({ startsAt: new Date('2026-01-01') })
        .where(eq(t.accessGrant.id, grant?.id as string))
    }
    expect((await ids()).includes(first.coreId)).toBe(true)
    await kit.db
      .update(t.appUser)
      .set({ disabledAt: new Date() })
      .where(eq(t.appUser.id, person?.userId as string))
    try {
      expect((await ids()).includes(first.coreId)).toBe(false)
    } finally {
      await kit.db
        .update(t.appUser)
        .set({ disabledAt: null })
        .where(eq(t.appUser.id, person?.userId as string))
    }
    // Each item names its own vehicle's people only: an order without a vehicle, nobody.
    const bare = item(await all(), 1)
    expect([bare.vehicle, bare.signatories, bare.beneficialOwners]).toEqual([null, [], []])
    // Beneficial owners: validated ones only, never a proposed relationship.
    const vehicleOrg = (before.vehicle as Json).coreId as string
    const [owner] = await kit.db
      .insert(t.person)
      .values({ firstNames: 'Prune', lastName: 'Proposée' })
      .returning({ id: t.person.id })
    const [proposed] = await kit.db
      .insert(t.relationship)
      .values({
        fromPersonId: owner?.id,
        toOrganisationId: vehicleOrg,
        type: 'beneficial_owner',
        percentageBp: 3000,
        status: 'proposed',
      })
      .returning({ id: t.relationship.id })
    const owners = async () =>
      ((item(await all(), 3).beneficialOwners as Json[]) ?? []).map((o) => o.coreId)
    expect((await owners()).includes(owner?.id)).toBe(false)
    await kit.db
      .update(t.relationship)
      .set({ status: 'validated' })
      .where(eq(t.relationship.id, proposed?.id as string))
    expect((await owners()).includes(owner?.id)).toBe(true)
    const bareNow = item(await all(), 1)
    expect([bareNow.signatories, bareNow.beneficialOwners]).toEqual([[], []])
    await kit.db.delete(t.relationship).where(eq(t.relationship.id, proposed?.id as string))

    // Refused: the reason shared with the client leaves, never the internal one.
    const [refused] = await subOf(sfId('006', 2))
    await kit.db
      .update(t.subscription)
      .set({
        status: 'rejected',
        rejectionReasonInternal: 'Motif interne à ne pas transmettre',
        rejectionReasonShared: 'Motif partagé avec le client',
      })
      .where(eq(t.subscription.id, refused?.id as string))
    const body = JSON.stringify(await all())
    expect(item(await all(), 2).shareableReason).toBe('Motif partagé avec le client')
    expect(body.includes('Motif interne')).toBe(false)
  })

  it('refuses a cursor or a limit not its own; reads a former chain from the start', async () => {
    expect((await machine('GET', 'changes', { query: { cursor: 'nope' } })).status).toBe(400)
    for (const limit of ['0', '51', 'x']) {
      expect((await machine('GET', 'changes', { query: { limit } })).status).toBe(400)
    }
    const one = await machine('GET', 'changes', { query: { limit: '1' } })
    expect((one.body.items as Json[]).length).toBe(1)
    const former = Buffer.from(`c1:00000000-0000-4000-8000-000000000000:999999`).toString(
      'base64url',
    )
    const reset = await machine('GET', 'changes', { query: { cursor: former } })
    expect(reset.body.resyncRequested).toBe(true)
    expect((reset.body.items as Json[]).length).toBe(4)
  })

  it('answers « Resynchroniser » once, asked by an administrator only, under its cap', async () => {
    const admin = await kit.signIn('bo-admin', 'backoffice')
    const sales = await kit.signIn('bo-sales', 'backoffice')
    const resync = (token: string) =>
      kit.call(
        'POST',
        '[audience]/integrations/salesforce/resync',
        { audience: 'backoffice' },
        { token, body: {} },
      )
    expect((await resync(sales)).status).toBe(403)
    expect((await machine('GET', 'changes', { query: { cursor } })).body.resyncRequested).toBe(
      false,
    )
    expect((await resync(admin)).status).toBe(202)
    expect((await machine('GET', 'changes', { query: { cursor } })).body.resyncRequested).toBe(true)
    expect((await machine('GET', 'changes', { query: { cursor } })).body.resyncRequested).toBe(
      false,
    )
    await setLimit(kit.db, 'demo.salesforce_resyncs_per_day', 1)
    const capped = await resync(admin)
    expect(capped.status).toBe(429)
    expect(capped.body).toEqual({ error: 'daily_cap', feature: 'salesforce_resync' })
  })
})

describe('a subscription an LP started (#573)', () => {
  it('is read with no opportunity, its group, class and LP, until its links are written', async () => {
    const start = await machine('GET', 'changes')
    let cursor = start.body.nextCursor as string
    const lpUser = seedId('user', 'lp2-admin')
    const lp = writer(
      await loadRights(kit.db, { sessionId: 'test', userId: lpUser, audience: 'investor' }),
    )
    const opened = await atomically(kit.db, (tx) =>
      openInstitutional(tx, lp, {
        clientGroupId: GROUP,
        fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
        shareClassId: SCALE_UP_IV_I,
        amount: 250_000_000,
      }),
    )
    expect(opened.ok).toBe(true)
    const sub = opened.ok ? opened.value : null
    // As the LP's « Souscrire » opens it (the branch after #898): already invited.
    await kit.db
      .update(t.subscription)
      .set({ status: 'invited', ownerRole: 'lp_contact' })
      .where(eq(t.subscription.id, sub?.id as string))
    // BO-23's, opened by sales in the back office, stays out of what Salesforce reads.
    const bo23 = await createInstitutional(
      kit.db,
      writer(
        await loadRights(kit.db, { sessionId: 'test', userId: SALES, audience: 'backoffice' }),
      ),
      { clientGroupId: GROUP, fundId: seedId('fund', 'onevest-scale-up-fund-iv') },
    )
    expect(bo23.ok).toBe(true)

    const read = await machine('GET', 'changes', { query: { cursor } })
    const items = read.body.items as Json[]
    expect(items.map((i) => i.subscriptionId)).toEqual([sub?.id])
    const item = items[0] as Json
    const [person] = await kit.db
      .select({ personId: t.appUser.personId, email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, lpUser))
    const [group] = await kit.db.select().from(t.organisation).where(eq(t.organisation.id, GROUP))
    expect([
      item.status,
      item.opportunityId,
      item.startedBy,
      item.shareClassId,
      item.amount,
      item.currency,
    ]).toEqual(['invited', null, 'lp', SCALE_UP_IV_I, 250_000_000, 'EUR'])
    expect(item.clientGroup).toEqual({
      coreId: GROUP,
      salesforceId: group?.salesforceId ?? null,
      legalName: group?.legalName,
    })
    expect((item.initiator as Json).coreId).toBe(person?.personId)
    expect((item.initiator as Json).email).toBe(person?.email)
    cursor = read.body.nextCursor as string

    // The connector's opportunity, the group's account and the LP's contact, written back.
    const groupSf = group?.salesforceId ?? sfId('001', 60)
    const links = [
      { type: 'subscription', coreId: sub?.id, salesforceId: sfId('006', 60) },
      // The group an earlier opportunity linked keeps its account: the same id, written again.
      { type: 'organisation', coreId: GROUP, salesforceId: groupSf },
      { type: 'person', coreId: person?.personId, salesforceId: sfId('003', 60) },
    ]
    const written = await machine('PUT', 'links', { body: { links } })
    expect(written.body).toEqual({ written: group?.salesforceId ? 2 : 3 })
    expect((await machine('PUT', 'links', { body: { links } })).body).toEqual({ written: 0 })
    const after = await machine('GET', 'changes', { query: { cursor } })
    const linked = (after.body.items as Json[]).find((i) => i.subscriptionId === sub?.id) as Json
    expect([
      linked.opportunityId,
      linked.startedBy,
      (linked.clientGroup as Json).salesforceId,
    ]).toEqual([sfId('006', 60), 'lp', groupSf])
    // An address outside the demo mailbox leaves masked, as a signatory's.
    await kit.db
      .update(t.appUser)
      .set({ email: 'someone@outside.test' })
      .where(eq(t.appUser.id, lpUser))
    try {
      const all = (await machine('GET', 'changes')).body.items as Json[]
      const mine = all.find((i) => i.subscriptionId === sub?.id) as Json
      expect((mine.initiator as Json).email).toBe('•••@outside.test')
    } finally {
      await kit.db
        .update(t.appUser)
        .set({ email: person?.email as string })
        .where(eq(t.appUser.id, lpUser))
    }
    // A second opportunity is never written over the first.
    expect(
      (
        await machine('PUT', 'links', {
          body: {
            links: [{ type: 'subscription', coreId: sub?.id, salesforceId: sfId('006', 61) }],
          },
        })
      ).body,
    ).toEqual({ error: 'taken', fields: { 'links.0.coreId': 'holds_another' } })
    // The group of a Salesforce subscription is not the connector's to link.
    const theirs = (await machine('GET', 'changes')).body.items as Json[]
    const salesforceGroup = (theirs.find((i) => i.startedBy === 'salesforce') as Json)
      .clientGroup as Json
    expect(
      (
        await machine('PUT', 'links', {
          body: {
            links: [
              {
                type: 'organisation',
                coreId: salesforceGroup.coreId,
                salesforceId: sfId('001', 62),
              },
            ],
          },
        })
      ).body,
    ).toEqual({ error: 'invalid', fields: { 'links.0.coreId': 'unknown' } })
    // Undone, so that the next tests read the seed's people as before.
    await kit.db
      .update(t.organisation)
      .set({ salesforceId: group?.salesforceId ?? null })
      .where(eq(t.organisation.id, GROUP))
    await kit.db
      .update(t.person)
      .set({ salesforceId: null })
      .where(eq(t.person.id, person?.personId as string))
  })
})

describe('the ids written back', () => {
  it('links the rows Salesforce reads, all or none, never an id another holds', async () => {
    const read = await machine('GET', 'changes', {
      query: { cursor: Buffer.from('').toString('base64url') },
    })
    const item = (read.body.items as Json[]).find((i) => i.opportunityId === sfId('006', 3)) as Json
    const vehicle = (item.vehicle as Json).coreId as string
    const signatory = ((item.signatories as Json[])[0] as Json).coreId as string
    const links = [
      { type: 'organisation', coreId: vehicle, salesforceId: sfId('001', 90) },
      { type: 'person', coreId: signatory, salesforceId: sfId('003', 90) },
    ]
    const written = await machine('PUT', 'links', { body: { links } })
    expect(written.status).toBe(200)
    expect(written.body).toEqual({ written: 2 })
    const callsBefore = (await rowsOf('salesforce.links_written')).length
    expect((await machine('PUT', 'links', { body: { links } })).body).toEqual({ written: 0 })
    // That account is now a vehicle's: no opportunity opens a client group on it.
    const onVehicle = await machine('POST', 'subscriptions', {
      body: opportunity(7, { salesforceId: sfId('001', 90) }),
    })
    expect(onVehicle.status).toBe(409)
    expect(await subOf(sfId('006', 7))).toEqual([])
    expect((await rowsOf('salesforce.links_written')).length).toBe(callsBefore + 1)
    const rows = (await rowsOf('salesforce.links_written')).filter((r) =>
      [vehicle, signatory].includes(r.subjectId),
    )
    expect(rows.map((r) => r.kind)).toEqual(['salesforce', 'salesforce'])

    // A person Salesforce does not read; a retail subscription.
    const client = (
      await kit.db
        .select({ personId: t.appUser.personId })
        .from(t.appUser)
        .where(eq(t.appUser.id, seedId('user', 'client-1')))
    )[0]?.personId as string
    expect(
      (
        await machine('PUT', 'links', {
          body: { links: [{ type: 'person', coreId: client, salesforceId: sfId('003', 91) }] },
        })
      ).body,
    ).toEqual({ error: 'invalid', fields: { 'links.0.coreId': 'unknown' } })
    const [retail] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.channel, 'advised'))
      .limit(1)
    expect(
      (
        await machine('PUT', 'links', {
          body: {
            links: [{ type: 'subscription', coreId: retail?.id, salesforceId: sfId('006', 91) }],
          },
        })
      ).status,
    ).toBe(400)
    // An institutional subscription Salesforce did not start: a link never adds it.
    const bo23 = await createInstitutional(
      kit.db,
      writer(
        await loadRights(kit.db, { sessionId: 'test', userId: SALES, audience: 'backoffice' }),
      ),
      { clientGroupId: OTHER_GROUP, fundId: seedId('fund', 'onevest-scale-up-fund-iv') },
    )
    const unstarted = bo23.ok ? bo23.value : null
    expect(unstarted?.salesforceId).toBe(null)
    expect(
      (
        await machine('PUT', 'links', {
          body: {
            links: [{ type: 'subscription', coreId: unstarted?.id, salesforceId: sfId('006', 95) }],
          },
        })
      ).body,
    ).toEqual({ error: 'invalid', fields: { 'links.0.coreId': 'unknown' } })

    // A row holding another id, or an id another row holds: 409, and nothing of the call written.
    const second = ((item.signatories as Json[])[1] as Json).coreId as string
    const personSf = async (id: string) =>
      (await kit.db.select().from(t.person).where(eq(t.person.id, id)))[0]?.salesforceId
    const taken = await machine('PUT', 'links', {
      body: {
        links: [
          { type: 'person', coreId: second, salesforceId: sfId('003', 94) },
          { type: 'organisation', coreId: vehicle, salesforceId: sfId('001', 93) },
        ],
      },
    })
    expect(taken.status).toBe(409)
    expect(taken.body).toEqual({ error: 'taken', fields: { 'links.1.coreId': 'holds_another' } })
    expect(await personSf(second)).toBe(null)
    const held = await machine('PUT', 'links', {
      body: { links: [{ type: 'person', coreId: second, salesforceId: sfId('003', 90) }] },
    })
    expect(held.status).toBe(409)
    expect(held.body).toEqual({ error: 'taken', fields: { 'links.0.salesforceId': 'held' } })
    expect(await personSf(second)).toBe(null)
  })
})

describe('the reset (BO-94)', () => {
  it('keeps the machines’ accounts', async () => {
    await reset(kit.db, { DEMO_MAILBOX: 'demo.mailbox@example.test' })
    expect((await machine('GET', 'changes')).status).toBe(200)
  }, 120_000)
})
