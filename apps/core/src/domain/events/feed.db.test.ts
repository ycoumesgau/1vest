import { createHash } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Rights } from '../access/authorize'
import { digest } from '../auth/secrets'
import * as t from '../db/schema'
import { simulateIncoming } from '../payments/service'
import { shareClassId } from '../seed/funds'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, user, value } from '../test-kit'
import { listCalendar } from './calendar'
import {
  createFeedLink,
  feedToken,
  LINK_MINUTES,
  openFeed,
  previewFeed,
  READS_PER_TOKEN_PER_HOUR,
  readFeed,
  readFeedLink,
  renewFeed,
  spendFeedLink,
  UNKNOWN_READS_PER_IP_PER_HOUR,
} from './feed'

/** INV-27 and PAR-27 « Ajouter à mon agenda » (#101, calendar feed ADR). */

let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 120_000)
afterAll(async () => {
  await kit?.close()
})

const NOW = new Date('2026-12-02T09:00:00Z')
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)
const portalUrls = { investor: 'https://investor.test', partner: 'https://partner.test' }
const read = (token: string, now = NOW, ip = '203.0.113.7', audience?: 'investor' | 'partner') =>
  readFeed(kit.db, { secret: TEST_SECRET, token, ip, portalUrls, audience }, now)
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex')

describe('a person’s feed', () => {
  it('is made once, shown again at each opening, and read with her rights of now', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const first = value(await openFeed(kit.db, rights, TEST_SECRET, NOW))
    const again = value(await openFeed(kit.db, rights, TEST_SECRET, later(1)))
    expect(again.token).toBe(first.token)
    expect(first.readAt).toBe(null)
    // The database keeps its digest only.
    const [row] = await kit.db
      .select()
      .from(t.calendarFeed)
      .where(eq(t.calendarFeed.userId, PEOPLE.client))
    expect(row?.tokenHash).toBe(sha256(first.token))
    expect(JSON.stringify(row).includes(first.token)).toBe(false)
    expect(feedToken(TEST_SECRET, row as { id: string; nonce: string })).toBe(first.token)

    const file = value(await read(first.token))
    expect(file.audience).toBe('investor')
    expect(file.body.includes('BEGIN:VEVENT')).toBe(true)
    expect(file.body.includes('SUMMARY:1vest : ')).toBe(true)
    expect(file.body.includes('https://investor.test/')).toBe(true)
    // Never an amount: no euro sign in the file.
    expect(file.body.includes('€')).toBe(false)
    expect(value(await openFeed(kit.db, rights, TEST_SECRET, later(2))).readAt).toEqual(NOW)
  })

  it('drops a debit sent back by the bank: the calendar says « Non abouti », the agenda nothing', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const signed = await kit.advisedToSigned({
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_500_000,
      answers: { paymentMethod: 'direct_debit' },
    })
    value(await kit.check(await kit.middle(), signed.id))
    const debitDay = async () =>
      (
        value(await listCalendar(kit.db, rights, { limit: 100, kind: 'debit' })).items.find(
          (i) => i.subjectId === signed.id,
        )?.date ?? ''
      ).replaceAll('-', '')
    const day = await debitDay()
    expect(day).not.toBe('')
    const { token } = value(await openFeed(kit.db, rights, TEST_SECRET, NOW))
    const entry = `DTSTART;VALUE=DATE:${day}\r\nDTEND;VALUE=DATE:`
    const summary = 'SUMMARY:1vest : prélèvement de votre souscription'
    expect(value(await read(token, later(30))).body.includes(summary)).toBe(true)
    value(await simulateIncoming(kit.db, await kit.middle(), signed.id, 'debit_collected'))
    value(await simulateIncoming(kit.db, await kit.middle(), signed.id, 'debit_rejected'))
    expect(await debitDay()).not.toBe('')
    const body = value(await read(token, later(60))).body
    expect(body.includes(summary) && body.includes(entry)).toBe(false)
  })

  it('« Ce que votre agenda affichera »: the feed’s own first entries, in the page’s language', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const fr = value(await previewFeed(kit.db, rights, 'fr', NOW))
    const en = value(await previewFeed(kit.db, rights, 'en', NOW))
    const file = value(await read(value(await openFeed(kit.db, rights, TEST_SECRET, NOW)).token))
    expect(fr.entries.length > 0).toBe(true)
    for (const e of fr.entries) {
      expect(e.date >= '2026-12-02').toBe(true)
      expect(
        file.body.replace(/\r\n /g, '').includes(`SUMMARY:${e.title.replaceAll(',', '\\,')}`),
      ).toBe(true)
    }
    expect(en.entries[0]?.title.startsWith('1vest: ')).toBe(true)
  })

  it('the back office has none', async () => {
    const rights = await kit.rights(PEOPLE.middle, 'backoffice')
    expect(refusal(await previewFeed(kit.db, rights, 'fr', NOW))).toMatchObject({ status: 404 })
    expect(refusal(await openFeed(kit.db, rights, TEST_SECRET, NOW))).toMatchObject({
      status: 404,
    })
    expect(refusal(await createFeedLink(kit.db, rights, TEST_SECRET, NOW))).toMatchObject({
      status: 404,
    })
    expect(refusal(await renewFeed(kit.db, rights, TEST_SECRET, NOW))).toMatchObject({
      status: 404,
    })
    expect(
      refusal(await readFeedLink(kit.db, rights, '00000000-0000-4000-8000-000000000000', NOW)),
    ).toMatchObject({ status: 404 })
  })

  it('« Régénérer le lien »: the old address answers an empty calendar once, then nothing', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const old = value(await openFeed(kit.db, rights, TEST_SECRET, NOW))
    const link = value(await createFeedLink(kit.db, rights, TEST_SECRET, NOW))
    const renewed = value(await renewFeed(kit.db, rights, TEST_SECRET, later(5)))
    expect(renewed.token === old.token).toBe(false)
    // The old address's QR link stops with it.
    expect(value(await readFeedLink(kit.db, rights, link.id, later(5))).state).toBe('replaced')
    const ended = value(await read(old.token, later(6)))
    expect(ended.body.includes('BEGIN:VEVENT')).toBe(false)
    expect(ended.body.includes('END:VCALENDAR')).toBe(true)
    expect(refusal(await read(old.token, later(7)))).toMatchObject({ status: 404 })
    expect(value(await read(renewed.token, later(8))).body.includes('BEGIN:VEVENT')).toBe(true)
    const rows = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'calendar_feed.renewed'))
    expect(rows.length).toBe(1)
    expect(rows[0]?.visibleToClient).toBe('no')
  })

  it('a firm’s feed: one entry per day and kind, its clients named', async () => {
    const rights = await kit.rights(PEOPLE.adviser, 'partner')
    const feed = value(await openFeed(kit.db, rights, TEST_SECRET, NOW))
    const file = value(await read(feed.token))
    expect(file.audience).toBe('partner')
    expect(file.body.includes('X-WR-CALNAME:1vest : les échéances de vos clients')).toBe(true)
    expect(/SUMMARY:1vest : [^\r]*client/.test(file.body.replace(/\r\n /g, ''))).toBe(true)
    expect(file.body.includes('https://partner.test/agenda')).toBe(true)
  })

  it('a firm’s feed holds the clients its user is the referent of, a firm head’s too', async () => {
    const names = (body: string) =>
      new Set(
        [...body.replace(/\r\n /g, '').matchAll(/DESCRIPTION:([^\r]*)/g)].flatMap(
          (m) => (m[1] ?? '').split('\\n')[0]?.split('\\, ').filter(Boolean) ?? [],
        ),
      )
    const listed = async (rights: Rights, scope: 'mine' | 'all') =>
      new Set(
        value(await listCalendar(kit.db, rights, { limit: 100, scope })).items.map(
          (i) => i.holder.name,
        ),
      )
    for (const who of [user('adviser-admin'), PEOPLE.adviser]) {
      const rights = await kit.rights(who, 'partner')
      const fed = names(
        value(await read(value(await openFeed(kit.db, rights, TEST_SECRET, NOW)).token)).body,
      )
      const mine = await listed(rights, 'mine')
      expect(fed.size > 0).toBe(true)
      expect([...fed].every((n) => mine.has(n))).toBe(true)
      expect([...mine].every((n) => fed.has(n))).toBe(true)
    }
    // The firm head's firm holds more clients than the ones she is the referent of.
    const head = await kit.rights(user('adviser-admin'), 'partner')
    expect((await listed(head, 'all')).size > (await listed(head, 'mine')).size).toBe(true)
  })

  it('an unknown token, 404', async () => {
    expect(refusal(await read('x'.repeat(43)))).toMatchObject({ status: 404 })
    expect(refusal(await read(''))).toMatchObject({ status: 404 })
  })
})

describe('the reset and the secret', () => {
  it('a feed the reset emptied answers an empty calendar once, then nothing', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const feed = value(await openFeed(kit.db, rights, TEST_SECRET, NOW))
    // The reset empties every table: the feed's rows are gone, its token is still ours.
    await kit.db.delete(t.calendarFeedLink).where(eq(t.calendarFeedLink.userId, PEOPLE.client))
    await kit.db.delete(t.calendarFeed).where(eq(t.calendarFeed.userId, PEOPLE.client))
    await kit.db.delete(t.calendarFeedEnded)
    const ended = value(await read(feed.token, later(1)))
    expect(ended.body.includes('BEGIN:VEVENT')).toBe(false)
    expect(ended.body.includes('END:VCALENDAR')).toBe(true)
    expect(refusal(await read(feed.token, later(2)))).toMatchObject({ status: 404 })
    // A token of the same shape that we never made names nothing.
    const forged = `${feed.token.split('.')[0]}.${'A'.repeat(43)}`
    expect(refusal(await read(forged, later(3)))).toMatchObject({ status: 404 })
  })

  it('each portal reads its own audience’s feeds; the other’s neither reads nor spends one', async () => {
    const rights = await kit.rights(PEOPLE.adviser, 'partner')
    const old = value(await openFeed(kit.db, rights, TEST_SECRET, NOW))
    expect(refusal(await read(old.token, later(1), undefined, 'investor'))).toMatchObject({
      status: 404,
    })
    // The other portal's read is no read: the window does not say the calendar subscribed.
    expect(value(await openFeed(kit.db, rights, TEST_SECRET, later(1))).readAt).toEqual(old.readAt)
    expect(value(await read(old.token, later(2), undefined, 'partner')).audience).toBe('partner')
    // Renewed: the old address's one empty answer is kept for the adviser's portal.
    await renewFeed(kit.db, rights, TEST_SECRET, later(3))
    expect(refusal(await read(old.token, later(4), undefined, 'investor'))).toMatchObject({
      status: 404,
    })
    const ended = value(await read(old.token, later(5), undefined, 'partner'))
    expect(ended.audience).toBe('partner')
    expect(ended.body.includes('BEGIN:VEVENT')).toBe(false)
  })

  it('a firm’s feed the reset emptied gives its one empty answer to the portal that asks', async () => {
    const rights = await kit.rights(PEOPLE.adviser, 'partner')
    const feed = value(await openFeed(kit.db, rights, TEST_SECRET, NOW))
    await kit.db.delete(t.calendarFeedLink).where(eq(t.calendarFeedLink.userId, PEOPLE.adviser))
    await kit.db.delete(t.calendarFeed).where(eq(t.calendarFeed.userId, PEOPLE.adviser))
    await kit.db.delete(t.calendarFeedEnded)
    const ended = value(await read(feed.token, later(1), undefined, 'partner'))
    expect(ended.audience).toBe('partner')
    expect(ended.body.includes('BEGIN:VEVENT')).toBe(false)
    expect(refusal(await read(feed.token, later(2), undefined, 'partner'))).toMatchObject({
      status: 404,
    })
  })

  it('a rotated secret ends the feed: empty once, then a new address shown that reads', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const old = value(await openFeed(kit.db, rights, TEST_SECRET, NOW))
    const link = value(await createFeedLink(kit.db, rights, TEST_SECRET, NOW))
    const rotated = `${TEST_SECRET}-rotated`
    // A QR link made before the rotation leads to a token the secret no longer makes: not spent.
    expect(refusal(await spendFeedLink(kit.db, rotated, link.token, later(1)))).toMatchObject({
      status: 404,
    })
    const [spent] = await kit.db
      .select()
      .from(t.calendarFeedLink)
      .where(eq(t.calendarFeedLink.id, link.id))
    expect(spent?.usedAt).toBe(null)
    const readWith = (token: string, now: Date) =>
      readFeed(kit.db, { secret: rotated, token, ip: '203.0.113.8', portalUrls }, now)
    // Read before any opening: the database knows its digest, so it gets its one empty answer.
    const emptied = value(await readWith(old.token, later(1)))
    expect(emptied.body.includes('BEGIN:VEVENT')).toBe(false)
    expect(refusal(await readWith(old.token, later(2)))).toMatchObject({ status: 404 })
    const fresh = value(await openFeed(kit.db, rights, rotated, later(2)))
    expect(fresh.token === old.token).toBe(false)
    expect(value(await readWith(fresh.token, later(3))).body.includes('BEGIN:VEVENT')).toBe(true)
    // Back to the first secret, so that the other tests read as before.
    value(await openFeed(kit.db, rights, TEST_SECRET, later(4)))
  })
})

describe('the QR code’s link', () => {
  it('ten minutes, once, replaced at each opening; its answer is the feed’s token', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const feed = value(await openFeed(kit.db, rights, TEST_SECRET, NOW))
    const first = value(await createFeedLink(kit.db, rights, TEST_SECRET, NOW))
    expect(first.expiresAt).toEqual(later(LINK_MINUTES))
    expect(value(await readFeedLink(kit.db, rights, first.id, NOW)).state).toBe('waiting')
    const second = value(await createFeedLink(kit.db, rights, TEST_SECRET, later(1)))
    expect(value(await readFeedLink(kit.db, rights, first.id, later(1))).state).toBe('replaced')
    expect(refusal(await spendFeedLink(kit.db, TEST_SECRET, first.token, later(1)))).toMatchObject({
      status: 404,
    })
    const used = value(await spendFeedLink(kit.db, TEST_SECRET, second.token, later(2)))
    expect(used).toEqual({ token: feed.token, audience: 'investor' })
    expect(value(await readFeedLink(kit.db, rights, second.id, later(2))).state).toBe('used')
    expect(refusal(await spendFeedLink(kit.db, TEST_SECRET, second.token, later(3)))).toMatchObject(
      {
        status: 404,
      },
    )
    // Expired past ten minutes.
    const third = value(await createFeedLink(kit.db, rights, TEST_SECRET, later(4)))
    expect(value(await readFeedLink(kit.db, rights, third.id, later(15))).state).toBe('expired')
    expect(refusal(await spendFeedLink(kit.db, TEST_SECRET, third.token, later(15)))).toMatchObject(
      {
        status: 404,
      },
    )
    // Another person never reads it.
    const adviser = await kit.rights(PEOPLE.adviser, 'partner')
    expect(refusal(await readFeedLink(kit.db, adviser, third.id, later(4)))).toMatchObject({
      status: 404,
    })
  })
})

describe('a disabled account', () => {
  it('its feed answers an empty calendar once, then nothing; its QR link is not spent', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const feed = value(await openFeed(kit.db, rights, TEST_SECRET, NOW))
    const link = value(await createFeedLink(kit.db, rights, TEST_SECRET, NOW))
    await kit.db.update(t.appUser).set({ disabledAt: NOW }).where(eq(t.appUser.id, PEOPLE.client))
    try {
      const ended = value(await read(feed.token, later(1)))
      expect(ended.body.includes('BEGIN:VEVENT')).toBe(false)
      expect(ended.body.includes('END:VCALENDAR')).toBe(true)
      expect(refusal(await read(feed.token, later(2)))).toMatchObject({ status: 404 })
      expect(refusal(await spendFeedLink(kit.db, TEST_SECRET, link.token, later(1)))).toMatchObject(
        {
          status: 404,
        },
      )
      const [row] = await kit.db
        .select()
        .from(t.calendarFeedLink)
        .where(eq(t.calendarFeedLink.id, link.id))
      expect(row?.usedAt).toBe(null)
    } finally {
      await kit.db
        .update(t.appUser)
        .set({ disabledAt: null })
        .where(eq(t.appUser.id, PEOPLE.client))
    }
    // Enabled again, the ended address stays ended: the window shows a new one.
    expect(refusal(await read(feed.token, later(3)))).toMatchObject({ status: 404 })
    const again = value(await openFeed(kit.db, rights, TEST_SECRET, later(4)))
    expect(again.token === feed.token).toBe(false)
  })
})

describe('limits', () => {
  it('per token in an hour, then per address on tokens that name nothing', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const feed = value(await openFeed(kit.db, rights, TEST_SECRET, NOW))
    const tokenHash = sha256(feed.token)
    const ipHash = digest(TEST_SECRET, 'ip', '198.51.100.9')
    const at = later(30)
    await kit.db.insert(t.calendarFeedRead).values(
      Array.from({ length: READS_PER_TOKEN_PER_HOUR }, () => ({
        tokenHash,
        ipHash,
        known: true,
        at,
      })),
    )
    expect(refusal(await read(feed.token, later(31), '198.51.100.9'))).toMatchObject({
      status: 429,
    })
    // An hour on, it reads again.
    expect(value(await read(feed.token, later(91), '198.51.100.9')).audience).toBe('investor')

    const ip = '198.51.100.10'
    await kit.db.insert(t.calendarFeedRead).values(
      Array.from({ length: UNKNOWN_READS_PER_IP_PER_HOUR }, (_, i) => ({
        tokenHash: sha256(`unknown-${i}`),
        ipHash: digest(TEST_SECRET, 'ip', ip),
        known: false,
        at,
      })),
    )
    expect(refusal(await read('y'.repeat(43), later(31), ip))).toMatchObject({ status: 429 })
    // In that same hour, a token of ours from that address still reads: a calendar provider
    // reads many feeds from one address.
    const other = value(
      await openFeed(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), TEST_SECRET, NOW),
    )
    expect(value(await read(other.token, later(31), ip)).audience).toBe('partner')
    // Reads of our tokens never count against an address's guesses.
    const busy = '198.51.100.11'
    await kit.db.insert(t.calendarFeedRead).values(
      Array.from({ length: UNKNOWN_READS_PER_IP_PER_HOUR }, () => ({
        tokenHash: sha256(other.token),
        ipHash: digest(TEST_SECRET, 'ip', busy),
        known: true,
        at,
      })),
    )
    expect(refusal(await read('z'.repeat(43), later(31), busy))).toMatchObject({ status: 404 })
    // A known token from that address still reads.
    expect(value(await read(feed.token, later(92), ip)).audience).toBe('investor')
    // Reads older than a day are dropped.
    await read(feed.token, later(60 * 26), ip)
    const old = await kit.db
      .select()
      .from(t.calendarFeedRead)
      .where(and(eq(t.calendarFeedRead.tokenHash, tokenHash), eq(t.calendarFeedRead.at, at)))
    expect(old.length).toBe(0)
  })
})
