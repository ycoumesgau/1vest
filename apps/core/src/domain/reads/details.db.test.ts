import { and, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { simulateIncoming } from '../payments/service'
import { answerRequest } from '../requests/service'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act } from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, user, value } from '../test-kit'
import { remindOwners } from '../work/reminders'
import { getHolder, getPayment, getRequest, listPayments, listSubscriptionRequests } from '.'

/** The detail reads: a holder, a request and its thread, a payment, each by audience. */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

describe('detail reads', () => {
  it('shows a holder with its file, and its CRM id to staff only', async () => {
    await kit.db
      .update(t.holder)
      .set({ salesforceId: '001DEMO0000000001' })
      .where(eq(t.holder.id, CLIENT_HOLDER))
    const staff = value(
      await getHolder(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), CLIENT_HOLDER),
    )
    expect(staff.salesforceId).toBe('001DEMO0000000001')
    const own = value(
      await getHolder(kit.db, await kit.rights(PEOPLE.client, 'investor'), CLIENT_HOLDER),
    )
    expect('salesforceId' in own).toBe(false)
    // PAR-24 « Coordonnées »: the adviser reads what they typed, and INV-42 the holder herself
    // before her contact block is saved; staff do not read it here (the contact block, masked).
    await kit.db
      .update(t.person)
      .set({ email: 'client-cree@example.org', phone: '+33639980001' })
      .where(eq(t.person.id, own.person?.id as string))
    const adviser = value(
      await getHolder(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), CLIENT_HOLDER),
    )
    expect([adviser.person?.email, adviser.person?.phone]).toEqual([
      'client-cree@example.org',
      '+33639980001',
    ])
    const herself = value(
      await getHolder(kit.db, await kit.rights(PEOPLE.client, 'investor'), CLIENT_HOLDER),
    )
    // Her account's address, the one she signs in with, not the one typed on the person.
    const [account] = await kit.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.client))
    expect([herself.person?.email, herself.person?.phone]).toEqual([account?.email, '+33639980001'])
    expect(account?.email !== 'client-cree@example.org').toBe(true)
    // Another investor session that reads her holder does not read them.
    const [viewer] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: user('lp2-admin'),
        scope: 'holder',
        holderId: CLIENT_HOLDER,
        role: 'viewer',
        // In the past: the database's clock counts microseconds, a session's only milliseconds.
        startsAt: new Date(Date.now() - 60_000),
      })
      .returning({ id: t.accessGrant.id })
    try {
      const other = value(
        await getHolder(kit.db, await kit.rights(user('lp2-admin'), 'investor'), CLIENT_HOLDER),
      )
      expect(['email' in (other.person ?? {}), 'phone' in (other.person ?? {})]).toEqual([
        false,
        false,
      ])
    } finally {
      await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, viewer?.id as string))
    }
    const staffAgain = value(
      await getHolder(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), CLIENT_HOLDER),
    )
    expect(['email' in (staffAgain.person ?? {}), 'phone' in (staffAgain.person ?? {})]).toEqual([
      false,
      false,
    ])
    expect([own.person?.lastName !== undefined, own.file?.status]).toEqual([true, 'approved'])
    // INV-10 « Votre conseiller »: her referent adviser and his firm, by name.
    expect([own.referent, own.adviserFirm]).toEqual([
      {
        id: PEOPLE.adviser,
        name: 'Julien Abadie',
        email: expect.stringContaining('@'),
        phone: '+33 6 39 98 00 90',
      },
      {
        id: seedId('organisation', 'firm-helianthe'),
        name: 'Hélianthe Patrimoine',
        city: 'Lyon',
        // PAR-61: the seed's accent, which tints « Votre conseiller ».
        color: '#7a3e12',
      },
    ])
    const other = await getHolder(
      kit.db,
      await kit.rights(PEOPLE.client, 'investor'),
      (
        await kit.db
          .select({ id: t.holder.id })
          .from(t.holder)
          .where(eq(t.holder.type, 'legal_entity'))
      )[0]?.id as string,
    )
    expect(other).toMatchObject({ ok: false, status: 404 })
  })

  it('lists the requests of an order, open first, and reads one with its thread', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(
      await act(kit.db, await kit.middle(), signed.id, 'request_info', {
        subject: 'Précision',
        addressee: 'adviser',
      }),
    )
    const [request] = await kit.db
      .select()
      .from(t.request)
      .where(eq(t.request.subscriptionId, signed.id))
    value(
      await answerRequest(kit.db, await kit.adviser(), request?.id as string, { body: 'Voici' }),
    )
    const listed = value(
      await listSubscriptionRequests(
        kit.db,
        await kit.rights(PEOPLE.adviser, 'partner'),
        signed.id,
      ),
    )
    expect(listed.map((r) => r.id)).toEqual([request?.id])
    const read = value(
      await getRequest(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), request?.id as string),
    )
    expect(read.messages.map((m) => m.body)).toEqual(['Voici'])
    // Named, with the firm it works for (BO-21, « À Julien Abadie, Hélianthe Patrimoine »).
    expect(read.addressee).toEqual({
      userId: PEOPLE.adviser,
      name: 'Julien Abadie',
      firm: 'Hélianthe Patrimoine',
    })
    // Its calendar is the back office's (BO-21), not the adviser's.
    expect('reminders' in read).toBe(false)
    // Someone who does not read the order does not read its request.
    const stranger = await getRequest(
      kit.db,
      await kit.rights(user('lp2-signatory-1'), 'investor'),
      request?.id as string,
    )
    expect(stranger).toMatchObject({ ok: false, status: 404 })
  })

  it('gives an open request its calendar of reminders, and lets the middle office answer it', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(
      await act(kit.db, await kit.middle(), signed.id, 'request_info', {
        subject: 'Justificatif',
        addressee: 'investor',
      }),
    )
    const [request] = await kit.db
      .select()
      .from(t.request)
      .where(and(eq(t.request.subscriptionId, signed.id), eq(t.request.status, 'open')))
    if (!request) throw new Error('no request')
    const id = request.id
    const middle = await kit.rights(PEOPLE.middle, 'backoffice')
    const opened = request.createdAt.getTime()
    const day = (n: number) => new Date(opened + n * 86_400_000).toISOString().slice(0, 10)
    // The work queue's delays by default: reminded at 7 days, then 7 more to the adviser, then
    // 7 more to the middle office (BO-94).
    expect(value(await getRequest(kit.db, middle, id)).reminders).toEqual({
      remindOn: day(7),
      adviserOn: day(14),
      officeOn: day(21),
      remindedAt: null,
      adviserRemindedAt: null,
      officeTaskAt: null,
    })
    // A request to a role alone reminds nobody: no reminder day.
    await kit.db.update(t.request).set({ addresseeUserId: null }).where(eq(t.request.id, id))
    expect(value(await getRequest(kit.db, middle, id)).reminders?.remindOn).toBe(null)
    await kit.db
      .update(t.request)
      .set({ addresseeUserId: request.addresseeUserId })
      .where(eq(t.request.id, id))
    const later = await kit.as(PEOPLE.middle, 'backoffice', new Date(opened + 8 * 86_400_000))
    await kit.db.transaction((tx) => remindOwners(tx, { ...later, source: 'system' }))
    const reminded = value(await getRequest(kit.db, middle, id)).reminders
    expect(reminded?.remindedAt).not.toBe(null)
    expect(reminded?.adviserRemindedAt).toBe(null)
    // « Répondre pour son compte »: the middle office answers for the holder (7.1).
    value(await answerRequest(kit.db, await kit.middle(), id, { body: 'Reçu par courrier' }))
    const answered = value(await getRequest(kit.db, middle, id))
    expect(answered.reminders).toBe(null)
    const [line] = await kit.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, id),
          eq(t.timelineEvent.actorUserId, PEOPLE.middle),
          eq(t.timelineEvent.action, 'request.answered_on_behalf'),
        ),
      )
    expect(Boolean(line)).toBe(true)
  })

  it('marks the middle office’s answer for the adviser asked as on its behalf', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(
      await act(kit.db, await kit.middle(), signed.id, 'request_info', {
        subject: 'Précision',
        addressee: 'adviser',
      }),
    )
    const [request] = await kit.db
      .select({ id: t.request.id })
      .from(t.request)
      .where(and(eq(t.request.subscriptionId, signed.id), eq(t.request.status, 'open')))
    const id = request?.id as string
    value(await answerRequest(kit.db, await kit.middle(), id, { body: 'Vu au téléphone' }))
    const lines = await kit.db
      .select({ action: t.timelineEvent.action, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.actorUserId, PEOPLE.middle),
          sql`(${t.timelineEvent.after}->>'requestId' = ${id} OR ${t.timelineEvent.subjectId} = ${id})`,
        ),
      )
    expect(lines.map((l) => l.action).sort()).toEqual([
      'request.answered_on_behalf',
      'request.opened',
      'subscription.request_closed',
    ])
    expect(lines.find((l) => l.action === 'request.answered_on_behalf')?.after).toMatchObject({
      addresseeRole: 'adviser',
    })
  })

  it('shows a payment, and who matched it to staff only', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(await kit.check(await kit.middle(), signed.id))
    const payment = value(await simulateIncoming(kit.db, await kit.middle(), signed.id, 'exact'))
    const staff = value(
      await getPayment(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), payment.id),
    )
    expect([staff.status, 'matchedBy' in staff]).toEqual(['matched', true])
    const own = value(
      await getPayment(kit.db, await kit.rights(PEOPLE.client, 'investor'), payment.id),
    )
    expect([own.status, 'matchedBy' in own]).toEqual(['matched', false])
    const list = value(
      await listPayments(kit.db, await kit.rights(PEOPLE.client, 'investor'), signed.id),
    )
    expect(list.every((p) => !('matchedBy' in p))).toBe(true)
  })
})
