import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seal } from '../domain/auth/secrets'
import { requestCode } from '../domain/auth/signIn'
import * as t from '../domain/db/schema'
import {
  type Deliver,
  deliverPending,
  LEASE_MINUTES,
  MAX_ATTEMPTS,
  type OutboxRow,
} from '../domain/outbox/delivery'
import { listOutbox, runDelivery } from '../domain/outbox/log'
import { seedId } from '../domain/seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../domain/test-kit'
import { notify } from '../domain/write'
import type { Mail } from './compose'
import { makeDeliver } from './deliver'
import { messageWithPreview } from './preview'

/**
 * The outbox leaves through one path (foundations 12): due messages, oldest first, each taken
 * once; a transient failure tried again after a pause, then failed; the log of the back office
 * without the sealed code; and a sign-in code that reaches the persona's alias, rendered.
 */
let kit: Kit
const SECRET = 'a-test-secret-of-at-least-thirty-two-characters'
const PORTALS = {
  investor: 'https://investor.example.test',
  partner: 'https://partner.example.test',
  backoffice: 'https://backoffice.example.test',
}

beforeAll(async () => {
  kit = await openKit()
  // Whatever the seed left pending is set aside: each case counts its own rows.
  await kit.db
    .update(t.outboxMessage)
    .set({ status: 'held' })
    .where(eq(t.outboxMessage.status, 'pending'))
}, 180_000)
afterAll(async () => kit?.close())

async function message(over: Partial<typeof t.outboxMessage.$inferInsert> = {}) {
  const [row] = await kit.db
    .insert(t.outboxMessage)
    .values({
      channel: 'email',
      recipientAddress: 'demo.mailbox+client1@example.test',
      template: 'notice.E6',
      persona: 'client1',
      sendingApp: 'investor',
      params: { locale: 'fr', code: 'N7', target: '/' },
      createdAt: new Date(),
      ...over,
    })
    .returning()
  return row as OutboxRow
}

async function rows(ids: string[]) {
  const found = await kit.db.select().from(t.outboxMessage).where(inArray(t.outboxMessage.id, ids))
  return ids.map((id) => found.find((r) => r.id === id) as OutboxRow)
}

describe('a delivery run', () => {
  it('records what became of each due message, and leaves the others', async () => {
    const sent = await message()
    const held = await message({ template: 'notice.E7' })
    const failed = await message({ template: 'notice.E8' })
    const later = await message({ notBefore: new Date(Date.now() + 3_600_000) })
    const deliver: Deliver = async (row) =>
      row.template === 'notice.E6'
        ? { status: 'sent', providerMessageId: 'p-1' }
        : row.template === 'notice.E7'
          ? { status: 'held', reason: 'no_transport' }
          : { status: 'failed', error: 'refused', retry: false }
    const report = await deliverPending(kit.db, deliver)
    expect(report).toMatchObject({ sent: 1, held: 1, failed: 1 })
    const after = await rows([sent.id, held.id, failed.id, later.id])
    expect(after.map((r) => [r.status, r.attempts])).toEqual([
      ['sent', 1],
      ['held', 1],
      ['failed', 1],
      ['pending', 0],
    ])
    expect([after[0]?.providerMessageId, after[0]?.sentAt !== null, after[2]?.lastError]).toEqual([
      'p-1',
      true,
      'refused',
    ])
  })

  it('tries a transient failure again after a pause, then gives up', async () => {
    const flaky = await message()
    const deliver: Deliver = async () => {
      throw new Error('connection reset')
    }
    let now = new Date()
    for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt++) {
      expect((await deliverPending(kit.db, deliver, { now })).retried).toBe(1)
      const [row] = await rows([flaky.id])
      expect([
        row?.status,
        row?.attempts,
        (row?.notBefore?.getTime() ?? 0) > now.getTime(),
      ]).toEqual(['pending', attempt, true])
      // Not due before its pause ends.
      expect((await deliverPending(kit.db, deliver, { now })).retried).toBe(0)
      now = new Date((row?.notBefore?.getTime() ?? 0) + 1)
    }
    expect((await deliverPending(kit.db, deliver, { now })).failed).toBe(1)
    const [row] = await rows([flaky.id])
    expect([row?.status, row?.attempts, row?.lastError]).toEqual([
      'failed',
      MAX_ATTEMPTS,
      'thrown:Error',
    ])
  })

  it('takes the oldest first', async () => {
    const newer = await message({ createdAt: new Date('2000-01-02T00:00:00Z') })
    const older = await message({ createdAt: new Date('2000-01-01T00:00:00Z') })
    const seen: string[] = []
    const deliver: Deliver = async (row) => {
      seen.push(row.id)
      return { status: 'sent', providerMessageId: row.id }
    }
    await deliverPending(kit.db, deliver, { limit: 1 })
    await deliverPending(kit.db, deliver, { limit: 1 })
    expect(seen).toEqual([older.id, newer.id])
  })

  it('never hands again what left when a later message of the run fails oddly', async () => {
    const first = await message({ createdAt: new Date('2000-01-03T00:00:00Z') })
    const odd = await message({ createdAt: new Date('2000-01-04T00:00:00Z') })
    const handed: string[] = []
    const deliver: Deliver = async (row) => {
      handed.push(row.id)
      if (row.id === odd.id)
        // A transport's text, which may quote the recipient, is kept as a code only (issue #160).
        return { status: 'failed', error: '550 <lea.exemple@example.org> said \u0000', retry: true }
      return { status: 'sent', providerMessageId: 'p-first' }
    }
    let now = new Date()
    for (let run = 0; run < 3; run++) {
      await deliverPending(kit.db, deliver, { now })
      now = new Date(now.getTime() + LEASE_MINUTES * 60_000)
    }
    const [a, b] = await rows([first.id, odd.id])
    expect([
      handed.filter((id) => id === first.id).length,
      a?.status,
      b?.status,
      b?.lastError,
    ]).toEqual([1, 'sent', 'failed', 'transport_error'])
  })

  it('fails a message whose lease ran out after its last try, without handing it over', async () => {
    const lost = await message({
      createdAt: new Date('2000-01-05T00:00:00Z'),
      attempts: MAX_ATTEMPTS,
      notBefore: new Date(Date.now() - LEASE_MINUTES * 60_000),
    })
    const handed: string[] = []
    await deliverPending(kit.db, async (row) => {
      handed.push(row.id)
      return { status: 'sent', providerMessageId: 'p' }
    })
    const [row] = await rows([lost.id])
    expect([handed.includes(lost.id), row?.status, row?.lastError]).toEqual([
      false,
      'failed',
      'lease_expired',
    ])
  })

  it('keeps a message being sent from a run that starts meanwhile', async () => {
    const slow = await message({ createdAt: new Date('2000-01-06T00:00:00Z') })
    const meanwhile: string[] = []
    const deliver: Deliver = async (row) => {
      if (row.id === slow.id) {
        await deliverPending(kit.db, async (other) => {
          meanwhile.push(other.id)
          return { status: 'held', reason: 'test' }
        })
      }
      return { status: 'sent', providerMessageId: row.id }
    }
    await deliverPending(kit.db, deliver)
    expect(meanwhile.includes(slow.id)).toBe(false)
  })

  it('takes each message once when two runs meet', async () => {
    const ids = (await Promise.all([1, 2, 3, 4, 5, 6].map(() => message()))).map((r) => r.id)
    const seen: string[] = []
    const deliver: Deliver = async (row) => {
      seen.push(row.id)
      await new Promise((resolve) => setTimeout(resolve, 20))
      return { status: 'sent', providerMessageId: row.id }
    }
    await Promise.all([deliverPending(kit.db, deliver), deliverPending(kit.db, deliver)])
    const mine = seen.filter((id) => ids.includes(id))
    expect([mine.length, new Set(mine).size]).toEqual([6, 6])
  })
})

describe('a sign-in code', () => {
  it('reaches the persona’s alias, rendered, with the code the reader types', async () => {
    const [client] = await kit.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.client))
    const config = { secret: SECRET, portalUrls: PORTALS }
    expect(
      await requestCode(kit.db, config, {
        audience: 'investor',
        email: client?.email as string,
        ip: '203.0.113.9',
      }),
    ).toEqual({ status: 'sent' })
    const mails: Mail[] = []
    const deliver = makeDeliver({
      ...config,
      template: async () => null,
      mailbox: 'demo.mailbox@example.test',
      transport: async (mail) => {
        mails.push(mail)
        return { status: 'sent', providerMessageId: 'p-code' }
      },
    })
    await deliverPending(kit.db, deliver)
    const mail = mails.find((m) => m.to === client?.email)
    expect([
      mail?.fromName,
      /(?<!\d)\d{6}(?!\d)/.test(mail?.text ?? ''),
      mail?.labels.at(-1),
      /\d{3}/.test(mail?.subject ?? ''),
    ]).toEqual(['1vest · Espace investisseurs · Démo', true, 'App / investisseur', false])
  })
})

describe('a notice to an LP’s user', () => {
  it('is marked institutional, so Investor Relations signs it; a retail client’s is not', async () => {
    const lp = seedId('user', 'lp2-admin')
    const w = await kit.middle()
    await kit.db.transaction((tx) =>
      notify(tx, w, [lp, PEOPLE.client], {
        code: 'N10',
        subjectType: 'document',
        subjectId: seedId('holder', 'lp2-vie'),
        target: '/documents',
      }),
    )
    const written = await kit.db
      .select({ userId: t.outboxMessage.recipientUserId, params: t.outboxMessage.params })
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.template, 'notice.E7'),
          inArray(t.outboxMessage.recipientUserId, [lp, PEOPLE.client]),
        ),
      )
    expect(
      [lp, PEOPLE.client].map((id) => written.find((r) => r.userId === id)?.params.mode ?? null),
    ).toEqual(['institutional', null])
  })
})

describe('the e-mail log', () => {
  it('is the administrator’s, without the sealed code and link', async () => {
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    const page = value(await listOutbox(kit.db, admin.rights, { limit: 100 }))
    const signIn = page.items.find((m) => m.template === 'sign-in.investor')
    expect([Boolean(signIn), signIn ? 'sealed' in signIn.params : null]).toEqual([true, false])
    const sentOnly = value(await listOutbox(kit.db, admin.rights, { status: 'sent', limit: 100 }))
    expect(sentOnly.items.every((m) => m.status === 'sent')).toBe(true)
    // The screen inventory gives BO-92 to the middle office too.
    const middle = value(await listOutbox(kit.db, (await kit.middle()).rights, { limit: 100 }))
    expect(middle.items.length > 0).toBe(true)
    expect(page.items.every((m) => m.channel === 'email')).toBe(true)
    expect(refusal(await listOutbox(kit.db, admin.rights, { status: 'lost' }))).toMatchObject({
      fields: { status: 'unknown' },
    })
    for (const writer of [kit.compliance, kit.client, kit.adviser]) {
      const refused = refusal(await listOutbox(kit.db, (await writer()).rights))
      expect(refused !== 'ok' && [403, 404].includes(refused.status)).toBe(true)
    }
  })

  it('shows the pushes on demand, apart from the e-mails', async () => {
    const push = await message({
      channel: 'push',
      recipientAddress: 'device-1',
      template: 'push.N7',
    })
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    const emails = value(await listOutbox(kit.db, admin.rights, { limit: 100 }))
    const pushes = value(await listOutbox(kit.db, admin.rights, { channel: 'push', limit: 100 }))
    expect([
      emails.items.some((m) => m.id === push.id),
      pushes.items.some((m) => m.id === push.id),
    ]).toEqual([false, true])
  })

  it('previews one message for its readers only, the sign-in’s code and link masked', async () => {
    const signIn = await message({
      template: 'sign-in.investor',
      params: {
        locale: 'fr',
        requestedAt: '2026-11-26T08:00:00Z',
        device: 'iPhone',
        validMinutes: '10',
        sealed: seal(SECRET, {
          code: '482913',
          link: 'https://investor.example.test/auth/link?t=x',
        }),
      },
    })
    const deps = { secret: SECRET, portalUrls: PORTALS, template: async () => null }
    const shown = value(
      await messageWithPreview(kit.db, (await kit.middle()).rights, signIn.id, deps),
    )
    expect([
      shown.preview !== null,
      shown.preview?.text.includes('482') ?? true,
      shown.preview?.html.includes('/auth/link') ?? true,
      'sealed' in shown.message.params,
    ]).toEqual([true, false, false, false])
    for (const reader of [kit.client, kit.adviser, kit.compliance]) {
      const refused = refusal(
        await messageWithPreview(kit.db, (await reader()).rights, signIn.id, deps),
      )
      expect(refused !== 'ok' && [403, 404].includes(refused.status)).toBe(true)
    }
  })

  it('masks every recipient outside the demo mailbox, in the line and the preview (issue #160)', async () => {
    const MAILBOX = 'demo.mailbox@example.test'
    const outside = await message({
      recipientAddress: 'jane.roe+demo@example.org',
      persona: null,
      template: 'sign-in.investor',
      params: {
        locale: 'fr',
        requestedAt: '2026-11-26T08:00:00Z',
        device: '',
        validMinutes: '10',
        sealed: seal(SECRET, { code: '111111', link: 'https://investor.example.test/auth/link' }),
      },
    })
    const persona = await message({})
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    const page = value(await listOutbox(kit.db, admin.rights, { limit: 100, mailbox: MAILBOX }))
    const shown = (id: string) => page.items.find((m) => m.id === id)?.recipientAddress
    expect([shown(outside.id), shown(persona.id)]).toEqual([
      '•••@example.org',
      'demo.mailbox+client1@example.test',
    ])
    const deps = {
      secret: SECRET,
      portalUrls: PORTALS,
      template: async () => null,
      mailbox: MAILBOX,
    }
    const one = value(await messageWithPreview(kit.db, admin.rights, outside.id, deps))
    expect([one.message.recipientAddress, one.preview?.to]).toEqual([
      '•••@example.org',
      '•••@example.org',
    ])
    expect(JSON.stringify(one).includes('jane')).toBe(false)
  })

  it('names each recipient and keeps a period or a name (BO-92)', async () => {
    const old = new Date('2026-01-05T08:00:00Z')
    const toAdviser = await message({ recipientUserId: PEOPLE.adviser, template: 'notice.E6' })
    const toClient = await message({ recipientUserId: PEOPLE.client, template: 'notice.E7' })
    const toStaff = await message({ recipientUserId: PEOPLE.middle, template: 'notice.E5' })
    const earlier = await message({ recipientUserId: PEOPLE.client, createdAt: old })
    const invited = await message({ template: 'invitation.E2' })
    // A firm the adviser left, older than the one they belong to, and a role taken back.
    const [left] = await kit.db
      .insert(t.organisation)
      .values({ kind: 'adviser_firm', legalName: 'Cabinet quitté' })
      .returning()
    await kit.db.insert(t.firmMembership).values({
      userId: PEOPLE.adviser,
      adviserFirmId: left?.id ?? '',
      role: 'adviser',
      revokedAt: new Date('2025-06-01T00:00:00Z'),
      createdAt: new Date('2020-01-01T00:00:00Z'),
    })
    await kit.db
      .insert(t.staffRole)
      .values({ userId: PEOPLE.middle, role: 'compliance', revokedAt: new Date() })
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    const all = value(await listOutbox(kit.db, admin.rights, { limit: 100 }))
    const line = (id: string) => all.items.find((m) => m.id === id)?.recipient
    expect([
      line(toAdviser.id)?.audience,
      Boolean(line(toAdviser.id)?.firm),
      line(toAdviser.id)?.firm === 'Cabinet quitté',
      line(toClient.id)?.audience,
      line(toClient.id)?.civility,
      line(toStaff.id)?.roles.includes('middle_office'),
      line(toStaff.id)?.roles.includes('compliance'),
      line(invited.id),
    ]).toEqual(['partner', true, false, 'investor', 'Mme', true, false, null])
    const since = value(
      await listOutbox(kit.db, admin.rights, { limit: 100, since: '2026-06-01T00:00:00Z' }),
    )
    expect([
      since.items.some((m) => m.id === toClient.id),
      since.items.some((m) => m.id === earlier.id),
    ]).toEqual([true, false])
    const name = (line(toClient.id)?.name ?? '').split(' ')[0]?.toUpperCase() ?? ''
    const named = value(await listOutbox(kit.db, admin.rights, { limit: 100, recipient: name }))
    expect([
      named.items.some((m) => m.id === toClient.id),
      named.items.some((m) => m.id === toAdviser.id),
      named.items.some((m) => m.id === invited.id),
    ]).toEqual([true, false, false])
    // A wildcard typed in the filter is a letter, not « any name ».
    const wild = value(await listOutbox(kit.db, admin.rights, { limit: 100, recipient: '%' }))
    expect(wild.items.some((m) => m.id === toClient.id)).toBe(false)
    const until = value(
      await listOutbox(kit.db, admin.rights, { limit: 100, until: '2026-06-01T00:00:00Z' }),
    )
    expect([
      until.items.some((m) => m.id === toClient.id),
      until.items.some((m) => m.id === earlier.id),
    ]).toEqual([false, true])
    expect(refusal(await listOutbox(kit.db, admin.rights, { since: 'hier' }))).toMatchObject({
      fields: { since: 'date' },
    })
    expect(refusal(await listOutbox(kit.db, admin.rights, { until: 'demain' }))).toMatchObject({
      fields: { until: 'date' },
    })
  })

  it('says when a message that failed once is tried again (D3 v116 BO-92-emails-attente)', async () => {
    const next = new Date(Date.now() + 60_000)
    const waiting = await message({
      status: 'pending',
      attempts: 1,
      lastError: 'smtp_connection',
      notBefore: next,
    })
    const fresh = await message({ status: 'pending' })
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    const page = value(await listOutbox(kit.db, admin.rights, { limit: 100 }))
    const retry = (id: string) => page.items.find((m) => m.id === id)?.retry
    expect([
      retry(waiting.id)?.failedAt.getTime(),
      retry(waiting.id)?.nextAt.getTime(),
      retry(waiting.id)?.attempt,
      retry(waiting.id)?.of,
      retry(fresh.id),
    ]).toEqual([next.getTime() - 2 * 60_000, next.getTime(), 2, 3, null])
  })

  it('is run on demand by the administrator only', async () => {
    const noop: Deliver = async () => ({ status: 'held', reason: 'no_transport' })
    const refused = refusal(await runDelivery(kit.db, (await kit.middle()).rights, noop))
    expect(refused !== 'ok' && [403, 404].includes(refused.status)).toBe(true)
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    expect(value(await runDelivery(kit.db, admin.rights, noop))).toMatchObject({ failed: 0 })
  })
})
