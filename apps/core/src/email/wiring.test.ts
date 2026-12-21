import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OutboxRow } from '../domain/outbox/delivery'

/**
 * The guards of what leaves (#160) and the cap on every e-mail (#234) as `deliveryConfig` wires
 * them before the transport: the database tests build their own configuration, so this file
 * holds the one production runs. The verdicts are the domain's; here, only that they are the
 * ones asked, with the database and the mailbox, and that their answer is passed on.
 */
const db = { sentinel: 'database' }
const verdicts = vi.hoisted(() => ({
  outside: vi.fn(async () => 'not_a_created_account' as const),
  total: vi.fn(async () => 'daily_cap' as const),
}))
vi.mock('../api/context', async (original) => ({
  ...(await original<typeof import('../api/context')>()),
  database: () => db,
}))
const pushes = vi.hoisted(() => ({
  deliver: vi.fn(async () => ({ status: 'sent' as const, providerMessageId: 'expo:t:x' })),
  made: vi.fn(),
  receipts: vi.fn(async () => ({ read: 0, forgotten: 0 })),
  pending: vi.fn(async () => ({ sent: 0, held: 0, failed: 0, retried: 0, deferred: 0 })),
}))
vi.mock('../domain/outbox/push', async (original) => ({
  ...(await original<typeof import('../domain/outbox/push')>()),
  makePushDeliver: (...args: unknown[]) => {
    pushes.made(...args)
    return pushes.deliver
  },
  readPushReceipts: pushes.receipts,
}))
vi.mock('../domain/outbox/delivery', async (original) => ({
  ...(await original<typeof import('../domain/outbox/delivery')>()),
  deliverPending: pushes.pending,
}))
vi.mock('../domain/outbox/outside', async (original) => ({
  ...(await original<typeof import('../domain/outbox/outside')>()),
  outsideVerdict: verdicts.outside,
  totalVerdict: verdicts.total,
}))

const { deliveryConfig, deliverOutbox } = await import('./index')
const { makeDeliver } = await import('./deliver')

const MAILBOX = 'demo.mailbox@example.test'
const env = {
  DEMO_MAILBOX: MAILBOX,
  AUTH_SECRET: 'a-test-secret-of-at-least-thirty-two-characters',
  RESEND_API_KEY: 'abcdefghijklmnop',
  MAIL_FROM: 'demo@mail.example.test',
  VERCEL_ENV: 'production',
}
const row = { id: 'x', recipientAddress: 'someone@elsewhere.test' } as OutboxRow

afterEach(() => vi.clearAllMocks())

describe('the delivery production runs', () => {
  it('keeps the demo mailbox as the mailbox of the guards, not the sender', () => {
    // MAIL_FROM differs from DEMO_MAILBOX: only the latter decides what is inside (#160).
    expect(deliveryConfig(env).mailbox).toBe(MAILBOX)
  })

  it('asks the domain whether a row may leave the mailbox, and keeps its refusal', async () => {
    const config = deliveryConfig(env)
    expect(await config.outside?.(row)).toBe('not_a_created_account')
    expect(verdicts.outside).toHaveBeenCalledWith(db, row, MAILBOX)
  })

  it('asks the domain for the day’s cap on every e-mail, and keeps its refusal', async () => {
    const config = deliveryConfig(env)
    expect(await config.total?.()).toBe('daily_cap')
    expect(verdicts.total).toHaveBeenCalledWith(db)
  })

  it('hands a push to the push service built from Expo’s token, with its run', async () => {
    const config = deliveryConfig({ ...env, EXPO_ACCESS_TOKEN: 'expo-token-for-tests' })
    expect(pushes.made).toHaveBeenCalledTimes(1)
    const [onDb, service] = pushes.made.mock.calls[0] as [unknown, unknown]
    expect(onDb).toBe(db)
    expect(service === null).toBe(false)
    expect(deliveryConfig(env) && pushes.made.mock.calls[1]?.[1]).toBe(null)
    const push = { ...row, channel: 'push' } as OutboxRow
    const batch = [push]
    expect(await makeDeliver(config)(push, batch)).toEqual({
      status: 'sent',
      providerMessageId: 'expo:t:x',
    })
    expect(pushes.deliver).toHaveBeenCalledWith(push, batch)
  })

  it('reads the receipts of the pushes after each run of the outbox', async () => {
    await deliverOutbox(db as never)
    expect(pushes.pending).toHaveBeenCalledTimes(1)
    expect(pushes.receipts).toHaveBeenCalledTimes(1)
    expect((pushes.receipts.mock.calls[0] as unknown[])[0]).toBe(db)
    // Expo unreachable: the run's report is still answered.
    pushes.receipts.mockRejectedValueOnce(new Error('expo down'))
    expect((await deliverOutbox(db as never)).sent).toBe(0)
  })
})
