import { and, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { composeEmail } from '../../email/compose'
import * as t from '../db/schema'
import { type Kit, openKit, TEST_SECRET } from '../test-kit'
import { SIGN_IN_HELP, SIGN_IN_HELP_SENT, sendSignInHelp } from './help'

/**
 * « Écrire à 1vest » of « Aide à la connexion » (D0 v162-v163, #1242): to the demo mailbox only,
 * never to the address typed, under a cap per address and one over all addresses.
 */
let kit: Kit
const MAILBOX = 'demo.mailbox@example.test'
let clock = new Date('2026-12-15T09:00:00.000Z')
const config = { secret: TEST_SECRET, mailbox: MAILBOX, now: () => clock }
// Each address from its own IP unless one is given: the per-IP cap has its own test.
const send = (email: string, message = 'Le code n’arrive pas.', ip = `ip:${email}`) =>
  sendSignInHelp(kit.db, config, { audience: 'partner', email, message, ip })

beforeAll(async () => {
  kit = await openKit()
})
afterAll(async () => kit?.close())

describe('a message from « Aide à la connexion »', () => {
  it('goes to the demo mailbox only, its timeline row keeping no address', async () => {
    expect(await send('visiteur@exemple.org', '  Bonjour,\n\nrien ne marche.  ')).toEqual({
      ok: true,
      value: { sent: true },
    })
    const rows = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.template, SIGN_IN_HELP))
    expect(rows).toHaveLength(1)
    const row = rows[0] as (typeof rows)[number]
    expect(row.recipientAddress).toBe(MAILBOX)
    expect(row.recipientUserId).toBe(null)
    expect(row.params).toMatchObject({
      from: 'visiteur@exemple.org',
      message: 'Bonjour,\n\nrien ne marche.',
    })
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, SIGN_IN_HELP_SENT))
    expect(JSON.stringify(line?.after).includes('visiteur')).toBe(false)
    expect(line?.visibleToClient).toBe('no')
    // The e-mail says who wrote and from where; the back office's preview masks the address.
    const deps = {
      secret: TEST_SECRET,
      portalUrls: {
        investor: 'https://i.test',
        partner: 'https://p.test',
        backoffice: 'https://b.test',
      },
      template: async () => null,
    }
    const mail = await composeEmail(row, deps)
    expect(mail.to).toBe(MAILBOX)
    expect(mail.text).toContain('visiteur@exemple.org')
    expect(mail.text).toContain('l’espace partenaires')
    expect(mail.text).toContain('rien ne marche.')
    const masked = await composeEmail(row, { ...deps, masked: true })
    expect(masked.text.includes('visiteur@exemple.org')).toBe(false)
    expect(masked.text).toContain('•••@exemple.org')
  })

  it('refuses an address that is not one, an empty or too long message, and no mailbox', async () => {
    expect(await send('pas-une-adresse', '')).toMatchObject({
      status: 400,
      fields: { email: 'invalid', message: 'required' },
    })
    expect(await send('a@b.fr', 'x'.repeat(2001))).toMatchObject({
      status: 400,
      fields: { message: 'too_long' },
    })
    expect(
      await sendSignInHelp(
        kit.db,
        { ...config, mailbox: undefined },
        {
          audience: 'investor',
          email: 'a@b.fr',
          message: 'x',
          ip: '203.0.113.9',
        },
      ),
    ).toMatchObject({ status: 409, error: 'gate', gate: 'no_mailbox' })
  })

  it('stops at three a day from one IP, whatever addresses it types', async () => {
    clock = new Date('2026-12-20T09:00:00.000Z')
    for (const address of ['a1@exemple.org', 'a2@exemple.org', 'a3@exemple.org'])
      expect((await send(address, 'Bonjour', '198.51.100.7')).ok).toBe(true)
    expect(await send('a4@exemple.org', 'Bonjour', '198.51.100.7')).toMatchObject({
      status: 429,
      error: 'daily_cap',
    })
    expect((await send('a4@exemple.org', 'Bonjour', '198.51.100.8')).ok).toBe(true)
    // The IP is kept as a keyed digest only.
    const lines = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, SIGN_IN_HELP_SENT))
    expect(JSON.stringify(lines).includes('198.51.100')).toBe(false)
  })

  it('stops at three a day per inbox, its variants included, and at the ceiling over all', async () => {
    clock = new Date('2026-12-16T09:00:00.000Z')
    for (const address of ['marie@exemple.org', 'Marie+demo@exemple.org', 'marie@exemple.org'])
      expect((await send(address)).ok).toBe(true)
    expect(await send('marie+autre@exemple.org')).toMatchObject({
      status: 429,
      error: 'daily_cap',
      feature: 'sign_in_help',
    })
    // Another address still writes; the next day, Marie again.
    expect((await send('paul@exemple.org')).ok).toBe(true)
    clock = new Date('2026-12-16T23:30:00.000Z')
    expect((await send('marie@exemple.org')).ok).toBe(true)
    // The ceiling, set in the CMS, over every address of the day.
    await kit.db.execute(
      sql`INSERT INTO "cms"."demo_caps" ("key", "value", "standard") VALUES ('demo.sign_in_help_ceiling_per_day', 1, 50)
          ON CONFLICT ("key") DO UPDATE SET "value" = 1`,
    )
    expect(await send('jeanne@exemple.org')).toMatchObject({ status: 429, error: 'daily_cap' })
    const written = await kit.db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.outboxMessage)
      .where(and(eq(t.outboxMessage.template, SIGN_IN_HELP)))
    // 1 + 4 from the per-IP test + 5 here: none past a cap.
    expect(written[0]?.n).toBe(10)
  })
})
