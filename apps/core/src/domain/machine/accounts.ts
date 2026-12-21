import { and, eq, isNull } from 'drizzle-orm'
import { digest, sameDigest } from '../auth/secrets'
import type { Executor } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { lockRegister } from '../register/lock'

/**
 * The machines' accounts (auth ADR: one service account per kind, each with its own key; what
 * a kind may reach is a table in code). A key is 32 random bytes in base64url, given to the
 * machine and to `core`'s environment; the database keeps its keyed digest only (purpose
 * `service`), and `revoked_at` ends it without a deploy (`2026-12-01-salesforce-machine.md`).
 */
export type ServiceKind = (typeof t.serviceKind.enumValues)[number]

/** What each kind may reach: the routes under `/v1/machine/{kind}/`, by name. */
export const MACHINE_ROUTES: Record<ServiceKind, readonly string[]> = {
  salesforce: [
    'subscriptions.start',
    'client_groups.account_owner',
    'changes.read',
    'links.write',
    'contact_requests.read',
  ],
  scheduler: ['outbox.deliver', 'summaries.run', 'files.run', 'votes.run'],
  payment_bank: [],
}

/**
 * The environment variable that holds each kind's key on Vercel `core`. The scheduler's is
 * `CRON_SECRET`, which Vercel's cron sends itself as the bearer (`2026-12-06-scheduler.md`).
 */
export const SERVICE_KEY_VARIABLE: Record<ServiceKind, string> = {
  salesforce: 'SALESFORCE_SERVICE_KEY',
  scheduler: 'CRON_SECRET',
  payment_bank: 'PAYMENT_BANK_SERVICE_KEY',
}

/** 32 bytes in base64url, unpadded: what a machine presents as its bearer. */
export const SERVICE_KEY = /^[A-Za-z0-9_-]{43}$/

export type ServiceAccount = { id: string; kind: ServiceKind }

/** The live account of this kind whose key this is; null for any other key. */
export async function authenticateService(
  db: Executor,
  secret: string,
  kind: ServiceKind,
  key: string | null,
): Promise<ServiceAccount | null> {
  if (!key || !SERVICE_KEY.test(key)) return null
  const hash = digest(secret, 'service', key)
  const rows = await db
    .select({ id: t.serviceAccount.id, keyHash: t.serviceAccount.keyHash })
    .from(t.serviceAccount)
    .where(and(eq(t.serviceAccount.kind, kind), isNull(t.serviceAccount.revokedAt)))
  const found = rows.find((r) => sameDigest(r.keyHash, hash))
  return found ? { id: found.id, kind } : null
}

/**
 * The account of a kind from its key in the environment, run by the seed at each production
 * build: created when absent; its digest replaced when the key changed (a rotation); left as it
 * is when the key is the same. A revocation is never lifted here: a changed `AUTH_SECRET` also
 * changes every digest, and must not bring a revoked key back. The owner clears `revoked_at` by
 * hand once a new key is set. An unset variable revokes nothing. Answers what it did, never the
 * key.
 */
export async function provisionServiceAccount(
  db: Database,
  secret: string,
  kind: ServiceKind,
  key: string | undefined,
): Promise<'unset' | 'invalid' | 'created' | 'rotated' | 'unchanged' | 'revoked'> {
  const value = key?.trim()
  if (!value) return 'unset'
  if (!SERVICE_KEY.test(value)) return 'invalid'
  const keyHash = digest(secret, 'service', value)
  return db.transaction(async (tx) => {
    await lockRegister(tx)
    const [row] = await tx
      .select()
      .from(t.serviceAccount)
      .where(eq(t.serviceAccount.name, kind))
      .for('update')
    if (!row) {
      await tx.insert(t.serviceAccount).values({ kind, name: kind, keyHash })
      return 'created'
    }
    if (sameDigest(row.keyHash, keyHash)) return row.revokedAt ? 'revoked' : 'unchanged'
    await tx.update(t.serviceAccount).set({ keyHash }).where(eq(t.serviceAccount.id, row.id))
    return row.revokedAt ? 'revoked' : 'rotated'
  })
}
