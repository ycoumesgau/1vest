import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { COMPLIANCE_ONLY_LINES } from '../reads'
import { exportRegister } from '../register'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act, createDraft } from '../subscriptions/service'
import { record, type Writer, writer } from '../write'
import { searchAudit } from './search'

/**
 * BO-91 « Journal d'audit » (#572, "Done when": an audit search finds a step of S-A with who did
 * it and on whose behalf): the timeline searched by subject, user, kind and period, for those
 * who read the audit log, and nothing of a line served but its coded fields.
 */
const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
const HOLDER = seedId('holder', 'client-1')
const ADVISER = seedId('user', 'adviser')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>
let reference: string
let started: Date

const rightsOf = (key: string, audience: Audience) =>
  loadRights(conn.db, { sessionId: 'test', userId: seedId('user', key), audience })
const as = async (key: string, audience: Audience, values: Partial<Writer> = {}) =>
  writer(await rightsOf(key, audience), values)

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
  started = new Date()
  // S-A, step 1, as its route writes it: the adviser opens the draft on the client's behalf,
  // and hands it to her.
  const adviser = await as('adviser', 'partner', { onBehalfOfHolderId: HOLDER })
  const created = await createDraft(conn.db, adviser, {
    holderId: HOLDER,
    shareClassId: VCE3_A,
    amount: 2_500_000,
    entryFeeBp: 300,
  })
  if (!created.ok) throw new Error(`draft refused: ${JSON.stringify(created)}`)
  reference = created.value.reference
  const sent = await act(
    conn.db,
    await as('adviser', 'partner', { onBehalfOfHolderId: HOLDER }),
    created.value.id,
    'send_to_client',
  )
  if (!sent.ok) throw new Error(`send refused: ${JSON.stringify(sent)}`)
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

describe('searchAudit', () => {
  it('finds the adviser’s draft of S-A by its reference: who, on whose behalf, what', async () => {
    const read = await searchAudit(conn.db, await rightsOf('staff-compliance', 'backoffice'), {
      subject: reference.toLowerCase(),
    })
    if (!read.ok) throw new Error('refused')
    const draft = read.value.items.find((l) => l.action === 'subscription.created')
    expect(draft?.actor).toMatchObject({ type: 'user', id: ADVISER, audience: 'partner' })
    expect(draft?.actor.type === 'user' && draft.actor.firm).toBeTruthy()
    expect(draft?.onBehalfOf).toEqual({ id: HOLDER, name: 'Camille Vasseur' })
    expect(draft?.kind).toBe('on_behalf')
    expect(draft?.subject).toMatchObject({
      type: 'subscription',
      reference,
      name: 'Camille Vasseur',
    })
    const sent = read.value.items.find((l) => l.action === 'subscription.send_to_client')
    expect(sent?.changes.find((c) => c.field === 'status')?.from).toBe('draft')
    // Newest first, and every line of the page is the order's.
    expect(read.value.items[0]?.action).toBe('subscription.send_to_client')
    expect(read.value.items.every((l) => l.subject.reference === reference)).toBe(true)
    expect(read.value.total).toBe(read.value.items.length)
  })

  it('finds the order by its holder’s name, and by its writer', async () => {
    const rights = await rightsOf('staff-admin', 'backoffice')
    const byName = await searchAudit(conn.db, rights, { subject: 'vasseur', since: iso(started) })
    if (!byName.ok) throw new Error('refused')
    expect(byName.value.items.some((l) => l.action === 'subscription.created')).toBe(true)
    const byUser = await searchAudit(conn.db, rights, { user: ADVISER, since: iso(started) })
    if (!byUser.ok) throw new Error('refused')
    expect(byUser.value.items.length).toBeGreaterThan(0)
    expect(byUser.value.items.every((l) => l.actor.type === 'user' && l.actor.id === ADVISER)).toBe(
      true,
    )
    // The filter's users are the staff accounts.
    expect(byUser.value.users.length).toBeGreaterThan(0)
    expect(byUser.value.users.some((u) => u.id === ADVISER)).toBe(false)
  })

  it('lists a disabled account', async () => {
    const rights = await rightsOf('staff-admin', 'backoffice')
    const sales = seedId('user', 'staff-sales')
    await conn.db.update(t.appUser).set({ disabledAt: new Date() }).where(eq(t.appUser.id, sales))
    try {
      const read = await searchAudit(conn.db, rights, { subject: reference })
      if (!read.ok) throw new Error('refused')
      expect(read.value.users.find((u) => u.id === sales)?.disabled).toBe(true)
      expect(read.value.users.filter((u) => u.disabled).length).toBe(1)
    } finally {
      await conn.db.update(t.appUser).set({ disabledAt: null }).where(eq(t.appUser.id, sales))
    }
  })

  it('keeps a period’s end, and reads « % » as typed', async () => {
    const rights = await rightsOf('staff-admin', 'backoffice')
    const ended = await searchAudit(conn.db, rights, { subject: reference, until: iso(started) })
    if (!ended.ok) throw new Error('refused')
    expect(ended.value.total).toBe(0)
    const open = await searchAudit(conn.db, rights, { subject: reference, since: iso(started) })
    if (!open.ok) throw new Error('refused')
    expect(open.value.total).toBeGreaterThan(0)
    for (const typed of ['%', '_']) {
      const read = await searchAudit(conn.db, rights, { subject: typed })
      if (!read.ok) throw new Error('refused')
      expect([typed, read.value.total]).toEqual([typed, 0])
    }
  })

  it('keeps compliance’s lines to compliance, and private notes to no one', async () => {
    const house = await as('staff-compliance', 'backoffice')
    const file = seedId('investor_file', 'client-1')
    const sensitive = [...COMPLIANCE_ONLY_LINES, 'screening.confirmed', 'screening.cleared']
    // Written out, so that a list shortened in the code turns this red.
    const notes = ['holder.contact_requested', 'task.done', 'task.assigned']
    await conn.db.transaction(async (tx) => {
      for (const action of [...sensitive, ...notes]) {
        await record(tx, house, {
          subjectType: 'investor_file',
          subjectId: file,
          holderId: HOLDER,
          action,
          reason: `Motif ${action}`,
        })
      }
      // A line naming the PEP block, whatever its action.
      await record(tx, house, {
        subjectType: 'investor_file',
        subjectId: file,
        holderId: HOLDER,
        action: 'file.block_confirmed',
        after: { kind: 'pep_status', version: 2 },
      })
    })
    const lines = async (key: string) => {
      const read = await searchAudit(conn.db, await rightsOf(key, 'backoffice'), {
        since: iso(started),
        perPage: '100',
      })
      if (!read.ok) throw new Error('refused')
      return read.value.items
    }
    const compliance = await lines('staff-compliance')
    for (const action of sensitive) {
      expect([action, compliance.find((l) => l.action === action)?.reason]).toEqual([
        action,
        `Motif ${action}`,
      ])
    }
    for (const action of notes) {
      const line = compliance.find((l) => l.action === action)
      expect([action, Boolean(line), line?.reason]).toEqual([action, true, null])
    }
    expect(compliance.some((l) => l.changes.some((c) => c.to === 'pep_status'))).toBe(true)
    const admin = await lines('staff-admin')
    for (const action of sensitive) {
      expect([action, admin.some((l) => l.action === action)]).toEqual([action, false])
    }
    for (const action of notes) {
      expect([action, admin.find((l) => l.action === action)?.reason]).toEqual([action, null])
    }
    expect(admin.some((l) => l.changes.some((c) => c.to === 'pep_status'))).toBe(false)
  })

  it('finds an adviser’s or a connector’s lines by « Sujet », by who wrote them', async () => {
    const rights = await rightsOf('staff-admin', 'backoffice')
    const connector = await as('adviser', 'partner', { serviceKind: 'salesforce' })
    await conn.db.transaction((tx) =>
      record(tx, connector, {
        subjectType: 'organisation',
        subjectId: seedId('organisation', 'audit-connector'),
        action: 'firm.member_removed',
      }),
    )
    // The adviser's draft, by the name of who wrote it: not the order's, nor its holder's.
    const byWriter = await searchAudit(conn.db, rights, { subject: 'abadie', since: iso(started) })
    if (!byWriter.ok) throw new Error('refused')
    expect(byWriter.value.items.some((l) => l.action === 'subscription.created')).toBe(true)
    // A connector, by the words the screen names it with, in either language.
    for (const typed of ['salesforce', 'SALESF']) {
      const read = await searchAudit(conn.db, rights, { subject: typed, since: iso(started) })
      if (!read.ok) throw new Error('refused')
      expect([typed, read.value.items.map((l) => l.action)]).toEqual([
        typed,
        ['firm.member_removed'],
      ])
    }
    const bank = await searchAudit(conn.db, rights, { subject: 'bancaire', since: iso(started) })
    if (!bank.ok) throw new Error('refused')
    expect(bank.value.items.some((l) => l.action === 'firm.member_removed')).toBe(false)
  })

  it('says an action it has no words for « other », in no family', async () => {
    const house = await as('staff-middle-office', 'backoffice')
    const order = seedId('subscription', 'audit-other')
    await conn.db.transaction((tx) =>
      record(tx, house, {
        subjectType: 'subscription',
        subjectId: order,
        action: 'subscription.reassigned',
      }),
    )
    const rights = await rightsOf('staff-admin', 'backoffice')
    const all = await searchAudit(conn.db, rights, { since: iso(started), perPage: '100' })
    if (!all.ok) throw new Error('refused')
    expect(all.value.items.find((l) => l.action === 'subscription.reassigned')?.kind).toBe('other')
    expect(all.value.items.find((l) => l.action === 'subscription.created')?.kind).toBe('on_behalf')
    for (const kind of ['decision', 'change', 'on_behalf', 'access', 'payment', 'parameter']) {
      const read = await searchAudit(conn.db, rights, { kind, since: iso(started), perPage: '100' })
      if (!read.ok) throw new Error('refused')
      expect([kind, read.value.items.some((l) => l.action === 'subscription.reassigned')]).toEqual([
        kind,
        false,
      ])
    }
    expect(await searchAudit(conn.db, rights, { kind: 'other' })).toMatchObject({ status: 400 })
  })

  it('says a piece’s refusal by its code, and a piece only by a well-formed id', async () => {
    const house = await as('staff-compliance', 'backoffice')
    const file = seedId('investor_file', 'client-1')
    const [doc] = await conn.db
      .select({ id: t.document.id, title: t.document.title })
      .from(t.document)
      .limit(1)
    if (!doc) throw new Error('no document')
    await conn.db.transaction(async (tx) => {
      for (const [code, evidence] of [
        ['illegible', doc.id],
        ['other', `${doc.id}' or 1=1`],
      ] as const) {
        await record(tx, house, {
          subjectType: 'requirement',
          subjectId: file,
          holderId: HOLDER,
          action: 'requirement.rejected',
          after: { status: 'rejected', code, evidenceDocumentId: evidence },
          reason: `Refus ${code}`,
        })
      }
    })
    const read = await searchAudit(conn.db, await rightsOf('staff-compliance', 'backoffice'), {
      since: iso(started),
      perPage: '100',
    })
    if (!read.ok) throw new Error('refused')
    const refusals = read.value.items.filter((l) => l.action === 'requirement.rejected')
    expect(refusals.map((l) => [l.why, l.reason, l.evidence])).toEqual([
      [null, 'Refus other', null],
      ['illegible', 'Refus illegible', { id: doc.id, title: doc.title }],
    ])
  })

  it('keeps one kind of line, and refuses an unknown one', async () => {
    const rights = await rightsOf('staff-admin', 'backoffice')
    const kept = await searchAudit(conn.db, rights, { kind: 'on_behalf', since: iso(started) })
    if (!kept.ok) throw new Error('refused')
    expect(kept.value.items.length).toBeGreaterThan(0)
    expect(kept.value.items.every((l) => l.kind === 'on_behalf' && l.onBehalfOf)).toBe(true)
    const decisions = await searchAudit(conn.db, rights, {
      kind: 'decision',
      subject: reference,
    })
    if (!decisions.ok) throw new Error('refused')
    expect(decisions.value.total).toBe(0)
    expect(await searchAudit(conn.db, rights, { kind: 'everything' })).toMatchObject({
      status: 400,
    })
    expect(await searchAudit(conn.db, rights, { since: '2026-11-28' })).toMatchObject({
      status: 400,
    })
    expect(await searchAudit(conn.db, rights, { user: 'julien' })).toMatchObject({ status: 400 })
    expect(await searchAudit(conn.db, rights, { page: '0' })).toMatchObject({ status: 400 })
    expect(await searchAudit(conn.db, rights, { page: '1e20' })).toMatchObject({ status: 400 })
    expect(await searchAudit(conn.db, rights, { perPage: '101' })).toMatchObject({ status: 400 })
    expect(await searchAudit(conn.db, rights, { until: 'demain' })).toMatchObject({ status: 400 })
    expect((await searchAudit(conn.db, rights, { subject: 'vass\0eur' })).ok).toBe(true)
  })

  it('serves a line’s coded fields only, never what it wrote as is', async () => {
    const read = await searchAudit(conn.db, await rightsOf('staff-admin', 'backoffice'), {
      subject: reference,
    })
    if (!read.ok) throw new Error('refused')
    const served = JSON.stringify(read.value.items)
    // The draft's line holds the amount; the search does not serve it.
    expect(served.includes('2500000')).toBe(false)
    for (const line of read.value.items) {
      expect(Object.keys(line).some((k) => k === 'before' || k === 'after')).toBe(false)
    }
  })

  it('pages the lines it keeps, with their count', async () => {
    const rights = await rightsOf('staff-admin', 'backoffice')
    const first = await searchAudit(conn.db, rights, { perPage: '2' })
    const second = await searchAudit(conn.db, rights, { perPage: '2', page: '2' })
    if (!first.ok || !second.ok) throw new Error('refused')
    expect(first.value.items.length).toBe(2)
    expect(first.value.total).toBeGreaterThan(2)
    expect(second.value.total).toBe(first.value.total)
    const ids = new Set(first.value.items.map((l) => l.id))
    expect(second.value.items.some((l) => ids.has(l.id))).toBe(false)
  })

  it('names an access by its person and group, never by the address it went to', async () => {
    const house = await as('staff-middle-office', 'backoffice')
    const group = seedId('organisation', 'lp2-group')
    const id = await conn.db.transaction(async (tx) => {
      const [made] = await tx
        .insert(t.invitation)
        .values({
          kind: 'colleague_by_team_admin',
          email: 'acces.equipe@example.test',
          tokenHash: `audit-test-${Date.now()}`,
          invitedBy: house.rights.userId,
          clientGroupId: group,
          grantRole: 'team_admin',
          payload: { name: 'Odile Ferrand' },
          expiresAt: new Date(Date.now() + 86_400_000),
        })
        .returning({ id: t.invitation.id })
      if (!made) throw new Error('no invitation')
      await record(tx, house, {
        subjectType: 'invitation',
        subjectId: made.id,
        action: 'team.changed_by_house',
        after: { role: 'team_admin', scope: 'client_group' },
        reason: 'Départ de l’administrateur',
      })
      return made.id
    })
    const read = await searchAudit(conn.db, await rightsOf('staff-admin', 'backoffice'), {
      kind: 'access',
      since: iso(started),
    })
    if (!read.ok) throw new Error('refused')
    const line = read.value.items.find((l) => l.subject.id === id)
    expect(line?.subject.name).toMatch(/^Odile Ferrand, \S/)
    const found = await searchAudit(conn.db, await rightsOf('staff-admin', 'backoffice'), {
      subject: 'odile ferr',
    })
    if (!found.ok) throw new Error('refused')
    expect(found.value.items.some((l) => l.subject.id === id)).toBe(true)
    expect(JSON.stringify(line).includes('acces.equipe')).toBe(false)
    // Never found by the address it went to: « Sujet » would tell whether an address was asked.
    const byAddress = await searchAudit(conn.db, await rightsOf('staff-admin', 'backoffice'), {
      subject: 'acces.equipe',
    })
    if (!byAddress.ok) throw new Error('refused')
    expect(byAddress.value.items.some((l) => l.subject.id === id)).toBe(false)
  })

  it('finds a line by each kind of subject « Sujet » names', async () => {
    const house = await as('staff-compliance', 'backoffice')
    const one = async <R>(rows: Promise<R[]>, what = '') => {
      const [row] = await rows
      if (!row) throw new Error(`no row in the seed ${what}`)
      return row
    }
    const ofOrder = (table: typeof t.payment | typeof t.request | typeof t.requirement) =>
      one(
        conn.db
          .select({ id: table.id, typed: t.subscription.reference })
          .from(table)
          .innerJoin(t.subscription, eq(t.subscription.id, table.subscriptionId))
          .where(eq(t.subscription.reference, reference))
          .limit(1),
        String(table === t.payment ? 'payment' : table === t.request ? 'request' : 'requirement'),
      )
    // The seed holds no order's payment or request: one of each, on S-A's draft.
    const order = await one(
      conn.db
        .select({ id: t.subscription.id })
        .from(t.subscription)
        .where(eq(t.subscription.reference, reference)),
    )
    await conn.db.insert(t.payment).values({
      subscriptionId: order.id,
      direction: 'incoming',
      expectedAmount: 250_000_000,
      method: 'transfer',
      reference,
    })
    await conn.db.insert(t.request).values({
      subscriptionId: order.id,
      subject: 'Pièce à reprendre',
      addresseeRole: 'investor',
      createdBy: house.rights.userId,
    })
    await conn.db.insert(t.requirement).values({ subscriptionId: order.id, kind: 'identity' })
    const fund = await one(
      conn.db.select({ id: t.fund.id, typed: t.fund.name }).from(t.fund).limit(1),
    )
    const cases: [string, { id: string; typed: string | null }][] = [
      ['payment', await ofOrder(t.payment)],
      ['request', await ofOrder(t.request)],
      ['requirement', await ofOrder(t.requirement)],
      [
        'document',
        await one(
          conn.db.select({ id: t.document.id, typed: t.document.title }).from(t.document).limit(1),
        ),
      ],
      ['fund', fund],
      [
        'share_class',
        {
          ...(await one(
            conn.db
              .select({ id: t.shareClass.id })
              .from(t.shareClass)
              .where(eq(t.shareClass.fundId, fund.id))
              .limit(1),
          )),
          typed: fund.typed,
        },
      ],
      [
        'organisation',
        await one(
          conn.db
            .select({ id: t.organisation.id, typed: t.organisation.legalName })
            .from(t.organisation)
            .where(eq(t.organisation.kind, 'adviser_firm'))
            .limit(1),
        ),
      ],
      [
        'user',
        await one(
          conn.db
            .select({ id: t.appUser.id, typed: t.appUser.displayName })
            .from(t.appUser)
            .where(eq(t.appUser.id, seedId('user', 'staff-sales'))),
        ),
      ],
    ]
    await conn.db.transaction(async (tx) => {
      for (const [subjectType, { id }] of cases) {
        await record(tx, house, { subjectType, subjectId: id, action: 'staff.read' })
      }
    })
    const rights = await rightsOf('staff-compliance', 'backoffice')
    for (const [subjectType, { id, typed }] of cases) {
      const read = await searchAudit(conn.db, rights, {
        subject: (typed ?? '').slice(0, 30),
        since: iso(started),
        perPage: '100',
      })
      if (!read.ok) throw new Error('refused')
      expect([subjectType, read.value.items.some((l) => l.subject.id === id)]).toEqual([
        subjectType,
        true,
      ])
    }
  })

  it('finds a line by the holder it was written for, whatever its own holder', async () => {
    const adviser = await as('adviser', 'partner', { onBehalfOfHolderId: HOLDER })
    const subjectId = seedId('subscription', 'audit-on-behalf')
    await conn.db.transaction((tx) =>
      record(tx, adviser, {
        subjectType: 'subscription',
        subjectId,
        action: 'subscription.created',
      }),
    )
    const read = await searchAudit(conn.db, await rightsOf('staff-admin', 'backoffice'), {
      subject: 'camille vass',
      since: iso(started),
      perPage: '100',
    })
    if (!read.ok) throw new Error('refused')
    expect(read.value.items.some((l) => l.subject.id === subjectId)).toBe(true)
  })

  it('leaves the register’s own entries out', async () => {
    const admin = await as('staff-admin', 'backoffice')
    expect((await exportRegister(conn.db, admin)).ok).toBe(true)
    const read = await searchAudit(conn.db, admin.rights, { perPage: '100' })
    if (!read.ok) throw new Error('refused')
    expect(read.value.items.some((l) => l.action.startsWith('register.'))).toBe(false)
  })

  it('is read by compliance and the administrator only', async () => {
    for (const [key, audience] of [
      ['staff-middle-office', 'backoffice'],
      ['staff-sales', 'backoffice'],
      ['adviser', 'partner'],
      ['client-1', 'investor'],
    ] as const) {
      const read = await searchAudit(conn.db, await rightsOf(key, audience))
      expect([key, read.ok]).toEqual([key, false])
    }
  })
})

const iso = (d: Date) => new Date(d.getTime() - 1000).toISOString()
