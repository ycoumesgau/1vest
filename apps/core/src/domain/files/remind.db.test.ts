import { and, eq, inArray, isNotNull, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import type { InvitationConfig } from '../invitations/service'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { remindFileReview, signatoryOf } from './remind'

const CONFIG: InvitationConfig = {
  secret: TEST_SECRET,
  investorUrl: 'https://investor.example.test',
  mailbox: 'demo.mailbox@example.test',
}

/**
 * « Relancer Olivier Santerre » (D2 v148 PAR-21-foyer): an adviser of the firm reminds the
 * signatory of a holder whose file's review is due; at most once in 48 hours per person.
 */
let kit: Kit
const SP = seedId('holder', 'company-santerre-participations')
const OLIVIER = seedId('person', 'client-olivier-santerre')
const NOW = new Date('2026-12-01T09:00:00.000Z')

beforeAll(async () => {
  kit = await openKit()
  // Someone signs for the company in the app: the reminder reaches them (N12, e-mail E9).
  await kit.db.insert(t.accessGrant).values({
    userId: PEOPLE.client,
    scope: 'holder',
    holderId: SP,
    role: 'signatory',
    startsAt: new Date('2026-01-01T00:00:00Z'),
  })
}, 180_000)
afterAll(async () => kit?.close())

const reminders = async () =>
  kit.db
    .select({ after: t.timelineEvent.after, actor: t.timelineEvent.actorUserId })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.holderId, SP), eq(t.timelineEvent.action, 'file.reminded')))

describe('a file review’s reminder', () => {
  it('goes to a company’s legal representative, validated', async () => {
    // A representative the back office has not validated yet is not the one reminded.
    await kit.db.insert(t.relationship).values({
      fromPersonId: seedId('person', 'client-anne-santerre'),
      toOrganisationId: seedId('organisation', 'company-santerre-participations'),
      type: 'legal_representative',
      startsOn: '2026-11-01',
      status: 'proposed',
    })
    expect(await signatoryOf(kit.db, SP, new Date())).toEqual({
      personId: OLIVIER,
      name: 'Olivier Santerre',
      role: 'legal_representative',
    })
  })

  it('is sent by an adviser of the firm, once in 48 hours, and kept with whom it went to', async () => {
    // Another file reminded today, by the schedule, to someone else, takes nothing from this one.
    const other = seedId('holder', 'company-alcyon-invest')
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, other), eq(t.investorFile.isCurrent, 'yes')))
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: file?.id ?? '',
      holderId: other,
      action: 'file.reminded',
      source: 'system',
      occurredAt: NOW,
      after: {},
    })
    // Due and not reminded yet: the adviser's reminder moves it to « Relance envoyée », so the
    // schedule sends no second one (D3 v172 `BO-45-campagne`).
    const [sp] = await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due', escalationState: 'none' })
      .where(and(eq(t.investorFile.holderId, SP), eq(t.investorFile.isCurrent, 'yes')))
      .returning({ id: t.investorFile.id })
    const before = (await reminders()).length
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    expect(value(await remindFileReview(kit.db, julien, SP, CONFIG))).toMatchObject({ sent: true })
    const [after] = await kit.db
      .select({ escalation: t.investorFile.escalationState })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, sp?.id ?? ''))
    expect(after?.escalation).toBe('investor_reminded')
    expect(value(await remindFileReview(kit.db, julien, SP, CONFIG))).toMatchObject({ sent: false })
    const rows = await reminders()
    expect(rows.length).toBe(before + 1)
    expect(
      rows.some((r) => {
        const after = r.after as { to?: string; users?: string[] }
        return (
          r.actor === PEOPLE.adviser &&
          after.to === OLIVIER &&
          after.users?.includes(PEOPLE.client) === true
        )
      }),
    ).toBe(true)
    const notices = await kit.db
      .select({ code: t.notification.code })
      .from(t.notification)
      .where(and(eq(t.notification.code, 'N12'), eq(t.notification.recipientUserId, PEOPLE.client)))
    expect(notices.length).toBe(1)
  })

  it('is refused for a file not due, and to anyone outside the firm', async () => {
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    const own = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(eq(t.holder.id, seedId('holder', 'client-olivier-santerre')))
    expect(refusal(await remindFileReview(kit.db, julien, own[0]?.id ?? '', CONFIG))).toMatchObject(
      {
        status: 409,
      },
    )
    for (const who of [PEOPLE.client, PEOPLE.middle]) {
      const w = await kit.as(who, who === PEOPLE.client ? 'investor' : 'backoffice', NOW)
      expect(refusal(await remindFileReview(kit.db, w, SP, CONFIG))).toMatchObject({ status: 404 })
    }
    const lormel = await kit.as(seedId('user', 'other-adviser'), 'partner', NOW)
    expect(refusal(await remindFileReview(kit.db, lormel, SP, CONFIG))).toMatchObject({
      status: 404,
    })
    // Approved, but her identity card ends on 14/02/2027, within 90 days: PAR-26 lists her
    // (« Demande visible par le client »), and « Relancer » reaches her.
    expect(value(await remindFileReview(kit.db, julien, CLIENT_HOLDER, CONFIG))).toMatchObject({
      sent: true,
    })
  })

  it('words the e-mail for each account, and previews only the one the person reminded reads', async () => {
    const at = new Date('2026-12-09T09:00:00.000Z')
    const julien = await kit.as(PEOPLE.adviser, 'partner', at)
    // Another investor of the seed, made a preparer of the client's for the time of the test.
    const [other] = await kit.db
      .select({ id: t.appUser.id, lastName: t.person.lastName })
      .from(t.appUser)
      .innerJoin(t.person, eq(t.person.id, t.appUser.personId))
      .where(
        and(
          eq(t.appUser.audience, 'investor'),
          ne(t.appUser.id, PEOPLE.client),
          isNotNull(t.appUser.personId),
        ),
      )
      .limit(1)
    expect(other?.lastName && other.lastName !== 'Vasseur').toBe(true)
    const [grant] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: other?.id as string,
        scope: 'holder',
        holderId: CLIENT_HOLDER,
        role: 'preparer',
        // Begun at the test's clock: by default it begins at the database's, after `at`.
        startsAt: at,
      })
      .returning({ id: t.accessGrant.id })
    try {
      const answer = value(await remindFileReview(kit.db, julien, CLIENT_HOLDER, CONFIG))
      // The e-mail she reads, worded for her and naming the adviser (`PAR-26-etats` 1).
      expect(answer.email).toEqual({
        from: '1vest · Espace investisseurs · Démo',
        subject: 'Une information de votre dossier est à mettre à jour',
        body: [
          'Bonjour Madame Vasseur,',
          'Une information de votre dossier investisseur doit être mise à jour. Cela prend quelques minutes dans votre espace, à la demande de votre conseiller, Julien Abadie.',
        ],
        action: 'Ouvrir mon espace',
        footer: [
          '1vest ne vous demandera jamais vos coordonnées bancaires ou vos identifiants par e-mail ou par téléphone. Les adresses de nos collaborateurs se terminent exclusivement par @1vest.app. Cet e-mail part de demo@1vest.app, l’adresse de la démonstration.',
          'Démonstration. Données fictives, aucune opération réelle. 1vest est une société fictive.',
        ],
      })
      const rows = await kit.db
        .select({ to: t.outboxMessage.recipientUserId, params: t.outboxMessage.params })
        .from(t.outboxMessage)
        .where(
          and(
            eq(t.outboxMessage.template, 'file.reminder'),
            eq(t.outboxMessage.createdAt, at),
            inArray(t.outboxMessage.recipientUserId, [PEOPLE.client, other?.id as string]),
          ),
        )
      expect(rows.find((r) => r.to === PEOPLE.client)?.params.lastName).toBe('Vasseur')
      expect(rows.find((r) => r.to === other?.id)?.params.lastName).toBe(other?.lastName)

      // She reads English: the preview is in English, as her e-mail.
      await kit.db.update(t.appUser).set({ locale: 'en' }).where(eq(t.appUser.id, PEOPLE.client))
      const later = new Date('2026-12-12T09:00:00.000Z')
      const en = value(
        await remindFileReview(
          kit.db,
          await kit.as(PEOPLE.adviser, 'partner', later),
          CLIENT_HOLDER,
          CONFIG,
        ),
      )
      expect(en.email?.body[0]).toBe('Dear Mrs Vasseur,')
      expect(en.email?.subject).toBe('Some information in your file needs updating')

      // She turned the reminders' e-mails off: the preparer's e-mail still goes, and the adviser
      // is shown none, neither hers nor the preparer's.
      await kit.db.insert(t.notificationPreference).values({
        userId: PEOPLE.client,
        category: 'reminders',
        channel: 'email',
        enabled: false,
      })
      const last = new Date('2026-12-15T09:00:00.000Z')
      const off = value(
        await remindFileReview(
          kit.db,
          await kit.as(PEOPLE.adviser, 'partner', last),
          CLIENT_HOLDER,
          CONFIG,
        ),
      )
      expect(off.sent).toBe(true)
      expect('email' in off).toBe(false)
      const queued = await kit.db
        .select({ to: t.outboxMessage.recipientUserId })
        .from(t.outboxMessage)
        .where(
          and(
            eq(t.outboxMessage.template, 'file.reminder'),
            eq(t.outboxMessage.createdAt, last),
            inArray(t.outboxMessage.recipientUserId, [PEOPLE.client, other?.id as string]),
          ),
        )
      expect(queued.map((q) => q.to)).toEqual([other?.id])
    } finally {
      await kit.db.update(t.appUser).set({ locale: 'fr' }).where(eq(t.appUser.id, PEOPLE.client))
      await kit.db
        .delete(t.notificationPreference)
        .where(eq(t.notificationPreference.userId, PEOPLE.client))
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: at })
        .where(eq(t.accessGrant.id, grant?.id as string))
    }
  })
})
