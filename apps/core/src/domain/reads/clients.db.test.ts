import { randomUUID } from 'node:crypto'
import { eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights, type Rights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import type { Outcome } from '../outcome'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { CLIENT_1_ORDERS, firmHoldings } from '../seed/people'
import { FIRM_CLIENTS } from '../seed/personas'
import { getSubscription, listSubscriptions } from '.'
import { listClients } from './clients'
import { holderHistory } from './history'

/**
 * The reads of the adviser's client screens (#136) on the seed: the firm's clients (PAR-20), a
 * client's history (PAR-21 « Activité ») and one client's orders with their names (PAR-21
 * « Souscriptions », PAR-30, BO-20). Who may read what is the isolation matrix's.
 */

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>
const user = (key: string) => seedId('user', key)
const rights = (key: string, audience: Audience): Promise<Rights> =>
  loadRights(conn.db, { sessionId: 'test', userId: user(key), audience })
const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}
const CAMILLE = seedId('holder', 'client-1')
const FIRM = seedId('organisation', 'firm-helianthe')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const NOW = new Date('2026-11-29T09:00:00Z')
/** The seed's other subscribers of the firm (D2 v130): Nadia Ferrand's, and VCE 3's holders. */
const NADIAS = FIRM_CLIENTS.filter((c) => c.referent === 'adviser-admin').map((c) =>
  seedId('holder', c.key),
)
const VCE3_HOLDERS = FIRM_CLIENTS.filter((c) =>
  firmHoldings(c.key).some((h) => h.fund === 'onevest-capital-europe-3'),
).map((c) => seedId('holder', c.key))

/** A client of Hélianthe in their own name, with a current file in this status. */
async function client(
  firstNames: string,
  lastName: string,
  opts: { referent?: string; status?: string; nextReviewAt?: string; birthName?: string } = {},
) {
  const personId = randomUUID()
  const holderId = randomUUID()
  await conn.db
    .insert(t.person)
    .values({ id: personId, firstNames, lastName, birthName: opts.birthName })
  await conn.db.insert(t.holder).values({
    id: holderId,
    type: 'person',
    personId,
    channelOfOrigin: 'advised',
    adviserFirmId: FIRM,
    referentAdviserId: user(opts.referent ?? 'adviser'),
  })
  const fileId = randomUUID()
  await conn.db.insert(t.investorFile).values({
    id: fileId,
    holderId,
    version: 1,
    isCurrent: 'yes',
    status: (opts.status ?? 'approved') as typeof t.investorFile.$inferInsert.status,
    nextReviewAt: opts.nextReviewAt ?? '2027-06-30',
  })
  return { holderId, fileId }
}

/** An order of a holder in a status, owned as the machine owns it. */
async function order(holderId: string, status: string, ownerRole: string, ownerUserId?: string) {
  const id = randomUUID()
  await conn.db.insert(t.subscription).values({
    id,
    reference: `SOUS-${id.slice(0, 8)}`,
    holderId,
    fundId: VCE3,
    shareClassId: VCE3_A,
    channel: 'advised',
    amount: 2_000_000,
    status: status as typeof t.subscription.$inferInsert.status,
    ownerRole: ownerRole as typeof t.subscription.$inferInsert.ownerRole,
    ownerUserId,
    initiatorUserId: user('adviser'),
    adviserFirmId: FIRM,
    adviserUserId: user('adviser'),
    createdAt: NOW,
    statusChangedAt: NOW,
  })
  return id
}

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

describe("the firm's clients (PAR-20)", () => {
  it('gives every audience the holders it reads, the scope in the partner portal only', async () => {
    const own = value(
      await listClients(conn.db, await rights('client-1', 'investor'), { now: NOW }),
    )
    expect([own.scope, own.items.map((c) => c.id)]).toEqual([null, [CAMILLE]])
    const traces = async () =>
      (
        await conn.db
          .select({ id: t.timelineEvent.id })
          .from(t.timelineEvent)
          .where(eq(t.timelineEvent.action, 'staff.read'))
      ).length
    const before = await traces()
    const office = value(
      await listClients(conn.db, await rights('staff-middle-office', 'backoffice'), {
        now: NOW,
        scope: 'mine',
      }),
    )
    expect(office.scope).toBe(null)
    expect(office.items.some((c) => c.id === CAMILLE)).toBe(true)
    expect(office.items.some((c) => c.type === 'legal_entity')).toBe(true)
    // The house's list tells each file's status, and traces no staff read of a file.
    expect(office.items.find((c) => c.id === CAMILLE)?.file?.status).toBe('approved')
    expect(await traces()).toBe(before)
  })

  it('gives Camille Vasseur her file, its first due date, her value and her funds', async () => {
    const list = value(await listClients(conn.db, await rights('adviser', 'partner'), { now: NOW }))
    expect(list.scope).toBe('mine')
    const camille = list.items.find((c) => c.id === CAMILLE)
    expect(camille).toMatchObject({
      type: 'person',
      name: 'Camille Vasseur',
      referent: { id: user('adviser'), name: 'Julien Abadie' },
      // Her review is on 12/03/2027, her identity card ends on 14/02/2027: that comes first.
      file: {
        status: 'approved',
        approvedOn: '2026-03-12',
        nextReviewAt: '2027-03-12',
        dueOn: '2027-02-14',
      },
      awaiting: null,
      value: { amount: 18_430_026, currency: 'EUR', navTo: '2026-11-13' },
    })
    expect(camille?.file?.due).toBe('identity')
    expect(camille?.file?.overdue).toBe(false)
    expect(camille?.funds.map((f) => f.id)).toHaveLength(6)
    expect(camille?.funds.some((f) => f.id === VCE3)).toBe(true)
    // BO-30's columns: the channel, the firm that follows her, no client group.
    expect([camille?.channel, camille?.firm?.name, camille?.clientGroup]).toEqual([
      'advised',
      'Hélianthe Patrimoine',
      null,
    ])
  })

  it('reads a direct client who joined a firm as advised, as her record does (BO-30, #370)', async () => {
    const people: string[] = []
    const holders: string[] = []
    const holder = async (
      lastName: string,
      channelOfOrigin: 'direct' | 'institutional',
      firm: string | null,
    ) => {
      const personId = randomUUID()
      const id = randomUUID()
      await conn.db.insert(t.person).values({ id: personId, firstNames: 'Inès', lastName })
      people.push(personId)
      await conn.db
        .insert(t.holder)
        .values({ id, type: 'person', personId, channelOfOrigin, adviserFirmId: firm })
      holders.push(id)
      return id
    }
    try {
      const joined = await holder('Direct-puis-cabinet', 'direct', FIRM)
      const alone = await holder('Toujours-directe', 'direct', null)
      // Only a direct client changes: the record's « Canal » keeps any other channel.
      const house = await holder('Institution-suivie', 'institutional', FIRM)
      const list = value(
        await listClients(conn.db, await rights('staff-middle-office', 'backoffice'), {
          now: NOW,
          limit: 500,
        }),
      )
      const channel = (id: string) => list.items.find((c) => c.id === id)?.channel
      expect([channel(joined), channel(alone), channel(house)]).toEqual([
        'advised',
        'direct',
        'institutional',
      ])
    } finally {
      // The other tests count the seed's clients and their own.
      await conn.db.delete(t.holder).where(inArray(t.holder.id, holders))
      await conn.db.delete(t.person).where(inArray(t.person.id, people))
    }
  })

  it('names the client group of an LP entity in the back office (BO-30)', async () => {
    const list = value(
      await listClients(conn.db, await rights('staff-middle-office', 'backoffice'), {
        now: NOW,
        limit: 200,
      }),
    )
    const grouped = list.items.filter((c) => c.clientGroup !== null)
    expect(grouped.length > 0).toBe(true)
    expect(grouped.every((c) => c.type === 'legal_entity' && c.clientGroup?.name !== '')).toBe(true)
  })

  it('tells whom each client waits on: the adviser first, then the client, then 1vest', async () => {
    const adviser = await rights('adviser', 'partner')
    const a = await client('Aurore', 'Delmas')
    const awaitingOf = async () =>
      value(await listClients(conn.db, adviser, { now: NOW })).items.find(
        (c) => c.id === a.holderId,
      )?.awaiting
    expect(await awaitingOf()).toBe(null)
    // A draft is to finish, not awaited.
    await order(a.holderId, 'draft', 'initiator')
    expect(await awaitingOf()).toBe(null)
    await order(a.holderId, 'under_review', 'middle_office')
    expect(await awaitingOf()).toBe('onevest')
    await order(a.holderId, 'awaiting_investor', 'investor')
    expect(await awaitingOf()).toBe('client')
    await order(a.holderId, 'awaiting_adviser', 'adviser')
    expect(await awaitingOf()).toBe('me')
    // A request of 1vest to the adviser, on the file of a client nothing else waits on.
    const b = await client('Bastien', 'Roumanille')
    await conn.db.insert(t.request).values({
      investorFileId: b.fileId,
      subject: 'Justificatif de domicile',
      addresseeRole: 'adviser',
      createdBy: user('staff-middle-office'),
    })
    // One to Nadia Ferrand by name waits on another adviser of the firm, not on Julien Abadie.
    const e = await client('Edmond', 'Lacassagne')
    await conn.db.insert(t.request).values({
      investorFileId: e.fileId,
      subject: 'Justificatif de domicile',
      addresseeRole: 'adviser',
      addresseeUserId: user('adviser-admin'),
      createdBy: user('staff-middle-office'),
    })
    const lines = value(await listClients(conn.db, adviser, { now: NOW })).items
    expect(lines.find((c) => c.id === b.holderId)?.awaiting).toBe('me')
    expect(lines.find((c) => c.id === e.holderId)?.awaiting).toBe('adviser')
    // The back office reads the same request, and telling it traces no staff read of a file.
    const traced = async () =>
      (
        await conn.db
          .select({ id: t.timelineEvent.id })
          .from(t.timelineEvent)
          .where(eq(t.timelineEvent.action, 'staff.read'))
      ).length
    const tracedBefore = await traced()
    const house = value(
      await listClients(conn.db, await rights('staff-middle-office', 'backoffice'), { now: NOW }),
    ).items
    expect(house.find((c) => c.id === b.holderId)?.awaiting).toBe('adviser')
    expect(await traced()).toBe(tracedBefore)
    // A viewer of Bastien's reads him, not his file: the request on the file tells it nothing.
    const [viewer] = await conn.db
      .insert(t.appUser)
      .values({
        email: 'bastien-viewer@demo.invalid',
        audience: 'investor',
        displayName: 'Lecteur de démonstration',
      })
      .returning({ id: t.appUser.id })
    await conn.db.insert(t.accessGrant).values({
      userId: viewer?.id as string,
      scope: 'holder',
      holderId: b.holderId,
      role: 'viewer',
      startsAt: new Date(Date.now() - 60_000),
    })
    const seen = value(
      await listClients(
        conn.db,
        await loadRights(conn.db, {
          sessionId: 'test',
          userId: viewer?.id as string,
          audience: 'investor',
        }),
        { now: NOW },
      ),
    ).items
    expect(seen.map((c) => [c.id, c.file, c.awaiting])).toEqual([[b.holderId, null, null]])
    // An order owned by the client by name, or a request to the client, waits on the client; an
    // order owned by Nadia Ferrand by name waits on another adviser.
    const f = await client('Fabienne', 'Quessard')
    await order(f.holderId, 'awaiting_investor', 'request_addressee', user('client-1'))
    const g = await client('Gaspard', 'Ribemont')
    await conn.db.insert(t.request).values({
      investorFileId: g.fileId,
      subject: 'Pièce d’identité',
      addresseeRole: 'investor',
      createdBy: user('staff-middle-office'),
    })
    const h = await client('Hortense', 'Saulnier')
    await order(h.holderId, 'awaiting_adviser', 'request_addressee', user('adviser-admin'))
    const more = value(await listClients(conn.db, adviser, { now: NOW })).items
    expect([f, g, h].map((x) => more.find((c) => c.id === x.holderId)?.awaiting)).toEqual([
      'client',
      'client',
      'adviser',
    ])
    // An approved file whose review date has passed is overdue.
    const i = await client('Inès', 'Tardieu', { nextReviewAt: '2026-11-01' })
    const late = value(await listClients(conn.db, adviser, { now: NOW })).items.find(
      (x) => x.id === i.holderId,
    )
    expect([late?.file?.dueOn, late?.file?.overdue]).toEqual(['2026-11-01', true])
    // « Today » is the day in Paris: at 00:30 on 2 November there, the 1st has passed.
    const midnight = value(
      await listClients(conn.db, adviser, { now: new Date('2026-11-01T23:30:00Z') }),
    ).items.find((x) => x.id === i.holderId)
    expect(midnight?.file?.overdue).toBe(true)
    // A file the back office marked to update waits on the client, and is overdue.
    const c = await client('Céleste', 'Marmion', { status: 'update_due', birthName: 'Bellegarde' })
    const marked = value(await listClients(conn.db, adviser, { now: NOW })).items.find(
      (x) => x.id === c.holderId,
    )
    expect(marked?.awaiting).toBe('client')
    expect(marked?.file?.overdue).toBe(true)
  })

  it('filters by name, file status, awaited party, referent and fund, and pages by name', async () => {
    const nadia = await rights('adviser-admin', 'partner')
    const d = await client('Élodie', 'Garance', { referent: 'adviser-admin', status: 'in_review' })
    const ids = async (input: Parameters<typeof listClients>[2]) =>
      value(await listClients(conn.db, nadia, { now: NOW, scope: 'firm', ...input })).items.map(
        (c) => c.id,
      )
    // Without regard to case or accents, on any part of the name.
    expect(await ids({ q: 'VASSEUR' })).toEqual([CAMILLE])
    expect(await ids({ q: 'elodie gar' })).toEqual([d.holderId])
    expect(await ids({ q: 'personne' })).toEqual([])
    // Her birth name finds her too.
    expect((await ids({ q: 'bellegarde' })).length).toBe(1)
    // Hers, and Margaux Delorme's update the seed has in review.
    expect((await ids({ fileStatus: 'in_review' })).sort()).toEqual(
      [d.holderId, seedId('holder', 'client-delorme')].sort(),
    )
    expect((await ids({ referentId: user('adviser-admin'), limit: 100 })).sort()).toEqual(
      [d.holderId, ...NADIAS].sort(),
    )
    expect((await ids({ fundId: VCE3, limit: 100 })).sort()).toEqual(
      [CAMILLE, ...VCE3_HOLDERS].sort(),
    )
    expect(await ids({ awaiting: 'onevest', referentId: user('adviser-admin') })).toEqual([
      d.holderId,
    ])
    // Each awaited party keeps its own lines only.
    const every = value(
      await listClients(conn.db, nadia, { now: NOW, scope: 'firm', limit: 100 }),
    ).items
    for (const who of ['me', 'adviser', 'client', 'onevest', 'none'] as const) {
      expect(await ids({ awaiting: who, limit: 100 }), who).toEqual(
        every.filter((c) => (c.awaiting ?? 'none') === who).map((c) => c.id),
      )
    }
    expect(new Set(every.map((c) => c.awaiting ?? 'none')).size).toBeGreaterThan(2)
    expect((await ids({ awaiting: 'none' })).includes(CAMILLE)).toBe(true)
    // Nadia Ferrand's own scope: the clients she is the referent of.
    const mine = value(await listClients(conn.db, nadia, { now: NOW, scope: 'mine', limit: 100 }))
    expect(mine.items.map((c) => c.id).sort()).toEqual([d.holderId, ...NADIAS].sort())

    const all = value(await listClients(conn.db, nadia, { now: NOW, scope: 'firm', limit: 100 }))
    expect(all.total).toBe(all.inScope)
    // « 14 clients, en 12 foyers » (D2 v210 PAR-20): the persons, and their households; a company
    // is listed under its client and counts in neither.
    const persons = all.items.filter((c) => c.type === 'person')
    expect(all.people).toBe(persons.length)
    expect(all.people < all.inScope).toBe(true)
    expect(all.households).toBe(new Set(persons.map((c) => c.household?.id ?? c.id)).size)
    // The Mercadier household holds two persons: fewer households than clients.
    expect(all.households < all.people).toBe(true)
    const names = all.items.map((c) => c.name)
    // By last name.
    // By last name; a company by its name (the seed's, D2 v130).
    expect(names).toEqual([
      'Alcyon Invest',
      'Léonie Barthès',
      'Rémi Castagnet',
      'Aurore Delmas',
      'Margaux Delorme',
      'Élodie Garance',
      'Bertille Jaouen',
      'Edmond Lacassagne',
      'Thibault Lescure',
      'Capucine Lestrade',
      'Céleste Marmion',
      'Solène Marquèze',
      'Antoine Mercadier',
      'Corentin Mercadier',
      'Fabienne Quessard',
      'Maëlle Quintrel',
      'Albane Ravier',
      'Gaspard Ribemont',
      'Bastien Roumanille',
      'Olivier Santerre',
      'Santerre Participations',
      'Hortense Saulnier',
      'Inès Tardieu',
      'Camille Vasseur',
      'Florent Vételay',
    ])
    const paged: string[] = []
    let cursor: string | null = null
    do {
      const p: Awaited<ReturnType<typeof listClients>> = await listClients(conn.db, nadia, {
        now: NOW,
        scope: 'firm',
        limit: 2,
        cursor,
      })
      const page = value(p)
      expect(page.items.length).toBeLessThanOrEqual(2)
      paged.push(...page.items.map((c) => c.name))
      cursor = page.next
    } while (cursor)
    expect(paged).toEqual(names)
    const filtered = value(
      await listClients(conn.db, nadia, {
        now: NOW,
        scope: 'firm',
        q: 'a',
        fileStatus: 'approved',
      }),
    )
    expect(filtered.total).toBeLessThan(filtered.inScope)
  })

  it('shows another firm none of it', async () => {
    const other = await rights('other-adviser', 'partner')
    for (const scope of ['mine', 'firm'] as const) {
      expect(value(await listClients(conn.db, other, { now: NOW, scope })).items).toEqual([])
    }
  })
})

describe("a client's history (PAR-21 « Activité »)", () => {
  it('tells the lines of her file and her orders, newest first, as each subject shows them', async () => {
    const [file] = await conn.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, CAMILLE))
    const fileId = file?.id as string
    const orderId = CLIENT_1_ORDERS[0] as string
    const at = (day: string) => new Date(`2026-11-${day}T10:00:00Z`)
    const line = (
      subjectType: string,
      subjectId: string,
      action: string,
      occurredAt: Date,
      visibleToClient: 'yes' | 'no' = 'yes',
    ) => ({
      subjectType,
      subjectId,
      holderId: CAMILLE,
      actorUserId: user('adviser'),
      onBehalfOfHolderId: CAMILLE,
      source: 'in_app' as const,
      action,
      reason: 'Motif interne',
      visibleToClient,
      occurredAt,
    })
    await conn.db
      .insert(t.timelineEvent)
      .values([
        line('investor_file', fileId, 'file.submitted', at('20')),
        line('subscription', orderId, 'subscription.signed', at('22')),
        line('subscription', orderId, 'subscription.funded', at('23'), 'no'),
        line('investor_file', fileId, 'file.screened', at('24'), 'no'),
        line('subscription', orderId, 'subscription.send_back', at('25')),
      ])
    // A staff read of a file is traced on it (auth ADR): those lines are left out here.
    const ours = (items: { action: string; subject: { id: string } }[]) =>
      items.filter(
        (l) => l.action !== 'staff.read' && (l.subject.id === fileId || l.subject.id === orderId),
      )

    const adviser = value(
      await holderHistory(conn.db, await rights('adviser', 'partner'), CAMILLE, { limit: 100 }),
    )
    const seen = ours(adviser.items) as typeof adviser.items
    expect(seen.map((l) => l.action)).toEqual([
      'subscription.send_back',
      'subscription.signed',
      'file.submitted',
    ])
    expect(seen[0]).toMatchObject({
      actorName: 'Julien Abadie',
      onBehalfOfHolderId: CAMILLE,
      onBehalfOfName: 'Camille Vasseur',
      // The comment of a send back is written for the client (7.1); other reasons are not shown.
      reason: 'Motif interne',
      subject: { type: 'subscription', id: orderId, fund: { id: expect.any(String) } },
    })
    // The order's share class, as PAR-21 writes it (« VCE 3, part A »).
    const [cls] = await conn.db
      .select({ id: t.shareClass.id, code: t.shareClass.code, isin: t.shareClass.isin })
      .from(t.subscription)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.subscription.shareClassId))
      .where(eq(t.subscription.id, orderId))
    expect(cls?.code).toMatch(/^[A-Z]/)
    expect(seen[0]?.subject).toMatchObject({ shareClass: cls })
    expect(seen[1]?.reason).toBe(null)
    expect(seen[2]?.subject).toEqual({ type: 'investor_file', id: fileId, version: 1 })

    // The middle office reads the staff lines, not those only compliance reads.
    const office = value(
      await holderHistory(conn.db, await rights('staff-middle-office', 'backoffice'), CAMILLE, {
        limit: 100,
      }),
    )
    expect(ours(office.items).map((l) => (l as { action: string }).action)).toEqual([
      'subscription.send_back',
      'subscription.funded',
      'subscription.signed',
      'file.submitted',
    ])
    const compliance = value(
      await holderHistory(conn.db, await rights('staff-compliance', 'backoffice'), CAMILLE, {
        limit: 100,
      }),
    )
    expect(ours(compliance.items)).toHaveLength(5)

    // Paged by cursor, the same lines in the same order.
    const adviserRights = await rights('adviser', 'partner')
    const paged: string[] = []
    let cursor: string | null = null
    do {
      const p: Awaited<ReturnType<typeof holderHistory>> = await holderHistory(
        conn.db,
        adviserRights,
        CAMILLE,
        { limit: 1, cursor },
      )
      const page = value(p)
      paged.push(...page.items.map((l) => l.id))
      cursor = page.next
    } while (cursor)
    expect(paged).toEqual(adviser.items.map((l) => l.id))

    // Another firm does not find her.
    const other = await holderHistory(conn.db, await rights('other-adviser', 'partner'), CAMILLE)
    expect(other.ok).toBe(false)
  })
})

describe("one client's orders, with their names (PAR-21, PAR-30, BO-20)", () => {
  it('names the holder, the fund, the class, the adviser and the firm of each order', async () => {
    for (const [key, audience] of [
      ['adviser', 'partner'],
      ['client-1', 'investor'],
      ['staff-middle-office', 'backoffice'],
    ] as const) {
      const page = value(
        await listSubscriptions(conn.db, await rights(key, audience), {
          holderId: CAMILLE,
          limit: 100,
        }),
      )
      const past = page.items.filter((s) => CLIENT_1_ORDERS.includes(s.id as string))
      expect(past, key).toHaveLength(6)
      expect(page.items.every((s) => s.holderId === CAMILLE)).toBe(true)
      const vce3 = past.find((s) => s.fundId === VCE3)
      expect(vce3, key).toMatchObject({
        holderName: 'Camille Vasseur',
        fund: { id: VCE3, name: '1vest Capital Europe 3' },
        shareClass: { id: VCE3_A, code: 'A' },
        adviser: { id: user('adviser'), name: 'Julien Abadie' },
        firm: { id: FIRM, name: 'Hélianthe Patrimoine' },
      })
    }
    // The read of one order carries the same names.
    const one = value(
      await getSubscription(
        conn.db,
        await rights('adviser', 'partner'),
        CLIENT_1_ORDERS[0] as string,
      ),
    )
    expect(one).toMatchObject({
      holderName: 'Camille Vasseur',
      adviser: { name: 'Julien Abadie' },
      firm: { name: 'Hélianthe Patrimoine' },
    })
    expect(one.fund?.name).toBeTruthy()
    // Another holder's filter gives none of hers.
    const other = await client('Damien', 'Ostrowski')
    const none = value(
      await listSubscriptions(conn.db, await rights('adviser', 'partner'), {
        holderId: other.holderId,
      }),
    )
    expect(none.items).toEqual([])
  })
})
