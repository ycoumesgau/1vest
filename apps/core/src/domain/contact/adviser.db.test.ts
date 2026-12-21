import { randomUUID } from 'node:crypto'
import { and, eq, inArray, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { summaryCounts } from '../account/daily-summary'
import * as t from '../db/schema'
import { getHolder } from '../reads'
import { listClients } from '../reads/clients'
import { readContactRequests } from '../salesforce/service'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, user, value } from '../test-kit'
import {
  clientMessageAttachment,
  listClientMessages,
  listMessagesToAdviser,
  markClientMessage,
  unreadClientMessages,
} from './adviser'
import { entityPages, representedBy } from './entity'
import { createContactRequest, prepareAttachment } from './service'

/**
 * « Écrire à mon conseiller » (#1258; D1 (suite) v66, D2 v214): the client's message to the
 * adviser who follows her holder, who receives it, who reads it, the unread mark, the e-mail that
 * names nothing and goes at most once an hour while unread, and what Salesforce never reads.
 */
let kit: Kit
const ADVISER = PEOPLE.adviser
const HEAD = user('adviser-admin')
const OTHER_ADVISER = user('other-adviser')
const HELIANTHE = seedId('organisation', 'firm-helianthe')
const LORMEL = seedId('organisation', 'firm-lormel')
const PDF = Buffer.from('%PDF-1.7\n%demo\n')

// Each case its own day, so that the day's cap of `contact_request` never mixes them.
const at = (day: number, time = '09:00') =>
  new Date(`2027-03-${String(day).padStart(2, '0')}T${time}:00Z`)
const write = async (input: Record<string, unknown>, now: Date) =>
  createContactRequest(kit.db, await kit.as(PEOPLE.client, 'investor', now), kit.storage, {
    to: 'adviser',
    holderId: CLIENT_HOLDER,
    ...input,
  })
const partner = (id: string, now?: Date) => kit.as(id, 'partner', now)

async function outboxOf(userId: string) {
  return kit.db
    .select({ template: t.outboxMessage.template, params: t.outboxMessage.params })
    .from(t.outboxMessage)
    .where(
      and(
        eq(t.outboxMessage.recipientUserId, userId),
        eq(t.outboxMessage.template, 'client.message'),
      ),
    )
}

async function noticesOf(userId: string, holderId = CLIENT_HOLDER) {
  return kit.db
    .select({ target: t.notification.target, params: t.notification.params })
    .from(t.notification)
    .where(
      and(
        eq(t.notification.recipientUserId, userId),
        eq(t.notification.code, 'CLIENT_MESSAGE'),
        eq(t.notification.subjectId, holderId),
      ),
    )
}

/** Every recipient's marks set read, so that a case starts with nothing unread. */
async function readAll() {
  await kit.db.update(t.contactRequestRecipient).set({ readAt: new Date('2027-01-01T00:00:00Z') })
}

beforeAll(async () => {
  kit = await openKit()
}, 180_000)

afterAll(async () => {
  await kit?.close()
})

describe('a message to the adviser', () => {
  it('goes to the referent: a row of his, the bell, an e-mail that names nothing', async () => {
    const made = value(
      await write(
        { subject: 'other', message: 'Bonjour Julien, pouvez-vous me rappeler ?' },
        at(1),
      ),
    )
    expect(made.reference).toMatch(/^DEM-\d{4}-\d{5}$/)
    expect(made.toFirmId).toBe(HELIANTHE)
    const [row] = await kit.db
      .select()
      .from(t.contactRequest)
      .where(eq(t.contactRequest.id, made.id))
    expect(row?.recipientFirmId).toBe(HELIANTHE)
    expect(row?.holderId).toBe(CLIENT_HOLDER)
    expect(row?.adviserFirmId).toBe(null)
    const recipients = await kit.db
      .select({
        userId: t.contactRequestRecipient.userId,
        readAt: t.contactRequestRecipient.readAt,
      })
      .from(t.contactRequestRecipient)
      .where(eq(t.contactRequestRecipient.contactRequestId, made.id))
    expect(recipients).toEqual([{ userId: ADVISER, readAt: null }])
    const target = `/clients/${CLIENT_HOLDER}/messages?message=${made.id}`
    expect(await noticesOf(ADVISER)).toEqual([{ target, params: { subject: 'other' } }])
    const mails = await outboxOf(ADVISER)
    expect(mails).toHaveLength(1)
    // Foundations 12: no client, subject, text nor attachment in the e-mail's parameters.
    expect(Object.keys(mails[0]?.params ?? {}).sort()).toEqual(['code', 'locale', 'target'])
    expect(mails[0]?.params.target).toBe(target)
    // The head of the firm is no recipient while the client has a referent; the client gets nothing.
    expect(await noticesOf(HEAD)).toEqual([])
    expect(await outboxOf(PEOPLE.client)).toEqual([])
  })

  it('sends one e-mail an hour at most while a message is unread, every bell line', async () => {
    await readAll()
    const before = (await outboxOf(ADVISER)).length
    const bells = (await noticesOf(ADVISER)).length
    value(await write({ subject: 'other', message: 'Un' }, at(2, '09:00')))
    value(await write({ subject: 'other', message: 'Deux' }, at(2, '09:20')))
    expect((await outboxOf(ADVISER)).length).toBe(before + 1)
    expect((await noticesOf(ADVISER)).length).toBe(bells + 2)
    // Past the hour, unread or not, the next one goes.
    value(await write({ subject: 'other', message: 'Trois' }, at(2, '10:01')))
    expect((await outboxOf(ADVISER)).length).toBe(before + 2)
    // Within the hour, but nothing else unread: it goes.
    await readAll()
    value(await write({ subject: 'other', message: 'Quatre' }, at(2, '10:10')))
    expect((await outboxOf(ADVISER)).length).toBe(before + 3)
  })

  it('goes to the firm’s heads when the client has no referent any more', async () => {
    await kit.db
      .update(t.holder)
      .set({ referentAdviserId: null })
      .where(eq(t.holder.id, CLIENT_HOLDER))
    try {
      const made = value(await write({ subject: 'other', message: 'Sans référent' }, at(3)))
      const recipients = await kit.db
        .select({ userId: t.contactRequestRecipient.userId })
        .from(t.contactRequestRecipient)
        .where(eq(t.contactRequestRecipient.contactRequestId, made.id))
      expect(recipients).toEqual([{ userId: HEAD }])
      // The form named Julien: another adviser since, and it does not leave (D1 v66 4 a).
      expect(
        refusal(await write({ subject: 'other', message: 'x', adviserId: ADVISER }, at(3))),
      ).toMatchObject({ status: 409, error: 'gate', gate: 'adviser_changed' })
    } finally {
      await kit.db
        .update(t.holder)
        .set({ referentAdviserId: ADVISER })
        .where(eq(t.holder.id, CLIENT_HOLDER))
    }
    expect(
      (await write({ subject: 'other', message: 'Julien', adviserId: ADVISER }, at(3))).ok,
    ).toBe(true)
  })

  it('refuses with 409 no_adviser once the holder has no firm, and keeps nothing', async () => {
    const [was] = await kit.db
      .select({
        firm: t.holder.adviserFirmId,
        origin: t.holder.channelOfOrigin,
        household: t.holder.householdId,
      })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    const count = async () =>
      (await kit.db.select({ id: t.contactRequest.id }).from(t.contactRequest)).length
    const n = await count()
    await kit.db
      .update(t.holder)
      .set({
        adviserFirmId: null,
        referentAdviserId: null,
        householdId: null,
        channelOfOrigin: 'direct',
      })
      .where(eq(t.holder.id, CLIENT_HOLDER))
    try {
      expect(refusal(await write({ subject: 'other', message: 'x' }, at(4)))).toMatchObject({
        status: 409,
        error: 'gate',
        gate: 'no_adviser',
      })
      expect(await count()).toBe(n)
    } finally {
      await kit.db
        .update(t.holder)
        .set({
          adviserFirmId: was?.firm ?? null,
          referentAdviserId: ADVISER,
          channelOfOrigin: was?.origin ?? 'advised',
          householdId: was?.household ?? null,
        })
        .where(eq(t.holder.id, CLIENT_HOLDER))
    }
  })

  it('refuses a holder she does not read, a subscription that is not its own, an adviser’s or « Au nom de »', async () => {
    const lp = seedId('holder', 'montclar-sc')
    expect(
      refusal(await write({ subject: 'other', message: 'x', holderId: lp }, at(5))),
    ).toMatchObject({ status: 400, fields: { holderId: 'unknown' } })
    expect(refusal(await write({ subject: 'subscription', message: 'x' }, at(5)))).toMatchObject({
      status: 400,
      fields: { subscriptionId: 'required' },
    })
    expect(
      refusal(
        await write({ subject: 'subscription', message: 'x', subscriptionId: randomUUID() }, at(5)),
      ),
    ).toMatchObject({ status: 400, fields: { subscriptionId: 'unknown' } })
    expect(
      refusal(await write({ subject: 'portfolio_documents', message: 'x' }, at(5))),
    ).toMatchObject({ status: 400, fields: { subject: 'invalid' } })
    expect(
      refusal(await write({ subject: 'other', message: 'x', onBehalfOf: lp }, at(5))),
    ).toMatchObject({ status: 400, fields: { onBehalfOf: 'not_accepted' } })
    expect(
      refusal(
        await createContactRequest(kit.db, await partner(ADVISER), kit.storage, {
          to: 'adviser',
          subject: 'other',
          message: 'x',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { to: 'invalid' } })
  })

  it('names one of the holder’s subscriptions', async () => {
    const [sub] = await kit.db
      .select({ id: t.subscription.id, at: t.subscription.createdAt, short: t.fund.shortName })
      .from(t.subscription)
      .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
      .where(eq(t.subscription.holderId, CLIENT_HOLDER))
      .limit(1)
    const made = value(
      await write(
        { subject: 'subscription', message: 'Où en est-elle ?', subscriptionId: sub?.id },
        at(6),
      ),
    )
    expect(made.about).toEqual({ kind: 'subscription', id: sub?.id })
    const list = value(await listClientMessages(kit.db, await partner(ADVISER), CLIENT_HOLDER))
    expect(list.items.find((i) => i.id === made.id)?.subscription).toMatchObject({
      id: sub?.id,
      open: true,
      // D2 v214 state 1: « VCE 3, part A · souscription du 24/11/2026 », the order's own date.
      fundShort: sub?.short,
      createdAt: sub?.at.toISOString(),
    })
  })
})

describe('who reads it', () => {
  it('the referent and the heads of the firm, with each one’s own mark; no other firm', async () => {
    await readAll()
    const made = value(await write({ subject: 'investor_file', message: 'Mon dossier' }, at(7)))
    const mine = value(await listClientMessages(kit.db, await partner(ADVISER), CLIENT_HOLDER))
    const line = mine.items.find((i) => i.id === made.id)
    expect(line).toMatchObject({ unread: true, recipient: true, subject: 'investor_file' })
    expect(line?.message).toBe('Mon dossier')
    expect(line?.author.name).toBeTruthy()
    expect(mine.unread).toBe(1)
    // A head sees the client's page and the message, with no dot of his own (D2 v214 8).
    const head = value(await listClientMessages(kit.db, await partner(HEAD), CLIENT_HOLDER))
    expect(head.items.find((i) => i.id === made.id)).toMatchObject({
      unread: false,
      recipient: false,
    })
    expect(head.unread).toBe(0)
    // Another firm's adviser, and the client's own audience: nothing, the same 404.
    expect(
      refusal(await listClientMessages(kit.db, await partner(OTHER_ADVISER), CLIENT_HOLDER)),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(
        await markClientMessage(kit.db, await partner(OTHER_ADVISER), CLIENT_HOLDER, made.id, true),
      ),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(
        await listClientMessages(kit.db, await kit.as(PEOPLE.client, 'investor'), CLIENT_HOLDER),
      ),
    ).toMatchObject({ status: 404 })
    // The unread list counts it for Julien only.
    const unread = value(await unreadClientMessages(kit.db, await partner(ADVISER)))
    expect(unread.holders).toEqual([{ holderId: CLIENT_HOLDER, unread: 1 }])
    expect(value(await unreadClientMessages(kit.db, await partner(HEAD))).holders).toEqual([])
    expect(value(await unreadClientMessages(kit.db, await partner(OTHER_ADVISER))).holders).toEqual(
      [],
    )
  })

  it('opens and sets back the reader’s mark; a reader who is no recipient has none', async () => {
    await readAll()
    const made = value(await write({ subject: 'other', message: 'Marque' }, at(8)))
    const w = await partner(ADVISER, at(8, '10:00'))
    expect(value(await markClientMessage(kit.db, w, CLIENT_HOLDER, made.id, true))).toEqual({
      unread: false,
    })
    expect(value(await unreadClientMessages(kit.db, w)).holders).toEqual([])
    expect(value(await markClientMessage(kit.db, w, CLIENT_HOLDER, made.id, false))).toEqual({
      unread: true,
    })
    expect(value(await unreadClientMessages(kit.db, w)).holders).toEqual([
      { holderId: CLIENT_HOLDER, unread: 1 },
    ])
    expect(
      refusal(await markClientMessage(kit.db, await partner(HEAD), CLIENT_HOLDER, made.id, true)),
    ).toMatchObject({ status: 409, error: 'gate', gate: 'not_a_recipient' })
    // An id of another holder, or none at all: 404.
    expect(
      refusal(await markClientMessage(kit.db, w, seedId('holder', 'montclar-sc'), made.id, true)),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(await markClientMessage(kit.db, w, CLIENT_HOLDER, randomUUID(), true)),
    ).toMatchObject({ status: 404 })
    // The daily summary counts it (D2 v214 4).
    const counts = await summaryCounts(kit.db, w.rights)
    expect(counts.clientMessages).toBe(1)
    // PAR-20 (D2 v214 6 b): the dot on the client's line and « À vous d'agir », his alone.
    const line = async (who: { rights: Parameters<typeof listClients>[1] }) =>
      value(await listClients(kit.db, who.rights, { scope: 'firm', q: '' })).items.find(
        (l) => l.id === CLIENT_HOLDER,
      )
    expect(await line(w)).toMatchObject({ unreadMessages: 1, awaiting: 'me', awaitingRead: true })
    const head = await line(await partner(HEAD))
    expect(head !== undefined).toBe(true)
    expect(head?.unreadMessages).toBe(undefined)
    // A mark left from a firm he no longer reads for (he reaches the client through another one):
    // no dot, as he could neither open that message nor clear it.
    await kit.db
      .update(t.contactRequest)
      .set({ recipientFirmId: seedId('organisation', 'firm-lormel') })
      .where(eq(t.contactRequest.id, made.id))
    expect((await line(w))?.unreadMessages).toBe(undefined)
    await kit.db
      .update(t.contactRequest)
      .set({ recipientFirmId: HELIANTHE })
      .where(eq(t.contactRequest.id, made.id))
    expect((await line(w))?.unreadMessages).toBe(1)
    await markClientMessage(kit.db, w, CLIENT_HOLDER, made.id, true)
    expect((await line(w))?.unreadMessages).toBe(undefined)
  })

  it('lists the holder’s messages for the client, never a read mark, never INV-105’s', async () => {
    const onevest = value(
      await createContactRequest(
        kit.db,
        await kit.as(PEOPLE.client, 'investor', at(9)),
        kit.storage,
        {
          subject: 'other',
          message: 'À 1vest',
        },
      ),
    )
    const made = value(await write({ subject: 'other', message: 'Au conseiller' }, at(9)))
    const list = value(
      await listMessagesToAdviser(kit.db, await kit.as(PEOPLE.client, 'investor'), CLIENT_HOLDER),
    )
    const ids = list.items.map((i) => i.id)
    expect(ids).toContain(made.id)
    expect(ids).not.toContain(onevest.id)
    const item = list.items.find((i) => i.id === made.id)
    expect(item).toMatchObject({ mine: true, firm: { id: HELIANTHE } })
    // « À » (D1 v66 2 a): whom it was addressed to, the referent here.
    const [named] = await kit.db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, ADVISER))
    expect(item?.to).toEqual([named?.name])
    expect(typeof named?.name).toBe('string')
    expect(Object.keys(item ?? {})).not.toContain('unread')
    expect(
      refusal(await listMessagesToAdviser(kit.db, await partner(ADVISER), CLIENT_HOLDER)),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(
        await listMessagesToAdviser(
          kit.db,
          await kit.as(user('montclar-hugues'), 'investor'),
          CLIENT_HOLDER,
        ),
      ),
    ).toMatchObject({ status: 404 })
  })

  it('hands the attachment to a reader of the firm, logged, and to no one else', async () => {
    const w = await kit.as(PEOPLE.client, 'investor', at(10))
    const signed = value(
      await prepareAttachment(kit.db, w, kit.storage, {
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    kit.storage.objects.set(signed.key, PDF)
    const made = value(
      await write(
        {
          subject: 'other',
          message: 'Ci-joint',
          attachment: { key: signed.key, name: 'avis.pdf', mimeType: 'application/pdf' },
        },
        at(10),
      ),
    )
    const head = await partner(HEAD)
    const file = value(
      await clientMessageAttachment(kit.db, head, kit.storage, CLIENT_HOLDER, made.id),
    )
    expect(file).toMatchObject({ name: 'avis.pdf', mimeType: 'application/pdf' })
    expect(file.url).toBeTruthy()
    const lines = await kit.db
      .select({ actor: t.timelineEvent.actorUserId, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, made.id),
          eq(t.timelineEvent.action, 'contact_request.attachment_read'),
        ),
      )
    expect(lines).toEqual([{ actor: HEAD, visible: 'no' }])
    expect(
      refusal(
        await clientMessageAttachment(
          kit.db,
          await partner(OTHER_ADVISER),
          kit.storage,
          CLIENT_HOLDER,
          made.id,
        ),
      ),
    ).toMatchObject({ status: 404 })
  })
})

describe('a client who moves to another firm', () => {
  it('leaves her messages to the old firm unread by the new one, and the old one’s dots go', async () => {
    await readAll()
    const w = await kit.as(PEOPLE.client, 'investor', at(12))
    const signed = value(
      await prepareAttachment(kit.db, w, kit.storage, {
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    kit.storage.objects.set(signed.key, PDF)
    const made = value(
      await write(
        {
          subject: 'other',
          message: 'Avant le changement',
          attachment: { key: signed.key, name: 'avant.pdf', mimeType: 'application/pdf' },
        },
        at(12),
      ),
    )
    const [was] = await kit.db
      .select({ household: t.holder.householdId })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    await kit.db
      .update(t.holder)
      .set({ adviserFirmId: LORMEL, referentAdviserId: OTHER_ADVISER, householdId: null })
      .where(eq(t.holder.id, CLIENT_HOLDER))
    try {
      const other = await partner(OTHER_ADVISER)
      const list = value(await listClientMessages(kit.db, other, CLIENT_HOLDER))
      expect(list.items.map((i) => i.id)).not.toContain(made.id)
      expect(
        refusal(await clientMessageAttachment(kit.db, other, kit.storage, CLIENT_HOLDER, made.id)),
      ).toMatchObject({ status: 404 })
      expect(
        refusal(await markClientMessage(kit.db, other, CLIENT_HOLDER, made.id, true)),
      ).toMatchObject({ status: 404 })
      // Julien no longer reads her: no page, no dot, nothing in his summary.
      const julien = await partner(ADVISER)
      expect(refusal(await listClientMessages(kit.db, julien, CLIENT_HOLDER))).toMatchObject({
        status: 404,
      })
      expect(value(await unreadClientMessages(kit.db, julien)).holders).toEqual([])
      expect((await summaryCounts(kit.db, julien.rights)).clientMessages).toBe(0)
    } finally {
      await kit.db
        .update(t.holder)
        .set({
          adviserFirmId: HELIANTHE,
          referentAdviserId: ADVISER,
          householdId: was?.household ?? null,
        })
        .where(eq(t.holder.id, CLIENT_HOLDER))
    }
  })

  it('does not leave under the name of a referent no longer a member', async () => {
    await kit.db
      .update(t.firmMembership)
      .set({ revokedAt: new Date('2027-03-13T08:00:00Z') })
      .where(eq(t.firmMembership.userId, ADVISER))
    try {
      expect(
        refusal(await write({ subject: 'other', message: 'x', adviserId: ADVISER }, at(13))),
      ).toMatchObject({ status: 409, error: 'gate', gate: 'adviser_changed' })
      // Sent without a name, it goes to the heads, never to the revoked member.
      const made = value(await write({ subject: 'other', message: 'Aux associés' }, at(13)))
      const recipients = await kit.db
        .select({ userId: t.contactRequestRecipient.userId })
        .from(t.contactRequestRecipient)
        .where(eq(t.contactRequestRecipient.contactRequestId, made.id))
      expect(recipients).toEqual([{ userId: HEAD }])
    } finally {
      await kit.db
        .update(t.firmMembership)
        .set({ revokedAt: null })
        .where(eq(t.firmMembership.userId, ADVISER))
    }
  })
})

describe('the schema', () => {
  it('keeps an adviser’s own request and a message to an adviser apart', async () => {
    const made = value(await write({ subject: 'other', message: 'Sens unique' }, at(14)))
    await expect(
      kit.db
        .update(t.contactRequest)
        .set({ adviserFirmId: HELIANTHE })
        .where(eq(t.contactRequest.id, made.id)),
    ).rejects.toThrow()
  })

  it('tells an LP entity with no adviser that it has none', async () => {
    const lp = seedId('holder', 'montclar-sc')
    expect(
      refusal(
        await createContactRequest(
          kit.db,
          await kit.as(user('montclar-hugues'), 'investor', at(14)),
          kit.storage,
          { to: 'adviser', holderId: lp, subject: 'other', message: 'x' },
        ),
      ),
    ).toMatchObject({ status: 409, gate: 'no_adviser' })
  })
})

describe('Salesforce', () => {
  it('never reads a message to an adviser', async () => {
    const made = value(await write({ subject: 'other', message: 'Pour Julien seulement' }, at(11)))
    const read = value(
      await readContactRequests(kit.db, { id: randomUUID(), kind: 'salesforce' }, at(11)),
    )
    expect(read.items.map((i) => i.id)).not.toContain(made.id)
    const all = await kit.db
      .select({ id: t.contactRequest.id })
      .from(t.contactRequest)
      .where(inArray(t.contactRequest.id, [made.id]))
    expect(all).toHaveLength(1)
  })
})

describe('an entity’s message stays with the entity (#1307; D1 suite v69, D2 v217)', () => {
  const COMPANY = seedId('holder', 'company-santerre-participations')
  const OLIVIER = seedId('holder', 'client-olivier-santerre')
  const SANTERRE = seedId('organisation', 'company-santerre-participations')
  const REPRESENTATIVE = randomUUID()
  const MEMBER = randomUUID()
  const MEMBER_PERSON = randomUUID()
  const link = and(
    eq(t.relationship.toOrganisationId, SANTERRE),
    eq(t.relationship.type, 'legal_representative'),
  )

  beforeAll(async () => {
    await kit.db.insert(t.person).values({
      id: MEMBER_PERSON,
      civility: 'Mme',
      firstNames: 'Lou',
      lastName: 'Ferrazane',
      email: 'lou.ferrazane@exemple-demo.fr',
      nationalities: ['FR'],
    })
    await kit.db.insert(t.appUser).values([
      {
        id: REPRESENTATIVE,
        email: 'olivier.santerre@exemple-demo.fr',
        personId: seedId('person', 'client-olivier-santerre'),
        audience: 'investor',
        displayName: 'Olivier Santerre',
      },
      {
        id: MEMBER,
        email: 'lou.ferrazane@exemple-demo.fr',
        personId: MEMBER_PERSON,
        audience: 'investor',
        displayName: 'Lou Ferrazane',
      },
    ])
    // Rights a minute old: a grant's start is the database's clock (see the isolation test).
    const startsAt = new Date(Date.now() - 60_000)
    await kit.db.insert(t.accessGrant).values([
      { userId: REPRESENTATIVE, scope: 'holder', holderId: COMPANY, role: 'team_admin', startsAt },
      // He is also a retail client of the firm, in his own name (case 3).
      { userId: REPRESENTATIVE, scope: 'holder', holderId: OLIVIER, role: 'signatory', startsAt },
      { userId: MEMBER, scope: 'holder', holderId: COMPANY, role: 'preparer', startsAt },
    ])
  })

  const send = async (who: string, day: number, holderId = COMPANY) =>
    createContactRequest(kit.db, await kit.as(who, 'investor', at(day)), kit.storage, {
      to: 'adviser',
      holderId,
      subject: 'investor_file',
      message: holderId === COMPANY ? 'Pour la société' : 'En mon nom',
    })

  it('is filed with the entity, names its writer, and opens on the page that holds its line', async () => {
    await readAll()
    const made = value(await send(REPRESENTATIVE, 20))
    const head = await partner(HEAD)
    const panel = value(await listClientMessages(kit.db, head, COMPANY))
    expect(panel.items.find((i) => i.id === made.id)).toMatchObject({
      author: { name: 'Olivier Santerre', role: 'legal_representative' },
      unread: true,
    })
    const page = (await entityPages(kit.db, [COMPANY])).get(COMPANY)
    expect(page).toMatch(/^\/clients\//)
    expect(panel.page).toBe(page)
    // Never on the writer's own page (D2 v217 state 5): his tab says where it is.
    const own = value(await listClientMessages(kit.db, head, OLIVIER))
    expect(own.items.some((i) => i.id === made.id)).toBe(false)
    expect(own.entities).toEqual([
      { holderId: COMPANY, name: 'Santerre Participations', page, count: 1 },
    ])
    // The bell: « Olivier Santerre (Santerre Participations) vous a écrit », panel open on it.
    const [notice] = await noticesOf(HEAD, COMPANY)
    expect(notice?.target).toBe(`${page}?societe=${COMPANY}&message=${made.id}`)
    expect(notice?.params).toMatchObject({
      company: 'Santerre Participations',
      writer: 'Olivier Santerre',
    })
    expect(await noticesOf(HEAD, OLIVIER)).toHaveLength(0)
    // The dot is the entity's own line; its page adds it (state 8).
    const dots = value(await unreadClientMessages(kit.db, head)).holders
    expect(dots.some((d) => d.holderId === COMPANY)).toBe(true)
    expect(dots.some((d) => d.holderId === OLIVIER)).toBe(false)
    // Its mark is read and set back on the entity, and on no person's page.
    expect(refusal(await markClientMessage(kit.db, head, OLIVIER, made.id, true))).toMatchObject({
      status: 404,
    })
    expect(value(await markClientMessage(kit.db, head, COMPANY, made.id, true))).toEqual({
      unread: false,
    })
  })

  it('names a team member as such, whose own details « Répondre à » gives', async () => {
    await readAll()
    const made = value(await send(MEMBER, 21))
    const head = await partner(HEAD)
    const line = value(await listClientMessages(kit.db, head, COMPANY)).items.find(
      (i) => i.id === made.id,
    )
    expect(line?.author).toMatchObject({
      name: 'Lou Ferrazane',
      email: 'lou.ferrazane@exemple-demo.fr',
      role: 'member',
    })
    const notices = await noticesOf(HEAD, COMPANY)
    expect(notices.at(-1)?.params).toMatchObject({
      company: 'Santerre Participations',
      writer: 'Lou Ferrazane',
    })
  })

  it('keeps a person’s own messages and the company’s apart, on both sides (cases 2 and 3)', async () => {
    const mine = value(await send(REPRESENTATIVE, 22, OLIVIER))
    const theirs = value(await send(MEMBER, 22))
    const head = await partner(HEAD)
    // The adviser: his own tab holds his own; the company's panel never holds it.
    const own = value(await listClientMessages(kit.db, head, OLIVIER)).items.map((i) => i.id)
    const panel = value(await listClientMessages(kit.db, head, COMPANY)).items.map((i) => i.id)
    expect(own.includes(mine.id)).toBe(true)
    expect(own.includes(theirs.id)).toBe(false)
    expect(panel.includes(mine.id)).toBe(false)
    expect(panel.includes(theirs.id)).toBe(true)
    // State 5's « Messages de la société (n) » counts the panel's, whoever wrote them.
    const note = value(await listClientMessages(kit.db, head, OLIVIER)).entities
    expect(note.find((e) => e.holderId === COMPANY)?.count).toBe(panel.length)
    expect(panel.length > 1).toBe(true)
    // His own « Mon conseiller » lists his and the company’s, the company’s marked (3 c).
    const his = value(
      await listMessagesToAdviser(kit.db, await kit.as(REPRESENTATIVE, 'investor'), OLIVIER),
    ).items
    expect(his.find((i) => i.id === mine.id)?.for).toBe(null)
    expect(his.find((i) => i.id === theirs.id)).toMatchObject({
      for: { holderId: COMPANY, name: 'Santerre Participations' },
      author: 'Lou Ferrazane',
      mine: false,
    })
    // The team's list (state 2) holds the company's alone, with each writer, never his own.
    const team = value(
      await listMessagesToAdviser(kit.db, await kit.as(MEMBER, 'investor'), COMPANY),
    ).items
    expect(team.some((i) => i.id === mine.id)).toBe(false)
    expect(team.find((i) => i.id === theirs.id)).toMatchObject({
      author: 'Lou Ferrazane',
      mine: true,
    })
    // A member who does not represent the company reads no person’s list through it.
    expect(
      refusal(await listMessagesToAdviser(kit.db, await kit.as(MEMBER, 'investor'), OLIVIER)),
    ).toMatchObject({ status: 404 })
    // His holder offers the company « Au nom de » (3 a); hers, a member's, none.
    const read = value(
      await getHolder(kit.db, (await kit.as(REPRESENTATIVE, 'investor')).rights, OLIVIER),
    ) as { writesFor?: { holderId: string; name: string }[] }
    expect(read.writesFor?.map((c) => c.holderId)).toEqual([COMPANY])
  })

  it('writes for an entity no client of the firm represents (case 1), never refused for it', async () => {
    const was = await kit.db
      .select({ status: t.relationship.status })
      .from(t.relationship)
      .where(link)
    // Compliance refused his powers: no representative any more, and the entity still writes.
    await kit.db.update(t.relationship).set({ status: 'rejected' }).where(link)
    const made = value(await send(MEMBER, 23))
    const seen = (
      value(await getHolder(kit.db, (await kit.as(MEMBER, 'investor')).rights, COMPANY)) as {
        writesToAdviser?: boolean
      }
    ).writesToAdviser
    expect(seen).toBe(true)
    const line = value(await listClientMessages(kit.db, await partner(HEAD), COMPANY)).items.find(
      (i) => i.id === made.id,
    )
    expect(line?.author.role).toBe('member')
    // No longer a representative: the company leaves his own list and his « Au nom de », even
    // when the holder names him its party (#1245 writes both; the refused link wins).
    const [party] = await kit.db
      .insert(t.holderParty)
      .values({
        holderId: COMPANY,
        personId: seedId('person', 'client-olivier-santerre'),
        role: 'legal_representative',
      })
      .returning({ id: t.holderParty.id })
    expect(await representedBy(kit.db, seedId('person', 'client-olivier-santerre'))).toEqual([])
    await kit.db.delete(t.holderParty).where(eq(t.holderParty.id, party?.id ?? ''))
    const his = value(
      await listMessagesToAdviser(kit.db, await kit.as(REPRESENTATIVE, 'investor'), OLIVIER),
    ).items
    expect(his.some((i) => i.id === made.id)).toBe(false)
    await kit.db
      .update(t.relationship)
      .set({ status: was[0]?.status ?? 'validated' })
      .where(link)
  })

  it('opens on the page that holds its line: a household of one, of several, or none', async () => {
    const [was] = await kit.db
      .select({ household: t.holder.householdId })
      .from(t.holder)
      .where(eq(t.holder.id, COMPANY))
    const household = was?.household
    if (!household) throw new Error('the seed puts Santerre Participations in a household')
    const pageOf = async () => (await entityPages(kit.db, [COMPANY])).get(COMPANY)
    const members = await kit.db
      .select({ id: t.householdMember.id, personId: t.householdMember.personId })
      .from(t.householdMember)
      .where(and(eq(t.householdMember.householdId, household), isNull(t.householdMember.endedOn)))
    // Several current members: the household's own page.
    expect(members.length > 1).toBe(true)
    expect(await pageOf()).toBe(`/clients/foyers/${household}`)
    // A move ended the others today: a household of one, his page, as PAR-20 links it.
    const others = members.filter((m) => m.personId !== seedId('person', 'client-olivier-santerre'))
    const today = new Date().toISOString().slice(0, 10)
    await kit.db
      .update(t.householdMember)
      .set({ endedOn: today })
      .where(
        inArray(
          t.householdMember.id,
          others.map((m) => m.id),
        ),
      )
    expect(await pageOf()).toBe(`/clients/${OLIVIER}`)
    await kit.db
      .update(t.householdMember)
      .set({ endedOn: null })
      .where(
        inArray(
          t.householdMember.id,
          others.map((m) => m.id),
        ),
      )
    // In no household: its own page.
    await kit.db.update(t.holder).set({ householdId: null }).where(eq(t.holder.id, COMPANY))
    expect(await pageOf()).toBe(`/clients/${COMPANY}`)
    await kit.db.update(t.holder).set({ householdId: household }).where(eq(t.holder.id, COMPANY))
  })

  it('leaves the company off his own list once his grant on it has ended, represented or not', async () => {
    const made = value(await send(MEMBER, 25))
    const grant = and(eq(t.accessGrant.userId, REPRESENTATIVE), eq(t.accessGrant.holderId, COMPANY))
    await kit.db
      .update(t.accessGrant)
      .set({ endsAt: new Date(Date.now() - 1000) })
      .where(grant)
    // Still its representative in the graph, but he reaches the company no more.
    expect(
      (await representedBy(kit.db, seedId('person', 'client-olivier-santerre'))).map(
        (c) => c.holderId,
      ),
    ).toEqual([COMPANY])
    const his = value(
      await listMessagesToAdviser(kit.db, await kit.as(REPRESENTATIVE, 'investor'), OLIVIER),
    ).items
    expect(his.some((i) => i.id === made.id)).toBe(false)
    expect(his.some((i) => i.for !== null)).toBe(false)
    await kit.db.update(t.accessGrant).set({ endsAt: null }).where(grant)
  })

  it('is no other firm’s: another adviser reads neither the panel nor the mark', async () => {
    const made = value(await send(MEMBER, 24))
    const other = await partner(OTHER_ADVISER)
    expect(refusal(await listClientMessages(kit.db, other, COMPANY))).toMatchObject({
      status: 404,
    })
    expect(refusal(await markClientMessage(kit.db, other, COMPANY, made.id, true))).toMatchObject({
      status: 404,
    })
  })
})
